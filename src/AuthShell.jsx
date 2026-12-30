import {createPortal} from 'react-dom';
import {ChevronDown,X} from 'lucide-react';
import {payRange} from './payPlans';
import {Language} from './Language';
import {Contracts} from './Contracts';
import React,{createContext,useContext,useState} from 'react';
import {ArrowRight,ArrowLeft,Globe2,ShieldCheck,CalendarClock,Mail,Building2,Eye,EyeOff,KeyRound,Check} from 'lucide-react';
import {Logo,Button,plans} from './ui';
import {GoogleButton} from './GoogleAuth';

// Market/language state lives in App; the auth screens only need to read and change it.
export const AuthContext=createContext({country:'DE',setCountry:()=>{},onHome:()=>{}});

function SignalArt(){
  return <svg className="auth-signal" viewBox="0 0 540 330" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="silk" x1="0" x2="1" y1="0" y2=".2">
        <stop stopColor="#7464ff"/><stop offset=".24" stopColor="#f4daff"/>
        <stop offset=".47" stopColor="#a697ff"/><stop offset=".67" stopColor="#6142f4"/>
        <stop offset=".88" stopColor="#b7caff"/><stop offset="1" stopColor="#ebedff"/>
      </linearGradient>
    </defs>
    {[0,1].map(layer=><g key={layer} transform={layer?'translate(0 342) scale(1 -1)':undefined}>
      {Array.from({length:94},(_,i)=>{
        const t=i/93;
        return <path key={i} d={`M-12 ${52+170*t} C190 ${20+380*t} 276 ${430-385*t} 558 ${65+63*t}`}
          stroke="url(#silk)" strokeWidth={i===0?2:1.1} strokeOpacity={.85-.76*t} fill="none"/>;
      })}
    </g>)}
  </svg>;
}

function MobilePlanPicker({L,plan,onChange,busy}) {
  const dialog=React.useRef(null);
  const t=(de,en)=>L(de,'',en);
  const price=new Intl.NumberFormat(t('de-DE','en-GB'),{style:'currency',currency:'EUR',maximumFractionDigits:0});
  React.useEffect(()=>{
    const desktop=window.matchMedia('(min-width:961px)');
    const close=()=>{if(desktop.matches)dialog.current?.close()};
    desktop.addEventListener('change',close);
    return ()=>desktop.removeEventListener('change',close);
  },[]);
  const open=()=>{
    const sheet=dialog.current;
    sheet.showModal();
    sheet.querySelector('[aria-pressed=true]')?.focus();
  };
  return <>
    <button className="mobile-package" type="button" aria-haspopup="dialog" disabled={busy} onClick={open}>
      <span><b>{plan.name}</b> {price.format(plan.annual)} {t('/ Jahr','/ year')}</span>
      <span className="package-change">{t('Ändern','Change')}<ChevronDown size={16}/></span>
      <span>{payRange(plan,L)}</span>
      <span>{t('Jährliche Vorauszahlung','Annual prepayment')} · ≈ {price.format(plan.monthly)} {t('/ Monat','/ month')}</span>
    </button>
    {createPortal(<dialog className="package-sheet" ref={dialog} aria-labelledby="package-title"
      onClick={event=>{if(event.target===event.currentTarget)dialog.current.close()}}>
      <div>
        <header><h2 id="package-title">{t('Paket wählen','Choose a plan')}</h2>
          <button type="button" aria-label={t('Schließen','Close')} onClick={()=>dialog.current.close()}><X size={20}/></button>
        </header>
        <p>{t('Jährliche Vorauszahlung · 12 Monate Laufzeit','Annual prepayment · 12-month term')}</p>
        <div className="package-list">
          {plans.map(p=><button type="button" key={p.id} aria-pressed={p.id===plan.id} disabled={busy}
            onClick={()=>{onChange(p.id);dialog.current.close()}}>
            <span className="package-check">{p.id===plan.id&&<Check size={15}/>}</span>
            <b>{p.name}</b><strong>{price.format(p.annual)} {t('/ Jahr','/ year')}</strong>
            <span>{payRange(p,L)}</span>
          </button>)}
        </div>
      </div>
    </dialog>,document.body)}
  </>;
}

export function PlanSummary({L,plan,onChange,busy}) {
  const price=new Intl.NumberFormat(L('de-DE','sl-SI'),{style:'currency',currency:'EUR',maximumFractionDigits:0});
  return <section className="plan-picker" aria-label={L('Paket wählen','Izberite paket')}>
    <div className="plan-picker-head">
      <strong>{L('Ihr Paket','Vaš paket')}</strong>
      <small>{L('Jährliche Vorauszahlung','Letno plačilo vnaprej')}</small>
    </div>
    <MobilePlanPicker L={L} plan={plan} busy={busy} onChange={onChange}/>
    <div className="plan-options">
      {plans.map(p=><label key={p.id}>
        <input type="radio" name="payPlan" value={p.id} checked={p.id===plan.id} disabled={busy} onChange={()=>onChange(p.id)}/>
        <span><b>{p.name}</b><small>{payRange(p,L)}</small></span>
        <strong>{price.format(p.annual)}<small> / {L('Jahr','leto')}</small></strong>
      </label>)}
    </div>
    <small aria-live="polite">{plan.name} · ≈ {price.format(plan.monthly)} / {L('Monat · jährlich abgerechnet','mesec · letni obračun')}</small>
  </section>;
}

export function AuthShell({L,eyebrow,title,text,aside,children,notice,wide=false}) {
  const {country,setCountry,onHome,errorNotice,financeLogin}=useContext(AuthContext);
  return <div className="auth-stage">
    <header className="auth-top">
      <Logo onClick={onHome}/>
        <button className="auth-back" onClick={onHome}><ArrowLeft size={15}/>{L('Startseite','Domov')}</button>
        <Language/>
    </header>
    <div className="auth-shell">
    <aside className="auth-aside">
      <div className="auth-aside-inner">
        <div className="auth-pitch">
          <span className="eyebrow"><ShieldCheck size={16}/> Equitensa {financeLogin?"Finance":"Pay"}</span>
          <h1>{title}</h1>
          <p>{text}</p>
          {aside}
        </div>
        <SignalArt/>
        {!financeLogin&&<div className="auth-deadline"><CalendarClock size={18}/><div><strong>{L('7. Juni 2027','7. junij 2027')}</strong><small>{L('Erste Berichte ab 150 Beschäftigten (Daten aus 2026).','Prva poročila od 150 zaposlenih (podatki iz leta 2026).')}</small></div></div>}
      </div>
    </aside>
    <main className="auth-main">
      <div className={`auth-card${wide?' wide':''}`}>{notice}{children}{errorNotice}</div>
      <p className="auth-legal">{L('Equitensa ist eine Softwarelösung und ersetzt keine Rechts- oder Steuerberatung.','Equitensa je programska rešitev in ne nadomešča pravnega ali davčnega svetovanja.')}</p>
    </main>
    </div>
  </div>;
}

export const CardHead=({icon:Icon,title,text})=><div className="auth-card-head">{Icon&&<span className="auth-card-icon"><Icon size={22}/></span>}<h2>{title}</h2>{text&&<p>{text}</p>}</div>;

export function IconField({icon:Icon,label,hint,action,L:_L,...props}) {
  return <label className="field icon-field"><span>{label}</span><div className="icon-input">{Icon&&<Icon size={17}/>}<input {...props}/>{action}</div>{hint&&<small>{hint}</small>}</label>;
}

const strength=value=>{
  const score=[value.length>=12,value.length>=16,/[a-z]/.test(value)&&/[A-Z]/.test(value),/\d/.test(value),/[^A-Za-z0-9]/.test(value)].filter(Boolean).length;
  return value?Math.max(1,Math.min(4,Math.ceil(score*4/5))):0;
};
export function PasswordField({L,label,login,meter=false,hint}) {
  const [shown,setShown]=useState(false),[value,setValue]=useState('');
  const level=strength(value),names=[L('Zu kurz','Prekratko'),L('Schwach','Šibko'),L('Okay','V redu'),L('Gut','Dobro'),L('Stark','Močno')];
  return <>
    <IconField L={L} icon={KeyRound} label={label} name="password" type={shown?'text':'password'} minLength={login?1:12} maxLength={128} autoComplete={login?'current-password':'new-password'} required hint={hint}
      onChange={e=>setValue(e.target.value)}
      action={<button type="button" className="icon-toggle" aria-label={shown?L('Passwort verbergen','Skrij geslo'):L('Passwort anzeigen','Prikaži geslo')} aria-pressed={shown} onClick={()=>setShown(s=>!s)}>{shown?<EyeOff size={17}/>:<Eye size={17}/>}</button>}/>
    {meter&&<div className="strength" aria-live="polite"><div className={`strength-bar l${value.length<12&&value?0:level}`}>{[1,2,3,4].map(i=><i key={i}/>)}</div><small>{value?(value.length<12?names[0]:names[level]):L('Mindestens 12 Zeichen','Vsaj 12 znakov')}</small></div>}
  </>;
}

export function CountryPicker({L,country,onSelect}) {
  const {financeLogin}=useContext(AuthContext);
  const options=[['DE',L('Deutschland','Nemčija'),'DE']];
  return <fieldset className="country-picker"><legend>{financeLogin?L('Firmensitz','','Registered office'):L('Land Ihres Unternehmens (Berichtsland)','Država vašega podjetja (država poročanja)')}</legend>
    <div>{options.map(([code,name])=><label key={code}><input type="radio" name="country" value={code} {...(onSelect?{checked:code===country,onChange:()=>onSelect(code)}:{defaultChecked:code===country})} required/><span><b>{code}</b>{name}<Check size={15}/></span></label>)}</div>
    <small>{financeLogin?L('Eine Firma pro Konto.','','One company per account.'):L('Bestimmt Berichtsregeln und -sprache. Später nicht änderbar; eine Gesellschaft pro Konto.','Določa pravila in jezik poročila. Pozneje ni spremenljivo; ena družba na račun.')}</small></fieldset>;
}

export function AccountForm({L,login,busy,submit,country,google}) {
  const [selected,selectRegion]=useState(null);
  const region=selected??country;
  const [company,setCompany]=useState('');
  const [email,setEmail]=useState('');
  const [second,setSecond]=useState(false);
  const stepRef=React.useRef(null);
  const changeStep=next=>{
    setSecond(next);
    requestAnimationFrame(()=>stepRef.current?.focus());
  };
  function proceed(event){
    event.preventDefault();
    if(!login&&!second)return changeStep(true);
    const data=Object.fromEntries(new FormData(event.currentTarget));
    if(!login&&(!data.legalVersion||!data.legalAccepted))return;
    submit(data);
  }
  return <>
    {!login&&<div className="join-progress" tabIndex={-1} ref={stepRef}>
      <span aria-current={!second?'step':undefined}><b>{second?<Check size={15}/>:1}</b>{L('Konto','Račun')}</span>
      <i/><span aria-current={second?'step':undefined}><b>2</b>{L('Adresse & Verträge','Naslov in pogodbe')}</span>
    </div>}
    {google&&!second&&<GoogleButton L={L} busy={busy} onClick={google}/>}
    <form className="auth-form" onSubmit={proceed}>
      <div hidden={second}>
        {!login&&<IconField icon={Building2} label={L('Unternehmensname','Ime podjetja')} name="companyName" pattern=".*\S.*" autoComplete="organization" required maxLength={255} onChange={e=>setCompany(e.target.value)}/>}
        <IconField icon={Mail} label={L('Geschäftliche E-Mail','Poslovna e-pošta')} name="email" type="email" autoComplete="email" required onChange={e=>setEmail(e.target.value)}/>
        <PasswordField L={L} label={L('Passwort','Geslo')} login={login} meter={!login}/>
        {!login&&<CountryPicker L={L} country={region} onSelect={selectRegion}/>}
      </div>
      {!login&&<fieldset className="join-contract" hidden={!second} disabled={!second}>
        <button type="button" className="auth-back" onClick={()=>changeStep(false)} disabled={busy}><ArrowLeft size={16}/>{L('Zurück','Nazaj')}</button>
        <strong>{company} · {region}</strong>
        <Contracts key={region} country={region} L={L} registration={{name:company,email}}/>
      </fieldset>}
      <Button type="submit" busy={busy} aria-describedby={!login&&!second?'join-payment-note':undefined}>{login?L('Anmelden','Prijava'):second?L('Konto erstellen & weiter','Ustvarite račun in nadaljujte'):L('Weiter','Naprej')}<ArrowRight size={16}/></Button>
      {!login&&!second&&<small id="join-payment-note">{L('In diesem Schritt sind noch keine Zahlungsdaten erforderlich.','V tem koraku še ne potrebujete podatkov za plačilo.')}</small>}
    </form>
  </>;
}
