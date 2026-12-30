import {useAdminLang} from './admin-i18n';
import React,{useEffect,useState} from 'react';
import {api,Button,Notice} from './ui';
import './subscription-invoices.css';

const labels={
 name:'Firmenname',address:'Straße und Hausnummer',postalCode:'PLZ',city:'Ort',director:'Geschäftsführung',taxId:'Steuernummer',vatId:'USt-IdNr. (DE)',bank:'Bank',iban:'IBAN',bic:'BIC',email:'Rechnungs-E-Mail',phone:'Telefon (XRechnung)'
};
const types={verify:'Registrierung bestätigen',welcome:'Willkommen',invoice:'Rechnung',paid:'Zahlungsbestätigung',reminder:'Erinnerung · Tag 12'};
const fields={subject:'Betreff',heading:'Überschrift',body:'Nachricht',button:'Schaltfläche',note:'Hinweis'};
const display={open:['Offen','Odprto'],paid:['Bezahlt','Plačano'],late:['Überfällig','Zapadlo'],review:['Prüfen','V pregled'],void:['Storniert','Stornirano']};
function Rows({items,L,mark,english=false}){
 return <div className="sub-list">{!items.length&&<p>{english?'No invoices yet.':L('Noch keine Rechnungen.','Računov še ni.')}</p>}{items.map(i=><article key={i.id}>
  <div><strong>{i.number||i.id}</strong><small>{i.name} · {i.product}</small>{mark&&Object.entries(i.sent||{}).map(([k,at])=><small key={k}>{english?({failed:'Payment failed',invoice:'Invoice',paid:'Receipt',reminder:'Reminder'})[k]:(k==='failed'?'Zahlung fehlgeschlagen':types[k])} · SMTP ✓ {new Date(at).toLocaleString(english?'en-GB':'de-DE')}</small>)}
  {mark&&!i.sent?.invoice&&i.status!=='void'&&<small>{english?'Invoice email pending':'Rechnungsversand ausstehend'}</small>}
  {i.error&&<small role="alert">{i.error}</small>}
  {mark&&i.error&&i.error!=='PAYMENT_FAILED'&&i.status!=='void'&&<button className="text-button" onClick={()=>mark({...i,retry:true})}>{english?'Review & retry':'Prüfen & erneut starten'}</button>}</div>
  <div>{i.gross!=null&&(i.gross/100).toLocaleString(L('de-DE','sl-SI'),{style:'currency',currency:'EUR'})}
    <small>{i.paid?new Date(i.paid*1000).toLocaleDateString(L('de-DE','sl-SI')):i.due&&(english?'Due ':L('Fällig ','Rok '))+i.due}</small></div>
  <span data-state={i.status}>{english?({open:'Open',paid:'Paid',late:'Overdue',review:'Review',void:'Void'})[i.status]:L(...display[i.status])}</span>
  <div>{mark?i.ready&&['open','late'].includes(i.status)&&<button className="text-button" onClick={()=>mark(i)}>{english?'Mark as paid':'Als bezahlt markieren'}</button>:i.ready&&i.status!=='void'&&<>
    <a href={'/api/subscription-invoices/'+i.id+'/pdf'}>PDF · ZUGFeRD</a>
    <a href={'/api/subscription-invoices/'+i.id+'/xml'}>{{xrechnung:'XRechnung',ebinterface:'ebInterface',eslog:'e-SLOG'}[i.format]} XML</a>
  </>}</div>
 </article>)}</div>
}
export function SubscriptionInvoices({L,onAvailability}){
 const [items,setItems]=useState([]),[failed,fail]=useState(false);
 useEffect(()=>{
  let live=true;
  const refresh=()=>api('/subscription-invoices').then(r=>{if(live){setItems(r.items);onAvailability?.(r.invoiceAvailable);fail(false)}}).catch(()=>{if(live)fail(true)});
  refresh();const timer=setInterval(refresh,30000);window.addEventListener('focus',refresh);
  return ()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh)};
 },[onAvailability]);
 return <section className="panel sub-archive"><h2>{L('Abrechnung · Abonnements','Obračun · naročnine')}</h2>{failed?<Notice>{L('Rechnungen nicht verfügbar.','Računi niso na voljo.')}</Notice>:<Rows items={items} L={L}/>}</section>
}
function SalesCheck({T}){
 const [report,setReport]=useState(null),[checking,setChecking]=useState(false),[error,setError]=useState(false);
 const labels={impressum:'Impressum',datenschutz:'Datenschutz',agb:'AGB',avv:'AVV',smtp:'SMTP',
  documents:T('Rechnungsaussteller, Datenbank & Validator','Issuer, database & validator'),
  finance:'Finance',invoices:T('Kauf auf Rechnung','Invoice orders'),backup:T('Backup mit Testwiederherstellung','Backup with restore test'),
  stripe:T('Stripe Live & 5 Jahrespreise','Stripe Live & 5 annual prices'),webhook:T('Aktiver Stripe-Endpunkt & Ereignisse','Active Stripe endpoint & events'),
  signature:T('Live-Ereignis mit aktueller Signatur empfangen','Live event received with current signature')};
 async function check(){
  setChecking(true);setError(false);setReport(null);
  try{setReport(await api('/admin/sales-check'))}catch{setError(true)}finally{setChecking(false)}
 }
 return <section className="panel">
  <h2>{T('Verkaufsstart · Deutschland','Launch checks · Germany')}</h2>
  <p>{T('Prüft die gespeicherte Konfiguration ohne Zahlung oder E-Mail-Versand. Eine Testbestellung bleibt erforderlich.','Checks saved settings without charging or emailing anyone. A test order is still required.')}</p>
  <Button type="button" busy={checking} onClick={check}>{T('Konfiguration prüfen','Check configuration')}</Button>
  {error&&<p role="alert">{T('Prüfung fehlgeschlagen','Check failed')}</p>}
  {report&&<div role="status"><p>{new Date(report.at).toLocaleString()} · {Object.values(report.checks).filter(Boolean).length} / {Object.keys(report.checks).length}</p>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:8}}>
    {Object.entries(report.checks).map(([id,ok])=><div key={id} style={{padding:12,borderRadius:10,background:ok?'#e1f8ef':'#fff3db',color:ok?'#105445':'#774500'}}>{ok?'✓ ':T('Prüfen · ','Review · ')}{labels[id]}</div>)}
   </div>
   {report.endpointError&&<p>{T('Stripe-Endpunkte konnten nicht abgerufen werden.','Unable to retrieve Stripe endpoints.')}</p>}
   {!!report.missing.length&&<p style={{overflowWrap:'anywhere'}}>{T('Fehlende Stripe-Ereignisse','Missing Stripe events')} · {report.missing.join(', ')}</p>}
  </div>}
 </section>
}
export function InvoiceAdmin({data,canWrite,busy,perform,onSaved}){
 const {lang}=useAdminLang(),en=lang==='en',T=(de,english)=>en?english:de;
 const labelEN={name:'Company name',address:'Street and number',postalCode:'Postal code',city:'City',director:'Managing director',taxId:'Tax number',vatId:'VAT ID (DE)',bank:'Bank',iban:'IBAN',bic:'BIC',email:'Billing email',phone:'Phone (XRechnung)'};
 const typeEN={verify:'Verify registration',welcome:'Welcome',invoice:'Invoice',paid:'Payment received',reminder:'Reminder · day 12'};
 const fieldEN={subject:'Subject',heading:'Heading',body:'Message',button:'Button',note:'Note'};
 const [draft,set]=useState(data),[country,region]=useState('DE'),[kind,choose]=useState('invoice'),[password,authorize]=useState(''),[selected,mark]=useState(null),[notice,say]=useState('');
 const account=kind==='verify'?'verification':kind==='welcome'?'welcome':null;
 const entry=account?draft[account][country]:draft.templates[country][kind];
 const change=(key,value)=>{const copy=structuredClone(draft);(account?copy[account][country]:copy.templates[country][kind])[key]=value;set(copy);say('')};
 const save=e=>{e.preventDefault();perform(async()=>{
   const {items,...settings}=draft;
   const result=await api('/admin/invoicing',{...settings,currentPassword:password});
   authorize('');set(result);onSaved(result);say(T('Gespeichert. Änderungen gelten für neue Dokumente und Nachrichten.','Saved for new documents and messages.'));
 })};
 return <div className="invoice-admin"><SalesCheck T={T}/>
 <form onSubmit={save} className="panel">
 <h2>{T('Abrechnung · Kleinunternehmer gemäß § 19 UStG','Invoice issuer · Germany')}</h2>
 <p>Equitensa – ein Produkt von JDAxis.de</p><p>{T('Name des Inhabers als Aussteller angeben. USt-IdNr., Geschäftsführung, Bankname und BIC optional.','Enter the proprietor’s legal name. VAT ID, director, bank name and BIC optional.')}</p>
 <fieldset disabled={!canWrite||busy} className="issuer-grid">
 {Object.entries(en?labelEN:labels).map(([id,label])=><label key={id} className="field">{label}<input required={!['vatId','director','bank','bic'].includes(id)} maxLength={120} type={id==='email'?'email':'text'} value={draft.issuer[id]} onChange={e=>{set({...draft,issuer:{...draft.issuer,[id]:e.target.value}});say('')}}/></label>)}
 </fieldset>
 <h2>{T('E-Mail-Vorlagen','Email templates')}</h2>
 <div className="issuer-grid">
 <label className="field">{T('Land','Country')}<select value={country} onChange={e=>region(e.target.value)}><option value="DE">Deutschland</option></select></label>
 <label className="field">{T('Anlass','Event')}<select value={kind} onChange={e=>choose(e.target.value)}>{Object.entries(en?typeEN:types).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></label>
 </div>
 <small>{account?'{company} · {email} · {brand}':'{number} · {product} · {amount} · {due}'}</small>
 {Object.entries(entry).map(([key,value])=><label className="field" key={key}>{(en?fieldEN:fields)[key]}<textarea disabled={!canWrite||busy} required rows={key==='body'?4:1} maxLength={key==='subject'?180:3000} value={value} onChange={e=>change(key,e.target.value)}/></label>)}
 <details><summary>{T('Vorschau','Preview')}</summary><div className="sub-preview">{Object.values(entry).join('\n\n').replace(/\{(number|product|amount|due|company|brand|email)\}/g,(_,k)=>({number:'RE-123',product:'Equitensa Pay',amount:'790,00 €',due:'2027-01-15',company:'Studio',brand:'Equitensa',email:'studio@example.org'})[k])}</div></details>
 {canWrite&&<><label className="field">{T('Inhaberpasswort','Owner password')}<input type="password" autoComplete="current-password" required value={password} onChange={e=>authorize(e.target.value)}/></label><Button busy={busy} type="submit">{T('Speichern','Save')}</Button></>}
 {notice&&<p role="status">{notice}</p>}
 </form>
 <section className="panel">
  <h2>{T('Betriebsstatus','Operations')}</h2>
  <p>{T('Letzter Abrechnungslauf','Last billing run')} · {data.operations?.lastRun?new Date(data.operations.lastRun).toLocaleString():'—'} · {T('Fehler im E-Mail-Protokoll','Mail log failures')} · {data.operations?.mailErrors||0}</p>
  {data.operations?.finance&&<p>Finance · {data.operations.finance.lastRun||'—'} · {T('Fehler','Errors')} {data.operations.finance.errors||0} · {T('Serien zur Prüfung','Series requiring review')} {data.operations.finance.blocked||0}</p>}
  {data.operations?.lastFailure&&<p role="alert">{T('Letzter Fehler','Last failure')} · {data.operations.lastFailure}</p>}
  <p>Backup & Restore · {data.operations?.backup?.ok&&Date.now()-Date.parse(data.operations.backup.at)<93600000?'✓':T('Prüfen','Review')} · {data.operations?.backup?.at||'—'}</p>
  <h2>{T('Automatischer Rechnungsversand','Automatic invoice delivery')}</h2>
  <div style={{display:'flex',flexWrap:'wrap',gap:10}}>{[
    ['SMTP',data.mailMode==='smtp'],
    [T('Aussteller, Datenbank, Validator & SMTP','Issuer, database, validator & SMTP'),data.documentsReady],
    [T('Kauf auf Rechnung · 14 Tage','Invoice orders · 14 days'),data.invoiceEnabled&&data.documentsReady]
  ].map(([label,ok])=><span key={label} style={{padding:'9px 13px',borderRadius:12,background:ok?'#e1f8ef':'#fff3db',color:ok?'#11634e':'#825205'}}>{ok?'✓ ':'○ '}{label}</span>)}</div>
  <p>{T('Erfordert zusätzlich Stripe Live und aktive Webhooks. Offene Rechnungen enthalten einen EPC-QR-Code. Bei bestätigter Stripe-Zahlung erhält der Kunde die bezahlte Rechnung ohne Zahlungsaufforderung.','Also requires Stripe Live and active webhooks. Open invoices include an EPC QR code. Confirmed Stripe payments receive a paid invoice without payment instructions.')}</p>
  </section>
 <section className="panel"><h2>{T('Ausgestellte Rechnungen','Issued invoices')}</h2>
 <Rows items={data.items} english={en} L={de=>de} mark={i=>{if(canWrite){mark(i);authorize('')}}}/>
 {selected&&<form onSubmit={e=>{e.preventDefault();perform(async()=>{
  await api('/admin/invoicing/'+selected.id+(selected.retry?'/retry':'/paid'),{currentPassword:password,checked:true,attempt:selected.attempt, sending:selected.sending||null});
  mark(null);authorize('');say(selected.retry?T('Neu eingeplant.','Requeued.'):T('Zahlung bei Stripe bestätigt. Der Beleg wird aktualisiert.','Payment confirmed in Stripe. The invoice is being updated.'));onSaved(await api('/admin/invoicing'));
 })}}><strong>{selected.number} · {selected.retry?T('SMTP-Protokoll geprüft und kein Versand erfolgt?','Checked SMTP logs and confirmed no delivery?'):T('Zahlung auf dem Bankkonto geprüft?','Confirmed on the bank statement?')}</strong>
 <label className="field">{T('Inhaberpasswort','Owner password')}<input type="password" required value={password} onChange={e=>authorize(e.target.value)}/></label>
 <Button busy={busy} type="submit">{selected.retry?T('Erneut starten','Retry'):T('Zahlung bei Stripe bestätigen','Confirm payment in Stripe')}</Button> <button type="button" className="text-button" onClick={()=>{mark(null);authorize('')}}>{T('Abbrechen','Cancel')}</button></form>}
 </section></div>
}
