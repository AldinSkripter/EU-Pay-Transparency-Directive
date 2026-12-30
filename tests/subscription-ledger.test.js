import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import express from 'express';
import {once} from 'node:events';
import {billingMessage,createLedger,normalizeInvoice,nextMessage} from '../server/subscription-ledger.js';
import {documentInput,renderSubscription} from '../server/subscription-document.js';
import {paymentPayload} from '../server/finance-qr.js';
import {MemoryControlStore} from '../server/control-store.js';

const issuer={name:'Example GmbH',address:'Weg 1',postalCode:'10115',city:'Berlin',director:'Max Muster',taxId:'123/123/12345',vatId:'DE123456789',iban:'DE89370400440532013000',bic:'COBADEFFXXX',email:'billing@example.org',phone:'+49 30 123456',bank:'Bank'};
const sample=country=>({number:'TEST-123',reference:'ABC123',start:'2026-11-28',issue:'2026-11-28',due:'2026-12-12',net:349000,gross:349000,description:'Equitensa Pay Prepare',verified:true,evidence:'test',customer:{name:'Beispiel GmbH',email:'x@example.org',address:'Weg 2',postalCode:'1000',city:'Ort',country,vatId:country==='AT'?'ATU12345678':country==='SI'?'SI12345678':'DE234567890'}});
for(const country of ['DE','AT','SI']){
 test(country+' seller, totals, payment purpose, VAT and QR',()=>{
   const i=sample(country),{d,p}=documentInput(i,issuer);
   const payload=paymentPayload(d,p,country);
   assert.equal(p.country,'DE');
   assert.ok(payload.text.includes(i.number)&&payload.text.includes(p.iban));
   assert.ok(payload.text.includes(country==='SI'?'00000349000':country==='DE'?'EUR3490.00':'EUR3490.00'));
   assert.equal(d.taxCents,0);
   if(country!=='DE'){
     assert.match(d.note,/196/);
     assert.throws(()=>documentInput({...i,verified:false},issuer),/VAT_REVIEW/);
   }
   assert.throws(()=>documentInput({...i,gross:i.gross+1},issuer),/TAX_MISMATCH/);
   assert.equal(documentInput({...i,paid:1},issuer).p.design.paymentQr,false);
 });
 test(country+' actual XML and PDF', {skip:!process.env.RUN_INVOICE_VALIDATORS},async()=>{
   for(const paid of [false,true]){
    const files=await renderSubscription({...sample(country),paid},issuer);
    assert.equal(Buffer.from(files.pdf,'base64').subarray(0,4).toString(),'%PDF');
    const xml=Buffer.from(files.xml,'base64').toString();
    assert.match(xml,/TEST-123/);assert.match(xml,/DE123456789/);
    if(country==='DE')assert.ok(xml.includes('<ram:DuePayableAmount>'+(paid?'0.00':'3490.00')));
   }
 });
}
test('day 12 only before due date, payment supersedes reminders',()=>{
 const i={issue:'2026-03-19',deadline:Date.parse('2026-04-02T10:00Z')/1000,sent:{invoice:1}};
 assert.equal(nextMessage(i,Date.parse('2026-03-30T12:00Z')/1000),null);
 assert.equal(nextMessage(i,Date.parse('2026-03-31T12:00Z')/1000),'reminder');
 assert.equal(nextMessage(i,i.deadline),null);
 assert.equal(nextMessage({...i,paid:123},i.deadline),'paid');
});
test('queue, tenant downloads, admin settings, retransmission and paid receipt',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 const company='11111111-1111-4111-8111-111111111111';
 await db.exec("CREATE TABLE companies(id uuid PRIMARY KEY);INSERT INTO companies VALUES('"+company+"');");
 await db.exec(await readFile('db/015_subscription_documents.sql','utf8'));
 const control=new MemoryControlStore(),messages=[];
 const now=Math.floor(Date.now()/1000);
 const v={id:'in_abc',number:'RE123',livemode:true,status:'open',customer_address:{line1:'Test 1',country:'DE',city:'Berlin',postal_code:'10115'},customer_name:'Kunde',customer_email:'test@example.org',currency:'eur',total_excluding_tax:349000,total:349000,amount_due:349000,amount_remaining:349000,subscription:'sub_abc',created:now,due_date:now+1209600,collection_method:'send_invoice',automatic_tax:{enabled:false},lines:{data:[{price:{id:'price_1'},quantity:1,period:{start:now,end:now+365*86400}}]}};
 const store={pool:db,company:async()=>({country:'DE'}),invoiceOrder:async()=>({company_id:company,id:'id1',stripe_environment:'live',plan:'prepare',interval:'annual'})};
 const ledger=createLedger({store,control,accountKey:Buffer.alloc(32,7),billing:async()=>({mode:'stripe',secretKey:'sk_live_demo',prices:{prepare_annual:'price_1'}}),
  stripeFetch:async(url,init)=>{if(url.endsWith('/pay')){assert.equal(init.body.get('paid_out_of_band'),'true');Object.assign(v,{status:'paid',amount_remaining:0,amount_paid:v.total,status_transitions:{paid_at:now}})}return Response.json(v)},
  render:async()=>({pdf:'UERG',xml:'WE1M',format:'xrechnung'}),mail:{mode:async()=>'smtp',sendBilling:async m=>messages.push(m)}});
 const app=express();app.use(express.json());app.use((req,res,next)=>{req.owner={role:'owner',email:'admin@example.org'};req.session={company:{id:req.get('company')||company}};next()});
 ledger.admin(app,(_req,_res,next)=>next());ledger.customer(app);
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close()});
 const call=(path,body,headers={})=>fetch('http://127.0.0.1:'+server.address().port+path,{method:body?'POST':'GET',headers:{...headers,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const settings=await (await call('/invoicing')).json();
 settings.issuer=issuer;settings.verification.SI.heading='Dobrodošli';
 assert.equal((await call('/invoicing',settings)).status,200);
 assert.equal((await control.read()).email.templates.SI.verify.heading,'Dobrodošli');
 assert.equal((await call('/invoicing',settings)).status,400);
 const run=async()=>{await ledger.enqueue({type:'invoice.finalized',livemode:true,data:{object:v}});await ledger.work();};
 await run();await run();
 const rows=await ledger.list();
 assert.equal(rows[0]?.error,null);assert.equal(messages.length,1);assert.equal(messages[0].attachments.length,2);
 const path='/api/subscription-invoices/in_abc/pdf';
 assert.equal(await (await call(path)).text(),'PDF');
 assert.equal((await call(path,null,{company:'22222222-2222-4222-8222-222222222222'})).status,404);
 assert.equal((await call('/invoicing/in_abc/paid',{})).status,200);
 await new Promise(resolve=>setTimeout(resolve,150));await run();
 assert.equal((await ledger.list(company))[0].status,'paid');
 assert.equal(messages.length,2);assert.equal(messages[1].attachments.length,0);
 assert.equal((await call('/invoicing/in_abc/paid',{})).status,409);
});

test('foreign address never implies a German rate, verified Stripe VAT and totals required',()=>{
 const order={net:349000,product:'Equitensa Pay',reference:'ABC'};
 for(const country of ['AT','SI']){
   const value=sample(country).customer.vatId;
   const verification={id:'txi_1',value,verification:{status:'verified'}};
   const v={number:'RE01',customer_name:'Studio',customer_email:'studio@example.org',customer_address:{line1:'Test 1',postal_code:'1000',city:'Test',country},currency:'eur',total_excluding_tax:349000,total:349000,amount_remaining:0,amount_due:349000,amount_paid:349000,status:'paid',automatic_tax:{enabled:false},created:1700000000,lines:{data:[{period:{start:1700000000,end:1710000000},quantity:1}]}};
   assert.throws(()=>normalizeInvoice(v,order,{country},verification),/VAT_REVIEW/);
   v.customer_tax_ids=[{type:'eu_vat',value}];
   assert.throws(()=>normalizeInvoice(v,order,{country},{...verification,verification:{status:'pending'}}),/VAT_REVIEW/);
   assert.equal(normalizeInvoice(v,order,{country},verification).gross,order.net);
 }
});
test('Finance 14-day invoice subscription with Stripe Tax off and pending state before payment',async t=>{
 const {financeCheckout}=await import('../server/finance-stripe.js');
 const prev=process.env.PAY_INVOICES;
 process.env.PAY_INVOICES='enabled';
 t.after(()=>{if(prev===undefined)delete process.env.PAY_INVOICES;else process.env.PAY_INVOICES=prev});
 const db=new PGlite();t.after(()=>db.close());
 const company='11111111-1111-4111-8111-111111111111';
 await db.exec("CREATE TABLE companies(id uuid PRIMARY KEY);INSERT INTO companies VALUES('"+company+"');CREATE TABLE finance_subscriptions(company_id uuid PRIMARY KEY,checkout_id text,subscription_id text,plan text,seats int,interval text,status text,invoice_due bigint,management jsonb,created_at timestamptz);");
 const posts=[];
 const send=async(url,{body})=>{
  posts.push(Object.fromEntries(body));
  return Response.json({livemode:true,...[{id:'cus_1'},{id:'price_1'},{id:'sub_1',latest_invoice:'in_1'},{id:'in_1',status:'open',currency:'eur',total:9588,amount_due:9588,due_date:1800000000,hosted_invoice_url:'https://invoice.stripe.com/1'}][posts.length-1]});
 };
 const queued=[];
 const req={onInvoiceFinalized:(bill,id)=>queued.push([bill.id,id]),session:{company:{id:company,country:'DE'},user:{email:'test@example.org'}},body:{plan:'finance_start',interval:'annual',paidSeats:1,invoice:{name:'Company',street:'Street',postal:'77855',city:'Achern',vat:''}}};
 const res={status(n){this.code=n;return this},json(body){this.body=body}};
 await financeCheckout(req,res,{connect:async()=>({query:db.query.bind(db),release(){}})},{mode:'stripe',origin:'https://equitensa.de',secretKey:'sk_live_example',webhookSecret:'example'},send);
 assert.equal(res.code,201);
 assert.deepEqual(queued,[['in_1','sub_1']]);
 assert.equal(posts[2].collection_method,'send_invoice');
 assert.equal(posts[2].days_until_due,'14');
 assert.equal(posts[2]['automatic_tax[enabled]'],'false');
 assert.equal((await db.query('SELECT status FROM finance_subscriptions')).rows[0].status,'pending');
});

test('sole proprietor with tax number only, no payment request on paid Stripe PDF',{skip:!process.env.RUN_INVOICE_VALIDATORS},async()=>{
 const p={...issuer,vatId:'',director:'',bank:'',bic:''};
 const i={...sample('DE'),paid:1,stripe:true};
 i.customer.vatId='';
 const {d}=documentInput(i,p);
 assert.match(d.note,/Bezahlt über Stripe/);
 assert.match(d.note,/Gemäß § 19 UStG wird keine Umsatzsteuer berechnet/);
 const files=await renderSubscription(i,p);
 const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const task=getDocument({data:new Uint8Array(Buffer.from(files.pdf,'base64')),isEvalSupported:false});
 const pdf=await task.promise;
 const text=[];
 for(let n=1;n<=pdf.numPages;n++)text.push(...(await (await pdf.getPage(n)).getTextContent()).items.map(x=>x.str));
 await task.destroy();
 const value=text.join(' ').replace(/\s+/g,' ');
 assert.match(value,/Bezahlt über Stripe/);
 assert.match(value,/Gemäß § 19 UStG wird keine Umsatzsteuer berechnet/);
 assert.match(Buffer.from(files.xml,'base64').toString(),/123\/123\/12345/);
});
test('grant through day 17, block at deadline, no grace on SEPA or unfinalized invoice',async()=>{
 const {invoiceAccess,payEnabled}=await import('../shared/invoice-access.js');
 const start=1800000000,invoice_due=start+14*86400,cutoff=(start+17*86400)*1000;
 for(const row of [{status:'awaiting_payment',invoice_due},{status:'pending',checkout_id:'in_1',invoice_due}]){
  assert.equal(invoiceAccess(row,cutoff-1).paymentStatus,'PENDING_PAYMENT');
  assert.equal(invoiceAccess(row,cutoff).paymentStatus,'PAYMENT_REQUIRED');
 }
 assert.ok(!payEnabled({status:'pending',checkout_id:'cs_test',invoice_due}));
 assert.ok(!payEnabled({status:'awaiting_payment'}));
 assert.ok(payEnabled({status:'active',invoice_due:1}));
});

test('Stripe binds both payment paths to DE and needs no VAT ID',async()=>{
 const {stripeBuyer,attachBuyer}=await import('../server/stripe-buyer.js');
 const req={session:{company:{id:'org',country:'DE'},user:{email:'test@example.org'}},body:{buyer:{name:'Company',street:'Street',postal:'77855',city:'Achern'}}};
 const send=async(url,{body})=>{
  assert.equal(body.get('address[country]'),'DE');
  assert.equal(body.has('tax_id_data[0][value]'),false);
  return Response.json({livemode:true,id:'cus_1'});
 };
 const id=await stripeBuyer(req,'example',send);
 const body=attachBuyer(new URLSearchParams({customer_email:'test@example.org'}),id);
 assert.equal(body.get('customer'),'cus_1');assert.equal(body.has('customer_email'),false);
 for(const country of ['AT','SI']){
  req.body.buyer.country=country;
  await assert.rejects(stripeBuyer(req,'example',send),/MARKET_DISABLED/);
 }
});

test('open invoice gives bank instructions, card confirmation includes both documents once',()=>{
 const i={...sample('DE'),product:'Pay Prepare',issuer};
 const templates={DE:{invoice:{subject:'Rechnung {number}',body:'Paket {product}'}}};
 const files={pdf:'UERG',xml:'WE1M'};
 const open=billingMessage(i,templates,'invoice',files);
 for(const term of ['12.12.2026',issuer.iban,'QR-Code',i.number,i.product])assert.ok(open.text.includes(term));
 const paid={...i,paid:1,stripe:true};
 const m=billingMessage(paid,templates,'invoice',files);
 assert.match(m.text,/Bezahlt über Stripe/);
 assert.ok(!m.text.includes(issuer.iban));
 assert.deepEqual(m.attachments.map(a=>a.contentType),['application/pdf','application/xml']);
 assert.equal(nextMessage({...paid,sent:{invoice:'sent'}},2),null);
});

test('manual annual grants are isolated in the migrated PostgreSQL schema',async t=>{
 const {PostgresStore}=await import('../server/store.js');
 const {readdir}=await import('node:fs/promises');
 const db=new PGlite();t.after(()=>db.close());
 const root=new URL('../db/',import.meta.url);
 for(const file of (await readdir(root)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(file,root),'utf8'));
 const store=Object.create(PostgresStore.prototype),query=db.query.bind(db);
 store.pool={query,connect:async()=>({query,release(){}})};
 for(const [plan,seats] of [['growth',null],['finance_pro',3]]){
   const company={id:crypto.randomUUID(),name:plan,country:'DE'};
   const user={id:crypto.randomUUID(),email:plan+'@example.com',password_hash:'test',email_verified_at:new Date()};
   await store.createAccount(company,user,null,{plan,seats,id:crypto.randomUUID()});
   const row=(await store.adminCompanies(plan)).companies[0];
   assert.equal((row.finance||row.order).mode,'manual');
   assert.equal((row.finance||row.order).plan,plan);
   assert.equal((row.finance||row.order).status,'active');
   assert.equal((await store.activeOrder(company.id))?.plan,seats?undefined:plan);
 }
});
