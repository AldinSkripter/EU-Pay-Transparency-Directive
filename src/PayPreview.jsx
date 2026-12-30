import React,{useState} from 'react';
import {ArrowRight,RotateCcw,Equal,ShieldCheck,FileCheck2,LockKeyhole} from 'lucide-react';
import {previewGap,displayGap,compactGap} from '../shared/pay-preview.js';

export function Assurances({L}){
  return <div className="pay-assurances">
    <a href="/avv" target="_blank" rel="noopener noreferrer"><FileCheck2/>{L('AVV inklusive','','Data processing agreement included')} ↗</a>
    <a href="/datenschutz" target="_blank" rel="noopener noreferrer"><ShieldCheck/>{L('Datenschutz & DSGVO','','Privacy & GDPR')} ↗</a>
    <span><LockKeyhole/>{L('2FA verfügbar','','2FA available')}</span>
  </div>;
}

export default function PayPreview({L}){
  const [women,setWomen]=useState('4200'),[men,setMen]=useState('4500');
  const result=previewGap(women,men);
  const t=(de,en)=>L(de,'',en);
  const locale=t('de-DE','en-GB');
  const euro=cents=>(cents/100).toLocaleString(locale,{style:'currency',currency:'EUR'});
  const delta=result?result.menCents-result.womenCents:0;
  const equal=delta===0;
  const display=result?displayGap(result,locale):'';
  const level=!result?'invalid':equal?'equal':result.atLeastFive?'review':'small';
  const compact=result?compactGap(result,locale):display;
  const progress=result?Math.min(100,Math.abs(result.percent)*10):0;
  return <section id="gap-check" className="gap-check">
    <div className="public-section">
      <div className="gap-heading">
        <span><LockKeyhole size={15}/>{t('Kostenlos · ohne Anmeldung','Free · no sign-up')}</span>
        <h2>{t('Wie groß ist Ihre','How wide is your')} <em>{t('Entgeltlücke?','pay gap?')}</em></h2>
        <p>{t('Geben Sie die durchschnittlichen Bruttogehälter einer Tätigkeitsgruppe ein. Vergleichen Sie denselben Zeitraum und dieselbe Arbeitszeit.','Enter average gross salaries for one job category. Compare the same period and working hours.')}</p>
        <a href="#requirements">{t('Berichtspflicht prüfen','Check reporting requirements')} <ArrowRight size={18}/></a>
        <small>{t('Die Berechnung läuft nur in Ihrem Browser. Ihre Eingaben werden nicht gespeichert.','Calculated in your browser. Your entries are not saved.')}</small>
      </div>
      <div className="gap-board" data-level={level}>
        <div className="gap-inputs">
          {[[t('Frauen','Women'),women,setWomen],[t('Männer','Men'),men,setMen]].map(([label,value,set],i)=>
            <label key={i}>Ø {label}<span><input aria-label={label} inputMode="decimal" autoComplete="off" maxLength={12} value={value} onChange={e=>set(e.target.value)}/> €</span></label>)}
        </div>
        <div className="gap-out" aria-live="polite">
          <div className="gap-dial">
            <svg viewBox="0 0 360 189" fill="none" aria-hidden="true">
              {Array.from({length:41},(_,i)=><path key={i} transform={'rotate('+i*4.5+' 180 176)'} d={i%5?'M 9 176 h4':'M 6 176 h9'} stroke={i%5?'#655b85':'#b8add9'} strokeWidth="2"/>)}
              <path d="M28 176a152 152 0 0 1 304 0" stroke="#483f68" strokeWidth="16" strokeLinecap="round"/>
              <path className="gap-fill" d="M28 176a152 152 0 0 1 304 0" stroke="currentColor" strokeWidth="16" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset={100-progress}/>
              <path d="M180 11v26" stroke="white" strokeWidth="2"/>
              {result&&<circle className="gap-pin" cx="28" cy="176" r="6" fill="white" stroke="currentColor" strokeWidth="3" style={{transform:'rotate('+progress*1.8+'deg)'}}/>}
              <g fill="#e1dcf6" fontSize="14" textAnchor="middle"><text x="180" y="58">5 %</text><text x="62" y="181">0</text><text x="289" y="181">10+</text></g>
            </svg>
            <output style={{fontSize:Math.min(16,123/(compact.length+2))+'cqi'}}>{result?compact+' %':'—'}</output>
          </div>
          <div className="gap-state">{!result?t('Bitte gültige Beträge eingeben. Der Männerdurchschnitt muss größer als 0 sein.','Enter valid amounts. Average male pay must be above zero.'):equal?t('Gleiche Durchschnittsgehälter','Equal average salaries'):result.atLeastFive?t('Abstand ab 5 % · Gründe prüfen','Gap of 5% or more · review reasons'):t('Abstand unter 5 %','Gap below 5%')}</div>
          {result&&<p>{equal?t('Die beiden Mittelwerte stimmen überein.','The two averages match.'):t('Frauen verdienen im Schnitt ','Women earn ')+euro(Math.abs(delta))+(delta>0?t(' weniger.',' less on average.'):t(' mehr.',' more on average.'))}</p>}
        </div>
        <div className="gap-tools">
          <button type="button" disabled={!result||equal} onClick={()=>{const higher=delta>0?men:women;setWomen(higher);setMen(higher)}}><Equal size={16}/>{t('Gleichstand testen','Test equal pay')}</button>
          <button type="button" onClick={()=>{setWomen('4200');setMen('4500')}}><RotateCcw size={14}/>{t('Beispiel laden','Load example')}</button>
        </div>
        {result&&<details><summary>{t('Rechenweg anzeigen','Show calculation')}</summary>
          <p>({euro(result.menCents)} − {euro(result.womenCents)}) ÷ {euro(result.menCents)} × 100 {/^([≈<>])/.test(display)?'':'= '}{display} %</p>
          <small>{t('Bis zu sechs Nachkommastellen. Der Bogen zeigt den absoluten Abstand bis 10 %. Die 5-%-Schwelle wird vor dem Runden geprüft. Für Art. 10 gelten weitere Voraussetzungen.','Up to six decimals. The arc shows the absolute gap up to 10%. The 5% threshold is checked before rounding. Article 10 has additional conditions.')}</small>
        </details>}
      </div>
    </div>
  </section>;
}
