import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import PDFDocument from 'pdfkit';
import {financeEvent,financeCheckout,checkoutBody} from '../server/finance-stripe.js';
import {datev} from '../server/finance-datev.js';
import {seal,reverse} from '../server/finance-final.js';
import {financeQuote} from '../shared/finance-plans.js';
import {createApp} from '../server/app.js';
import {MemoryStore} from '../server/store.js';
import {MemoryControlStore} from '../server/control-store.js';
import {avvDraft,fill,providerFields,recordAcceptance} from '../server/consent.js';
import {validateFinanceAttachment} from '../server/finance-files.js';
import {readFinanceReceipt} from '../server/finance-document-reader.js';

const invoice={id:'a',kind:'invoice',status:'issued',issuedAt:new Date().toISOString(),number:'RE-2026-00001',issueDate:'2026-02-01',taxTreatment:'domestic',netCents:10000,taxCents:1900,grossCents:11900,taxes:[{rate:'19',netCents:10000,taxCents:1900}],lines:[{quantity:'1',netCents:10000}]};
seal(invoice);
test('DATEV debit and reversal in the same period, explicit mapping, cent totals',()=>{
 const s={country:'DE',documents:[invoice,reverse(invoice,'ST-2026-00001','2026-02-28','storno')]};
 const options={period:'2026-02',advisor:'1234',client:'100',accounts:{domestic_19:{debtor:'10000',revenue:'8400',bu:'3'}}};
 const lines=datev(s,options).toString('latin1').trim().split('\r\n');
 assert.deepEqual(lines.map(l=>l.split(';').length),[31,125,125,125]);
 assert.match(lines[2],/^119,00;"S"/);assert.match(lines[3],/^119,00;"H"/);
 assert.match(datev(s,{...options,summary:true}).toString(),/-100,00;-19,00;-119,00/);
 assert.throws(()=>datev(s,{...options,accounts:{}}));
});
test('Postgres immutable originals and consent, independently verified Finance subscription',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec('CREATE TABLE companies(id uuid PRIMARY KEY)');
 for(const f of ['009_company_documents','013_finance'])await db.exec(await readFile('db/'+f+'.sql','utf8'));
 const id=randomUUID();await db.query('INSERT INTO companies VALUES($1)',[id]);
 await db.query("INSERT INTO company_documents(company_id,kind,document) VALUES($1,'finance_v1',$2)",[id,JSON.stringify({documents:[invoice]})]);
 assert.equal((await db.query('SELECT status FROM finalized_invoices')).rows[0].status,'FINALIZED');
 await assert.rejects(db.exec('DELETE FROM finalized_invoices'));
 await db.exec("UPDATE company_documents SET document=jsonb_set(document,'{documents,0,payments}','[]')");
 await assert.rejects(db.exec("UPDATE company_documents SET document=jsonb_set(document,'{documents,0,grossCents}','1')"));
 await assert.rejects(db.exec('DELETE FROM company_documents'));
 await recordAcceptance(db,{company_id:id,user_id:randomUUID(),company_name:'A',accepted_version:'v1',timestamp_utc:new Date(),ip_address:'127.0.0.1',purpose:'register',snapshot:{}});
 await assert.rejects(db.exec('DELETE FROM legal_acceptances'));
 await db.exec('ALTER TABLE finance_subscriptions ADD COLUMN IF NOT EXISTS invoice_due bigint');
 const pool={connect:async()=>({query:db.query.bind(db),release(){}})};
 const billing={secretKey:'sk_live_fixture',origin:'https://example.test',mode:'stripe',webhookSecret:'fixture'};
 for(const [p,price] of [['finance_start',799],['finance_business',1999],['finance_pro',2999]]){
  for(const period of ['monthly','annual'])assert.equal(+checkoutBody(financeQuote(p,1,period),id,billing.origin).get('line_items[0][price_data][unit_amount]'),price*(period==='monthly'?1:12));
 }
 const req={session:{company:{id,country:'DE'}},body:{plan:'finance_start',paidSeats:1,interval:'monthly'}};
 const res={status(n){assert.equal(n,201);return this},json(x){assert.ok(x.url)}};
 await financeCheckout(req,res,pool,billing,async()=>Response.json({id:'cs_test',livemode:true,url:'https://checkout.stripe.com/test'}));
 const data={id:'sub_x',metadata:{module:'finance'},livemode:true,status:'active',latest_invoice:{status:'paid',total:799,amount_paid:799},items:{data:[{quantity:1,price:{currency:'eur',unit_amount:799,recurring:{interval:'month',interval_count:1}}}]}};
 const event={type:'checkout.session.completed',livemode:true,data:{object:{mode:'subscription',subscription:data.id,id:'cs_test',client_reference_id:id,metadata:data.metadata}}};
 const status=async()=>(await db.query('SELECT status FROM finance_subscriptions')).rows[0].status;
 assert.equal(await status(),'pending');
 await financeEvent(event,pool,billing,async()=>Response.json(data));assert.equal(await status(),'active');
 data.items.data[0].price.unit_amount=1;
 await financeEvent(event,pool,billing,async()=>Response.json(data));assert.equal(await status(),'inactive');
});
test('registration requires published terms, current version and affirmative consent',async t=>{
 const store=new MemoryStore(),control=new MemoryControlStore(),origin='https://equitensa.de';
 const app=createApp({store,control,origins:[origin],secret:'x'.repeat(64)}).listen(0,'127.0.0.1');
 t.after(()=>app.close());await once(app,'listening');
 const base='http://127.0.0.1:'+app.address().port+'/api';
 const payload={email:'a@example.org',companyName:'Firma',country:'DE',password:'good-test-pw-2026',street:'Street',city:'City',postal:'123',signer:'Anna'};
 const send=()=>fetch(base+'/auth/register',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(payload)});
 assert.equal((await send()).status,409);
 control.state.legalPages={'DE/agb':{published:{text:'Terms'}},'DE/datenschutz':{published:{text:'Privacy'}},'DE/avv':{published:{text:fill(avvDraft,providerFields({name:'Provider',street:'Example',city:'Berlin'}))}}};
 const version=async()=>(await(await fetch(base+'/contracts/DE')).json()).version;
 payload.legalVersion=await version();assert.equal((await send()).status,409);
 payload.legalAccepted=true;control.state.legalPages['DE/agb'].published.text='Changed';
 assert.equal((await send()).status,409);assert.equal(store.users.size,0);
 payload.legalVersion=await version();assert.equal((await send()).status,201);
 const r=store.consents[0];assert.equal(r.company_name,'Firma');assert.ok(r.ip_address);
 assert.match(r.snapshot.text,/Anna/);assert.doesNotMatch(r.snapshot.text,/\[[A-Z_]+\]/);
});
test('10 MB attachment boundary and 20 vs 21 real PDF pages',async()=>{
 const data=Buffer.alloc(10000000);data.write('%PDF-1.7');data.write('%%EOF',9999995);
 assert.equal(validateFinanceAttachment({filename:'a.pdf',data:data.toString('base64')}).size,data.length);
 assert.throws(()=>validateFinanceAttachment({filename:'a.pdf',data:Buffer.concat([data,Buffer.of(0)]).toString('base64')}));
 async function scan(n){
  const pdf=new PDFDocument({autoFirstPage:false}),chunks=[];pdf.on('data',x=>chunks.push(x));
  for(let i=1;i<=n;i++)pdf.addPage().text('Equitensa Testdokument mit ausreichend viel Text zum Lesen. Seite '+i);
  pdf.end();await once(pdf,'end');return readFinanceReceipt({mime:'application/pdf',bytes:Buffer.concat(chunks)},'DE');
 }
 assert.match((await scan(20)).text,/Seite 20/);await assert.rejects(scan(21),/PAGE_LIMIT/);
});