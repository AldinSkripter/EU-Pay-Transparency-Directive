import React,{useEffect,useState} from 'react';
import {api,Button,Notice,Field} from './ui';
import './finance-tools.css';

export function Team({L,subscription}){
 const [members,set]=useState([]),[email,change]=useState(''),[role,choose]=useState('editor'),[status,message]=useState(''),[busy,wait]=useState(false);
 const tr=(d,e)=>L(d,'',e);
 useEffect(()=>{api('/finance/team').then(set).catch(()=>message(tr('Team nicht verfügbar','Team unavailable')))},[]);
 async function update(email,role){
  wait(true);
  try{
   const r=await api('/finance/team',{email,role});set(r.members);change('');
   message(role==='remove'?tr('Zugriff entfernt','Access removed'):r.notified?tr('Einladung gesendet','Invitation sent'):tr('Zugriff erteilt. E-Mail nicht gesendet, bitte persönlich informieren.','Access granted. Email not sent, please notify the member.'));
  }catch{message(tr('Bitte E-Mail und freie Plätze prüfen.','Check email and free seats.'))}finally{wait(false)}
 }
 return <section className="finance-card ft-team">
  <h2>Team · {1+members.length} / {subscription.paidSeats}</h2>
  <p>{tr('Ein Platz pro Person, inklusive Inhaber. Zugriff nur mit bestätigter E-Mail. Bearbeiter erstellen Entwürfe und erfassen Zahlungen. Buchhaltung darf lesen und exportieren.','One seat per person including owner. Verified email required. Editors prepare drafts and record payments. Accountants can read and export.')}</p>
  {members.map(m=><div key={m.email}><span>{m.email} · {m.role}</span><Button secondary busy={busy} onClick={()=>update(m.email,'remove')}>{tr('Entfernen','Remove')}</Button></div>)}
  {members.length+1<subscription.paidSeats&&<form onSubmit={e=>{e.preventDefault();update(email,role)}}>
   <Field required type="email" label="E-Mail" value={email} onChange={e=>change(e.target.value)}/>
   <select aria-label={tr('Rolle','Role')} value={role} onChange={e=>choose(e.target.value)}><option value="editor">{tr('Bearbeiter','Editor')}</option><option value="accountant">{tr('Buchhaltung','Accountant')}</option></select>
   <Button busy={busy}>{tr('Zugriff erteilen & einladen','Grant access and invite')}</Button>
  </form>}
  {status&&<Notice>{status}</Notice>}
 </section>
}

export function Spaces({spaces,L}){
 if(!spaces.length&&!new URLSearchParams(location.search).has('workspace'))return null;
 return <section className="finance-card ft-team"><strong>{L('Arbeitsbereich wechseln','','Switch workspace')}</strong>
 <div><a href="/finance">{L('Eigene Firma','','My company')}</a>{spaces.map(s=><a key={s.id} href={'/finance?workspace='+s.id}>{s.name} · {s.role}</a>)}</div></section>
}

export function Dispatch({d,L,busy,send,reminders,enabled}){
 if(!send||d.status!=='issued'||d.cancelledBy||!['invoice','offer'].includes(d.kind)||!d.customer.email)return null;
 const tr=(d,e)=>L(d,'',e);
 const sent=kind=>d.deliveries?.findLast(e=>e.channel==='smtp'&&e.kind===kind);
 const label=e=>e.reference==='accepted'?tr('Vom Mailserver angenommen','Accepted by mail server'):tr('Versandstatus prüfen','Check send status');
 return <div className="ft-dispatch">
  {['original','reminder'].map(kind=>{
   const prev=sent(kind);
   if(!prev||!(prev.reference==='unknown'||prev.reference==='pending'&&Date.parse(prev.sentAt)<Date.now()-600000))return null;
   return <Button key={kind} secondary busy={busy} onClick={()=>window.confirm(tr('SMTP-Protokoll geprüft und kein Versand erfolgt?','Checked SMTP logs and confirmed no delivery?'))&&send(d,'send',{confirm:true,retryId:prev.id,retryKind:kind,checked:true})}>{kind==='original'?tr('Original erneut senden','Retry original'):tr('Erinnerung erneut senden','Retry reminder')}</Button>;
  })}
  {sent('original')?<span>{label(sent('original'))} · {d.customer.email}</span>:<Button secondary busy={busy} onClick={()=>window.confirm(d.number+' → '+d.customer.email+'?')&&send(d,'send',{confirm:true})}>{tr('Original senden','Send original')} · {d.customer.email}</Button>}
  {reminders&&d.kind==='invoice'&&d.grossCents>d.payments.reduce((a,p)=>a+p.amountCents,0)&&(sent('reminder')?<span>{tr('Erinnerung','Reminder')} · {label(sent('reminder'))}</span>:<label><input type="checkbox" checked={!!enabled} disabled={busy} onChange={e=>send(d,'reminder',{enabled:e.target.checked})}/> {tr('Einmal per E-Mail erinnern, wenn nach Fälligkeit noch offen','Send one email reminder if overdue')}</label>)}
 </div>
}

export function Cashflow({s,money,L}){
 const [year,set]=useState(new Date().getFullYear());
 const rows=Array.from({length:12},()=>[0,0,0]);
 function add(date,index,cents){if(+date?.slice(0,4)===year)rows[+date.slice(5,7)-1][index]+=cents}
 for(const d of s.documents)if(d.status==='issued'&&d.kind==='invoice'&&!d.cancelledBy){
   add(d.issueDate,0,d.grossCents);
   for(const p of d.payments)add(p.paidOn,1,p.amountCents);
 }
 for(const e of s.expenses)add(e.incurredOn,2,e.amountCents);
 const total=rows.reduce((a,r)=>a.map((v,i)=>v+r[i]),[0,0,0]);
 return <section className="finance-card ft-ledger">
  <div className="finance-section-head"><h2>{L('Finanzüberblick','','Financial overview')}</h2><div><button onClick={()=>set(year-1)}>‹</button> {year} <button onClick={()=>set(year+1)}>›</button></div></div>
  <p>{L('Brutto · Erfasste Zahlungen abzüglich Ausgaben nach Belegdatum. Keine Bankbewegungs- oder Gewinnrechnung.','','Gross · Recorded payments less expenses by receipt date. Not a bank statement or profit calculation.')}</p>
  <div><table><thead><tr>{[year,L('Fakturiert','','Invoiced'),L('Eingänge','','Received'),L('Ausgaben','','Expenses'),L('Differenz','','Difference')].map(t=><th key={t}>{t}</th>)}</tr></thead>
  <tbody>{[...rows,total].map(([a,b,c],i)=><tr key={i}><th>{i===12?'Σ':String(i+1).padStart(2,'0')}</th><td>{money(a)}</td><td>{money(b)}</td><td>{money(c)}</td><td style={{color:b>=c?'#08735f':'#a02b45'}}>{money(b-c)}</td></tr>)}</tbody></table></div>
 </section>
}

export function Feed({s,L,busy,run,save}){
 const [banks,set]=useState([]),[bank,choose]=useState(''),[result,show]=useState(null);
 const tr=(d,e)=>L(d,'',e);
 return <section className="finance-card ft-team">
  <h2>GoCardless · {tr('Bankumsätze','Bank transactions')}</h2>
  <p>{tr('Gebuchte EUR-Umsätze nach Bankfreigabe abrufen. Nicht zusätzlich als CSV importieren. Trennen entfernt die lokale Verbindung. Widerruf bei Ihrer Bank.','Retrieve booked EUR transactions after bank authorisation. Avoid duplicate CSV imports. Disconnect removes the local link. Revoke consent at your bank.')}</p>
  {s.feed?<div><strong>{s.feed.institution_id}</strong><Button busy={busy} onClick={()=>run(async()=>show(await save('/bank/feed/sync',{})))}>{tr('Umsätze abrufen','Fetch transactions')}</Button><Button secondary busy={busy} onClick={()=>run(()=>save('/bank/feed/disconnect',{}))}>{tr('Trennen','Disconnect')}</Button></div>:banks.length?<div>
  <select value={bank} aria-label="Bank" onChange={e=>choose(e.target.value)}><option value="">Bank</option>{banks.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
  <Button disabled={!bank} busy={busy} onClick={()=>run(async()=>location.assign((await api('/finance/bank/feed/connect',{bank,revision:s.revision})).url))}>{tr('Zur Bankfreigabe','Authorise at bank')}</Button>
  </div>:<Button busy={busy} onClick={()=>run(async()=>set(await api('/finance/bank/feed/banks',{})))}>{tr('Bank auswählen','Select bank')}</Button>}
  {result&&<p>{result.imported} {tr('neu','new')} · {result.skipped} {tr('bereits vorhanden','already imported')}</p>}
 </section>
}
