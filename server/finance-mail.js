import {randomUUID} from 'node:crypto';
import {originalFiles} from './finance-delivery.js';

const reject=(message,status=409)=>{throw Object.assign(Error(message),{status})};
export const recipientOk=value=>typeof value==='string'&&value.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(value);
export const balance=d=>d.grossCents-d.payments.reduce((sum,p)=>sum+p.amountCents,0);
export const canRemind=(d,date)=>d.kind==='invoice'&&d.status==='issued'&&!d.cancelledBy&&d.dueDate<date&&balance(d)>0;
export function financeMailer({store,vault,emailPlatform,today,load,mutate}){
 return async function send(req,id,kind){
   if(await emailPlatform.mode()!=='smtp')reject('FINANCE_SMTP_REQUIRED',503);
   const company=req.session.company.id,state=await load(req),d=state.documents.find(x=>x.id===id);
   if(!d||d.demo||d.cancelledBy||d.status!=='issued'||!['invoice','offer'].includes(d.kind))reject('FINANCE_NOT_SENDABLE');
   const reminder=kind==='reminder',to=d.customer.email;
   if(!recipientOk(to))reject('FINANCE_CUSTOMER_EMAIL_REQUIRED',400);
   if(reminder&&!canRemind(d,today()))reject('FINANCE_REMINDER_NOT_ALLOWED');
   const files=await originalFiles(vault,company,d);
   const label=d.kind==='offer'?'Angebot':'Rechnung';
   const amount=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format((reminder?balance(d):d.grossCents)/100);
   const subject=(reminder?'Zahlungserinnerung · ':'')+label+' '+d.number;
   const body=reminder?'Für die Rechnung '+d.number+' ist noch ein Betrag von '+amount+' offen. Falls Sie bereits gezahlt haben, betrachten Sie diese Nachricht bitte als gegenstandslos.':'anbei erhalten Sie unser Dokument „'+subject+'“ über '+amount+'.';
   const text='Guten Tag,\n\n'+body+'\n\nFreundliche Grüße\n'+d.issuer.name+'\n'+(d.issuer.email||'');
   const event={id:randomUUID(),channel:'smtp',kind,recipient:to,sentAt:new Date().toISOString(),reference:'pending'};
   await mutate(req,s=>{
     const doc=s.documents.find(x=>x.id===id);
     doc.deliveries??=[];
     const prior=doc.deliveries.findLast(e=>e.channel==='smtp'&&e.kind===kind);
     const retry=req.body?.retryId;
     if(prior||retry){
       if(!prior||prior.id!==retry||req.background||req.financeMember||req.body.checked!==true||
          !(prior.reference==='unknown'||prior.reference==='pending'&&Date.parse(prior.sentAt)<Date.now()-600000))reject('FINANCE_ALREADY_SENT');
       event.retryOf=prior.id;
     }
     doc.deliveries.push(event);
     if(reminder&&s.reminders)delete s.reminders[id];
     return event;
   });
   let status='unknown';
   try{
     const result=await emailPlatform.sendBilling({subject,text,html:'<div style="font:16px/1.6 sans-serif;white-space:pre-line">'+text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</div>',attachments:files.map(f=>({filename:f.filename,content:f.bytes,contentType:f.mime}))},{kind:'finance_'+kind,country:'DE',to});
     if(result.status==='accepted')status='accepted';
   }catch{/* An uncertain handoff must never trigger automatic resending. */}
   return store.mutateFinance(company,state,s=>{
     const item=s.documents.find(x=>x.id===id).deliveries.find(e=>e.id===event.id);
     item.reference=status;s.revision++;
     return {state:s,result:item};
   });
 };
}
