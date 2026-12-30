import {verifyPayment} from './payment-config.js';

export const requiredEvents=[
 'checkout.session.completed','checkout.session.expired','checkout.session.async_payment_succeeded',
 'checkout.session.async_payment_failed','invoice.finalized','invoice.payment_failed','invoice.paid',
 'invoice.voided','invoice.marked_uncollectible','customer.subscription.updated','customer.subscription.deleted'
];

async function endpointCheck(settings,send){
 const signal=AbortSignal.timeout(15000);
 let cursor='';
 for(let page=0;page<10;page++){
  const result=await send('https://api.stripe.com/v1/webhook_endpoints?limit=100'+cursor,{
   headers:{Authorization:'Bearer '+settings.secretKey},signal
  });
  if(!result.ok)throw Error('WEBHOOK_CHECK_FAILED');
  const {data,has_more}=await result.json();
  const matches=data.filter(e=>e.url==='https://equitensa.de/api/billing/webhook'&&e.status==='enabled'&&e.livemode===true);
  if(matches.length){
   const missing=matches.map(e=>requiredEvents.filter(k=>!e.enabled_events.includes('*')&&!e.enabled_events.includes(k)));
   return missing.sort((a,b)=>a.length-b.length)[0];
  }
  if(!has_more)return requiredEvents;
  if(!data.at(-1)?.id)break;
  cursor='&starting_after='+encodeURIComponent(data.at(-1).id);
 }
 throw Error('WEBHOOK_CHECK_FAILED');
}

export async function salesCheck({state,settings,send=fetch,documents,smtp,finance,invoices,backup}){
 const checks={};
 for(const path of ['impressum','datenschutz','agb','avv']){
  checks[path]=!!state.legalPages?.['DE/'+path]?.published?.text?.trim();
 }
 Object.assign(checks,{smtp,documents,finance,invoices,backup:backup?.ok===true&&Date.parse(backup.at)<=Date.now()&&Date.parse(backup.at)>Date.now()-93600000,
  stripe: false,webhook:false,signature:!!state.lastWebhook?.live&&!!settings.webhookSecret});
 const report={checks,missing:[],at:new Date().toISOString()};
 if(settings.mode!=='stripe_live'||!settings.secretKey?.startsWith('sk_live_'))return report;
 try{
  await verifyPayment(settings,send);
  checks.stripe=true;
 }catch{report.priceError=true}
 try{
  report.missing=await endpointCheck(settings,send);
  checks.webhook=!!settings.webhookSecret&&!report.missing.length;
 }catch{report.endpointError=true}
 return report;
}
