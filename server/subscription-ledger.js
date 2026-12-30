import {readFile} from 'node:fs/promises';
import {customerMail} from '../shared/customer-mail.js';
import {validatorAvailable} from './finance-einvoice.js';
import {randomUUID,hkdfSync} from 'node:crypto';
import {encryptControl,decryptControl} from './control-store.js';
import {defaultEmailSettings,emailDraft} from './email-platform.js';
import {validateIssuer,issuerFields,dateOf,renderSubscription} from './subscription-document.js';
import {financeQuote} from '../shared/finance-plans.js';
import {plans} from '../shared/plans.js';

const markets=['DE','AT','SI'];
const copy={
 DE:{
  invoice:['Ihre Rechnung {number}','Guten Tag,\n\nim Anhang finden Sie die Rechnung für {product}.'],
  paid:['Zahlung bestätigt · {number}','Vielen Dank! Wir haben Ihre Zahlung von {amount} erhalten.'],
  reminder:['Zahlungserinnerung · {number}','Bitte überweisen Sie {amount} bis zum {due}. Falls Sie bereits gezahlt haben, betrachten Sie diese Nachricht als gegenstandslos.']
 },
 SI:{
  invoice:['Vaš račun {number}','Pozdravljeni,\n\nv prilogi je račun za {product}.'],
  paid:['Potrdilo o plačilu · {number}','Hvala! Prejeli smo vaše plačilo v višini {amount}.'],
  reminder:['Opomnik za plačilo · {number}','Prosimo, da znesek {amount} poravnate do {due}. Če ste že plačali, prezrite to sporočilo.']
 }
};
const templateDefaults=()=>Object.fromEntries(markets.map(c=>[c,Object.fromEntries(Object.entries(copy[c]||copy.DE).map(([k,[subject,body]])=>[k,{subject,body}]))]));
const ensure=(value,code)=>{if(!value)throw Error(code)};
const validId=id=>/^in_[A-Za-z0-9_]{1,120}$/.test(id);
const readConfig=s=>{
 const mail=s.email||defaultEmailSettings();
 return {revision:s.invoicing?.revision||0,emailRevision:mail.revision,issuer:s.invoicing?.issuer||{...Object.fromEntries(issuerFields.map(k=>[k,''])),address:'Omerskopfstr. 60',postalCode:'77855',city:'Achern',taxId:process.env.EQUITENSA_ISSUER_TAX_ID||''},
 templates:s.invoicing?.templates||templateDefaults(),welcome:Object.fromEntries(markets.map(c=>[c,mail.templates[c].welcome])),verification:Object.fromEntries(markets.map(c=>[c,mail.templates[c].verify]))};
};
export function updateInvoicing(s,input){
 const previous=readConfig(s);
 ensure(input.revision===previous.revision&&input.emailRevision===previous.emailRevision,'SETTINGS_CHANGED');
 const issuer=validateIssuer(input.issuer),templates=templateDefaults(),mail=structuredClone(s.email||defaultEmailSettings());
 for(const c of markets){
   mail.templates[c].verify=input.verification[c];
   mail.templates[c].welcome=input.welcome[c];
   for(const kind of Object.keys(templates[c])){
     const {subject,body}=input.templates[c][kind];
     ensure(typeof subject==='string'&&subject.trim()&&subject.length<=180&&!/[\r\n]/.test(subject)&&typeof body==='string'&&body.trim()&&body.length<=3000,'INVALID_EMAIL_TEMPLATE');
     templates[c][kind]={subject,body};
   }
 }
 s.email=emailDraft({...mail,password:undefined},mail);
 s.invoicing={revision:previous.revision+1,issuer,templates};
}
export function normalizeInvoice(v,order,company,verified){
 const line=v.lines?.data?.[0],country=company.country,a=v.customer_address;
 ensure(v.number&&v.customer_name&&/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(v.customer_email)&&a?.country===country&&markets.includes(country)&&a.city&&a.line1&&a.postal_code,'ADDRESS_REVIEW');
 ensure(v.automatic_tax?.enabled===false&&v.currency==='eur'&&v.lines.data.length===1&&!v.lines.has_more&&line.quantity===1&&v.total_excluding_tax===order.net&&v.total===v.amount_due&&v.total>0,'TAX_REVIEW');
 const tax=v.customer_tax_ids?.find(t=>t.type==='eu_vat'&&t.value.startsWith(country));
 const paid=v.status==='paid';
 ensure(paid?v.amount_remaining===0&&v.amount_paid===v.total:v.collection_method==='send_invoice'&&v.status==='open'&&v.amount_remaining===v.total,'PAYMENT_REVIEW');
 if(country!=='DE')ensure(tax&&verified?.verification?.status==='verified'&&verified.value===tax.value&&v.total===order.net,'VAT_REVIEW');
 else ensure(order.net===v.total,'TAX_MISMATCH');
 const ts=v.status_transitions?.finalized_at||v.created;
 ensure(ts&&line.period?.start&&line.period.end>line.period.start&&(paid||v.due_date),'DATES_REVIEW');
 const start=dateOf(line.period.start),end=dateOf(line.period.end-1);
 return {number:v.number,reference:order.reference,product:order.product,description:order.product+' · '+start+' – '+end,
   issue:dateOf(ts),start,due:dateOf(v.due_date||ts),deadline:v.due_date||ts,paid:paid?(v.status_transitions?.paid_at||ts):null,
   stripe:v.collection_method==='charge_automatically',net:order.net,gross:v.total,verified:!!verified,evidence:verified?.id,
   customer:{name:v.customer_name,email:v.customer_email,address:[a.line1,a.line2].filter(Boolean).join(', '),city:a.city,postalCode:a.postal_code,country,vatId:tax?.value||''}};
}
export function nextMessage(i,now){
 if(!i.sent?.invoice)return 'invoice';
 if(i.stripe&&i.paid)return null;
 if(i.paid)return i.sent.paid?null:'paid';
 const reminder=Date.parse(i.issue+'T00:00:00Z')+12*86400000;
 return !i.sent.reminder&&dateOf(now)>=new Date(reminder).toISOString().slice(0,10)&&now<i.deadline?'reminder':null;
}
export function billingMessage(i,templates,kind,files){
 const country=i.customer.country,sl=country==='SI',template=templates[country][kind];
 const values={amount:(i.gross/100).toLocaleString(sl?'sl-SI':'de-DE',{style:'currency',currency:'EUR'}),due:i.due,number:i.number,product:i.product};
 const replace=s=>s.replace(/\{(number|product|amount|due)\}/g,(_,k)=>values[k]);
 const subject=replace(template.subject);
 const date=value=>value?.split('-').reverse().join('.');
 const details=[replace(template.body),'',i.description||i.product,i.number+' · '+values.amount,
   sl?(i.paid?'Plačano':'Rok plačila '+i.due):i.paid?(i.stripe?'Bezahlt über Stripe.':'Bezahlt.')+' Bitte nicht erneut überweisen.':
   ['Fällig am '+date(i.due),'Empfänger: '+i.issuer.name,'IBAN: '+i.issuer.iban,'BIC: '+i.issuer.bic,'Verwendungszweck: '+i.number].join('\n'),
   !sl&&kind==='invoice'&&('Im Anhang finden Sie Ihre Rechnung als ZUGFeRD-PDF und XML.'+(!i.paid?' Für die Überweisung können Sie den QR-Code im PDF scannen.':''))];
 return {...customerMail(subject,details.filter(x=>typeof x==='string').join('\n'),sl?'Račun':kind==='invoice'?'Bestellbestätigung':kind==='paid'?'Zahlungsbestätigung':'Zahlungserinnerung',null,[i.issuer.name,i.issuer.address,i.issuer.postalCode+' '+i.issuer.city,i.issuer.email].join(' · ')),
 from:{name:i.issuer.name,address:i.issuer.email},attachments:kind==='invoice'?['pdf','xml'].map(ext=>({filename:i.number.replace(/[^\w.-]/g,'_')+'.'+ext,content:Buffer.from(files[ext],'base64'),contentType:ext==='pdf'?'application/pdf':'application/xml'})):[]};
}

export function createLedger({financeStatus,store,control,accountKey,mail,billing,stripeFetch,render=renderSubscription}){
 const db=store.pool;
 const crypt=(id,type)=>hkdfSync('sha256',accountKey,'','billing/'+id+'/'+type,32);
 const open=(row,type='payload')=>row[type]?decryptControl(row[type],crypt(row.id,type)):{};
 const seal=(id,type,data)=>encryptControl(data,crypt(id,type));
 async function stripe(path,body){
   const b=await billing();
   ensure(b.mode==='stripe'&&b.secretKey?.startsWith('sk_live_'),'STRIPE_UNAVAILABLE');
   const headers={Authorization:'Bearer '+b.secretKey};
   if(body)headers['Idempotency-Key']='record-'+path.split('/')[1];
   const response=await stripeFetch('https://api.stripe.com/v1/'+path,{headers,method:body?'POST':'GET',body,signal:AbortSignal.timeout(15000)});
   ensure(response.ok,'STRIPE_FAILED');
   return response.json();
 }
 async function resolve(v){
   const sid=v.parent?.subscription_details?.subscription||v.subscription;
   ensure(typeof sid==='string'&&sid.startsWith('sub_'),'SUBSCRIPTION_MISSING');
   const pay=await store.invoiceOrder(sid);
   if(pay){
     const plan=plans.find(p=>p.id===pay.plan),b=await billing(),line=v.lines?.data?.[0];
     ensure(pay.stripe_environment==='live'&&pay.interval==='annual'&&plan&&b.prices[plan.id+'_annual']&&(line?.pricing?.price_details?.price||line?.price?.id)===b.prices[plan.id+'_annual'],'PLAN_MISMATCH');
     return {company:pay.company_id,net:plan.annual*100,reference:pay.id,product:'Equitensa Pay · '+plan.name};
   }
   const f=(await db.query('SELECT * FROM finance_subscriptions WHERE subscription_id=$1',[sid])).rows[0];
   ensure(f,'NOT_LINKED');
   const line=v.lines?.data?.[0],price=line?.pricing?.price_details?.price||line?.price?.id;
   const q=(f.management?.sid===sid&&f.management.prices?.[price])||financeQuote(f.plan,f.seats,f.interval);
   return {company:f.company_id,reference:sid,net:q.chargeCents,product:'Equitensa Finance · '+q.plan.replace('finance_','')};
 }
 async function collect(id){
   const v=await stripe('invoices/'+id);
   ensure(v.id===id&&v.livemode,'STRIPE_MISMATCH');
   if(['void','uncollectible'].includes(v.status))return {void:true};
   if(v.collection_method!=='send_invoice'&&v.status==='open'&&v.amount_remaining>0&&v.attempt_count>0){
     const order=await resolve(v);
     ensure(v.currency==='eur'&&v.total===order.net&&/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(v.customer_email),'PAYMENT_REVIEW');
     return {failed:true,company:order.company,product:order.product,to:v.customer_email};
   }
   if(v.collection_method!=='send_invoice'&&v.status!=='paid')throw Error('AWAITING_CARD');
   const order=await resolve(v),company=await store.company(order.company);
   ensure(company?.country==='DE','MARKET_DISABLED');
   const vat=v.customer_tax_ids?.find(x=>x.type==='eu_vat'&&x.value.startsWith(company.country));
   let verified;
   if(company.country!=='DE'&&vat){
     const ids=await stripe('customers/'+encodeURIComponent(v.customer)+'/tax_ids?limit=100');
     verified=ids.data.find(t=>t.type==='eu_vat'&&t.value===vat.value&&t.verification?.status==='verified');
   }
   return {...normalizeInvoice(v,order,company,verified),company:order.company};
 }
 let busy=false,lastRun=null,lastFailure=null;
 async function work(){
   if(!db||busy)return;
   busy=true;lastRun=new Date().toISOString();
   try{
     for(let count=0;count<25;count++){
       const lease=randomUUID();
       const row=(await db.query(`UPDATE subscription_documents SET lease=$1,due_at=now()+interval '10 minutes'
         WHERE id=(SELECT id FROM subscription_documents WHERE due_at<=now() ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED)
         RETURNING *`,[lease])).rows[0];
       if(!row)break;
       const {id}=row;
       let i=open(row),files=row.files?open(row,'files'):null;
       async function save(delay=null){
         const file=files&&!row.files?seal(id,'files',files):null;
         const r=await db.query(`UPDATE subscription_documents SET payload=$3,company_id=$4,files=COALESCE(files,$5),
           due_at=CASE WHEN $6::integer IS NULL THEN due_at WHEN dirty THEN now() WHEN $6<0 THEN 'infinity'::timestamptz ELSE now()+$6*interval '1 second' END,
           dirty=CASE WHEN $6::integer IS NULL THEN dirty ELSE false END,lease=CASE WHEN $6::integer IS NULL THEN lease ELSE NULL END WHERE id=$1 AND lease=$2`,
           [id,lease,seal(id,'payload',i),i.company||null,file,delay]);
         ensure(r.rowCount===1,'LEASE_LOST');
         if(file)row.files=file;
       }
       try{
         const fresh=await collect(id);
         if(fresh.failed){
           i.company=fresh.company;i.product=fresh.product;i.sent??={};
           if(!i.sent.failed){
             ensure(!i.sending,'CHECK_SMTP');
             ensure(await mail.mode()==='smtp','SMTP_REQUIRED');
             i.attempt=randomUUID();i.sending='failed';await save();
             await mail.sendBilling(customerMail('Equitensa · Zahlung fehlgeschlagen','Die Zahlung für '+fresh.product+' war nicht erfolgreich. Bitte prüfen Sie Ihre Zahlungsart im Kundenkonto oder kontaktieren Sie den Support.','Abrechnung',null),{kind:'failed',country:'DE',to:fresh.to});
             i.sent.failed=new Date().toISOString();delete i.sending;
           }
           i.error='PAYMENT_FAILED';await save(-1);continue;
         }
         if(fresh.void){i.void=true;await save(-1);continue}
         const config=readConfig(await control.read());
         if(files){
           ensure(i.company===fresh.company&&i.number===fresh.number&&i.gross===fresh.gross,'INVOICE_CHANGED');
           i.paid=i.paid||fresh.paid;
         }else{
           i={...fresh,issuer:config.issuer,sent:i.sent||{},...(i.sending&&i.sending!=='failed'?{sending:i.sending,attempt:i.attempt||null}:{})};
           files=await render(i,i.issuer);
           i.format=files.format;
         }
         i.error=null;await save();
         for(let kind;(kind=nextMessage(i,Date.now()/1000));){
           ensure(await mail.mode()==='smtp','SMTP_REQUIRED');
           ensure(!i.sending,'CHECK_SMTP');
           i.attempt=randomUUID();i.sending=kind;await save();
           await mail.sendBilling(billingMessage(i,config.templates,kind,files),{kind,country:i.customer.country,to:i.customer.email});
           delete i.sending;i.sent[kind]=new Date().toISOString();
           await save();
         }
         await save(i.paid||i.sent.reminder||Date.now()/1000>=i.deadline?-1:3600);
       }catch(err){
         if(err.message==='LEASE_LOST')continue;
         i.attempt??=randomUUID();
         i.error=/^[A-Z_]{3,48}$/.test(err.message)?err.message:'PROCESSING_FAILED';
         if(i.sending){i.error='CHECK_SMTP';await save(-1);continue}
         await save(['NOT_LINKED','AWAITING_CARD'].includes(i.error)?60:1800);
       }
     }
   }finally{busy=false}
 }
 function run(){work().catch(()=>{lastFailure=new Date().toISOString();console.error('SUBSCRIPTION_WORKER_FAILED')})}
 async function enqueue(event){
   if(!db||!event.livemode||!['invoice.payment_failed','invoice.finalized','invoice.paid','invoice.voided','invoice.marked_uncollectible'].includes(event.type))return;
   const o=event.data.object;
   if(!validId(o.id)||!(o.parent?.subscription_details?.subscription||o.subscription))return;
   if(event.type==='invoice.finalized'&&o.collection_method!=='send_invoice')return;
   await db.query(`INSERT INTO subscription_documents(id) VALUES($1) ON CONFLICT(id) DO UPDATE SET
     dirty=subscription_documents.lease IS NOT NULL,due_at=CASE WHEN subscription_documents.lease IS NULL THEN now() ELSE subscription_documents.due_at END`,[o.id]);
   setImmediate(()=>{if(!busy)run()});
 }
 async function list(company){
   if(!db)return [];
   const result=await db.query('SELECT id,payload,files IS NOT NULL AS ready FROM subscription_documents WHERE '+(company?'company_id=$1 AND files IS NOT NULL':'true')+' ORDER BY created_at DESC',company?[company]:[]);
   return result.rows.map(row=>{
     const i=open(row);
     return {id:row.id,ready:row.ready,number:i.number,product:i.product,name:i.customer?.name,country:i.customer?.country,issue:i.issue,due:i.due,gross:i.gross,paid:i.paid,format:i.format,
       status:i.void?'void':!row.ready?'review':i.paid?'paid':i.due<dateOf(Date.now()/1000)?'late':'open',...(!company?{error:i.error,sent:i.sent,sending:i.sending,attempt:i.attempt||null}:{})};
   });
 }
 function admin(router,editable){
   const view=async()=>({operations:{finance:financeStatus?.(),lastRun,lastFailure,busy,backup:await readFile('/var/lib/equitensa-monitor/status.json','utf8').then(JSON.parse).catch(()=>null),mailErrors:(await control.read()).emailDeliveries?.filter(e=>e.status==='failed'&&!e.test).length||0},...readConfig(await control.read()),items:await list(),documentsReady:await ready(),mailMode:await mail.mode(),invoiceEnabled:process.env.PAY_INVOICES==='enabled'});
   router.get('/invoicing',async(req,res)=>req.owner.role==='owner'?res.json(await view()):res.sendStatus(403));
   router.post('/invoicing',editable,async(req,res)=>{
     try{
       await control.mutate(s=>{updateInvoicing(s,req.body);s.audit.push({id:randomUUID(),actor:req.owner.email,action:'issuer_saved',details:{revision:s.invoicing.revision},created_at:new Date().toISOString()})});
     }catch(e){return res.status(400).json({error:e.message==='SETTINGS_CHANGED'?e.message:'INVALID_ISSUER'})}
     res.json(await view());
   });
   router.post('/invoicing/:id/retry',editable,async(req,res)=>{
     const {id}=req.params;
     if(!db||!validId(id)||req.body.checked!==true)return res.sendStatus(400);
     const row=(await db.query('SELECT id,payload FROM subscription_documents WHERE id=$1 AND lease IS NULL',[id])).rows[0];
     if(!row)return res.sendStatus(409);
     const i=open(row);
     if(req.body.attempt!==(i.attempt||null)||!i.error||i.void||i.error==='PAYMENT_FAILED'||req.body.sending!==(i.sending||null))return res.sendStatus(409);
     await control.mutate(s=>s.audit.push({id:randomUUID(),actor:req.owner.email,action:'invoice_retry_requested',details:{id,kind:i.sending},created_at:new Date().toISOString()}));
     delete i.sending;delete i.error;i.attempt=randomUUID();
     const r=await db.query('UPDATE subscription_documents SET payload=$3,due_at=now() WHERE id=$1 AND payload=$2 AND lease IS NULL',[id,row.payload,seal(id,'payload',i)]);
     if(!r.rowCount)return res.sendStatus(409);
     setImmediate(run);res.json({ok:true});
   });
   router.post('/invoicing/:id/paid',editable,async(req,res)=>{
     const {id}=req.params;
     if(!db||!validId(id))return res.sendStatus(404);
     const row=(await db.query('SELECT id,payload FROM subscription_documents WHERE id=$1 AND files IS NOT NULL',[id])).rows[0];
     if(!row)return res.sendStatus(404);
     const i=open(row);
     if(i.paid||i.void)return res.status(409).json({error:'INVOICE_CLOSED'});
     try{
       const fresh=await collect(id);
       ensure(!fresh.void&&!fresh.paid&&fresh.company===i.company&&i.gross===fresh.gross,'INVOICE_CHANGED');
       await control.mutate(s=>s.audit.push({id:randomUUID(),actor:req.owner.email,action:'payment_requested',details:{id},created_at:new Date().toISOString()}));
       const v=await stripe('invoices/'+id+'/pay',new URLSearchParams({paid_out_of_band:'true'}));
       ensure(v.id===id&&v.status==='paid'&&v.amount_remaining===0,'STRIPE_FAILED');
       await control.mutate(s=>s.audit.push({id:randomUUID(),actor:req.owner.email,action:'payment_confirmed',details:{id,paidAt:v.status_transitions?.paid_at},created_at:new Date().toISOString()}));
       await enqueue({livemode:true,type:'invoice.paid',data:{object:v}});
       res.json({ok:true});
     }catch{return res.status(409).json({error:'CHECK_PAYMENT'})}
   });
 }
 function customer(app){
   app.get('/api/subscription-invoices',async(req,res)=>req.delegated?res.sendStatus(403):res.json({items:await list(req.session.company.id),invoiceAvailable:process.env.PAY_INVOICES==='enabled'}));
   app.get('/api/subscription-invoices/:id/:ext',async(req,res)=>{
     const {id,ext}=req.params;
     if(!db||req.delegated||!validId(id)||!['pdf','xml'].includes(ext))return res.sendStatus(404);
     const row=(await db.query('SELECT id,files,payload FROM subscription_documents WHERE id=$1 AND company_id=$2 AND files IS NOT NULL',[id,req.session.company.id])).rows[0];
     if(!row||open(row).void)return res.sendStatus(404);
     res.attachment(open(row).number.replace(/[^\w.-]/g,'_')+'.'+ext).send(Buffer.from(open(row,'files')[ext],'base64'));
   });
 }
 async function ready(country='DE'){
   if(!db||!validatorAvailable()||await mail.mode()!=='smtp')return false;
   try{
     const p=validateIssuer((await control.read()).invoicing?.issuer);
     if(country!=='DE'&&!p.vatId)return false;
     await db.query('SELECT id FROM subscription_documents LIMIT 0');
     await db.query('SELECT invoice_due FROM billing_orders UNION ALL SELECT invoice_due FROM finance_subscriptions LIMIT 0');
     return true;
   }catch{return false}
 }
 return {admin,customer,enqueue,run,work,list,ready};
}
