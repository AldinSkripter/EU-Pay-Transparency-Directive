import {financePlans,financeQuote} from '../shared/finance-plans';
import {FinanceConnections} from './FinanceAccounting';
import {Language} from './Language';
import HomeLink from './HomeLink';
import {LegalLinks} from './RegionalSites';
import './finance-entry.css';
import React,{useState} from 'react';
import {ArrowUpRight,ArrowRight,Check,FileText,Palette,Users,Wallet,Plus,Layers} from 'lucide-react';

import {Button,Notice,Logo} from './ui';

export default function FinanceEntry({country,setCountry,L,entry,startDemo,busy,error,unverified}){
  React.useEffect(()=>{if(location.hash==='#finance-preise')document.getElementById('finance-preise')?.scrollIntoView()},[]);
  const [accent,setAccent]=useState('#7451f8'),[layout,setLayout]=useState('signature');
  const markets={DE:L('Deutschland','Nemčija')};
  return <main className="fe-page"><nav className="fe-nav"><Logo onClick={()=>location.assign('/?home=1')}/><HomeLink L={L}/><Language/><button onClick={entry}>{L('Anmelden','Prijava')}<ArrowUpRight size={16}/></button></nav>
    <section className="fe-hero"><div className="fe-copy"><span className="fe-eyebrow"><i/>{L('EQUITENSA FINANCE · DEUTSCHLAND','','EQUITENSA FINANCE · GERMANY')}</span><h1>{L('Rechnungen, Belege,','','Invoices, receipts,')}<br/><em>{L('alles im Blick.','','all in one place.')}</em></h1><p>{L('Angebote erstellen, E-Rechnungen ausstellen und Zahlungen zuordnen. Mit Ihrem Logo, Ihren Farben und Ihrem Buchhaltungssystem.','','Create quotes, issue e-invoices and match payments. With your logo, your colours and your accounting system.')}</p><div className="fe-launch"><a href="#buchhaltung" className="fa-anchor">{L('Integrationen','','Integrations')} ↓</a><a className="btn btn-primary" href="#finance-preise">{L('Pakete ansehen','','See plans')} <ArrowRight size={16}/></a><Button secondary onClick={startDemo} busy={busy}>{L('Arbeitsbereich entdecken','Odkrij delovni prostor')}<ArrowUpRight size={18}/></Button></div><div className="fe-assurance"><span><Check size={13}/>{L('Demo ohne Registrierung','Predstavitev brez registracije')}</span><span><Check size={13}/>{L('Deutschland','Deutschland')}</span></div>{error&&<Notice tone="error">{error}</Notice>}{unverified&&<Notice>{L('Bitte zuerst die E-Mail-Adresse im Konto bestätigen.','Najprej potrdite e-poštni naslov v računu.')}</Notice>}</div>
    <div className="fe-showcase" style={{'--fe-accent':accent}}><div className="fe-window"><div className="fe-window-bar"><span><i/><i/><i/></span><span>DOCUMENT STUDIO</span><span><Layers size={13}/></span></div><div className="fe-window-body"><aside><span className="fe-tool active"><FileText size={16}/></span><span className="fe-tool"><Palette size={16}/></span><span className="fe-tool"><Users size={16}/></span><span className="fe-tool"><Wallet size={16}/></span><span className="fe-tool"><Plus size={16}/></span></aside><div className={'fe-demo-paper '+layout}><header><span>STUDIO<br/><b>NORTH.</b></span><span>{L('RECHNUNG','RAČUN')}<small>RE-2026-001</small></span></header><div className="fe-paper-address"><small>{L('FÜR','ZA')}</small><strong>Atelier & Co.</strong><span>Berlin · {markets.DE}</span></div><div className="fe-paper-line"><strong>{L('Kreativkonzept','Kreativna zasnova')}</strong><span>1.200,00 €</span></div><div className="fe-paper-line"><strong>{L('Design & Umsetzung','Izgled in izvedba')}</strong><span>800,00 €</span></div><div className="fe-paper-total"><small>{L('NETTO','NETO')}</small><strong>2.000,00 €</strong></div><footer>{L('Ihre Idee. Ihr Logo. Ihr Stil.','Vaša ideja. Vaš logotip. Vaš slog.')}<span>{L('Illustrative Designvorschau','Ponazoritev izgleda')}</span></footer></div></div></div><div className="fe-design-dock"><div><Palette size={15}/><span>{L('Machen Sie es zu Ihrem.','Naj bo po vaše.')}</span></div><div className="fe-dock-controls"><div className="fe-colors">{['#7451f8','#202938','#b54158','#156b63'].map(color=><button key={color} aria-label={color} aria-pressed={accent===color} style={{background:color}} onClick={()=>setAccent(color)}>{accent===color&&<Check size={13}/>}</button>)}</div><button className="fe-layout-toggle" onClick={()=>setLayout(v=>v==='signature'?'editorial':'signature')}>{layout==='signature'?'Signature':'Editorial'}<ArrowRight size={13}/></button></div></div></div></section>
    <FinanceConnections L={L}/>
    <section className="fe-workflow"><div className="fe-section-title"><span className="fe-eyebrow">{L('WENIGER REIBUNG. MEHR FREIRAUM.','MANJ ZAPLETOV. VEČ SVOBODE.')}</span><h2>{L('Ein klarer Weg. Vom Entwurf zum Überblick.','Jasna pot. Od osnutka do pregleda.')}</h2></div><div className="fe-feature-grid">{[[FileText,L('Dokumente, die arbeiten.','Dokumenti, ki delajo.'),L('Angebote und Rechnungsentwürfe mit Positionen, landesspezifischen Steuersätzen und PDF-Export.','Ponudbe in osnutki računov s postavkami, lokalnimi davčnimi stopnjami in izvozom PDF.')],[Palette,L('Unverkennbar Ihre Marke.','Prepoznavno vaša znamka.'),L('Logo, Farben, Schrift und Layout im Designstudio gestalten. Änderungen direkt in der Vorschau sehen.','Logotip, barve, pisavo in postavitev oblikujte v studiu. Spremembe takoj vidite v predogledu.')],[Wallet,L('Zahlen mit Zusammenhang.','Številke v kontekstu.'),L('Kontakte, manuell erfasste Ausgaben und Zahlungen zusammen mit Ihren Dokumenten überblicken.','Pregled stikov, ročno evidentiranih stroškov in plačil skupaj z dokumenti.')]].map(([Icon,title,description],i)=><article key={title}><span className="fe-feature-index">0{i+1}<Icon size={21}/></span><h3>{title}</h3><p>{description}</p></article>)}</div></section><FinancePrices L={L} entry={entry}/><section className="fe-bottom"><div><span className="fe-eyebrow">EQUITENSA / PAY + FINANCE</span><h2>{L('Zwei Module. Ein Zuhause für Ihr Unternehmen.','Dva modula. En dom za vaše podjetje.')}</h2><p>{L('Finance wird separat angeboten. Pay und Finance haben eigene Arbeitsbereiche.','Finance je na voljo ločeno. Pay in Finance imata ločena delovna prostora.')}</p></div><button onClick={entry}>{L('Zum Konto','V račun')}<ArrowUpRight size={20}/></button></section><footer className="fe-footer"><span>Equitensa Finance</span><p>{L('Deutschland · Demo mit Testdokumenten. Für echte Belege ist ein aktives Finance-Paket erforderlich.','','Germany · Sample documents in demo mode. Real documents require an active Finance plan.')}</p></footer><LegalLinks L={L}/>
  </main>;
}

function FinancePrices({L,entry}){
 const [annual,toggle]=useState(false);
 const tr=(de,en)=>L(de,'',en);
 const price=c=>(c/100).toLocaleString(tr('de-DE','en-IE'),{currency:'EUR',style:'currency'});
 const features=[
   [tr('Angebote, Rechnungen & Designstudio','Quotes, invoices & design studio'),tr('ZUGFeRD, XRechnung, E-Mail & Zahlungs-QR','ZUGFeRD, XRechnung, email & payment QR'),tr('Unbegrenzte Kontakte & Rechnungen','Unlimited contacts & invoices')],
   [tr('Alles aus Rechnungen','Everything in Rechnungen'),tr('Belegscan, Ausgaben, Zahlungserinnerungen & Bank-CSV','Receipt scans, expenses, reminders & bank CSV')],
   [tr('Alles aus Business','Everything in Business'),tr('Serienrechnungen mit optionalem ZUGFeRD-Versand','Recurring invoices with optional ZUGFeRD delivery'),tr('Serien planen und pausieren','Schedule and pause series')]
 ];
 return <section className="fa-public" id="finance-preise">
  <span className="fe-eyebrow">EQUITENSA FINANCE</span>
  <div className="fa-heading"><h2>{tr('Welches Paket passt zu Ihnen?','Which plan suits you?')}</h2>
  <div>{[false,true].map(a=><button key={String(a)} aria-pressed={a===annual} onClick={()=>toggle(a)}>{a?tr('Jährlich','Annual'):tr('Monatlich','Monthly')}</button>)}</div></div>
  <p>{tr('12 Monate Mindestlaufzeit. Kein Pay-Paket erforderlich. Endpreise. Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.','12-month minimum term. No Pay plan required. Final prices. No VAT charged under § 19 UStG.')}</p>
  <div className="pricing-grid pay-five finance-three">{financePlans.map((plan,i)=>{
    const q=financeQuote(plan.id,plan.includedSeats,annual?'annual':'monthly');
    return <article key={plan.id} className={'pricing-card'+(i===1?' featured':'')}>
      {i===1&&<span className="popular-label">{tr('Empfohlen','Recommended')}</span>}
      <div className="plan-top"><h3>{plan.name}</h3><span className="plan-bars" aria-hidden="true">{financePlans.map((item,k)=><i key={item.id} style={{height:8+k*4,opacity:k<=i?1:0.16}}/>)}</span></div>
      <p>{plan.includedSeats} {tr('Nutzer inklusive','included users')}</p>
      <div className="price">{price(q.chargeCents)}<small> / {annual?tr('Jahr','year'):tr('Monat','month')}</small></div>
      <small className="plan-billing-detail">{price(q.annualCents)} · {tr('Gesamt für 12 Monate','Total for 12 months')}</small>
      <Button secondary={i!==1} onClick={()=>location.assign('/?finance='+plan.id+'&cycle='+q.interval)}>{plan.name} {tr('wählen','plan')} <ArrowRight size={16}/></Button>
      <div className="plan-list">{[...features[i],...(i?[tr('Lexware Office, sevdesk & BuchhaltungsButler per API','Lexware Office, sevdesk & BuchhaltungsButler via API'),tr('Candis per E-Mail','Candis by email')]:[])].map(f=><div className="tick" key={f}><Check size={16}/>{f}</div>)}</div>
    </article>
  })}</div>
 </section>;
}
