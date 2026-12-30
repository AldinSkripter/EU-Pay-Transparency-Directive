import HrLogo from './HrLogo';
import {uploadPayFile,preparePayFile,cancelPayUpload} from './pay-upload';
import PayUploadProgress from './PayUploadProgress';
import React,{useEffect,useState} from 'react';
import {LockKeyhole,Download,Check,ArrowRight,Trash2,RefreshCw} from 'lucide-react';
import {api,Button,Notice,download} from './ui';
import {columns,connectors,layouts,sampleFile,templateMapping} from '../shared/hr-import';
import './hr-connectors.css';

export function FileLayouts({L,headers,apply}){
  const [selected,setSelected]=useState(layouts[0].id);
  const detected=headers&&layouts.find(l=>templateMapping(l,headers));
  const layout=detected||layouts.find(l=>l.id===selected);
  return <section className="hr-layouts">
    <strong>{L('Jahresimport · Vorlagen','Letni uvoz · Predloge')}</strong>
    <div className="button-row">
      <select aria-label={L('Vorlage','Predloga')} disabled={!!detected} value={layout.id} onChange={e=>setSelected(e.target.value)}>
        {layouts.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <Button secondary onClick={()=>download(sampleFile(layout),'Equitensa-'+layout.id+'.csv')}><Download size={15}/>{L('Beispiel-CSV','Primer CSV')}</Button>
      {detected&&<Button onClick={()=>apply(templateMapping(layout,headers))}><Check size={15}/>{L('Spalten zuordnen','Preslikaj stolpce')}</Button>}
    </div>
    <small>{detected?L('Vorlage erkannt. Bitte Eingruppierung prüfen.','Predloga prepoznana. Preverite razvrstitev.'):L('Equitensa-Beispiele für Jahreswerte. Passende Spalten werden in der Vorschau erkannt.','Primeri Equitensa za letne podatke. Ustrezni stolpci se prepoznajo v predogledu.')}</small>
  </section>;
}

export default function HrConnectors({L,onBuy,year,onUseBatch}){
  const [info,update]=useState(null),[selected,select]=useState(null),[busy,wait]=useState(false);
  const [rows,setRows]=useState(null),[message,notify]=useState(''),[error,warn]=useState('');
  const base='/integrations/direct';
  const load=()=>api(base).then(update);
  useEffect(()=>{load().catch(()=>warn(L('HR-API nicht verfügbar','HR-API ni na voljo')));},[]);
  const [id,name,client,secret]=connectors.find(c=>c[0]===selected)||[];
  const saved=info?.connected.includes(id);
  async function run(action,body={}){
    wait(true);warn('');notify('');
    let upload;
    try{
      if(action==='annual'){
        upload=await uploadPayFile(body.file);
        body.file=upload;
        await preparePayFile(body);
      }
      const data=await api(base+'/'+id+'/'+action,body);
      if(action==='annual'){
        const source=new Map(data.records.map(r=>[r.internal_id,r]));
        if(source.size!==rows.length||rows.some(r=>!source.has(r.internal_id)))throw new Error('HR_IDS');
        setRows(rows.map(row=>{
          const merged={...row};
          for(const [k,v] of Object.entries(source.get(row.internal_id)))if(v)merged[k]=v;
          return merged;
        }));
        notify(L('Jahreswerte ergänzt. Alle IDs stimmen überein.','Letni podatki dopolnjeni. Vsi ID-ji se ujemajo.'));
        return;
      }
      if(action==='stage'){onUseBatch(data.batch);return;}
      if(action==='sync'){setRows(data.rows);return;}
      if(action!=='test'){await load();setRows(null);}
      notify(action==='delete'?L('Schlüssel gelöscht','Ključ izbrisan'):action==='test'?L('Verbindung erfolgreich','Povezava deluje'):L('Geprüft und verschlüsselt gespeichert','Preverjeno in šifrirano shranjeno'));
    }catch(e){
      const messages={
        HR_IDS:L('IDs stimmen nicht vollständig überein. Keine Änderung.','ID-ji se ne ujemajo v celoti. Brez sprememb.'),
        HR_ANNUAL_INVALID:L('Eindeutige IDs, Jahresgrundgehalt und bezahlte Stunden erforderlich. Datei und Zeitraum prüfen.','Zahtevani so enolični ID-ji, letna osnova in plačane ure. Preverite datoteko in obdobje.'),
        HR_ACCESS_DENIED:L('Zugang und Leserechte prüfen.','Preverite dostop in pravice za branje.'),
        HR_UPGRADE:L('Aktives Paket ab Growth erforderlich.','','Requires an active Growth plan or higher.'),
        HR_RATE_LIMIT:L('Anbieterlimit erreicht. Später erneut versuchen.','Omejitev ponudnika. Poskusite pozneje.'),
        HR_EMPTY:L('Keine Beschäftigten sichtbar.','Ni vidnih zaposlenih.'),
        HR_UNMATCHED:L('Vergütungsdaten ohne zugehörige Person. Zugriffsrechte prüfen.','Plačilo brez ustreznega zaposlenega. Preverite dostop.'),
        HR_LIMIT:L('Zu viele Daten. Bitte Dateiimport nutzen.','Preveč podatkov. Uporabite datoteko.'),
        HR_INCOMPLETE:L('Alle Pflichtfelder prüfen.','Preverite vsa obvezna polja.'),
        INGEST_QUEUE_FULL:L('Offene Lieferungen zuerst bearbeiten.','Najprej obdelajte odprte pošiljke.')
      };
      warn(messages[e.message]||L('Vorgang fehlgeschlagen. Zugang, Berechtigungen und Anbieter prüfen.','Postopek ni uspel. Preverite dostop, dovoljenja in ponudnika.'));
    }finally{if(upload)await cancelPayUpload(upload.uploadId).catch(()=>{});wait(false)}
  }
  return <section className="panel hr-connect">
    <div className="panel-title"><h2>HR-API</h2><strong>Growth · Scale · Enterprise</strong></div>
    <p>{L('Stammdaten abrufen und vor dem Jahresimport prüfen. Ihr Anbieter muss API-Zugriff erlauben.','Pridobite matične podatke in jih preverite pred letnim uvozom. Ponudnik mora omogočiti dostop do API-ja.')}</p>
    <div className="hr-choices">{connectors.map(([code,label])=><button key={code} disabled={!info||busy||!!rows} aria-pressed={id===code} onClick={()=>{select(code);notify('');warn('')}}>
      <HrLogo id={code} name={label}/>{info?.connected.includes(code)?<Check size={16}/>:info?.enabled?<ArrowRight size={16}/>:<LockKeyhole size={15}/>}
    </button>)}</div>
    {id&&!info.enabled&&<div className="button-row"><span>{L('Für '+name+' benötigen Sie mindestens Growth. Der Dateiimport bleibt verfügbar.','Za '+name+' potrebujete Growth ali Scale. Uvoz datotek ostane na voljo.','Growth or higher is required for '+name+'. You can still import files.')}</span>
      <Button onClick={onBuy}>{L('Pakete ansehen','Poglej pakete')}</Button></div>}
    {id&&info.enabled&&!saved&&<form key={id} autoComplete="off" onSubmit={e=>{
      e.preventDefault();const form=e.currentTarget,fields=new FormData(form);
      const action=e.nativeEvent.submitter?.value==='save'?'save':'test';
      run(action,{client:fields.get('client')||'',secret:fields.get('secret'),oauth:fields.get('oauth')==='yes'});
      if(action==='save')form.reset();
    }}>
      {id==='factorial'&&<label>Factorial<select name="oauth"><option value="yes">OAuth 2.0 · Company access token</option><option value="no">{L('API Key · nur firmenintern','API Key · samo za interno uporabo')}</option></select><small>{L('Marketplace erfordert OAuth. Abgelaufene Tokens neu hinterlegen.','Marketplace zahteva OAuth. Zamenjajte potekle žetone.')}</small></label>}
      {client&&<label>{client}<input name="client" autoComplete="off" required maxLength={255} placeholder={id==='bamboohr'?'acme':client}/></label>}
      <label>{secret}<input name="secret" type="password" autoComplete="new-password" required maxLength={4096}/></label>
      <div className="button-row"><Button type="submit" value="test" secondary disabled={busy}>{L('Verbindung testen','Preizkusi povezavo')}</Button>
      <Button type="submit" value="save" busy={busy}>{L('Prüfen & speichern','Preveri in shrani')}</Button></div>
    </form>}
    {saved&&!rows&&<div className="button-row">{info.enabled&&<>
      <Button secondary disabled={busy} onClick={()=>run('test')}>{L('Verbindung testen','Preizkusi povezavo')}</Button>
      <Button busy={busy} onClick={()=>run('sync',{year})}><RefreshCw size={15}/>{L('Synchronisieren','Sinhroniziraj')}</Button></>}
      <Button secondary disabled={busy} onClick={()=>{if(confirm(name+' · '+L('Schlüssel löschen?','Izbrišem ključ?')))run('delete')}}><Trash2 size={15}/>{L('Schlüssel löschen','Izbriši ključ')}</Button>
    </div>}
    {rows&&<StaffReview {...{rows,setRows,L,year,busy,run}}/>}
    {message&&<Notice tone="success">{message}</Notice>}{error&&<Notice tone="error">{error}</Notice>}
  </section>;
}

function StaffReview({rows,setRows,L,year,busy,run}){
  const [page,setPage]=useState(0);
  const labels=L(['ID','Geschlecht','Tätigkeit','Kategorie','Grundentgelt €','Zulagen €','Bezahlte Stunden','Std./Woche'],['ID','Spol','Delovno mesto','Kategorija','Osnova €','Dodatki €','Plačane ure','Ur/teden'],['ID','Gender','Job','Category','Base pay €','Allowances €','Paid hours','Hours/week']);
  const missing=rows.filter(r=>columns.some(k=>!r[k].trim())).length;
  return <div>
    <h3>{year} · {rows.length} {L('Personen','oseb')}</h3>
    <Notice>{L('Prüfen Sie Firma, Personenkreis und Jahr. Ergänzen Sie tatsächliche Jahreswerte in EUR, bei keinen Zulagen 0. Vertragswerte sind nur Hinweise und werden nicht übernommen.','Preverite podjetje, osebe in leto. Dopolnite dejanske letne zneske v EUR, brez dodatkov vpišite 0. Pogodbene vrednosti so zgolj informativne.')}</Notice>
    <PayUploadProgress L={L}/>
    <details className="hr-layouts"><summary>{L('Jahresdatei per ID ergänzen','Dopolni z letno datoteko po ID')}</summary>
      <p>{L('Identische IDs erforderlich. Nicht leere Dateifelder ersetzen die angezeigten Werte. Ein Tabellenblatt verwenden.','Zahtevani so enaki ID-ji. Neprazna polja datoteke nadomestijo prikazane vrednosti. Uporabite en list.')}</p>
      <input type="file" accept=".csv,.xlsx,.xml,.json" disabled={busy} onChange={e=>{
        const file=e.target.files[0];e.target.value='';if(!file)return;
        run('annual',{year,file});
      }}/>
    </details>
    <div className="table-scroll"><table><thead><tr>{labels.map(label=><th key={label}>{label}</th>)}<th>{L('API-Referenzen (Rohwerte)','API (izvirne vrednosti)')}</th></tr></thead>
      <tbody>{rows.slice(page*15,page*15+15).map((r,i)=><tr key={r.internal_id}>
        {columns.map((k,j)=><td key={k}>{j===0?r[k]:<input aria-label={labels[j]+' '+r.internal_id} value={r[k]} maxLength={255} disabled={busy}
          onChange={e=>{const next=rows.slice();next[page*15+i]={...r,[k]:e.target.value};setRows(next)}}/>}</td>)}
        <td>{r.references.map((v,n)=><div key={n}>{[v.start,v.end,v.amount,v.currency,v.period].filter(Boolean).join(' · ')}</div>)}</td>
      </tr>)}</tbody></table></div>
    <div className="button-row">
      <Button secondary disabled={!page} onClick={()=>setPage(page-1)}>←</Button>{page+1} / {Math.ceil(rows.length/15)}
      <Button secondary disabled={(page+1)*15>=rows.length} onClick={()=>setPage(page+1)}>→</Button>
      <Button secondary disabled={busy} onClick={()=>setRows(null)}>{L('Verwerfen','Zavrzi')}</Button>
      <Button disabled={missing>0} busy={busy} onClick={()=>run('stage',{year,records:rows.map(r=>Object.fromEntries(columns.map(k=>[k,r[k]])))})}>{missing?missing+' '+L('unvollständig','nepopolnih'):L('Zur Importprüfung','Preveri uvoz')}</Button>
    </div>
  </div>
}
