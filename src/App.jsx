import {financePlans} from '../shared/finance-plans';
import Invitation from './Invitation';
import PayPages,{PageLinks,pages,titleFor} from './PayPages';
import {payRange,benefits,connections} from './payPlans';
import './payPublic.css';
import {Language,useLanguage} from './Language';
import HomeLink from './HomeLink';
import {Contracts} from './Contracts';
import {CompanyFields,ScopedWorkspace} from './PayOffice';
import {LegalLinks} from './RegionalSites';
import WorkspaceLoading from './WorkspaceLoading';
import { contractVersion } from '../shared/plans.js';
import React, {useEffect,useState} from 'react';
import {ArrowRight, Globe2, Menu, X} from 'lucide-react';
import {api,Logo,Button,Field,CheckField,Notice,plans,annualSavingsPercent,errorText} from './ui';
import {Landing,Pricing} from './Public';
import Workspace from './Workspace';
import {GoogleButton,GoogleComplete} from './GoogleAuth';
import {makeT,initialLang} from './admin-i18n';
import {VerifyEmail,MfaChallenge,ForgotPassword,ResetPassword} from './AccountScreens';
import {AuthContext,AuthShell,CardHead,AccountForm,PlanSummary} from './AuthShell';
// The plan chosen before registering survives the email verification round trip.
const takePendingPlan=()=>{try{const v=JSON.parse(sessionStorage.getItem('equitensa_plan')||'null');sessionStorage.removeItem('equitensa_plan');return v&&plans.map(p=>p.id).includes(v.plan)?v:null;}catch{return null;}};
const Admin=React.lazy(()=>import('./Admin'));
const Finance=React.lazy(()=>import('./Finance'));
export default function App() {
  if(location.pathname==='/welcome')return <Invitation/>;
  if(location.pathname==='/finance'||location.pathname.startsWith('/finance/'))return <React.Suspense fallback={<WorkspaceLoading/>}><Finance/></React.Suspense>;
  return location.pathname.startsWith('/admin')?<React.Suspense fallback={<AdminLoading/>}><Admin/></React.Suspense>:<PublicApp/>;
}
function AdminLoading() {
  const t=makeT(initialLang());
  return <div className="loading-page"><Logo/><p>{t('Loading the administration…')}</p></div>;
}
function PublicApp() {
  const [slug,setSlug]=useState(()=>{
    const id=location.pathname.replace(/^\/|\/$/g,'');
    return Object.hasOwn(pages,id)?id:'';
  });
  const [publicHome,setPublicHome]=useState(()=>!!slug||new URLSearchParams(location.search).get('home')==='1');
  const [context,setContext]=useState(null),[me,setMe]=useState(null),[view,setView]=useState('home'),[country,setCountry]=useState('DE');
  const [menu,setMenu]=useState(false);
  const [chosen,setChosen]=useState('starter'),interval='annual',[busy,setBusy]=useState(false),[error,setError]=useState(null),[billing,setBilling]=useState(null);
  const [googlePending,setGooglePending]=useState(null),[mfa,setMfa]=useState(null),[resetToken,setResetToken]=useState(''),[banner,setBanner]=useState('');
  const {lang,L}=useLanguage();
  const [finance,setFinance]=useState(null);
  const financeLogin=!!finance;
  useEffect(()=>{if(me?.company?.country){setCountry(me.company.country);}},[me?.company?.country]);
  useEffect(()=> {let active=true; (async()=> {try {const ctx=await api('/context');if(!active)return;setContext(ctx);setCountry(ctx.market.country);
    const params=new URLSearchParams(location.search);
    if(params.get('home')==='1')sessionStorage.removeItem('equitensa_return_finance');
    if(params.has('login'))setView('login');
    if(params.has('finance')){
      const p=financePlans.find(p=>p.id===params.get('finance'));
      const choice={plan:p?.id,cycle:params.get('cycle')==='annual'?'annual':'monthly'};
      setFinance(choice);sessionStorage.removeItem('equitensa_plan');
      if(p)sessionStorage.setItem('finance-selection',JSON.stringify(choice));
      sessionStorage.setItem('equitensa_return_finance','1');
      setView(p&&!params.has('verify')?'checkout':'login');
    }
    if(params.has('reset')){setResetToken(params.get('reset'));setView('reset');history.replaceState({},'', '/');return;}
    if(params.has('verify')){try{await api('/auth/verify-email',{token:params.get('verify')});if(active)setBanner('verified');}catch{if(active)setError(new Error('INVALID_TOKEN'));}history.replaceState({},'', '/');}
    if(params.get('google')==='error'){setError(new Error(params.get('reason')||'GOOGLE_INVALID_IDENTITY'));setView('login');history.replaceState({},'', '/');}
    if(params.get('google')==='complete'){const pending=await api('/auth/google/pending');if(!active)return;setGooglePending(pending);setCountry(pending.country);setChosen(pending.plan);setView('google');return;}
    if(params.get('google')==='success'){setChosen(plans.map(p=>p.id).includes(params.get('plan'))?params.get('plan'):'starter');}
    try{const m=await api('/me');if(active){setMe(m);if(slug||params.get('home')==='1')return;const pending=m.user.emailVerified?takePendingPlan():null;if(pending){setChosen(pending.plan);}setView(params.has('checkout')||pending||(params.get('google')==='success'&&params.get('intent')==='signup')?'checkout':'workspace');if(params.get('google')==='success')history.replaceState({},'', '/');}}catch(e){if(e.message!=='AUTH_REQUIRED')throw e;}}catch(e){if(active)setError(e);}})();return()=>{active=false;};},[]);
  useEffect(()=>{
    document.documentElement.lang=lang;
    document.title=slug?titleFor(slug,lang)+' · Equitensa Pay':lang==='en'?'Equitensa · Pay transparency':'Equitensa · Entgelttransparenz';
    document.querySelector('meta[name="description"]')?.setAttribute('content',lang==='en'
      ?'Equitensa: pay analysis and reporting for employers in Germany.'
      :'Equitensa: Gehaltsanalyse und Berichtsvorbereitung für Deutschland.');
  },[lang,slug]);
  useEffect(()=>{if(me?.user.emailVerified&&view==='workspace'&&sessionStorage.getItem('equitensa_return_finance')){sessionStorage.removeItem('equitensa_return_finance');location.assign('/finance');}},[me,view]);
  useEffect(()=>{if(me?.user.emailVerified)api('/billing').then(setBilling).catch(setError);},[me,view]);
  const perform=async fn=> {setBusy(true);setError(null);try{await fn();}catch(e){setError(e);}finally{setBusy(false);}};
  const startGoogle=(intent)=>perform(async()=>{const r=await api('/auth/google/start',{intent,plan:chosen,interval,country});location.assign(r.url);});
  const chooseFinance=choice=>{
    setFinance(choice);
    sessionStorage.setItem('finance-selection',JSON.stringify(choice));
    const url=new URL(location.href);
    url.searchParams.set('finance',choice.plan);
    url.searchParams.set('cycle',choice.cycle);
    history.replaceState(history.state,'',url);
  };
  const select=plan=>{setChosen(plan);setError(null);setView('checkout');window.scrollTo(0,0);};
  const demo=()=>perform(async()=>{await api('/demo',{country});setMe(await api('/me'));setView('workspace');});
  const logout=()=>perform(async()=>{await api('/auth/logout',{});setMe(null);setBanner('');setView('home');});
  const checkMe=async()=>{const m=await api('/me');setMe(m);if(m.user.emailVerified){if(finance){setView('workspace');return m;}const pending=takePendingPlan();if(pending){setChosen(pending.plan);setView('checkout');}else setView(v=>v==='checkout'?v:'workspace');}return m;};
  useEffect(()=>{
    if(!context||slug||view!=='home')return;
    const id=location.hash.slice(1);
    if(!['pricing','product','requirements','gap-check'].includes(id))return;
    const frame=requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({behavior:'instant'}));
    return ()=>cancelAnimationFrame(frame);
  },[context,slug,view]);
  if(!context)return <WorkspaceLoading L={L}/>;
  const home=()=>{if(finance){sessionStorage.removeItem('equitensa_return_finance');location.assign('/finance?discover=1');return;}setSlug('');setPublicHome(true);setView('home');setError(null);sessionStorage.removeItem('equitensa_return_finance');history.replaceState({},'', '/?home=1');window.scrollTo(0,0);};
  const showPricing=()=>{
    if(slug)home();
    setView('home');
    requestAnimationFrame(()=>document.getElementById('pricing')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));
  };

  const login=()=>setView(me?'workspace':'login');
  const accountLabel=me?L('Arbeitsbereich','Delovni prostor'):L('Anmelden','Prijava');
  const nav=<header className="pay-mast" onKeyDown={e=>{if(e.key==='Escape')setMenu(false)}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu(false)}}>
    <div className="pay-bar">
      <Logo onClick={()=>{setMenu(false);home()}}/>
      <nav id="pay-links" data-open={menu} onClick={e=>{if(!e.target.closest('.site-group button'))setMenu(false)}}>
        <HomeLink L={L} onHome={home} current={view==='home'&&!slug}/>
        <PageLinks L={L} slug={slug}/>
        <a href="/preise" aria-current={slug==='preise'?'page':undefined}>{L('Preise','Cene')}</a>
        <a href="/finance">Finance ↗</a>
        <button className="pay-mobile" onClick={login}>{accountLabel}</button>
      </nav>
      <div className="pay-actions"><Language/><button className="pay-login" onClick={login}>{accountLabel}</button>
        <Button onClick={()=>{setMenu(false);showPricing()}}>{L('Jetzt starten','Začnite zdaj')}<ArrowRight size={16}/></Button>
        <button className="pay-mobile" aria-expanded={menu} aria-controls="pay-links" aria-label={L('Menü','','Menu')} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button>
      </div>
    </div>
  </header>;
  const authScreen=!me&&['login','forgot','reset','google','checkout'].includes(view);
  const errorNotice=error&&<div className="global-error" role="alert"><Notice tone="error">{errorText(error,L)}<button aria-label={L('Schließen','Zapri')} className="icon-btn" onClick={()=>setError(null)}><X size={16}/></button></Notice></div>;
  const authCtx={financeLogin,errorNotice,country,setCountry:c=>{setCountry(c);},onHome:home};
  if(me&&!me.user.emailVerified&&!(publicHome&&view==='home'))return <AuthContext.Provider value={authCtx}><VerifyEmail finance={finance} L={L} me={me} onCheck={checkMe} onLogout={logout}/><LegalLinks L={L}/></AuthContext.Provider>;
  return <AuthContext.Provider value={authCtx}>{view==='workspace'&&me?<><ScopedWorkspace L={L} me={me}>{(member,local)=><Workspace L={local} me={member} billing={billing} onBuy={()=>setView('plans')} onLogout={logout}/>}</ScopedWorkspace></>:<>{!authScreen&&nav}{banner==='verified'&&<div className="global-error"><Notice>{L('E-Mail-Adresse bestätigt. Vielen Dank!','E-poštni naslov je potrjen. Hvala!')}</Notice></div>}{!authScreen&&errorNotice}{view==='google'&&googlePending?<GoogleComplete L={L} pending={googlePending} busy={busy} onCancel={()=>{history.replaceState({},'', '/');setGooglePending(null);setView('login');}} submit={body=>perform(async()=>{const r=await api('/auth/google/complete',body);setMe(await api('/me'));setChosen(r.plan);setView(r.intent==='signup'?'checkout':'workspace');history.replaceState({},'', '/');})}/>:view==='home'&&slug?<PayPages slug={slug} lang={lang} L={L} select={select} showPricing={showPricing}/>:view==='home'?<Landing showPricing={showPricing} L={L} country={country} select={select} demo={context.demo&&!me?demo:null} busy={busy}/>:view==='plans'?<main className="public-section"><Pricing L={L} select={select}/><Button secondary onClick={()=>setView('workspace')}>{L('Zurück zum Arbeitsbereich','Nazaj v delovni prostor')}</Button></main>:view==='forgot'?<ForgotPassword L={L} onBack={()=>setView('login')}/>:view==='reset'?<ResetPassword L={L} token={resetToken} onDone={()=>{setResetToken('');setView('login');}}/>:view==='login'&&mfa?<MfaChallenge L={L} credentials={mfa} onCancel={()=>setMfa(null)} onSignedIn={async()=>{setMfa(null);const m=await api('/me');setMe(m);const pending=m.user.emailVerified?takePendingPlan():null;if(pending){setChosen(pending.plan);}setView(pending?'checkout':'workspace');}}/>:view==='login'?<AuthShell L={L} eyebrow="YOUR PAY EQUITY WORKSPACE" title={L('Willkommen zurück.','Dobrodošli nazaj.')} text={financeLogin?L('Weiter zu Ihren Rechnungen und Belegen.','','Continue to your invoices and receipts.'):L('Öffnen Sie Ihren Arbeitsbereich und setzen Sie die Arbeit an Ihrem Bericht fort.','Odprite svoj delovni prostor in nadaljujte pripravo poročila.')}><CardHead title={L('Bei Equitensa anmelden','Prijava v Equitensa')} text={L('Mit Ihrem Unternehmenskonto.','S svojim poslovnim računom.')}/><AccountForm L={L} google={context.googleEnabled?()=>startGoogle('login'):null} login busy={busy} submit={body=>perform(async()=>{try{await api('/auth/login',body);}catch(e){if(e.message==='MFA_REQUIRED'){setMfa({email:body.email,password:body.password});return;}throw e;}const m=await api('/me');setMe(m);const pending=m.user.emailVerified?takePendingPlan():null;if(pending){setChosen(pending.plan);}setView(pending?'checkout':'workspace');})}/><div className="auth-links"><button className="text-button" onClick={()=>setView('forgot')}>{L('Passwort vergessen?','Ste pozabili geslo?')}</button><button className="text-button" onClick={()=>financeLogin&&!finance.plan?location.assign('/finance?discover=1#finance-preise'):select(chosen)}>{L('Neu hier? Konto erstellen','Ste novi? Ustvarite račun')}</button></div></AuthShell>:finance?.plan&&!me?<FinanceSignup {...{L,finance,chooseFinance,busy,country,perform}} login={()=>setView('login')} done={setMe}/>:<Checkout setChosen={setChosen} onLogin={()=>setView('login')} L={L} google={context.googleEnabled?()=>startGoogle('signup'):null} me={me} chosen={chosen} interval={interval} country={country} billing={billing} busy={busy} perform={perform} onAccount={setMe} onComplete={()=>{setView('workspace');window.history.replaceState({},'', '/');}} onBack={()=>setView(me?'workspace':'home')}/>} {!authScreen&&<footer className="pay-end">
    <div className="pay-end-grid">
      <div><Logo onClick={home}/><p>{L('Klarheit für faire Vergütung. Für Deutschland.','','Clear insights for fair pay in Germany.')}</p></div>
      <PageLinks L={L} slug={slug} footer/>

      <div><strong>{L('Rechtliches','Pravne informacije')}</strong><LegalLinks L={L}/><a href="/finance">Finance ↗</a><button onClick={login}>{accountLabel}</button></div>
    </div>
    <div className="pay-end-line"><span>© {new Date().getFullYear()} Equitensa · JDAxis.de</span><span>{L('Endpreise. Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.','','Final prices. No VAT is charged under section 19 of the German VAT Act (UStG).')}</span></div>
  </footer>}{authScreen&&<LegalLinks L={L}/>}</>}</AuthContext.Provider>;
}
function FinanceSignup({L,finance,chooseFinance,busy,country,perform,login,done}){
 const plan=financePlans.find(p=>p.id===finance.plan);
 return <AuthShell L={L} title={L('Ihr Konto in zwei Schritten.','','Your account in two steps.')}
  text={L('Wählen Sie Ihr Finance-Paket. Sie benötigen kein Pay-Abo.','','Choose your Finance plan. No Pay subscription required.')}
  aside={<PlanSummary L={L} plan={plan} busy={busy} cycle={finance.cycle}
    onCycle={cycle=>chooseFinance({...finance,cycle})} onChange={id=>chooseFinance({...finance,plan:id})}/>}>
  <CardHead title={L('Konto erstellen','','Create account')} text={L('Erstellen Sie Ihr Firmenkonto. Nach der E-Mail-Bestätigung prüfen Sie Ihre Auswahl und schließen die Bestellung ab.','','Create your company account. After verifying your email, review your plan and complete your order.')}/>
  <AccountForm L={L} country={country} busy={busy} submit={body=>perform(async()=>{await api('/auth/register',{...body,finance});done(await api('/me'));})}/>
  <div className="auth-links"><button className="text-button" onClick={login}>{L('Schon ein Konto? Anmelden','','Already registered? Sign in')}</button></div>
 </AuthShell>;
}
function Checkout({setChosen,onLogin,L,google,me,chosen,interval,country,billing,busy,perform,onAccount,onComplete,onBack}) {
  const [legal,consent]=useState(null);
  const [accepted,setAccepted]=useState(false),[order,setOrder]=useState(null);
  useEffect(()=>{setAccepted(false);setOrder(null);},[chosen,interval]);
  const [returnOrder,setReturnOrder]=useState(null),[returnError,setReturnError]=useState(null);
  const checkoutResult=new URLSearchParams(location.search).get('checkout');
  useEffect(()=>{
    if(checkoutResult!=='success' || !me)return;
    let live=true,timer;
    const check=async()=>{try{const b=await api('/billing');if(!live)return;setReturnOrder(b.order);setReturnError(null);if(!['active','sandbox_active'].includes(b.order?.status))timer=setTimeout(check,4000);}catch(e){if(live){setReturnError(e);timer=setTimeout(check,8000);}}};
    check();return()=>{live=false;clearTimeout(timer);};
  },[checkoutResult,me?.company.id]);
  const plan=plans.find(p=>p.id===chosen),total=plan.annual,access=connections(plan,L);
  const [invoice,payLater]=useState(false),[client,details]=useState({name:me?.company?.name||''});
  const checkout=()=>perform(async()=>{const r=await api('/billing/checkout',{...legal,plan:chosen,interval,accepted,contractVersion,...(invoice?{invoice:client}:{buyer:client})});if(r.paymentStatus==='PENDING_PAYMENT')onComplete();else if(r.url)location.assign(r.url);else setOrder(r.order);});
  if(checkoutResult==='success' && me){
    const activated=['active','sandbox_active'].includes(returnOrder?.status);
    return <main className="auth-page"><section className="panel"><span className="eyebrow">YOUR WORKSPACE</span><h1>{activated?L('Ihr Paket ist aktiv.','Vaš paket je aktiven.'):L('Zahlungsbestätigung wird geprüft.','Preverjamo potrditev plačila.')}</h1><p>{activated?L('Starten Sie mit Ihren Gehaltsdaten und bereiten Sie Ihren Bericht vor.','Začnite s podatki o plačah in pripravite poročilo.'):L('Wir warten auf die Zahlungsbestätigung von Stripe. Ihr Konto ist bereits verfügbar; diese Seite aktualisiert den Status automatisch.','Čakamo na potrditev plačila Stripe. Vaš račun je že na voljo; ta stran samodejno posodablja stanje.')}</p>{returnError&&<Notice tone="error">{errorText(returnError,L)}</Notice>}<Button onClick={onComplete}>{L('Arbeitsbereich öffnen','Odprite delovni prostor')}<ArrowRight size={16}/></Button></section></main>;
  }
  if(!me)return <AuthShell L={L} eyebrow="LET’S MAKE PAY TRANSPARENT" title={L('Ihr Konto in zwei Schritten.','Vaš račun v dveh korakih.')} text={L('Kein Verkaufsgespräch. Wählen Sie Ihr Paket und bereiten Sie Ihren Bericht selbst vor.','Brez prodajnega pogovora. Izberite paket in sami pripravite poročilo.')} aside={<PlanSummary L={L} plan={plan} onChange={setChosen} busy={busy}/>}><CardHead title={L('Konto erstellen','Ustvarite račun')} text={L('Zuerst Ihr Unternehmenskonto. Danach bestellen Sie oder entwerfen zunächst kostenlos Ihren Bericht.','Najprej račun podjetja. Nato naročite ali najprej brezplačno pripravite osnutek poročila.')}/><AccountForm L={L} google={google} country={country} busy={busy} submit={body=>perform(async()=>{sessionStorage.setItem('equitensa_plan',JSON.stringify({plan:chosen,interval}));await api('/auth/register',body);onAccount(await api('/me'));})}/><div className="auth-links"><button className="text-button" onClick={onLogin}>{L('Schon ein Konto? Anmelden','Že imate račun? Prijava')}</button></div></AuthShell>;
  return <main className="checkout-page"><div className="checkout-top"><button className="text-button" onClick={onBack}>← {L('Zurück','Nazaj')}</button><span>{L('01 Konto','01 Račun')} <i/> {L('02 Paket','02 Paket')} <i/> {L('03 Loslegen','03 Začnite')}</span></div><div className="checkout-grid"><section><span className="eyebrow">LET’S MAKE PAY TRANSPARENT</span><h1>{L('Ihr nächster Schritt zu klaren Gehältern.','Vaš naslednji korak do jasnih plač.')}</h1><p className="lead">{L('Kein Verkaufsgespräch. Wählen Sie Ihr Paket und bereiten Sie Ihren Bericht selbst vor.','Brez prodajnega pogovora. Izberite paket in sami pripravite poročilo.')}</p><div className="panel">{order?<><Notice>{L('Testbestellung · Es wird kein Geld abgebucht.','Testno naročilo · Denar ne bo zaračunan.')}</Notice><h2>{invoice&&<p>{client.name} · {client.vat} · {L('Rechnung · 14 Tage','Račun · 14 dni')}</p>} {L('Bestellung überprüfen','Preverite naročilo')}</h2><p>{plan.name} · €{total.toLocaleString(L('de-DE','sl-SI'))} · {L('Lokale Zahlungssimulation','Lokalna simulacija plačila')}</p><Button busy={busy} onClick={()=>perform(async()=>{await api('/billing/sandbox-confirm',{orderId:order.id});onComplete();})}>{L('Testkauf bestätigen & starten','Potrdite testni nakup in začnite')}<ArrowRight size={16}/></Button></>:<><p>{L('Rechnungsland · Deutschland','')}</p><h2>{L('Bereit,','Pripravljeni,')} {me.company.name}?</h2><p>{invoice?L('Jahresbetrag auf Rechnung · 14 Tage Zahlungsfrist','Letni znesek po računu · rok plačila 14 dni'):L('Jährliche Vorauszahlung per Karte oder SEPA-Lastschrift über Stripe','Letno predplačilo s kartico ali direktno obremenitvijo SEPA prek Stripe')}</p>{billing?.mode==='sandbox'&&<Notice>{L('Lokale Testumgebung: Kauf und Freischaltung werden ohne Abbuchung getestet.','Lokalno testno okolje: nakup in aktivacija brez zaračunavanja.')}</Notice>}{billing?.mode==='unconfigured'&&<Notice>{L('Die Zahlungsanbindung ist noch nicht eingerichtet. Sie können bereits kostenlos Ihren Bericht entwerfen.','Plačilna povezava še ni nastavljena. Osnutek poročila lahko že pripravite brezplačno.')}</Notice>}{billing?.invoiceAvailable&&<><CheckField checked={invoice} onChange={e=>{payLater(e.target.checked);setAccepted(false)}}>{L('Kauf auf Rechnung (14 Tage)','Plačilo po računu · rok 14 dni')}</CheckField></>}{(invoice||billing?.mode==='stripe')&&<CompanyFields optionalVat value={client} set={v=>{details(v);setAccepted(false)}} L={L}/>}<Contracts L={L} country={me.company.country} onConsent={consent}/><CheckField checked={accepted} onChange={e=>setAccepted(e.target.checked)}>{L(`Ich bestelle ${plan.name} als Unternehmen für €${total} pro Jahr im Voraus. Endpreise. ${me.company.country==='DE'?'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.':'Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge).'} Mindestlaufzeit 12 Monate; Mindestgesamtpreis €${plan.annual}. Automatische Verlängerung; reguläre Kündigung erstmals zum Ende der Mindestlaufzeit, danach zum Ende des Abrechnungszeitraums.`,`Kot podjetje naročam ${plan.name} za €${total} na leto vnaprej. Končne cene. ${me.company.country==='DE'?'V skladu s § 19 UStG DDV ni obračunan.':'Obrnjena davčna obveznost.'} Najmanjše trajanje 12 mesecev; najmanjša skupna cena €${plan.annual}. Samodejno podaljšanje; redna odpoved prvič ob koncu najmanjšega trajanja, nato ob koncu obračunskega obdobja.`,`I am ordering ${plan.name} for my company at €${total} per year, payable in advance. No VAT is charged under section 19 of the German VAT Act (UStG). The minimum term is 12 months and the minimum total is €${plan.annual}. The subscription renews automatically. Ordinary cancellation takes effect at the end of the minimum term at the earliest, then at the end of the billing period.`)}</CheckField><Button disabled={!legal || !accepted || ((invoice||billing?.mode==='stripe')&&['name','street','postal','city','vat'].some(k=>(k!=='vat')&&!client[k]?.trim())) || !billing || billing.mode==='unconfigured'} busy={busy} onClick={checkout}>{billing?.mode==='sandbox'?L('Testbestellung prüfen','Preverite testno naročilo'):L('Zahlungspflichtig bestellen','Naročilo z obveznostjo plačila')}<ArrowRight size={16}/></Button><button className="text-button" onClick={onComplete}>{L('Zuerst Bericht entwerfen','Najprej pripravite osnutek')}</button></>}</div></section><aside className="order-summary"><span className="eyebrow">YOUR PLAN</span><h2>{plan.name}</h2><div className="price">€{total.toLocaleString(L('de-DE','sl-SI'))}<small>/ {L('Jahr','leto')}</small></div><p>{payRange(plan,L)}</p><hr/>{[...benefits(plan,L),access.title+' · '+access.details,access.files,L('Importvorlagen','','Import templates')+' · '+access.templates].map(s=><p className="summary-feature" key={s}>✓ {s}</p>)}<hr/><div className="order-total"><span>{L('Mindestgesamtpreis · 12 Monate','Najmanjša skupna cena · 12 mesecev')}</span><strong>€{plan.annual.toLocaleString(L('de-DE','sl-SI'))}</strong></div><small>{(me?.company?.country||country)==='DE'?L('Endpreise. Gemäß § 19 UStG wird keine Umsatzsteuer berechnet. Die staatliche Einreichung hängt vom nationalen Meldeweg ab.','Končne cene. V skladu s § 19 UStG DDV ni obračunan. Uradna oddaja je odvisna od nacionalnega kanala.'):L('Endpreise · Reverse Charge bei bestätigter USt-IdNr.','Končne cene · obrnjena davčna obveznost ob potrjenem ID za DDV.')}</small></aside></div></main>;
}
