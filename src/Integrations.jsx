import React,{useState} from 'react';
import {ArrowRight,Download,KeyRound,FileSpreadsheet} from 'lucide-react';
import {connectors,layouts,sampleFile} from '../shared/hr-import.js';
import HrLogo from './HrLogo';

export default function Integrations({L,showPricing}){
  const t=(de,en)=>L(de,'',en);
  const [template,setTemplate]=useState(layouts[0]);
  const rows=sampleFile(template).trim().split('\r\n').map(line=>line.split(';'));
  const csv=(empty)=>'data:text/csv;charset=utf-8,'+encodeURIComponent(empty?'\uFEFF'+template.headers.join(';')+'\r\n':sampleFile(template));
  React.useEffect(()=>{if(location.hash==='#vorlagen')document.getElementById('vorlagen')?.scrollIntoView()},[]);
  const [selected,select]=useState(()=>new URLSearchParams(location.search).get('system'));
  const [id,name,client,secret]=connectors.find(([key])=>key===selected)||connectors[0];
  return <main className="public-section integration-guide">
    <span className="eyebrow">EQUITENSA PAY · {t('INTEGRATIONEN','INTEGRATIONS')}</span>
    <h1>{t('Wie kommen Ihre Daten in Pay?','How do your data get into Pay?')}</h1>
    <p>{t('Wählen Sie Ihr HR-System für die direkte Verbindung oder laden Sie eine passende Dateivorlage herunter.','Select your HR system to explore a direct connection or download a file template.')}</p>
    <div className="provider-picker">
      {connectors.map(([code,label])=><button key={code} aria-pressed={id===code} onClick={()=>{select(code);history.replaceState({},'','/integrationen?system='+code)}}>
        <HrLogo id={code} name={label}/></button>)}
    </div>
    <section className="integration-detail">
      <div><span>HR-API · BETA</span><h2>{name}</h2><p>Growth · Scale · Enterprise</p>
        <button className="btn btn-primary" onClick={showPricing}>{t('Pakete vergleichen','Compare plans')} <ArrowRight size={16}/></button>
      </div>
      <div>
        <h3><KeyRound size={18}/>{t('Zugang bei ','Access to ')}{name}</h3>
        <p>{[client,secret].filter(Boolean).join(' + ')}</p>
        <ol>
          <li>{t('API-Zugang beim Anbieter freischalten und Leserechte prüfen.','Enable API access with your provider and verify read permissions.')}</li>
          <li>{t('In Pay unter „Daten & Integrationen“ den Anbieter wählen und die Verbindung testen.','Select your provider in Pay under Data & integrations and test the connection.')}</li>
          <li>{t('Stammdaten abrufen. Entgelte und bezahlte Jahresstunden prüfen und fehlende Werte ergänzen.','Import employee details. Review pay and annual paid hours and fill in missing values.')}</li>
        </ol>
      </div>
    </section>
    <section id="vorlagen" className="file-guide">
      <span className="eyebrow">{t('DATEIIMPORT · ALLE PAKETE','FILE IMPORT · ALL PLANS')}</span>
      <h2>{t('Passt Ihr Export zu Equitensa?','Will your export work with Equitensa?')}</h2>
      <p>{t('Wählen Sie Ihr System und vergleichen Sie die Spalten. Eigene Überschriften können Sie beim Import zuordnen. Die Vorlage ist optional.','Choose your system and compare the columns. You can map your own headers during import. The template is optional.')}</p>
      <div className="file-guide-grid">
        <div className="file-choices">{layouts.map(item=><button key={item.id} aria-pressed={template.id===item.id} onClick={()=>setTemplate(item)}><FileSpreadsheet size={18}/>{item.name}</button>)}</div>
        <div className="file-sheet">
          <div><strong>{template.name}</strong><small>{t('Equitensa-Vorlage · Fiktive Werte','Equitensa template · Sample data')}</small></div>
          <div className="file-table" tabIndex={0}><table><thead><tr>{[t('Spalte','Column'),t('Person A','Worker A'),t('Person B','Worker B')].map(v=><th key={v}>{v}</th>)}</tr></thead>
          <tbody>{template.headers.map((header,i)=><tr key={header}><th>{header}</th><td>{rows[1][i]}</td><td>{rows[2][i]}</td></tr>)}</tbody></table></div>
          <p>{t('Für eigene Daten die leere CSV verwenden. Die Beispieldatei zeigt zwei fiktive Jahresdatensätze mit unterschiedlichen Arbeitszeiten.','Use the blank CSV for your data. The example shows two fictional annual records with different working hours.')}</p>
          <div className="file-actions">{[true,false].map(empty=><a key={String(empty)} className={empty?'btn btn-primary':'btn btn-secondary'} download={'Equitensa-'+template.id+(empty?'-blank':'')+'.csv'} href={csv(empty)}><Download size={16}/>{empty?t('Leere CSV laden','Download blank CSV'):t('Beispiel laden','Download example')}</a>)}</div>
        </div>
      </div>
    </section>
  </main>;
}
