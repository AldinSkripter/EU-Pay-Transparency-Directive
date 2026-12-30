import React,{useState} from 'react';
import {Mail,Building2,Send} from 'lucide-react';
import {api,Button} from './ui';
import {customerMail} from '../shared/customer-mail';
import './customer-desk.css';

export default function CustomerDesk({data,lang,perform,busy,setNotice,onSaved}){
 const tr=(de,en)=>lang==='de'?de:en;
 const [kind,choose]=useState('invite'),[plan,setPlan]=useState('starter'),[subject,setSubject]=useState(''),[body,setBody]=useState(''),[warning,warn]=useState('');
 const invite=kind==='invite',promo=kind==='promotion',item=data.plans.find(p=>p.id===plan);
 const errors={
   EMAIL_EXISTS:tr('Diese Adresse hat bereits ein Konto.','An account already exists.'),
   RECIPIENT_UNKNOWN:tr('Kein bestätigtes Firmenkonto mit dieser Adresse.','No verified customer with this address.'),
   OPT_IN_REQUIRED:tr('Keine Einwilligung für Werbung. Versand gesperrt.','No marketing consent. Sending blocked.'),
   INVITE_PENDING:tr('Einladung bereits offen. Widerrufen Sie diese zuerst.','Revoke the pending invitation first.')
 };
 const send=e=>{
   e.preventDefault();
   const form=e.currentTarget,fields=Object.fromEntries(new FormData(form));
   const revoke=fields.id;
   warn('');
   perform(async()=>{
     try{
       const result=await api('/admin/desk/'+(revoke?'revoke':'send'),revoke?fields:{...fields,kind});
       form.reset();setSubject('');setBody('');
       setNotice(revoke?tr('Einladung widerrufen.','Invitation revoked.'):result.status==='local'?tr('Nur im lokalen Postausgang.','Local outbox only.'):tr('Vom Mailserver angenommen.','Accepted by the mail server.'));
       if(invite)onSaved(await api('/admin/desk'));
     }catch(err){if(!errors[err.message])throw err;warn(errors[err.message]);}
   });
 };
 const password=<label>{tr('Ihr Admin-Passwort','Your admin password')}<input type="password" name="currentPassword" autoComplete="current-password" required/></label>;
 return <div className="customer-desk">
   <div className="desk-tabs">{['invite','service','promotion'].map((k,i)=><button key={k} disabled={busy} aria-pressed={kind===k} onClick={()=>{choose(k);warn('');setBody('');setSubject('')}}>{i?<Mail size={17}/>:<Building2 size={17}/>}{[tr('Firma anlegen','Create company'),tr('Servicemail','Service email'),tr('Werbung','Promotion')][i]}</button>)}</div>
   {warning&&<p role="alert">{warning}</p>}
   <div className="desk-layout">
    <form key={kind} className="panel" onSubmit={send}>
     <h2>{invite?tr('Firmenkonto einladen','Invite a company'):tr('Nachricht verfassen','Compose message')}</h2>
     {invite&&<label>{tr('Firmenname','Company name')}<input required maxLength={180} name="name"/></label>}
     <label>{tr('Geschäftliche E-Mail','Business email')}<input type="email" name="email" required autoComplete="off" maxLength={255}/></label>
     {invite?<label>{tr('Paket für 12 Monate','Plan for 12 months')}<select name="plan" value={plan} onChange={e=>setPlan(e.target.value)}>{data.plans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>:<>
      <label>{tr('Betreff','Subject')}<input required value={subject} onChange={e=>setSubject(e.target.value)} name="subject" maxLength={140}/></label>
      <label>{tr('Nachricht','Message')}<textarea required name="body" rows={7} maxLength={6000} value={body} onChange={e=>setBody(e.target.value)}/></label>
     </>}
     {password}
     <label className="desk-check"><input type="checkbox" required/>{invite?tr('Kostenfreien Zugang ohne Rechnung und Verlängerung gewähren.','Grant free access without an invoice or renewal.'):promo?tr('Angebot nur mit Einwilligung senden.','Send offer only with consent.'):tr('Nur kontobezogene Informationen, keine Werbung.','Account information only, no advertising.')}</label>
     {data.mode==='unconfigured'?<p role="alert">{tr('Zuerst SMTP einrichten.','Configure SMTP first.')}</p>:invite&&!data.legal?<p role="alert">{tr('Zuerst Rechtstexte veröffentlichen.','Publish legal documents first.')}</p>:<Button type="submit" busy={busy}><Send size={16}/>{invite?tr('Einladung senden','Send invitation'):tr('E-Mail senden','Send email')}</Button>}
    </form>
    <div><div className="desk-note"><small>EQUITENSA &nbsp; / &nbsp; {data.mode.toUpperCase()}</small>
     <h2>{invite?item?.name:tr('Vorschau','Preview')}</h2>
     {invite?tr('Der Link gilt 48 Stunden. Die Kontaktperson wählt ihr Passwort und bestätigt die Verträge. Erst dann beginnen die 12 Monate.','The link expires in 48 hours. The 12 months start once the recipient sets a password and accepts the agreements.'):promo?tr('Nur bestätigte Konten mit aktiver Werbeeinwilligung. Abmeldelink inklusive.','Verified accounts with active marketing consent only. Includes unsubscribe link.'):tr('Ein bestätigtes Firmenkonto pro Nachricht.','One verified customer per message.')}
    </div>
    {!invite&&<iframe sandbox="" title={tr('Vorschau','Preview')} srcDoc={customerMail(subject||'Betreff',body||'…',promo?'Angebot':'Kundenservice',promo?{label:'Werbung abbestellen',url:'#'}:null,'Equitensa · '+location.origin+'/impressum\n'+location.origin+'/datenschutz').html}/>}
    {invite&&<section className="panel"><h3>{tr('Offene Einladungen','Pending invitations')} · {data.pending.length}</h3>
     {data.pending.map(v=><details key={v.id}><summary>{v.name} · {data.plans.find(p=>p.id===v.plan)?.name}</summary><form onSubmit={send}><input type="hidden" name="id" value={v.id}/>{v.email} · {new Date(v.expires).toLocaleString(lang)}{password}<Button secondary busy={busy} type="submit">{tr('Einladung widerrufen','Revoke invitation')}</Button></form></details>)}
    </section>}</div>
   </div>
 </div>;
}