import {financeQuote,financePlans} from '../shared/finance-plans.js';
import {cancellationDate} from './subscription-contract.js';
import {digest} from './pay-commercial.js';

const requireState=ok=>{if(!ok)throw Error('FINANCE_REVIEW_REQUIRED')};
export function changeDate(current,next,periodEnd,minimum){
 const rank=q=>financePlans.findIndex(p=>p.id===q.plan);
 return rank(next)<rank(current)||next.paidSeats<current.paidSeats||next.chargeCents<current.chargeCents?minimum:periodEnd;
}
export async function manage(row,body,api,used,actor){
 const sid=row.subscription_id;
 requireState(/^sub_\w+$/.test(sid));
 const path='subscriptions/'+sid;
 const sub=await api(path+'?expand[]=latest_invoice');
 requireState(sub.id===sid&&sub.metadata?.module==='finance'&&sub.items.data.length===1);
 const item=sub.items.data[0],price=item.price,current=financeQuote(row.plan,row.seats,row.interval);
 const period=item.current_period_end??sub.current_period_end;
 const end=cancellationDate({minimumMonths:12},sub).getTime()/1000;
 const invoice=sub.latest_invoice;
 const url=invoice?.status==='open'&&/^https:\/\/invoice\.stripe\.com\//.test(invoice.hosted_invoice_url)?invoice.hosted_invoice_url:null;
 const log=row.management?.sid===sid?row.management:{sid,prices:{},history:[]};
 const pending=log.pending?.price===price.id?null:log.pending;
 const schedule=sub.schedule?.id||sub.schedule;
 const active=sub.status==='active'&&row.status==='active'&&invoice?.status==='paid';
 const cancel=sub.cancel_at||(sub.cancel_at_period_end?period:null);
 const version=digest([sid,price.id,period,schedule,cancel,log.history.length]);
 const view={version,period,end,cancel,pending,used,url,active,current,external:!!schedule&&schedule!==log.schedule};
 if(!body)return view;
 requireState(body.version===version&&body.confirm===true&&!view.external&&period>Date.now()/1000&&price.id&&price.unit_amount===current.chargeCents&&price.currency==='eur'&&item.quantity===1&&price.recurring.interval===(row.interval==='annual'?'year':'month')&&price.recurring.interval_count===1);
 const action=body.action;
 requireState(!['canceled','incomplete_expired'].includes(sub.status));
 const next=action==='change'?financeQuote(body.plan,body.seats,row.interval):null;
 if(next){
  requireState(active&&!cancel&&!pending&&next.paidSeats>=used&&next.chargeCents===body.amount&&
    (next.plan!==current.plan||next.paidSeats!==current.paidSeats)&&body.at===changeDate(current,next,period,end));
 }else if(action==='undo')requireState(pending&&schedule===log.schedule);
 else if(action==='cancel')requireState(!cancel&&!pending&&body.at===end);
 else if(action==='resume')requireState(cancel&&cancel>Date.now()/1000);
 else throw Error('INVALID_ACTION');
 if(schedule){
  requireState(/^sub_sched_\w+$/.test(schedule));
  await api('subscription_schedules/'+schedule+'/release',{preserve_cancel_date:false});
  delete log.schedule;delete log.pending;
 }
 if(action==='cancel'||action==='resume'){
  const updated=await api(path,{cancel_at:action==='cancel'?end:'',proration_behavior:'none'});
  requireState(updated.id===sid&&(action==='cancel'?updated.cancel_at===end:!updated.cancel_at));
 }
 if(next){
  const interval=next.interval==='annual'?'year':'month';
  const p=await api('prices',{currency:'eur',unit_amount:next.chargeCents,'recurring[interval]':interval,'product_data[name]':'Equitensa Finance '+next.plan.slice(8),tax_behavior:'exclusive'});
  requireState(p.unit_amount===next.chargeCents&&/^price_\w+$/.test(p.id));
  const s=await api('subscription_schedules',{from_subscription:sid});
  requireState(s.subscription===sid&&/^sub_sched_\w+$/.test(s.id));
  try{
   const data={end_behavior:'release',proration_behavior:'none','phases[0][start_date]':s.current_phase.start_date,'phases[0][end_date]':body.at,'phases[1][start_date]':body.at,'phases[1][duration][interval]':interval,'phases[1][duration][interval_count]':1};
   for(const [index,id] of [price.id,p.id].entries()){
    const k='phases['+index+']';
    data[k+'[items][0][price]']=id;data[k+'[items][0][quantity]']=1;
    data[k+'[proration_behavior]']='none';data[k+'[metadata][module]']='finance';
    data[k+'[collection_method]']=sub.collection_method;
    if(sub.collection_method==='send_invoice')data[k+'[invoice_settings][days_until_due]']=14;
   }
   const result=await api('subscription_schedules/'+s.id,data);
   requireState(result.id===s.id&&result.phases?.[1]?.start_date===body.at&&result.phases[1].items[0].price===p.id);
  }catch(e){await api('subscription_schedules/'+s.id+'/release',{preserve_cancel_date:false});throw e}
  log.schedule=s.id;
  log.prices[price.id]=current;log.prices[p.id]=next;
  log.pending={...next,price:p.id,at:body.at};
 }
 log.history.push({action,actor,at:new Date().toISOString(),next,effective:body.at});
 return log;
}
export function financeManagement(app,{store,released,getBilling,stripeFetch}){
 const route=async(req,res)=>{
  const company=req.session.company;
  if(!released||req.delegated||req.financeMember||req.query.workspace!==undefined||company.demoOnly||company.country!=='DE')return res.sendStatus(403);
  const b=await getBilling(req);
  if(b.mode!=='stripe'||!b.secretKey?.startsWith('sk_live_')||!b.webhookSecret)return res.sendStatus(503);
  const db=await store.pool.connect(),body=req.method==='POST'?req.body:null;
  try{
   await db.query('BEGIN');
   await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE',[company.id]);
   const row=(await db.query('SELECT * FROM finance_subscriptions WHERE company_id=$1 FOR UPDATE',[company.id])).rows[0];
   const members=(await db.query("SELECT document FROM company_documents WHERE company_id=$1 AND kind='finance_members'",[company.id])).rows[0]?.document.members||[];
   const api=async(path,data)=>{
    const headers={Authorization:'Bearer '+b.secretKey};
    if(data)headers['Idempotency-Key']=digest([company.id,body.version,path,data]);
    const r=await stripeFetch('https://api.stripe.com/v1/'+path,{headers,method:data?'POST':'GET',body:data?new URLSearchParams(data):undefined,signal:AbortSignal.timeout(12000)});
    const result=await r.json();requireState(r.ok&&result.livemode);return result;
   };
   const value=await manage(row,body,api,members.length+1,req.session.user.id);
   if(body)await db.query('UPDATE finance_subscriptions SET management=$2 WHERE company_id=$1',[company.id,JSON.stringify(value)]);
   await db.query('COMMIT');
   res.json(body?{ok:true}:value);
  }catch{await db.query('ROLLBACK');res.status(409).json({error:'FINANCE_REVIEW_REQUIRED'})}
  finally{db.release()}
 };
 app.route('/api/finance/contract').get(route).post(route);
}
