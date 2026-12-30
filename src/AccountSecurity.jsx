import React,{useEffect,useState} from 'react';
import {ShieldCheck,KeyRound,Download,ArrowRight} from 'lucide-react';
import {api,Button,Field,Notice,Tag,errorText,download} from './ui';

import AuthenticatorSetup,{AuthenticatorIntro} from './AuthenticatorSetup';

export default function AccountSecurity({L,me}) {
  const [state,setState]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(null),[notice,setNotice]=useState('');
  const [setup,setSetup]=useState(null),[codes,setCodes]=useState(null);
  const [offers,setOffers]=useState(null);
  useEffect(()=>{api('/account/offers').then(setOffers).catch(setError)},[]);
  const refresh=()=>api('/auth/security').then(setState).catch(setError);
  useEffect(()=>{refresh();},[]);
  const run=async fn=>{setBusy(true);setError(null);setNotice('');try{await fn();}catch(e){setError(e);}finally{setBusy(false);}};
  if(!state)return <p className="muted">{error?errorText(error,L):L('Wird geladen …','Nalaganje …')}</p>;
  const passwordField=state.hasPassword&&<Field label={L('Aktuelles Passwort','Trenutno geslo')} name="password" type="password" autoComplete="current-password" required maxLength={128}/>;
  const form=handler=>e=>{e.preventDefault();const form=e.currentTarget,body=Object.fromEntries(new FormData(form));run(async()=>{await handler(body);form.reset?.();});};
  return <div className="security-grid">
    {offers&&<section className="panel" style={{gridColumn:'1/-1'}}><label style={{display:'flex',gap:12,alignItems:'center'}}><input type="checkbox" style={{width:20,height:20,flexShrink:0}} checked={offers.enabled} disabled={busy} onChange={e=>{const enabled=e.target.checked;run(async()=>setOffers(await api('/account/offers',{enabled})))}}/>
    {L('Ich möchte per E-Mail Angebote zu Equitensa Pay und Finance erhalten. Jederzeit hier oder per Abmeldelink widerrufbar.','','Email me offers for Equitensa Pay and Finance. I can unsubscribe here or via the email link at any time.')}</label></section>}
    {error&&<Notice tone="error">{errorText(error,L)}</Notice>}{notice&&<Notice>{notice}</Notice>}
    <section className="panel"><div className="panel-title"><div><span className="eyebrow">TWO-FACTOR SIGN-IN</span><h3>{L('Zwei-Faktor-Anmeldung','Dvostopenjska prijava')}</h3></div><Tag tone={state.mfaEnabled?'mint':''}>{state.mfaEnabled?L('AKTIV','VKLOPLJENO'):L('AUS','IZKLOPLJENO')}</Tag></div>
      {!state.mfaEnabled&&!codes&&<AuthenticatorIntro en={L('de','','en')==='en'}/>}
      {codes?<><Notice>{L('Bewahren Sie diese Wiederherstellungscodes sicher auf. Jeder Code funktioniert nur einmal und wird nicht erneut angezeigt. Andere Geräte wurden abgemeldet.','Te kode za obnovitev shranite na varno mesto. Vsaka velja samo enkrat in se ne prikaže znova. Druge naprave so bile odjavljene.')}</Notice><div className="backup-codes">{codes.map(c=><code key={c}>{c}</code>)}</div><div className="button-row"><Button secondary onClick={()=>download(codes.join('\n'),'equitensa-recovery-codes.txt','text/plain;charset=utf-8')}><Download size={15}/>{L('Als Datei speichern','Shrani kot datoteko')}</Button><Button onClick={()=>{setCodes(null);refresh();}}>{L('Codes gespeichert','Kode so shranjene')}<ArrowRight size={16}/></Button></div></>
      :state.mfaEnabled?<><p>{L('Verbleibende Wiederherstellungscodes','Preostale kode za obnovitev')}: <strong>{state.backupCodesLeft}</strong></p>
        <form onSubmit={form(async body=>{await api('/auth/mfa/disable',body);setNotice(L('Zwei-Faktor-Anmeldung deaktiviert.','Dvostopenjska prijava je izklopljena.'));await refresh();})}>{passwordField}<Field label={L('Code aus der App oder Wiederherstellungscode','Koda iz aplikacije ali koda za obnovitev')} name="code" autoComplete="one-time-code" required maxLength={20}/><Button secondary type="submit" busy={busy}>{L('Deaktivieren','Izklopi')}</Button></form></>
      :setup?<AuthenticatorSetup en={L('de','','en')==='en'} setup={setup} busy={busy}
        restart={()=>{setSetup(null);setError(null)}}
        confirm={code=>run(async()=>{const r=await api('/auth/mfa/enable',{code});setCodes(r.backupCodes);setSetup(null);})}/>
      :<form onSubmit={form(async body=>setSetup(await api('/auth/mfa/setup',body)))}>{passwordField}<Button type="submit" busy={busy}><ShieldCheck size={16}/>{L('QR-Code anzeigen','','Show QR code')}</Button></form>}
    </section>
    {state.hasPassword&&<section className="panel"><div className="panel-title"><div><span className="eyebrow">PASSWORD</span><h3>{L('Passwort ändern','Sprememba gesla')}</h3></div><KeyRound size={22}/></div>
      <p>{L('Nach der Änderung werden alle anderen Geräte abgemeldet.','Po spremembi bodo vse druge naprave odjavljene.')}</p>
      <form onSubmit={form(async body=>{await api('/auth/password',body);setNotice(L('Passwort geändert. Andere Geräte wurden abgemeldet.','Geslo je spremenjeno. Druge naprave so bile odjavljene.'));})}><Field label={L('Aktuelles Passwort','Trenutno geslo')} name="password" type="password" autoComplete="current-password" required maxLength={128}/><Field label={L('Neues Passwort','Novo geslo')} name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required hint={L('Mindestens 12 Zeichen','Vsaj 12 znakov')}/><Button type="submit" busy={busy}>{L('Passwort ändern','Spremeni geslo')}</Button></form></section>}
    <section className="panel"><span className="eyebrow">ACCOUNT</span><h3>{me.user.email}</h3><p>{state.emailVerified?L('E-Mail-Adresse bestätigt.','E-poštni naslov je potrjen.'):L('E-Mail-Adresse noch nicht bestätigt.','E-poštni naslov še ni potrjen.')}</p></section>
  </div>;
}
