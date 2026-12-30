import React,{useEffect,useState} from 'react';
import {ArrowRight,ArrowUpRight,ChevronDown,Copy,ShieldCheck,Layers3,BookOpen,Users,Building2,Handshake,Mail,Briefcase,Scale,FileCheck2} from 'lucide-react';
import {ObligationExplorer} from './Obligations';
import PayPreview from './PayPreview';
import {Pricing} from './Public';
import Integrations from './Integrations';
import './payPages.css';

export const pages={
  funktionen:['Funktionen','Features',Layers3],
  sicherheit:['Sicherheit','Security',ShieldCheck],
  integrationen:['Integrationen','Integrations',Layers3],
  preise:['Preise','Pricing',Layers3],
  wissen:['Wissen','Guides',BookOpen],
  'eu-richtlinie':['EU-Richtlinie','EU directive',Scale],
  selbstcheck:['Selbstcheck','Self-check',FileCheck2],
  stellenbewertung:['Stellenbewertung','Job evaluation',Scale],
  'gender-pay-gap-rechner':['Gehaltsrechner','Pay gap calculator',Scale],
  betriebsrat:['Für Betriebsräte','Works councils',Users],
  'ueber-uns':['Über uns','About us',Building2],
  partner:['Partner werden','Partners',Handshake],
  karriere:['Karriere','Careers',Briefcase],
  kontakt:['Kontakt','Contact',Mail]
};
export const titleFor=(slug,lang)=>pages[slug][lang==='en'?1:0];
const groups=[
  ['Plattform','Platform',['funktionen','integrationen','sicherheit','preise']],
  ['Ressourcen','Resources',['wissen','eu-richtlinie','selbstcheck','stellenbewertung','betriebsrat','gender-pay-gap-rechner']],
  ['Unternehmen','Company',['ueber-uns','partner','karriere','kontakt']]
];
export function PageLinks({L,footer=false,slug}){
  const [expanded,setExpanded]=useState(null);
  const label=id=>L(pages[id][0],'',pages[id][1]);
  return groups.map(([de,en,ids],index)=>{
    const links=ids.filter(id=>footer||!['gender-pay-gap-rechner','preise'].includes(id)).map(id=>{
      const Icon=pages[id][2];
      return <a key={id} href={'/'+id} aria-current={slug===id?'page':undefined}>{!footer&&<Icon size={17}/>}{label(id)}</a>;
    });
    if(footer)return <div key={de}><strong>{L(de,'',en)}</strong>{links}</div>;
    return <div key={de} className="site-group" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setExpanded(null)}} onKeyDown={e=>{if(e.key==='Escape'){setExpanded(null);e.currentTarget.firstChild.focus()}}}>
      <button type="button" aria-expanded={expanded===index} onClick={()=>setExpanded(expanded===index?null:index)}>{L(de,'',en)}<ChevronDown size={14}/></button>
      {expanded===index&&<div>{links}</div>}
    </div>;
  });
}

function content(t){
  return {
    funktionen:[t('Vom Export zum geprüften Entwurf','From export to reviewed draft'),t('Verfolgen Sie einen Berichtszyklus vom ersten Datenabgleich bis zur Freigabe.','Follow a reporting cycle from the first import to approval.'),[
      ['integrationen',t('Daten zusammenführen','Bring data together'),t('Spalten zuordnen, fehlende Arbeitsstunden ergänzen und doppelte IDs vor der Berechnung klären.','Map fields, add missing hours and resolve duplicate IDs before calculating.')],
      ['stellenbewertung',t('Tätigkeiten vergleichen','Compare roles'),t('Gruppieren Sie vergleichbare Aufgaben und dokumentieren Sie, welche Anforderungen die Einstufung erklären.','Group comparable tasks and document the criteria behind each classification.')],
      ['betriebsrat',t('Ergebnisse teilen','Share the results'),t('Wählen Sie die passende Empfängergruppe und kontrollieren Sie den Export vor der Weitergabe.','Select the intended audience and check the exported document before sharing.')]
    ]],
    sicherheit:[t('Wer darf welche Daten sehen?','Who can see which data?'),t('Drei Kontrollen für Ihr HR-Team, bevor der erste echte Datensatz in Pay landet.','Three checks for your HR team before importing real payroll data.'),[
      ['datenschutz',t('Personenkennungen','Employee IDs'),t('Verwenden Sie stabile Personal-IDs. Lassen Sie Namen und private Kontaktdaten aus der Datei. Pay pseudonymisiert die Kennungen.','Use stable employee IDs. Omit names and personal contact details. Pay pseudonymises identifiers.')],
      ['betriebsrat',t('Zugriff steuern','Control access'),t('Vergeben Sie Verwaltungs-, HR- und Leserechte gezielt. Aktivieren Sie die Zwei-Faktor-Anmeldung unter Konto & Sicherheit.','Assign admin, HR and read-only access carefully. Enable two-factor sign-in under Account & security.')],
      ['avv',t('AVV prüfen','Check the DPA'),t('Prüfen Sie die veröffentlichte Vereinbarung zur Auftragsverarbeitung vor dem Einsatz mit Unternehmensdaten.','Review the published data processing agreement before using company data.')]
    ]],
    wissen:[t('Antworten für den ersten Bericht','Your first report, step by step'),t('Beginnen Sie mit der Frage, die Ihr Team gerade beschäftigt.','Start with the question your team needs to answer.'),[
      ['selbstcheck',t('Wann ist der erste Bericht fällig?','When is the first report due?'),t('Mit der Beschäftigtenzahl ermitteln Sie Berichtsjahr und Rhythmus nach den EU-Mindestvorgaben.','Use your headcount to check the reporting year and frequency under the EU baseline.')],
      ['integrationen#vorlagen',t('Welche Spalten brauche ich?','Which columns do I need?'),t('Vergleichen Sie eine Musterzeile mit Ihrem Export. Prüfen Sie besonders Jahresbeträge und bezahlte Stunden.','Compare a sample row with your export. Check annual amounts and paid hours in particular.')],
      ['gender-pay-gap-rechner',t('Warum ist die Lücke negativ?','Why is the gap negative?'),t('Der Männerdurchschnitt ist die Bezugsgröße. Ein negativer Wert bedeutet, dass der Frauendurchschnitt höher liegt.','The male average is the reference value. A negative result means the female average is higher.')]
    ]],
    'eu-richtlinie':[t('Die EU-Richtlinie 2023/970','EU Directive 2023/970'),t('Orientierung für die Berichtsplanung. Prüfen Sie zusätzlich die deutschen Vorgaben für Ihr Berichtsjahr.','A planning guide. Check German requirements for your reporting year as well.'),[
      ['stellenbewertung',t('Art. 4 · Vergleichbarkeit','Art. 4 · Comparability'),t('Bewerten Sie Kompetenzen, Belastung, Verantwortung und Arbeitsbedingungen anhand geschlechtsneutraler Kriterien.','Use gender-neutral criteria for skills, effort, responsibility and working conditions.')],
      ['selbstcheck',t('Art. 9 · Berichterstattung','Art. 9 · Reporting'),t('Der Bericht umfasst sieben Kennzahlengruppen. Die Beschäftigtenzahl bestimmt die Mindestfrequenz auf EU-Ebene.','The report covers seven indicator groups. Headcount determines minimum reporting frequency at EU level.')],
      ['betriebsrat',t('Art. 10 · Gemeinsame Bewertung','Art. 10 · Joint assessment'),t('Bei Berichtspflicht müssen drei Bedingungen zusammenkommen. Mindestens 5 % Abstand in einer Kategorie, keine objektive geschlechtsneutrale Begründung und keine Behebung innerhalb von sechs Monaten nach Berichtsvorlage.','For reporting employers all three conditions must hold. A gap of at least 5% in a category, no objective gender-neutral justification and no remedy within six months of submission.')]
    ]],
    betriebsrat:[t('Entgelt gemeinsam prüfen','Review pay together'),t('Ein Leitfaden für die Zusammenarbeit von HR und Betriebsrat.','A practical guide for HR and works councils.'),[
      ['stellenbewertung',t('Kriterien abstimmen','Agree on criteria'),t('Welche Tätigkeiten sind vergleichbar? Dokumentieren Sie Kriterien und offene Fragen vor der Auswertung.','Which roles are comparable? Record criteria and open questions before analysis.')],
      ['sicherheit',t('Leserechte vergeben','Grant read access'),t('Kontoinhaber können bestätigten Konten eine Leserolle zuweisen. Prüfen Sie vor der Weitergabe den Bericht für Beschäftigte.','Account owners can grant verified accounts read access. Review the worker report before sharing.')],
      ['eu-richtlinie',t('Maßnahmen nachhalten','Track action'),t('Halten Sie Gründe, Verantwortliche und Termine für die nächste Prüfung fest.','Record explanations, owners and dates for the next review.')]
    ]],
    'ueber-uns':[t('Equitensa von JDAxis.de','Equitensa by JDAxis.de'),t('Aus Achern für Unternehmen in Deutschland. Unsere beiden Arbeitsbereiche unterstützen HR und Rechnungsabläufe.','Based in Achern and built for companies in Germany. Two workspaces support HR and invoicing.'),[
      ['funktionen','Equitensa Pay',t('Entgeltunterschiede berechnen und die Berichtsprüfung dokumentieren.','Measure pay gaps and document the review process.')],
      ['finance','Equitensa Finance',t('Angebote, Rechnungsentwürfe und Belege in einem separaten Arbeitsbereich verwalten.','Organise quotes, draft invoices and receipts in a separate workspace.')],
      ['kontakt',t('Direkter Austausch','Get in touch'),t('Fragen zu Paketen, Datenimport oder Zusammenarbeit vorbereiten.','Prepare questions about plans, imports or collaboration.')]
    ]],
    partner:[t('Mehrere Unternehmen begleiten','Support multiple companies'),t('Für Beratungen, Kanzleien und externe HR-Teams.','For consultancies, accounting firms and external HR teams.'),[
      ['preise',t('Zentrale Verwaltung','Central management'),t('Scale und Enterprise unterstützen die Firmenverwaltung. Jede rechtliche Einheit benötigt ein eigenes Paket.','Scale and Enterprise support multi-company management. Each legal entity needs its own plan.')],
      ['sicherheit',t('Mandate trennen','Separate clients'),t('Die jeweilige Firma erteilt den Zugriff. Prüfen Sie vor jedem Import den aktiven Arbeitsbereich.','Access is granted by each company. Verify the active workspace before every import.')],
      ['kontakt?thema=partner',t('Zusammenarbeit anfragen','Discuss cooperation'),t('Nennen Sie die Anzahl der Firmen und die verwendeten Systeme. Lassen Sie vertrauliche Daten weg.','Tell us the number of companies and systems involved. Leave out confidential data.')]
    ]],
    karriere:[t('Arbeiten an Equitensa','Working on Equitensa'),t('Aktuell sind hier keine offenen Stellen veröffentlicht. Entdecken Sie die Themen, an denen wir arbeiten.','No vacancies are currently published here. Explore the work behind the product.'),[
      ['integrationen',t('Datenintegration','Data integration'),t('Wie unterschiedliche HR-Exporte in eine gemeinsame Struktur passen.','How different HR exports fit a common structure.')],
      ['sicherheit',t('Datenschutz','Privacy'),t('Wie wir die Arbeit mit sensiblen Entgeltdaten gestalten.','How we design workflows for sensitive pay data.')],
      ['kontakt?thema=karriere',t('Interesse bekunden','Express interest'),t('Fragen Sie nach Möglichkeiten. Bitte senden Sie vorerst keine Bewerbungsunterlagen.','Ask about opportunities. Please do not send application files at this stage.')]
    ]]
  };
}

function JobCheck({t}){
  const [values,set]=useState([[3,2,4,2],[2,4,2,3]]);
  const scores=values.map(row=>row.reduce((sum,n)=>sum+n,0));
  return <section className="job-lab">
    <p>{t('Vergleichen Sie zwei Tätigkeiten. 1 steht für geringe, 5 für hohe Anforderungen. Alle Kriterien zählen hier gleich.','Compare two roles. 1 indicates low demands and 5 high demands. All criteria have equal weight here.')}</p>
    <div>{values.map((row,i)=><div key={i}>
      <h2>{t('Tätigkeit','Role')} {i?'B':'A'} <b>{scores[i]} / 20</b></h2>
      {[t('Kompetenzen','Skills'),t('Belastung','Effort'),t('Verantwortung','Responsibility'),t('Arbeitsbedingungen','Working conditions')].map((name,k)=>
        <label key={k}>{name}<output>{row[k]}</output>
          <input type="range" min="1" max="5" value={row[k]} onChange={e=>set(values.map((r,j)=>i===j?r.map((n,l)=>k===l?Number(e.target.value):n):r))}/>
        </label>)}
    </div>)}</div>
    <strong aria-live="polite">{t('Punktabstand','Point difference')} · {Math.abs(scores[0]-scores[1])}</strong>
    <p>{t('Unverbindliches Beispiel. Gleiche Summen belegen keine Gleichwertigkeit. Prüfen Sie die tatsächlichen Anforderungen mit Ihrer Arbeitnehmervertretung.','Illustration only. Equal totals do not establish equal value. Review the actual demands with your worker representatives.')}</p>
  </section>;
}

function Contact({t}){
  const options={pay:'Equitensa Pay',finance:'Equitensa Finance',partner:t('Partnerschaft','Partnership'),karriere:t('Karriere','Careers')};
  const initial=new URLSearchParams(location.search).get('thema');
  const [topic,choose]=useState(Object.hasOwn(options,initial)?initial:'pay');
  const [body,edit]=useState(''),[email,setEmail]=useState(''),[status,feedback]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/impressum',{signal:controller.signal}).then(r=>r.ok?r.text():'').then(html=>{
      const text=new DOMParser().parseFromString(html,'text/html').querySelector('article')?.textContent;
      setEmail(text?.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0]||'');
    }).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  return <div className="contact-draft">
    <label>{t('Thema','Topic')}<select value={topic} onChange={e=>{choose(e.target.value);feedback('')}}>{Object.entries(options).map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></label>
    <label>{t('Ihre Nachricht','Your message')}<textarea rows={5} maxLength={1200} value={body} placeholder={t('Wie können wir helfen?','How can we help?')} onChange={e=>{edit(e.target.value);feedback('')}}/></label>
    <p>{t('Bitte keine Gehaltsdaten, Zugangsdaten oder Personalunterlagen angeben.','Do not include pay data, credentials or employee records.')}</p>
    {email?<a className="btn btn-primary" href={'mailto:'+email+'?subject='+encodeURIComponent(options[topic])+'&body='+encodeURIComponent(body)}>{t('E-Mail öffnen','Open email')} · {email}</a>:<p>{t('Die Kontaktadresse ist noch nicht veröffentlicht. Sie können Ihren Entwurf kopieren.','The contact address has not been published yet. You can copy your draft.')}</p>}
    <button className="btn btn-secondary" disabled={!body.trim()} onClick={async()=>{try{await navigator.clipboard.writeText(options[topic]+'\n'+body);feedback(t('Kopiert','Copied'))}catch{feedback(t('Bitte manuell kopieren.','Please copy manually.'))}}}><Copy size={16}/> {t('Entwurf kopieren','Copy draft')}</button>
    <span role="status">{status}</span>
  </div>;
}

export default function PayPages({slug,L,lang,select,showPricing}){
  const t=(de,en)=>L(de,'',en);
  if(slug==='integrationen')return <Integrations L={L} showPricing={showPricing}/>;
  if(slug==='preise')return <main id="pricing" className="pricing-section"><section className="public-section"><Pricing L={L} select={select}/></section></main>;
  if(slug==='gender-pay-gap-rechner')return <main><PayPreview L={L}/><section id="requirements" className="public-section guide-tool"><ObligationExplorer L={L} select={select}/></section></main>;
  const [headline,lead,cards]=content(t)[slug]||[titleFor(slug,lang)];
  const Icon=pages[slug][2];
  return <main className="guide-page">
    <section className="public-section">
      <div className="guide-hero">
        <div><span className="eyebrow">EQUITENSA PAY · {titleFor(slug,lang).toUpperCase()}</span>
          <h1>{headline}</h1>{lead&&<p>{lead}</p>}
        </div>
        <div className="guide-art" aria-hidden="true"><Icon strokeWidth={1.4}/></div>
      </div>
      {slug==='selbstcheck'&&<ObligationExplorer L={L} select={select}/>}
      {slug==='stellenbewertung'&&<JobCheck t={t}/>}
      {slug==='kontakt'&&<Contact t={t}/>}
      {cards&&<div className="guide-cards">{cards.map(([url,name,description],i)=>{
        const target=url.split(/[?#]/)[0],Symbol=pages[target]?.[2]||FileCheck2;
        return <a key={url} href={'/'+url}><span><Symbol size={23}/><small>0{i+1}</small></span><h2>{name}</h2><p>{description}</p><strong>{pages[target]?titleFor(target,lang):({avv:'AVV',datenschutz:t('Datenschutz','Privacy'),finance:'Finance'})[target]} <ArrowUpRight size={17}/></strong></a>;
      })}</div>}
      {slug==='eu-richtlinie'&&<a className="source-link" href={'https://eur-lex.europa.eu/legal-content/'+lang.toUpperCase()+'/TXT/?uri=CELEX:32023L0970'}>EUR-Lex · 2023/970 ↗</a>}
      <div className="guide-cta"><a href="/integrationen">{t('HR-Systeme ansehen','Explore HR systems')}</a><button className="btn btn-primary" onClick={showPricing}>{t('Pakete vergleichen','Compare plans')} <ArrowRight size={17}/></button></div>
    </section>
  </main>;
}
