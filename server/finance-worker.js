import {createHash} from 'node:crypto';
import {canRemind} from './finance-mail.js';
import {manualTerm,invoiceAccess} from '../shared/invoice-access.js';
import {financeQuote} from '../shared/finance-plans.js';

export function financeWorker({health={},store,control,emailPlatform,load,generate,issue,mail,today}){
 let busy=false;
 return async()=>{
  if(busy)return;
  busy=true;
  health.lastRun=new Date().toISOString();
  health.errors=0;health.blocked=0;
  try{
   health.smtp=await emailPlatform.mode()==='smtp';if(!health.smtp)return;
   const {rows}=await store.pool.query(`SELECT f.* FROM finance_subscriptions f JOIN company_documents d ON d.company_id=f.company_id
    WHERE d.kind='finance_v1' AND f.plan IN ('finance_business','finance_pro')
    AND (d.document->'reminders' <> '{}'::jsonb OR d.document->'recurring' @> '[{"automatic":true,"paused":false}]'::jsonb)`);
   for(const raw of rows){
    try{
     const row=manualTerm(raw),id=row.company_id;
     if(row.status!=='active'&&invoiceAccess(row).paymentStatus!=='PENDING_PAYMENT'||(await control.read()).suspended[id])continue;
     const company=await store.company(id);
     if(!company||company.country!=='DE'||company.demoOnly)continue;
     const req={session:{company,user:{}},financeSubscription:{...financeQuote(row.plan,row.seats,row.interval),status:'active',...invoiceAccess(row)},background:true,path:'/api/finance/automation',method:'POST',get:()=>undefined};
     const snapshot=await load(req);
     for(const [docId,actor] of Object.entries(snapshot.reminders||{})){
      const d=snapshot.documents.find(x=>x.id===docId);
      if(!d||!canRemind(d,today()))continue;
      req.session.user.id=actor;req.body={revision:snapshot.revision};
      await mail(req,docId,'reminder');break;
     }
     if(row.plan!=='finance_pro')continue;
     for(const r of snapshot.recurring||[]){
      if(!r.automatic||r.paused||r.nextDate>today())continue;
      const customer=snapshot.contacts.find(c=>c.id===r.template.contactId);
      if(!customer||r.nextDate!==today()||createHash('sha256').update(JSON.stringify([snapshot.profile,customer])).digest('hex')!==r.approval){health.blocked++;continue;}
      req.series=r.id;req.session.user.id=r.approvedBy;req.body={revision:snapshot.revision};
      const draft=await generate(req);
      const docId=draft.result.generated[0];if(!docId)continue;
      req.params={id:docId};req.body={revision:draft.state.revision,confirm:true,taxScopeConfirmed:true,format:'zugferd'};
      const issued=await issue(req,{json:value=>value});
      req.body={revision:issued.state.revision};
      await mail(req,docId,'original');
      break;
     }
    }catch(error){health.errors++;console.error('Finance automation needs review',raw.company_id,error.status||'internal');}
   }
  }catch(error){health.errors++;throw error}finally{busy=false;}
 };
}
