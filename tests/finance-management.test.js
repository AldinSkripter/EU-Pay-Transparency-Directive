import express from 'express';
import {MemoryControlStore} from '../server/control-store.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {manage} from '../server/finance-management.js';
import {financeEvent} from '../server/finance-stripe.js';
import {createLedger} from '../server/subscription-ledger.js';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';

function setup(){
 const start=Math.floor(Date.now()/1000)-10,period=start+2592000;
 const row={company_id:'id',subscription_id:'sub_1',plan:'finance_business',interval:'monthly',seats:2,status:'active'};
 const line={quantity:1,current_period_end:period,price:{id:'price_1',unit_amount:1999,currency:'eur',recurring:{interval:'month',interval_count:1}}};
 const sub={id:'sub_1',start_date:start,status:'active',metadata:{module:'finance'},livemode:true,items:{data:[line]},latest_invoice:{status:'paid',total:1999,amount_paid:1999},collection_method:'send_invoice'};
 const calls=[];
 async function api(path,data){
  if(!data)return sub;
  calls.push({path,data});
  if(path==='prices')return {id:'price_2',unit_amount:data.unit_amount};
  if(path==='subscriptions/sub_1'){sub.cancel_at=data.cancel_at;return sub}
  if(path==='subscription_schedules'){sub.schedule='sub_sched_1';return {id:sub.schedule,subscription:sub.id,current_phase:{start_date:start}}}
  if(path.endsWith('/release')){delete sub.schedule;return {}}
  return {id:sub.schedule,phases:[{}, {start_date:data['phases[1][start_date]'],items:[{price:'price_2'}]}]};
 }
 return {period,row,line,sub,calls,run:(body,used=1)=>manage(row,body,api,used,'user')};
}
test('Finance changes are priced server-side, delayed and reversible, invoice terms retained',async()=>{
 const {period,row,run,calls}=setup();
 const {version,end}=await run();
 const body={version,action:'change',confirm:true,plan:'finance_pro',seats:4,amount:3698,at:period};
 assert.ok(end>period);
 for(const fields of [{amount:1},{at:end},{version:'stale'},{confirm:false},{seats:5},{plan:'finance_start',seats:1,amount:799}])await assert.rejects(run({...body,...fields}));
 await assert.rejects(run({...body,plan:'finance_start',seats:1,amount:799,at:end},2));
 assert.equal(calls.length,0);
 row.management=await run(body);
 assert.equal(calls[2].data['phases[1][invoice_settings][days_until_due]'],14);
 assert.equal(row.management.pending.paidSeats,4);
 assert.equal(row.plan,'finance_business');
 await assert.rejects(run(body));
 row.management=await run({version:(await run()).version,confirm:true,action:'undo'});
 assert.equal(row.management.pending,undefined);
 assert.ok(calls.at(-1).path.endsWith('/release'));
});
test('Finance cancellation observes minimum term and permits resuming',async()=>{
 const {run,period}=setup(),{version,end}=await run();
 await assert.rejects(run({version,action:'cancel',confirm:true,at:period}));
 await run({version,action:'cancel',confirm:true,at:end});
 const v=await run();assert.equal(v.cancel,end);
 await run({version:v.version,action:'resume',confirm:true});
 assert.equal((await run()).cancel,null);
});
test('Webhook activates scheduled seats only for matching live price and paid amount',async()=>{
 const {run,period,row,line,sub}=setup(),{version}=await run();
 row.management=await run({version,confirm:true,action:'change',plan:'finance_business',seats:3,amount:2698,at:period});
 row.management.pending.at=1;
 const queries=[];
 const pool={connect:async()=>({release(){},query:async(sql,args)=>{if(sql.startsWith('UPDATE'))queries.push(args);return {rows:[row]}}})};
 const fire=()=>financeEvent({type:'customer.subscription.updated',livemode:true,data:{object:sub}},pool,{},async()=>Response.json(sub));
 await fire();assert.equal(queries.length,1);
 line.price.id='price_2';line.price.unit_amount=2698;
 sub.latest_invoice.total=sub.latest_invoice.amount_paid=2698;
 await fire();assert.equal(queries[1][2],3);assert.equal(queries[2][1],'active');
});
test('Failed card alerts deduplicate, uncertain SMTP handoff stops retries',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 const company=crypto.randomUUID();
 await db.exec("CREATE TABLE companies(id uuid PRIMARY KEY);INSERT INTO companies VALUES('"+company+"');CREATE TABLE finance_subscriptions(company_id uuid,subscription_id text,plan text,seats int,interval text);INSERT INTO finance_subscriptions VALUES('"+company+"','sub_1','finance_business',2,'monthly');");
 await db.exec(await readFile('db/015_subscription_documents.sql','utf8'));
 let count=0;
 const v={id:'in_1',subscription:'sub_1',livemode:true,attempt_count:1,amount_remaining:1999,total:1999,currency:'eur',status:'open',customer_email:'test@example.com'};
 const ledger=createLedger({control:new MemoryControlStore(),store:{pool:db,invoiceOrder:async()=>null},accountKey:Buffer.alloc(32,3),billing:async()=>({mode:'stripe',secretKey:'sk_live_mock'}),stripeFetch:async()=>Response.json(v),mail:{mode:async()=>'smtp',sendBilling:async()=>{if(++count>1)throw Error('timeout')}}});
 const fire=async()=>{await ledger.enqueue({type:'invoice.payment_failed',livemode:true,data:{object:v}});await ledger.work();await new Promise(r=>setImmediate(r))};
 await fire();await fire();assert.equal(count,1);
 v.id='in_2';await fire();await fire();assert.equal(count,2);
 assert.equal((await ledger.list()).find(r=>r.id===v.id).error,'CHECK_SMTP');
 const app=express();app.use(express.json());
 ledger.admin(app,(req,res,next)=>{req.owner={role:'owner',email:'user@example.com'};next()});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 const attempt=(await ledger.list()).find(r=>r.id===v.id).attempt;
 const retry=checked=>fetch('http://127.0.0.1:'+server.address().port+'/invoicing/in_2/retry',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({checked,attempt,sending:'failed'})});
 assert.equal((await retry(false)).status,400);
 assert.equal((await retry(true)).status,200);
 for(let n=0;n<50&&count<3;n++)await new Promise(r=>setTimeout(r,20));
 assert.equal(count,3);
 assert.equal((await retry(true)).status,409);
 await fire();assert.equal(count,3);
});
