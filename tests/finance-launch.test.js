import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {once} from 'node:events';
import {financeMailer,canRemind} from '../server/finance-mail.js';
import {bookedRows} from '../server/finance-feed.js';
import {mergeTransactions} from '../server/finance-bank.js';
import {financeWorker} from '../server/finance-worker.js';
import {financeInitial} from '../server/finance.js';
import {MemoryStore} from '../server/store.js';
import {createApp} from './contract-fixture.js';
import {tenantSession} from './tenant-session.js';

test('bank feed handles 2501 rows, repeats, conflicts and rejects non-EUR',()=>{
 const id=randomUUID(),state={},data={transactions:{booked:Array.from({length:2501},(_,i)=>({transactionId:'ID'+i,bookingDate:'2025-01-01',transactionAmount:{currency:'EUR',amount:'7.99'}}))}};
 const rows=bookedRows(id,data);
 assert.equal(mergeTransactions(state,rows).imported,2501);
 assert.equal(mergeTransactions(state,rows).skipped,2501);
 assert.throws(()=>mergeTransactions(state,[{...rows[0],amountCents:1000}]),/CONFLICT/);
 data.transactions.booked[0].transactionAmount.currency='USD';
 assert.throws(()=>bookedRows(id,data));
});

test('direct original and reminder send once to frozen recipient with actual outstanding balance',async()=>{
 const state={revision:0,documents:[{id:'doc',status:'issued',kind:'invoice',number:'RE-1',originals:[{filename:'original.pdf',mime:'application/pdf'}],customer:{email:'client@example.com'},issuer:{name:'Example'},grossCents:8999,payments:[{amountCents:1000}],dueDate:'2026-01-01'}]};
 const calls=[],req={session:{company:{id:'A'}}};
 const mail=financeMailer({store:{mutateFinance:(c,s,fn)=>fn(state)},mutate:(r,fn)=>fn(state),today:()=>'2026-01-02',load:()=>state,vault:{get:()=>Buffer.from('original')},emailPlatform:{mode:()=>'smtp',sendBilling:(m,meta)=>{calls.push({m,meta});return {status:'accepted'}}}});
 assert.equal((await mail(req,'doc','original')).result.reference,'accepted');
 await assert.rejects(mail(req,'doc','original'),/ALREADY_SENT/);
 assert.equal(calls[0].meta.to,'client@example.com');
 assert.equal(calls[0].m.attachments[0].content.toString(),'original');
 assert.equal(canRemind(state.documents[0],'2026-01-01'),false);
 await mail(req,'doc','reminder');
 assert.match(calls[1].m.text,/79,99/);
 state.documents[0].payments.push({amountCents:7999});
 await assert.rejects(mail(req,'doc','reminder'),/NOT_ALLOWED/);
 assert.equal(calls.length,2);
 const original=state.documents[0].deliveries[0];
 req.body={retryId:original.id,checked:true};
 await assert.rejects(mail(req,'doc','original'),/ALREADY_SENT/);
 original.reference='unknown';req.body.checked=false;
 await assert.rejects(mail(req,'doc','original'),/ALREADY_SENT/);
 req.body.checked=true;
 assert.equal((await mail(req,'doc','original')).result.retryOf,original.id);
 await assert.rejects(mail(req,'doc','original'),/ALREADY_SENT/);
 assert.equal(calls.length,3);
});

test('background issuance requires Pro, active access, matching approval and scheduled date',async()=>{
 const customer={id:'a'},profile={name:'A'},row={company_id:'a',status:'active',plan:'finance_business',seats:3,interval:'annual'},calls=[];
 const r={automatic:true,approvedBy:'owner',nextDate:'2026-01-01',template:{contactId:'a'},approval:createHash('sha256').update(JSON.stringify([profile,customer])).digest('hex')};
 const tick=financeWorker({store:{pool:{query:()=>({rows:[row]})},company:()=>({country:'DE'})},control:{read:()=>({suspended:{}})},emailPlatform:{mode:()=>'smtp'},today:()=>r.nextDate,load:()=>({profile,contacts:[customer],recurring:[r]}),generate:()=>({result:{generated:['doc']},state:{revision:1}}),issue:req=>{calls.push(req.body.format);return {state:{revision:2}}},mail:(req,id)=>calls.push(id)});
 await tick();row.plan='finance_pro';await tick();customer.email='changed';await tick();assert.deepEqual(calls,['zugferd','doc']);
});

test('Finance without Pay, quota boundaries and tenant team permissions including revocation',async t=>{
 const store=new MemoryStore(),origins=[],owner=await tenantSession(store,'DE'),member=await tenantSession(store,'DE');
 const id=owner.company.id;
 const state=financeInitial(owner.company);
 state.contacts=Array.from({length:500},(_,i)=>({id:String(i)}));
 state.documents=Array.from({length:500},(_,i)=>({id:String(i),status:'draft'}));
 await store.saveCompanyDocument(id,'finance_v1',state);
 let seats=2;
 store.pool={query:async(sql,[key])=>({rows:key===id?[{status:'active',plan:'finance_business',seats,interval:'annual'}]:[]})};
 const before=process.env.FINANCE_RELEASE;
 process.env.FINANCE_RELEASE='enabled';
 const app=createApp({store,secure:true,origins,secret:'s'.repeat(64)});
 if(before===undefined)delete process.env.FINANCE_RELEASE;else process.env.FINANCE_RELEASE=before;
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;origins.push(origin);
 const call=(user,path,body,scope=false)=>fetch(origin+'/api/finance'+path+(scope?'?workspace='+id:''),{headers:{Origin:origin,Cookie:user.cookie,'Content-Type':'application/json'},method:body?'POST':'GET',body:JSON.stringify(body)});
 assert.equal((await (await call(member,'')).json()).needsSubscription,true);
 const c=await call(owner,'/contacts',{revision:0,name:'Buyer',address:'Street 1',city:'Berlin',country:'DE',postalCode:'10115',business:true});
 assert.equal(c.status,201);
 const d=await call(owner,'/documents',{revision:1,kind:'invoice',contactId:(await c.json()).result.id,issueDate:'2026-01-01',serviceDate:'2026-01-01',dueDate:'2026-01-10',lines:[{description:'Service',quantity:'1',unitPrice:'100',rate:'19',unit:'h'}]});
 assert.equal(d.status,201);
 assert.equal((await d.json()).state.documents.length,501);
 const access=async role=>store.saveCompanyDocument(id,'finance_members',{members:role?[{id:member.user.id,email:member.user.email,role}]:[]});
 assert.equal((await call(member,'',undefined,true)).status,403);
 await access('accountant');
 assert.equal((await call(member,'',undefined,true)).status,200);
 assert.equal((await call(member,'/contacts',{},true)).status,403);
 await access('editor');
 assert.equal((await call(member,'/settings',{},true)).status,403);
 assert.equal((await call(member,'/team',{},true)).status,403);
 assert.equal((await call(member,'/documents/x/issue',{},true)).status,403);
 assert.equal((await call(member,'/contacts',{revision:2,name:'Buyer 2',country:'DE',business:true},true)).status,201);
 await access(null);
 assert.equal((await call(member,'',undefined,true)).status,403);
});

test('real ZUGFeRD recurring generation, vault and simulated SMTP handoff',{skip:process.env.RUN_INVOICE_VALIDATORS!=='1',timeout:150000},async t=>{
 const store=new MemoryStore(),origins=[],{company,cookie}=await tenantSession(store,'DE');
 const id=company.id,accountKey=(await import('node:crypto')).randomBytes(32);
 const mailer={deliveryMode:'smtp',sent:[],async send(m){this.sent.push(m)}};
 const vault=new (await import('../server/finance-files.js')).FinanceFileVault({key:accountKey});
 store.pool={async query(){return {rows:[{company_id:id,plan:'finance_pro',status:'active',seats:3,interval:'annual'}]}}};
 const before=process.env.FINANCE_RELEASE;
 process.env.FINANCE_RELEASE='enabled';
 const app=createApp({store,secure:true,origins,secret:'s'.repeat(64),mailer,accountKey});
 if(before===undefined)delete process.env.FINANCE_RELEASE;else process.env.FINANCE_RELEASE=before;
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{server.close();const s=await store.companyDocument(id,'finance_v1');for(const d of s?.documents||[])for(const f of d.originals||[])await vault.discard(id,f.id)});
 const origin='http://127.0.0.1:'+server.address().port;origins.push(origin);
 let revision=0;
 const save=async(path,body)=>{
  const response=await fetch(origin+'/api/finance/'+path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({...body,revision})});
  const data=await response.json();assert.ok(response.ok,JSON.stringify(data).slice(0,200));revision=data.state.revision;return data.result;
 };
 const today=new Date().toISOString().slice(0,10);
 const info={country:'DE',name:'Example GmbH',address:'Hauptstr. 1',postalCode:'10115',city:'Berlin',email:'billing@example.com',vatId:'DE123456789'};
 await save('settings',{...info,confirmCountry:true,iban:'DE89370400440532013000',accent:'#315eac'});
 const customer=await save('contacts',{...info,name:'Buyer GmbH',email:'buyer@example.com',vatId:'DE987654321',business:true});
 const doc=await save('documents',{kind:'invoice',contactId:customer.id,reference:'K-123',issueDate:today,dueDate:today,serviceDate:today,lines:[{description:'Service',quantity:'1',unitPrice:'100',rate:'19',unit:'h'}]});
 await save('documents/'+doc.id+'/issue',{confirm:true,taxScopeConfirmed:true,format:'zugferd'});
 await save('recurring',{documentId:doc.id,automatic:true,confirm:true,startDate:today,interval:1,paymentDays:14});
 await app.locals.financeWorker();await app.locals.financeWorker();
 const s=await store.companyDocument(id,'finance_v1');
 assert.equal(s.documents.length,2);
 assert.equal(s.documents[1].status,'issued');
 assert.equal(mailer.sent.length,1);
 assert.equal(mailer.sent[0].to,'buyer@example.com');
 assert.equal(mailer.sent[0].attachments[0].content.toString('ascii',0,4),'%PDF');
});

test('standalone Stripe checkout prices extra seats on the server for monthly and annual intervals',async()=>{
 const {financeCheckout}=await import('../server/finance-stripe.js');
 for(const [plan,seats,amount] of [['finance_start',1,799],['finance_business',3,2698],['finance_pro',4,3698]]){
  for(const interval of ['monthly','annual']){
   const company={id:randomUUID(),country:'DE'};
   let inserted,charged,code;
   const pool={connect:async()=>({query:async(sql,params)=>{if(sql.includes('INSERT INTO finance_subscriptions'))inserted=params;return {rows:[]}},release(){}})};
   const req={session:{company},body:{plan,interval,paidSeats:seats,chargeCents:1}};
   const res={status(n){code=n;return this},json(x){return x}};
   await financeCheckout(req,res,pool,{mode:'stripe',origin:'https://example.test',secretKey:'sk_live_fixture',webhookSecret:'fixture'},async(url,request)=>{
    charged=Number(request.body.get('line_items[0][price_data][unit_amount]'));
    return Response.json({id:'cs_test',livemode:true,url:'https://checkout.stripe.com/test'});
   });
   assert.equal(code,201);
   assert.equal(charged,amount*(interval==='annual'?12:1));
   assert.deepEqual(inserted.slice(2),[plan,seats,interval]);
  }
 }
});
