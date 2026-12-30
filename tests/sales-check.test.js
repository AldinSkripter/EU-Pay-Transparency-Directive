import test from 'node:test';
import assert from 'node:assert/strict';
import {plans} from '../shared/plans.js';
import {salesCheck,requiredEvents} from '../server/sales-check.js';

test('launch checks require publication and never access Stripe in disabled mode',async()=>{
 const state={legalPages:{'DE/agb':{draft:'pending'}}};
 const report=await salesCheck({state,settings:{mode:'disabled'},send:()=>assert.fail()});
 assert.equal(report.checks.agb,false);
 assert.equal(report.checks.stripe,false);
});
test('launch checks reject wrong prices, stale backups and missing webhook subscriptions without leaking keys',async()=>{
 const settings={mode:'stripe_live',secretKey:'sk_live_mock',webhookSecret:'whsec_mock',prices:Object.fromEntries(plans.map(p=>[p.id+'_annual',p.id]))};
 let incomplete=true;
 const send=async(url,options)=>{
  assert.equal(options.method,undefined);
  if(url.endsWith('/account'))return Response.json({id:'acct',charges_enabled:true});
  if(url.includes('webhook_endpoints')){
   if(!url.includes('starting_after'))return Response.json({has_more:true,data:[{id:'we_x',status:'disabled'}]});
   return Response.json({data:[{status:'enabled',livemode:true,url:'https://equitensa.de/api/billing/webhook',enabled_events:requiredEvents.filter(k=>!incomplete||k!=='invoice.payment_failed')}]});
  }
  const p=plans.find(p=>url.endsWith('/'+p.id));
  return Response.json({id:p.id,active:true,currency:'eur',unit_amount:p.annual*100+(incomplete?1:0),type:'recurring',recurring:{interval:'year',interval_count:1,usage_type:'licensed'},billing_scheme:'per_unit',livemode:true});
 };
 const run=()=>salesCheck({settings,send,state:{},backup:{ok:true,at:'2000-01-01'}});
 const bad=await run();
 assert.deepEqual(bad.missing,['invoice.payment_failed']);
 assert.equal(bad.checks.backup,false);
 assert.equal(bad.checks.stripe,false);
 incomplete=false;
 const good=await run();
 assert.equal(good.checks.stripe,true);
 assert.equal(good.checks.webhook,true);
 assert.equal(good.checks.signature,false);
 assert.doesNotMatch(JSON.stringify(good),/sk_live_|whsec_/);
});
