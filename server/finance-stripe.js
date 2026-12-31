import {manualTerm} from '../shared/invoice-access.js';
import {attachBuyer} from './stripe-buyer.js';
import {details,digest} from './pay-commercial.js';
import {financeQuote,financePlans} from '../shared/finance-plans.js';
import {randomUUID} from 'node:crypto';
const auth=b=>({Authorization:'Bearer '+b.secretKey});
export function checkoutBody(q,id,origin,mobile=false){
 const plan=financePlans.find(p=>p.id===q.plan);
 return new URLSearchParams({
  mode:'subscription','payment_method_types[0]':'card','payment_method_types[1]':'sepa_debit',client_reference_id:id,'metadata[module]':'finance','subscription_data[metadata][module]':'finance',
  'line_items[0][price_data][product_data][name]':'Equitensa Finance · '+plan.name,
  'line_items[0][price_data][currency]':'eur','line_items[0][price_data][tax_behavior]':'exclusive',
  'line_items[0][price_data][recurring][interval]':q.interval==='annual'?'year':'month',
  'line_items[0][price_data][unit_amount]':String(q.chargeCents),'line_items[0][quantity]':'1',
  'automatic_tax[enabled]':'false',billing_address_collection:'required','tax_id_collection[enabled]':'true',
  success_url:mobile?origin+'/oauth/payment-return':origin+'/finance?page=subscription&payment=success',cancel_url:mobile?origin+'/oauth/payment-return':origin+'/finance?page=subscription'
 });
}
export async function financeCheckout(req,res,pool,b,send){
 if(req.session.company.country!=='DE')return res.status(403).json({error:'MARKET_DISABLED'});
 let q;
 try{q=financeQuote(req.body.plan,req.body.paidSeats,req.body.interval)}catch{return res.status(400).json({error:'FINANCE_INVALID_QUOTE'})}
 if(!b.secretKey?.startsWith('sk_live_')||!b.webhookSecret||!b.origin?.startsWith('https://')||b.mode!=='stripe')
   return res.status(503).json({error:'FINANCE_CHECKOUT_UNAVAILABLE'});
 let invoice;
 if(req.body.invoice){
   if(process.env.PAY_INVOICES!=='enabled')return res.status(503).json({error:'INVOICE_DISABLED'});
   try{invoice=details(req.body.invoice,req.session.company.country,true)}catch{return res.status(400).json({error:'INVALID_COMPANY_DETAILS'})}
 }
 const id=req.session.company.id,client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE',[id]);
  const old=manualTerm((await client.query('SELECT * FROM finance_subscriptions WHERE company_id=$1 FOR UPDATE',[id])).rows[0]);
  if(old&&!['expired','canceled'].includes(old.status)){
   if(old.status==='pending'&&old.plan===q.plan&&old.seats===q.paidSeats&&old.interval===q.interval){
    if(old.checkout_id.startsWith('in_')){
      const result=await send('https://api.stripe.com/v1/invoices/'+old.checkout_id,{headers:auth(b)});
      const bill=await result.json();
      if(invoice&&result.ok&&bill.status==='open'&&bill.hosted_invoice_url){await client.query('COMMIT');return res.json({url:'/finance?page=subscription',paymentStatus:'PENDING_PAYMENT'})}
      await client.query('ROLLBACK');return res.status(409).json({error:'FINANCE_SUBSCRIPTION_EXISTS'});
    }
    const session=await send('https://api.stripe.com/v1/checkout/sessions/'+old.checkout_id,{headers:auth(b)});
    if(session.ok){const data=await session.json();if(data.status==='open'&&data.url){await client.query('COMMIT');return res.json({url:data.url})}}
   }
   await client.query('ROLLBACK');return res.status(409).json({error:'FINANCE_SUBSCRIPTION_EXISTS'});
  }
  if(invoice){
    const token=digest([id,old?.checkout_id,invoice,q,req.session.user.email]);
    const post=async(path,data)=>{
      const result=await send('https://api.stripe.com/v1/'+path,{method:'POST',headers:{...auth(b),'Idempotency-Key':token+':'+path},body:new URLSearchParams(data),signal:AbortSignal.timeout(15000)});
      const obj=await result.json();
      if(!result.ok||!obj.livemode||!obj.id)throw Error('FINANCE_CHECKOUT_FAILED');
      return obj;
    };
    const customer=req.stripeBuyer?{id:req.stripeBuyer}:await post('customers',{email:req.session.user.email,name:invoice.name,'address[line1]':invoice.street,'address[city]':invoice.city,'address[postal_code]':invoice.postal,'address[country]':invoice.country,...(invoice.vat?{'tax_id_data[0][type]':'eu_vat','tax_id_data[0][value]':invoice.vat}:{})});
    const price=await post('prices',{currency:'eur',unit_amount:q.chargeCents,'recurring[interval]':q.interval==='annual'?'year':'month','product_data[name]':'Equitensa Finance '+q.plan,tax_behavior:'exclusive'});
    const sub=await post('subscriptions',{customer:customer.id,'items[0][price]':price.id,'metadata[module]':'finance',collection_method:'send_invoice',days_until_due:14,'automatic_tax[enabled]':'false'});
    const bill=await post('invoices/'+encodeURIComponent(sub.latest_invoice)+'/finalize',{});
    if(bill.status!=='open'||bill.currency!=='eur'||bill.total!==q.chargeCents||bill.amount_due!==bill.total||!bill.due_date||!bill.hosted_invoice_url?.startsWith('https://'))throw Error('FINANCE_CHECKOUT_FAILED');
    await client.query("INSERT INTO finance_subscriptions(company_id,checkout_id,subscription_id,plan,seats,interval,status,invoice_due) VALUES($1,$2,$3,$4,$5,$6,'pending',$7) ON CONFLICT(company_id) DO UPDATE SET management=NULL,checkout_id=$2,subscription_id=$3,plan=$4,seats=$5,interval=$6,status='pending',invoice_due=$7,created_at=now()",[id,bill.id,sub.id,q.plan,q.paidSeats,q.interval,bill.due_date]);
    await client.query('COMMIT');
    await req.onInvoiceFinalized?.(bill,sub.id);
    return res.status(201).json({url:'/finance?page=subscription',paymentStatus:'PENDING_PAYMENT'});
  }
  const response=await send('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{...auth(b),'Idempotency-Key':randomUUID()},body:attachBuyer(checkoutBody(q,id,b.origin,!!req.mobileSession),req.stripeBuyer),signal:AbortSignal.timeout(15000)});
  const session=await response.json();
  if(!response.ok||!session.id||!session.url||!session.livemode)throw Error('FINANCE_CHECKOUT_FAILED');
  await client.query(`INSERT INTO finance_subscriptions(company_id,checkout_id,plan,seats,interval,status)
    VALUES($1,$2,$3,$4,$5,'pending') ON CONFLICT(company_id) DO UPDATE SET management=NULL,checkout_id=$2,subscription_id=NULL,plan=$3,seats=$4,interval=$5,status='pending',created_at=now()`,
    [id,session.id,q.plan,q.paidSeats,q.interval]);
  await client.query('COMMIT');res.status(201).json({url:session.url});
 }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
}
// Only after signature verification. Refresh Stripe state instead of trusting event order.
export async function financeEvent(event,pool,b,send){
 if(!pool||!event.livemode)return false;
 const obj=event.data.object,checkout=event.type.startsWith('checkout.session.');
 if(checkout&&obj.metadata?.module!=='finance')return false;
 if(event.type==='checkout.session.expired'){
  await pool.query("UPDATE finance_subscriptions SET status='expired' WHERE checkout_id=$1 AND status='pending'",[obj.id]);return true;
 }
 const sid=checkout?obj.subscription:event.type.startsWith('customer.subscription.')?obj.id:obj.parent?.subscription_details?.subscription||obj.subscription;
 if(typeof sid!=='string'||!/^sub_\w+$/.test(sid))return false;
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const row=(await client.query('SELECT * FROM finance_subscriptions WHERE '+(checkout?'checkout_id':'subscription_id')+'=$1 FOR UPDATE',[checkout?obj.id:sid])).rows[0];
  if(!row){await client.query('ROLLBACK');return checkout}
  if(checkout&&(obj.client_reference_id!==row.company_id||obj.mode!=='subscription'||(row.subscription_id&&row.subscription_id!==sid)))throw Error('FINANCE_SESSION_MISMATCH');
  const response=await send('https://api.stripe.com/v1/subscriptions/'+sid+'?expand[]=latest_invoice',{headers:auth(b),signal:AbortSignal.timeout(15000)});
  const sub=await response.json();
  if(!response.ok||sub.id!==sid||!sub.livemode||sub.metadata?.module!=='finance')throw Error('FINANCE_SUBSCRIPTION_MISMATCH');
  const line=sub.items.data[0],price=line?.price;
  const pending=row.management?.sid===sid&&row.management.pending;
  const changed=pending&&pending.price===price?.id&&pending.at<=Date.now()/1000;
  const q=changed?financeQuote(pending.plan,pending.paidSeats,row.interval):financeQuote(row.plan,row.seats,row.interval);
  const valid=(!row.management?.pending||price?.id!==row.management.pending.price||changed)&&sub.latest_invoice?.total===q.chargeCents&&sub.items.data.length===1&&line.quantity===1&&price?.unit_amount===q.chargeCents&&price.currency==='eur'&&price.recurring?.interval===(q.interval==='annual'?'year':'month')&&price.recurring.interval_count===1;
  const status=sub.status==='canceled'?'canceled':valid&&sub.status==='active'&&sub.latest_invoice?.status==='paid'&&sub.latest_invoice.amount_paid===q.chargeCents?'active':valid&&sub.collection_method==='send_invoice'&&sub.latest_invoice?.status==='open'?'pending':'inactive';
  if(changed&&valid){
    delete row.management.pending;
    await client.query('UPDATE finance_subscriptions SET plan=$2,seats=$3,management=$4 WHERE company_id=$1',[row.company_id,q.plan,q.paidSeats,JSON.stringify(row.management)]);
  }
  await client.query('UPDATE finance_subscriptions SET status=$2,subscription_id=$3,invoice_due=$4 WHERE company_id=$1',[row.company_id,status,sid,sub.latest_invoice?.due_date??null]);
  await client.query('COMMIT');return true;
 }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
}