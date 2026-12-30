import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import express from 'express';
import {MemoryStore} from '../server/store.js';
import {accountingRoutes} from '../server/accounting.js';
import {provider} from '../server/accounting-providers.js';

const file={format:'xrechnung',mime:'application/xml',filename:'invoice.xml'};
const d={id:'a',kind:'invoice',status:'issued',demo:false,finalization:{status:'FINALIZED'},number:'RE-1',originals:[file],customer:{name:'Customer',country:'DE'},taxTreatment:'domestic',issueDate:'2026-01-01',serviceDate:'2026-01-01',dueDate:'2026-01-15',grossCents:11900,taxCents:1900,taxes:[{rate:'19',taxCents:1900,netCents:10000}]};
const bytes=Buffer.from('fixture');
async function fixture(t,demo=false){
 const store=new MemoryStore(),app=express(),calls=[],mail=[];
 const state={documents:[d,{...d,id:'draft',status:'draft'}],contacts:[]};
 app.use(express.json(),(req,res,next)=>{
   const id=req.get('company')||'a';
   req.session={company:{id,country:'DE'},user:{company_id:id,id:'1'}};
   req.financeSubscription={plan:req.get('plan')||'finance_business'};
   next();
 });
 const send=async(url,o)=>{
   calls.push({url,...o});
   if(url.includes('contacts?'))return Response.json({content:[{id:'100',company:{name:'Test'},addresses:{billing:[{countryCode:'DE'}]}}],last:true});
   if(url.includes('vouchers?'))return Response.json({content:[]});
   if(url.endsWith('/files'))throw Error('timeout');
   if(url.endsWith('/vouchers'))return Response.json({id:'remote1'});
   throw Error('unexpected');
 };
 accountingRoutes(app,{demo,store,send,accountKey:Buffer.alloc(32,5),vault:{get:async()=>bytes},load:async()=>state,
   contactFields:v=>v,mutate:async(req,f)=>({result:f(state)}),
   emailPlatform:{mode:async()=>'smtp',sendBilling:async(m,meta)=>{mail.push({m,meta});return {id:'abc',status:'accepted'}}}});
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const api=(path,body,headers)=>fetch('http://127.0.0.1:'+server.address().port+'/api/finance/accounting'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...headers},body:body?JSON.stringify(body):undefined});
 return {api,calls,mail,store};
}
test('demo and invoice-only accounts cannot connect or retrieve credentials',async t=>{
 for(const demo of [true,false]){
   const {api,calls}=await fixture(t,demo);
   const headers={plan:demo?'finance_pro':'finance_start'};
   assert.equal((await api('',null,headers)).status,403);
   assert.equal((await api('/lexware/connect',{key:'test'},headers)).status,403);
   assert.equal(calls.length,0);
 }
});
test('credentials isolated by tenant, preview and dedup, uncertain transfer locks retries',async t=>{
 const {api,calls,store}=await fixture(t);
 const key='example-private-token';
 assert.equal((await api('/lexware/connect',{key})).status,200);
 assert.equal(calls[0].headers.Authorization,'Bearer '+key);
 assert.ok(!JSON.stringify(await store.companyDocument('a','finance_accounting')).includes(key));
 assert.deepEqual((await (await api('',null,{company:'b'})).json()).connected,[]);
 assert.equal((await api('/lexware/test',{},{company:'b'})).status,422);
 const {items}=await (await api('/lexware/contacts',{page:0})).json();
 assert.equal(items[0].country,'DE');
 for(const added of [1,0])assert.equal((await (await api('/lexware/import',{items})).json()).result.added,added);
 const transfer=document=>api('/lexware/send',{document,confirm:true});
 assert.equal((await transfer('draft')).status,422);
 await Promise.all([transfer('a'),transfer('a')]);
 assert.equal(calls.filter(v=>v.url.endsWith('/vouchers')).length,1);
 const result=await (await api('')).json();
 assert.equal(result.history['lexware:a'].remote,'remote1');
 assert.equal(result.history['lexware:a'].status,'review');
 assert.equal((await api('/lexware/delete',{})).status,200);
 assert.equal((await api('/lexware/test',{})).status,422);
});
test('Candis rejects arbitrary recipients and sends the original once to the configured mailbox',async t=>{
 const {api,mail}=await fixture(t);
 assert.equal((await api('/candis/connect',{inbox:'test@notcandis.io'})).status,422);
 assert.equal((await api('/candis/connect',{inbox:'test@candis.io'})).status,200);
 const send=()=>api('/candis/send',{confirm:true,document:'a'});
 assert.equal((await send()).status,200);assert.equal((await send()).status,409);
 assert.equal(mail.length,1);assert.equal(mail[0].meta.to,'test@candis.io');
 assert.deepEqual(mail[0].m.attachments[0].content,bytes);
});
test('Butler uses all three credentials and outbound file, sevdesk saves revenue draft',async()=>{
 const butler=provider('butler',{client:'user',secret:'password',key:'key'},async(url,o)=>{
   assert.equal(o.headers.Authorization,'Basic '+Buffer.from('user:password').toString('base64'));
   const payload=JSON.parse(o.body);assert.equal(payload.api_key,'key');
   if(url.endsWith('get/debtors'))return Response.json({success:true,data:[{name:'Name',postingaccount_number:'123'}]});
   assert.equal(payload.file,bytes.toString('base64'));assert.equal(payload.type,'invoice outbound');
   return Response.json({success:true,id_by_customer:'99'});
 });
 assert.equal((await butler.contacts(0)).items[0].source,'123');
 assert.equal(await butler.transfer(d,file,bytes),'99');
 const sev=provider('sevdesk',{key:'private'},async(url,o)=>{
   assert.equal(o.headers.Authorization,'private');
   if(url.endsWith('forRevenue'))return Response.json({objects:[7,19].map(rate=>({accountDatevId:rate,accountName:'Test',accountNumber:'4000',allowedTaxRules:[{id:1,taxRates:[rate===7?'SEVEN':'NINETEEN']}]}))});
   if(url.endsWith('uploadTempFile'))return Response.json({objects:{filename:'file'}});
   const data=JSON.parse(o.body);
   assert.equal(data.voucher.status,50);assert.equal(data.voucher.creditDebit,'D');
   assert.equal(data.voucherPosSave[0].accountDatev.id,10);
   return Response.json({objects:{voucher:{id:99}}});
 });
 assert.deepEqual(await sev.accounts(d),[{id:'19',label:'4000 · Test'}]);
 assert.equal(await sev.transfer(d,file,bytes,'10'),'99');
});
