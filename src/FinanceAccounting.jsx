import React,{useEffect,useState} from 'react';
import {ArrowRight,LockKeyhole,PlugZap,Send,Users} from 'lucide-react';
import {api,Button} from './ui';
import {financeHasFeature} from '../shared/finance-plans';
import {contactCountryOptions} from '../shared/contact-countries';
import './finance-accounting.css';

const names={lexware:'Lexware Office',sevdesk:'sevdesk',butler:'BuchhaltungsButler',candis:'Candis'};
const fields={lexware:{key:'API Key'},sevdesk:{key:'API Token · 32'},butler:{client:'API Client',secret:'API Secret',key:'API Key'},candis:{inbox:'Candis Inbox · @candis.io',key:'OAuth Access Token (optional)'}};
function Brand({id}){return <img src={'/integrations/'+id+(id==='butler'?'.png':'.svg')} alt={names[id]}/>}
export function FinanceConnections({L}){
 return <section className="fa-public" id="buchhaltung">
  <span className="fe-eyebrow">BUSINESS & PRO</span>
  <h2>{L('Ihre Buchhaltung direkt angebunden.','','From customer data to accounting.')}</h2>
  <p>{L('Kunden per API übernehmen und ausgestellte E-Rechnungen an die Buchhaltung übergeben. Sie entscheiden bei jedem Beleg.','','Import customers by API and send issued e-invoices to accounting. You choose each document.')}</p>
  <div className="fa-brands">{Object.keys(names).map(id=><article key={id}><Brand id={id}/><b>{id==='candis'?L('E-Mail-Import','','Email import'):'REST API'}</b><p>{id==='candis'?L('An den Candis-Posteingang senden. Belegtyp in Candis prüfen.','','Send to the Candis inbox. Review the document type in Candis.'):L('Kundenimport · Ausgangsbelege','','Customer import · Sales receipts')}</p></article>)}</div>
 </section>;
}
export default function FinanceAccounting({L,s,demo,nav,onState,initial}){
 const tr=(de,en)=>L(de,'',en);
 const [id,pick]=useState('lexware'),[status,setStatus]=useState(null),[notice,say]=useState(''),[busy,wait]=useState(false),[preview,show]=useState(null),[document,select]=useState(initial||'');
 const enabled=!demo&&!!s.subscription?.plan&&financeHasFeature(s.subscription.plan,'accounting');
 const refresh=async()=>setStatus(await api('/finance/accounting'));
 useEffect(()=>{if(enabled)refresh().catch(()=>say(tr('Verbindungen nicht verfügbar.','Connections unavailable.')))},[enabled]);
 const [accounts,setAccounts]=useState(null);
 useEffect(()=>{
   setAccounts(null);
   if(id!=='sevdesk'||!document||!status?.connected.includes(id))return;
   let current=true;
   api('/finance/accounting/sevdesk/accounts',{document}).then(r=>{if(current)setAccounts(r.accounts)}).catch(()=>{if(current)setAccounts([])});
   return ()=>{current=false};
 },[id,document,status]);
 const connected=status?.connected.includes(id),candis=id==='candis';
 const invoices=s.documents.filter(d=>d.kind==='invoice'&&d.status==='issued'&&!d.cancelledBy&&!d.demo&&!d.reversalOf&&d.originals?.some(f=>['zugferd','xrechnung'].includes(f.format)));
 const chosen=invoices.find(v=>v.id===document),prior=status?.history[id+':'+document];
 const errors={
   ACCOUNTING_FILE_LIMIT:tr('Lexware akzeptiert Belege bis 5 MB.','Lexware accepts files up to 5 MB.'),
   ACCOUNTING_AUTH:tr('Zugangsdaten oder Berechtigungen prüfen.','Check credentials or permissions.'),
   ACCOUNTING_RATE:tr('Anfragelimit erreicht. Später erneut versuchen.','Rate limit reached. Try again later.'),
   ACCOUNTING_LIMIT:tr('Importgrenze erreicht. Maximal 500 Kontakte pro Firma.','Import limit reached. Up to 500 contacts per company.'),
   ACCOUNTING_INBOX:tr('Die Adresse muss zu candis.io gehören.','The address must belong to candis.io.'),
   ACCOUNTING_SMTP:tr('SMTP ist nicht eingerichtet.','SMTP is not configured.'),
   ACCOUNTING_TAX:tr('Hier werden nur deutsche Inlandsrechnungen unterstützt.','Only domestic German invoices are supported here.'),
   ACCOUNTING_DUPLICATE:tr('Übertragung gesperrt. Bitte im Zielsystem prüfen.','Transfer blocked. Check the destination.'),
   ACCOUNTING_REVIEW:tr('Status unklar. Zur Sicherheit im Zielsystem prüfen.','Status unclear. Review in the destination system.'),
   FINANCE_VERSION_CONFLICT:tr('Bitte Seite neu laden.','Please reload the page.'),
   FINANCE_INVALID_INPUT:tr('Name, Land und E-Mail prüfen.','Check name, country and email.')
 };
 async function run(action,body={}){
   wait(true);say('');
   try{
     const r=await api('/finance/accounting/'+id+'/'+action,body);
     if(action==='contacts'){show({...r,page:body.page,items:r.items.map(v=>({...v,selected:false}))});return}
     if(action==='import'){onState(r.state);say(r.result.added+tr(' neu · ',' added · ')+r.result.skipped+tr(' bereits vorhanden',' already present'));show(null);return}
     if(action==='delete')show(null);
     say(action==='send'?candis?tr('SMTP angenommen. In Candis als Rechnungsausgang prüfen.','Accepted by SMTP. Check as outbound in Candis.'):tr('Beleg übertragen. Im Zielsystem prüfen.','Transferred. Review in the destination.'):action==='delete'?tr('Zugang gelöscht.','Credentials deleted.'):r.mailOnly?tr('Adresse und SMTP-Konfiguration geprüft. Zustellung nicht getestet.','Address and SMTP settings checked. Delivery not tested.'):tr('Verbindung geprüft.','Connection checked.'));
   }catch(e){say(errors[e.message]||tr('Bitte Eingaben, API-Zugriff und Dienst prüfen.','Check your inputs, API access and service.'))}
   finally{if(['send','connect','delete'].includes(action))await refresh().catch(()=>setStatus(null));wait(false)}
 }
 const update=(idx,changes)=>show({...preview,items:preview.items.map((v,i)=>i===idx?{...v,...changes}:v)});
 const selected=preview?.items.filter(v=>v.selected)||[];
 const countries=React.useMemo(()=>contactCountryOptions(tr('de','en')),[L]);
 return <section className="fa-desk">
 <div className="fa-tabs">{Object.keys(names).map(k=><button type="button" disabled={busy} aria-pressed={k===id} key={k} onClick={()=>{pick(k);show(null);say('')}}><Brand id={k}/><span>{!enabled?<LockKeyhole size={15}/>:status?.connected.includes(k)?'✓':<PlugZap size={16}/>}</span></button>)}</div>
 {notice&&<p role="status">{notice}</p>}
 {!enabled?<div className="panel"><h2>{tr('Verfügbar in Business und Pro','Available with Business and Pro')}</h2><p>{demo?tr('In der Demo bleiben Schlüssel, Import und Versand gesperrt.','Credentials, import and sending are locked in demo mode.'):tr('Ihr aktuelles Paket enthält keine Buchhaltungsanbindung.','Your current package excludes accounting integrations.')}</p><Button onClick={()=>nav('subscription')}>{tr('Pakete ansehen','Compare plans')} <ArrowRight size={16}/></Button></div>:
 <div className="fa-grid"><div className="panel"><h2>{names[id]}</h2><p>{candis?tr('Importadresse aus Candis. Ein optionaler OAuth-Token prüft die Organisation. Versand per E-Mail, kein Kundenabruf.','Candis import address. An optional OAuth token checks the organization. Email delivery only, no customer sync.'):tr('Eigener API-Zugang · AES-256-GCM verschlüsselt.','Your own API credentials · encrypted with AES-256-GCM.')}</p>
 {status&&!connected&&<form key={id} onSubmit={e=>{e.preventDefault();run('connect',Object.fromEntries(new FormData(e.currentTarget)))}}>
 {Object.entries(fields[id]).map(([k,label])=><label key={k}>{label}<input type={k==='inbox'?'email':'password'} required={!(candis&&k==='key')} autoComplete="new-password" name={k} maxLength={id==='sevdesk'?32:2048}/></label>)}
 <Button type="submit" busy={busy}>{tr('Testen & speichern','Test & save')}</Button></form>}
 {connected&&<div className="fa-actions"><Button disabled={busy} onClick={()=>run('test')}>{tr('Verbindung testen','Test connection')}</Button><Button disabled={busy} secondary onClick={()=>{if(confirm(tr('Zugang wirklich löschen?','Delete credentials?')))run('delete')}}>{tr('Schlüssel löschen','Delete credentials')}</Button>
 {!candis&&<Button disabled={busy} secondary onClick={()=>run('contacts',{page:0})}><Users size={16}/>{tr('Kunden synchronisieren','Sync customers')}</Button>}</div>}</div>
 <div className="panel"><h2>{tr('Rechnung an Buchhaltung senden','Send invoice to accounting')}</h2><p>{id==='sevdesk'?tr('sevdesk 2.0 · Einnahme als Entwurf. Wählen Sie ein passendes Erlöskonto.','sevdesk 2.0 · Income draft. Select a matching revenue account.'):id==='lexware'?tr('Einnahmen · Sammelkunde · Inlandsrechnungen','Income · collective customer · domestic invoices'):candis?tr('In Candis den Belegtyp Rechnungsausgang wählen.','Select outbound invoice in Candis.'):tr('Ausgangsrechnung mit Originaldatei','Outgoing invoice with original file')}</p>
 <form key={id+'-send'} onSubmit={e=>{e.preventDefault();if(confirm(chosen.number+' → '+names[id]+'?'))run('send',{document,confirm:true,account:e.currentTarget.elements.account?.value})}}>
 <select aria-label="E-Rechnung" value={document} onChange={e=>select(e.target.value)}><option value="">ZUGFeRD / XRechnung</option>{invoices.map(d=><option key={d.id} value={d.id}>{d.number} · {d.customer.name}</option>)}</select>
 {id==='sevdesk'&&<label>{tr('Erlöskonto','Revenue account')}<select key={document} name="account" required disabled={!accounts?.length}><option value="">{accounts?.length===0?tr('Kein passendes Konto verfügbar','No matching account available'):tr('Konto wählen','Choose account')}</option>{accounts?.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}</select></label>}
 {prior?<strong>{prior.status==='smtp'?'SMTP ✓':prior.status==='sent'?tr('Übertragen','Transferred'):tr('Im Zielsystem prüfen','Check destination')} · {prior.remote}</strong>:<Button type="submit" disabled={!chosen||!connected||busy||(id==="sevdesk"&&!accounts?.length)}><Send size={16}/>{tr('Original senden','Send original')}</Button>}</form></div></div>}
 {enabled&&preview&&<div className="panel"><h2>{tr('Kunden prüfen','Review customers')} · {preview.page+1}</h2><p>{s.contacts.length} / 500 · {tr('Bestehende Kontakte werden nicht überschrieben. Fehlende Länder bitte ergänzen.','Existing contacts are preserved. Add any missing country.')}</p>
 <button disabled={busy} onClick={()=>show({...preview,items:preview.items.map(v=>({...v,selected:true}))})}>{tr('Alle auswählen','Select all')}</button>
 {preview.items.map((v,i)=><div className="fa-row" key={i}><label><input type="checkbox" checked={v.selected} onChange={e=>update(i,{selected:e.target.checked})}/>{v.name} · {v.city} {v.email}</label><select aria-label={v.name} value={v.country} onChange={e=>update(i,{country:e.target.value})}><option value="">{tr('Land wählen','Select country')}</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></div>)}
 <div className="fa-actions"><Button disabled={busy||!selected.length||selected.some(v=>!v.country)} onClick={()=>run('import',{revision:s.revision,items:selected})}>{tr('Importieren','Import')} ({selected.length})</Button>{[-1,1].map(n=><Button secondary key={n} disabled={busy||(n<0?!preview.page:!preview.more)} onClick={()=>run('contacts',{page:preview.page+n})}>{n<0?'←':'→'}</Button>)}</div></div>}
 </section>
}
