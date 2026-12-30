import {randomUUID} from 'node:crypto';
import {rateLimit} from 'express-rate-limit';
import {parseFinanceBankCsv,mergeTransactions} from './finance-bank.js';

const fail=()=>{throw Object.assign(Error('FINANCE_BANK_FEED_FAILED'),{status:422})};
const uuid=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/i.test(id);
export function bookedRows(id,data){
 if(!uuid(id)||!Array.isArray(data?.transactions?.booked)||data.next||data.transactions.next)fail();
 const cells=data.transactions.booked.map(t=>{
   const ref=t.transactionId||t.internalTransactionId;
   if(!ref||!t.bookingDate||t.transactionAmount?.currency!=='EUR'||!t.transactionAmount.amount)fail();
   return [ref,t.bookingDate,t.transactionAmount.amount,[t.debtorName,t.creditorName,t.remittanceInformationUnstructured||t.remittanceInformationUnstructuredArray?.join(' ')].filter(Boolean).join(' ')].map(v=>'"'+String(v).replaceAll('"','""')+'"').join(';');
 });
 if(!cells.length)return [];
 return parseFinanceBankCsv({account:'GC-'+id,csv:'id;date;amount;memo\n'+cells.join('\n'),mapping:{externalId:'id',bookedOn:'date',amount:'amount',description:'memo'}});
}
export function bankFeed(app,{released,wrap,load,mutate,send=fetch}){
 const {GC_SECRET_ID:secret_id,GC_SECRET_KEY:secret_key}=process.env;
 if(!released||!secret_id||!secret_key)return false;
 let access,expires=0;
 async function call(path,body,auth=true){
  if(auth&&Date.now()>=expires){
   const {refresh}=await call('token/new/',{secret_id,secret_key},false);
   const token=await call('token/refresh/',{refresh},false);
   if(!token.access||!token.access_expires)fail();
   access=token.access;expires=Date.now()+(token.access_expires-60)*1000;
  }
  try{
   const r=await send('https://bankaccountdata.gocardless.com/api/v2/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+access}:{})},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(20000)});
   if(!r.ok)fail();
   return await r.json();
  }catch{fail()}
 }
 app.post('/api/finance/bank/feed/:action',rateLimit({windowMs:60000,limit:10}),wrap(async(req,res)=>{
  const {action}=req.params;
  if(action==='banks'||action==='connect'){
    const banks=await call('institutions/?country=de');
    if(action==='banks')return res.json(banks.map(({id,name})=>({id,name})));
    const institution_id=req.body.bank;
    if(!banks.some(b=>b.id===institution_id))fail();
    const reference=randomUUID();
    const result=await call('requisitions/',{institution_id,reference,user_language:'DE',redirect:'https://equitensa.de/finance?page=bank'});
    if(!uuid(result.id)||!/^https:\/\/ob\.gocardless\.com\//.test(result.link))fail();
    await mutate(req,s=>{s.feed={id:result.id,reference,institution_id}});
    return res.json({url:result.link});
  }
  if(action==='disconnect')return res.json(await mutate(req,s=>{delete s.feed;return {disconnected:true}}));
  const {feed}=await load(req);
  if(action!=='sync'||!uuid(feed?.id))fail();
  const r=await call('requisitions/'+feed.id+'/');
  if(r.id!==feed.id||r.status!=='LN'||r.reference&&r.reference!==feed.reference||!r.accounts?.length)fail();
  const rows=[];
  for(const id of r.accounts){
   if(!uuid(id))fail();
   rows.push(...bookedRows(id,await call('accounts/'+id+'/transactions/')));
  }
  res.json(await mutate(req,s=>mergeTransactions(s,rows)));
 }));
 return true;
}
