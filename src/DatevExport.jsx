import {financeUrl} from './finance-scope';
import React,{useState} from 'react';
export default function DatevExport({documents,L}){
 const docs=documents.filter(d=>d.status==='issued'&&d.kind!=='offer');
 const periods=[...new Set(docs.map(d=>d.issueDate.slice(0,7)))].sort().reverse();
 const [period,choose]=useState(periods[0]),[error,show]=useState(false);
 const keys=[...new Set(docs.filter(d=>d.issueDate.startsWith(period)).flatMap(d=>d.taxes.map(t=>d.taxTreatment+'_'+t.rate)))];
 async function download(e){
  e.preventDefault();show(false);
  const fields=new FormData(e.currentTarget),summary=e.nativeEvent.submitter.value==='summary',accounts={};
  for(const key of keys)accounts[key]=Object.fromEntries(['debtor','revenue','bu'].map(k=>[k,fields.get(key+k)]));
  try{
   const r=await fetch(financeUrl('/api/finance/datev'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({period,accounts,summary,client:fields.get('client'),advisor:fields.get('advisor')})});
   if(!r.ok)throw Error();
   const a=document.createElement('a');a.href=URL.createObjectURL(await r.blob());a.download=(summary?'Kontrolle_':'EXTF_Buchungsstapel_')+period+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }catch{show(true)}
 }
 function field(name,label,pattern){return <label className="field">{label}<input required name={name} pattern={pattern} inputMode="numeric"/></label>}
 return <details className="panel"><summary style={{cursor:'pointer'}}>{L('DATEV · Buchungsstapel (CSV für Steuerberater)','')}</summary>
 <p>{L('Ausgangsrechnungen und Korrekturen · Kalenderjahr · 4-stellige Sachkonten. Kontierung je Steuerfall vor Import prüfen.','Izdani računi in popravki · koledarsko leto · preverite nastavitve pred uvozom.')}</p>
 {!periods.length?<p>{L('Keine ausgestellten Rechnungen','Ni izdanih računov')}</p>:<form onSubmit={download} style={{display:'grid',gap:12}}>
 <select value={period} onChange={e=>choose(e.target.value)}>{periods.map(p=><option key={p}>{p}</option>)}</select>
 {field('advisor','Beraternummer','[0-9]{4,7}')}{field('client','Mandantennummer','[0-9]{1,5}')}
 {keys.map(k=><fieldset key={period+k}><legend>{k.replace('_',' · ')}%</legend>{field(k+'debtor','Sammeldebitor','[0-9]{5}')}{field(k+'revenue','Erlöskonto','[0-9]{4}')}{field(k+'bu','BU-Schlüssel','[0-9]{1,4}')}</fieldset>)}
 <button value="summary">{L('Kontrolle · Netto / USt / Brutto (CSV)','')}</button><button value="extf">DATEV · EXTF CSV</button>
 {error&&<p role="alert">{L('Export fehlgeschlagen. Daten prüfen.','')}</p>}</form>}
 </details>
}