import React,{useEffect,useState} from 'react';
import {api,Button,Notice} from './ui';
import {financePlans,financeQuote} from '../shared/finance-plans';

export function FinanceContract({money,L}){
 const [view,set]=useState(null),[busy,wait]=useState(false),[error,fail]=useState(false);
 const [plan,choose]=useState(''),[seats,count]=useState(1),[saved,done]=useState(false);
 const T=(de,en)=>L(de,'',en);
 const date=t=>new Date(t*1000).toLocaleDateString(T('de-DE','en-GB'),{timeZone:'Europe/Berlin',dateStyle:'long'});
 const index=id=>financePlans.findIndex(p=>p.id===id);
 const describe=q=>financePlans[index(q.plan)].name+' · '+q.paidSeats+' '+T('Plätze','seats')+' · '+money(q.chargeCents)+(q.interval==='annual'?T(' / Jahr',' / year'):T(' / Monat',' / month'));
 async function refresh(){
  fail(false);wait(true);
  try{const v=await api('/finance/contract');choose(v.current.plan);count(v.current.paidSeats);set(v)}
  catch{fail(true)}finally{wait(false)}
 }
 useEffect(()=>{refresh()},[]);
 if(error)return <Notice>{T('Vertragsstatus bitte erneut prüfen.','Please check the subscription status again.')} <Button onClick={refresh}>{T('Aktualisieren','Refresh')}</Button></Notice>;
 if(!view)return <p role="status">{T('Vertrag wird geprüft …','Checking subscription …')}</p>;
 const {current,period,end,cancel,pending,used,url,active,external,version}=view;
 const selected=financePlans[index(plan)],q=financeQuote(plan,seats,current.interval);
 const lower=index(plan)<index(current.plan)||q.paidSeats<current.paidSeats||q.chargeCents<current.chargeCents;
 const at=lower?end:period;
 function action(type,title,summary,disabled=false){
  return <Button type="button" busy={busy} secondary={type!=='change'} disabled={disabled} onClick={async()=>{
   if(!window.confirm(summary+'\n'+title+'?'))return;
   wait(true);done(false);
   try{await api('/finance/contract',{version,action:type,confirm:true,plan,seats,amount:q.chargeCents,at:type==='cancel'?end:at});done(true);await refresh()}
   catch{fail(true)}finally{wait(false)}
  }}>{title}</Button>;
 }
 return <section className="fs-billing-grid">
  <section className="fs-team"><span className="fs-kicker">EQUITENSA FINANCE</span>
   <h3>{describe(current)}</h3><p>{used} / {current.paidSeats} {T('Plätze belegt','seats in use')}</p>
   {saved&&<p role="status">{T('Vertrag aktualisiert.','Subscription updated.')}</p>}
   {!active&&<Notice>{T('Zahlungsstatus prüfen.','Check payment status.')} {url&&<a href={url}>{T('Rechnung bei Stripe öffnen','Open Stripe invoice')}</a>}</Notice>}
   {cancel?<p>{T('Gekündigt zum','Ends on')} {date(cancel)}</p>:active&&<p>{T('Nächste Abrechnung','Next billing date')} · {date(period)} · {money(pending?.at===period?pending.chargeCents:current.chargeCents)}</p>}
   {external?<Notice>{T('Bitte kontaktieren Sie den Support.','Please contact support.')}</Notice>:pending?<><p>{date(pending.at)} · {describe(pending)}</p>{action('undo',T('Änderung zurücknehmen','Withdraw change'),describe(current))}</>:cancel?action('resume',T('Kündigung zurücknehmen','Resume subscription'),describe(current)):action('cancel',T('Zum Vertragsende kündigen','Cancel at term end'),date(end))}
  </section>
  {active&&!cancel&&!pending&&!external&&<section className="fs-summary"><h3>{T('Paket & Plätze ändern','Change plan & seats')}</h3>
   <label className="field">{T('Paket','Plan')}<select value={plan} onChange={e=>{choose(e.target.value);count(financePlans[index(e.target.value)].includedSeats)}}>{financePlans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   <label className="field">{T('Plätze inklusive Inhaber','Seats including owner')}<input type="number" disabled={plan==='finance_start'} min={selected.includedSeats} max={1000} value={seats} onChange={e=>count(Math.min(1000,Math.max(selected.includedSeats,Math.trunc(+e.target.value))))}/></label>
   <p>{describe(q)}</p><p>{T('Gültig ab','Effective from')} {date(at)}</p>
   {used>seats&&<Notice>{T('Bitte zuerst Teamplätze freigeben.','Remove team members first.')}</Notice>}
   {action('change',T('Kostenpflichtig ändern','Confirm paid change'),date(at)+' · '+describe(q),used>seats||(seats===current.paidSeats&&plan===current.plan))}
  </section>}
 </section>;
}
