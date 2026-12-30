import React from 'react';
import {Scale,Layers,ScanSearch,Languages,FileSpreadsheet} from 'lucide-react';

// Honest legal status per market. Dated, because it goes stale: update with docs/EU-COMPLIANCE.md.
export function LegalStatus({L}) {
  const rows=[
    ['DE',L('EU-Bericht auf Deutsch. Zusätzlich: Bericht nach §§ 21–22 EntgTranspG mit bestätigten Angaben zu Maßnahmen und durchschnittlichen Beschäftigtenzahlen.','Poročilo EU v nemščini. Dodatno: poročilo po §§ 21–22 EntgTranspG s potrjenimi podatki o ukrepih in povprečnem številu zaposlenih.'),'https://www.gesetze-im-internet.de/entgtranspg/__21.html'],
    ['AT',L('EU-Bericht auf Deutsch. Zusätzlich: Einkommensbericht nach § 11a GlBG mit geprüften Zusatzdaten zur Hochrechnung und Verwendungsgruppen.','Poročilo EU v nemščini. Dodatno: poročilo o dohodkih po § 11a GlBG s preverjenimi podatki za preračun in razvrstitev.'),'https://www.ris.bka.gv.at/eli/bgbl/i/2004/66/P11a/NOR40126105'],
    ['SI',L('EU-Bericht auf Slowenisch. Eine amtliche nationale Vorlage und ein neuer Meldeweg sind in Equitensa noch nicht bestätigt.','Poročilo EU v slovenščini. Uradna nacionalna predloga in nova pot oddaje v Equitensi še nista potrjeni.'),'https://www.gov.si/zbirke/projekti-in-programi/projekt-pay-day/'],
  ];
  return <section className="public-section status-section" id="status"><div className="section-heading"><span className="eyebrow">{L('BERICHTSUMFANG · 3. NOVEMBER 2026','OBSEG POROČIL · 3. NOVEMBER 2026')}</span><h2>{L('Ihr Bericht folgt dem Land Ihrer Firma.','Poročilo sledi državi vašega podjetja.')}</h2><p>{L('EU-Kennzahlen und bestehende nationale Berichte haben unterschiedliche Inhalte. Equitensa trennt diese Dokumente und fragt benötigte Zusatzangaben ab.','Kazalniki EU in obstoječa nacionalna poročila imajo različno vsebino. Equitensa loči te dokumente in zahteva potrebne dodatne podatke.')}</p></div>
    <div className="status-grid">{rows.map(([code,text,source])=><article key={code}><span className="status-code">{code}</span><p>{text}</p><a href={source} target="_blank" rel="noreferrer">{L('Quelle','Vir')} ↗</a></article>)}</div>
    <p className="status-note"><Scale size={16}/>{L('Sie prüfen und laden die Dokumente herunter. Anwendungsbereich, nationale Aktualisierungen und vollständige Eingangsdaten sind vor Verwendung zu prüfen. Die Software übermittelt keine Berichte.','Dokumente preverite in prenesete sami. Pred uporabo preverite področje uporabe, nacionalne spremembe in popolnost vhodnih podatkov. Programska oprema poročil ne pošilja.')}</p></section>;
}


export function WhyEquitensa({L}) {
  const t=(de,en)=>L(de,'',en);
  const items=[
    [FileSpreadsheet,t('Flexibler Import','Flexible imports'),t('CSV, Excel, XML und JSON in jedem Paket. Direkte HR-Anbindungen ab Growth.','CSV, Excel, XML and JSON in every plan. Direct HR connections from Growth.')],
    [ScanSearch,t('Datenprüfung','Data checks'),t('Fehlende Angaben und doppelte Einträge vor der Berechnung korrigieren.','Correct missing values and duplicate entries before calculating.')],
    [Layers,t('Berichte und Auskünfte','Reports and requests'),t('Sieben Kennzahlengruppen auswerten. Ab Prepare auch Anfragen von Beschäftigten beantworten.','Review seven groups of metrics. Reply to employee requests from Prepare onwards.')],
    [Languages,t('Zweisprachige Oberfläche','Two interface languages'),t('Auf Deutsch oder Englisch arbeiten und den Bericht auf Deutsch erstellen.','Work in German or English and generate your report in German.')],
  ];
  return <section className="public-section why-section" id="why">
    <div className="why-panel">
      <div className="why-intro">
        <span>{t('Warum Equitensa','Why Equitensa')}</span>
        <h2>{t('Vom kleinen Team bis zum Großunternehmen.','From small teams to large enterprises.')}</h2>
        <p>{t('Ab 790 € im Jahr. Starten Sie direkt, ohne Verkaufsgespräch.','From €790 a year. Get started without a sales call.')}</p>
        <svg viewBox="0 0 360 112" aria-hidden="true">
          {[23,38,32,49,60,51,74,95,88,111].map((h,i)=><rect key={i} x={i*37} y={115-h} width="26" height={h} rx="6" fill="white" opacity={0.06+i*.022}/>)}
          <path d="M-5 93 C55 64 64 98 115 68 S176 79 227 44 S302 54 366 2" fill="none" stroke="#d3c7ff" strokeWidth="2.5"/>
          <circle cx="227" cy="44" r="10" fill="#ffffff38"/><circle cx="227" cy="44" r="5" fill="white"/>
        </svg>
      </div>
      <div className="why-grid">{items.map(([Icon,title,text])=><article key={title}>
        <h3><span><Icon size={20} aria-hidden="true"/></span>{title}</h3><p>{text}</p>
      </article>)}</div>
    </div>
  </section>;
}
