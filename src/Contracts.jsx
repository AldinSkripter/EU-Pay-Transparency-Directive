import React,{useEffect,useState} from 'react';
import {api} from './ui';

export function Disclaimer({L}){
 return <aside role="note" style={{position:'sticky',bottom:0,zIndex:3,background:'#f3f1ff',color:'#352d58',padding:'12px 16px',fontSize:13,lineHeight:1.55,borderTop:'1px solid #d5cdf5'}}>
 {L('Hinweis: Equitensa ist eine technische Softwarelösung und ersetzt keine Rechts- oder Steuerberatung. Bitte prüfen Sie alle Angaben, Steuersätze, Reverse-Charge-Vermerke und Ergebnisse vor der Verwendung eigenverantwortlich.','Opozorilo: Equitensa je tehnična programska rešitev in ne nadomešča pravnega ali davčnega svetovanja. Pred uradno uporabo na lastno odgovornost preverite vse vnesene podatke, davčne stopnje, klavzule o obrnjeni davčni obveznosti in izračunane rezultate.')}
 </aside>
}

export function Contracts({country,L,onConsent,initial={},registration}){
 const [identity,identify]=useState({});
 const [set,show]=useState(null),[details,change]=useState(initial),[accepted,check]=useState(false);
 useEffect(()=>{
   let active=true;
   if(onConsent)api('/contract-profile').then(v=>{if(active){
     identify(v);change(current=>({...v.client,...current}));
   }}).catch(()=>{});
   api('/contracts/'+country).then(data=>{if(active)show(data)}).catch(()=>{if(active)show({})});
   return ()=>{active=false};
 },[country]);
 const fields={signer:L('Vor- und Nachname','Ime in priimek'),street:L('Straße und Hausnummer','Ulica in številka'),postal:L('Postleitzahl','Poštna številka'),city:L('Ort','Kraj')};
 useEffect(()=>{if(registration)check(false)},[registration?.name,registration?.email]);
 const preview=text=>text.replace(/\[([A-Z_]+)\]/g,(token,key)=>({
   KUNDEN_FIRMENNAME:registration?.name??identity.name,KUNDEN_LAND:country,KUNDEN_STRASSE:details.street,
   KUNDEN_PLZ_ORT:[details.postal,details.city].filter(Boolean).join(' '),
   BENUTZER_EMAIL:registration?.email??identity.email,BENUTZER_NAME:details.signer
 })[key]||token);
 const ready=set?.version&&Object.keys(fields).every(k=>details[k]?.trim());
 return <section style={{display:'grid',gap:10,textAlign:'left',marginBlock:16,fontSize:14}}>
 {Object.entries(fields).map(([k,label])=><label key={k} className="field">{label}
 <input required pattern=".*\S.*" name={k} placeholder={k==='signer'?L('Vor- und Nachname (z. B. Max Mustermann)','Ime in priimek (npr. Janez Novak)'):undefined} value={details[k]||''} maxLength={200} onChange={e=>{check(false);onConsent?.(null);change({...details,[k]:e.target.value})}}/></label>)}
 {!set?.version?<><span role="status">{!set?'…':L('Vertragstexte noch nicht veröffentlicht.','Pogodbe še niso objavljene.')}</span><input type="checkbox" required hidden/></>:<>
 {set.demo&&<b>DEMO · {L('Ohne Rechtswirkung','Brez pravnega učinka')}</b>}
 {Object.entries(set.docs).map(([k,text])=><details key={k}><summary style={{cursor:'pointer',color:'#5334b8'}}>{{'/agb':L('AGB','Splošni pogoji'),'/avv':'AVV','/datenschutz':L('Datenschutz','Zasebnost')}[k]}</summary><div style={{whiteSpace:'pre-wrap',overflow:'auto',maxHeight:280}}>{preview(text)}</div></details>)}
 <input type="hidden" name="legalVersion" value={set.version}/>
 <label style={{display:'flex',gap:10,alignItems:'flex-start',lineHeight:1.5}}><input style={{width:18,height:18,flexShrink:0}} required type="checkbox" name="legalAccepted" value="yes" checked={accepted} disabled={!ready} onChange={e=>{check(e.target.checked);onConsent?.(e.target.checked?{...details,legalVersion:set.version,legalAccepted:true}:null)}}/>
 {L('Ich habe die AGB und die Datenschutzerklärung gelesen und akzeptiere diese. Der Abschluss des Auftragsverarbeitungsvertrags (AVV gemäß Art. 28 DSGVO) wird hiermit bestätigt.','Prebral sem Splošne pogoje poslovanja (AGB) in Politiko zasebnosti (Datenschutzerklärung) ter se z njimi strinjam. S tem potrjujem tudi sklenitev Pogodbe o obdelavi osebnih podatkov (AVV v skladu z 28. členom GDPR).')}</label>
 </>}
 </section>
}