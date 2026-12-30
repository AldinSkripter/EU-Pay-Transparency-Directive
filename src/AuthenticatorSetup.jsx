import React,{useEffect,useRef,useState} from 'react';
import {RotateCcw,ShieldCheck} from 'lucide-react';
import {Button} from './ui';
import './authenticator.css';

export function AuthenticatorIntro({en}){
  return <div className="totp-intro">
    <strong>{en?'1. Get an authenticator app':'1. Authenticator-App installieren'}</strong>
    <div>{en?'On your phone, install ':'Installieren Sie auf Ihrem Smartphone '}<b>Google Authenticator</b>{en?' or ':' oder '}<b>Microsoft Authenticator</b>{en?' from the App Store or Google Play. Already using a TOTP app? You can use it here.':' aus dem App Store oder Google Play. Sie können auch eine vorhandene TOTP-App verwenden.'}</div>
  </div>;
}

function ScanCode({uri,en}){
  const canvas=useRef(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let live=true;
    import('qrcode').then(({default:qr})=>{
      if(live)return qr.toCanvas(canvas.current,uri,{margin:4,scale:6,errorCorrectionLevel:'M'});
    }).catch(()=>{if(live)setFailed(true)});
    return ()=>{live=false};
  },[uri]);
  return failed?<div role="alert">{en?'QR unavailable. Use the manual key below.':'QR-Code nicht verfügbar. Verwenden Sie den Schlüssel unten.'}</div>:
    <canvas ref={canvas} role="img" aria-label={en?'Equitensa setup QR code':'QR-Code für Equitensa'}/>;
}

export default function AuthenticatorSetup({en,setup,busy,confirm,restart}){
  const [code,setCode]=useState('');
  const [expired,setExpired]=useState(false);
  const label=(de,english)=>en?english:de;
  const uri=setup.uri||setup.otpauth;
  useEffect(()=>{
    if(!setup.until)return;
    const timer=setTimeout(()=>setExpired(true),Math.max(0,setup.until-Date.now()));
    return ()=>clearTimeout(timer);
  },[setup.until]);
  return <div className="totp-setup">
    {expired?<div role="alert">{label('Einrichtung abgelaufen. Starten Sie erneut und scannen Sie den neuen QR-Code.','Setup expired. Start again and scan the new QR code.')}</div>:<>
      <strong>{label('2. Equitensa hinzufügen','2. Add Equitensa')}</strong>
      <div>{label('Tippen Sie in der App auf + und scannen Sie den QR-Code. Bei Microsoft wählen Sie „Anderes Konto“.','Tap + in the app and scan the QR code. In Microsoft Authenticator, select “Other account”.')}</div>
      <ScanCode uri={uri} en={en}/>
      <small>{label('QR-Code und Schlüssel geheim halten.','Keep the QR code and key private.')} {setup.until&&label('10 Minuten gültig.','Valid for 10 minutes.')}</small>
      <details>
        <summary>{label('Am selben Gerät oder ohne Kamera?','On the same device or without a camera?')}</summary>
        <a href={uri}>{label('In der Authenticator-App öffnen','Open in authenticator app')} ↗</a>
        <div>{label('Alternativ in der App „Schlüssel eingeben“ wählen. Kontoname Equitensa, Typ zeitbasiert (TOTP).','Alternatively choose “Enter setup key” in the app. Use Equitensa as the account name and time-based (TOTP) as the type.')}</div>
        <code>{setup.secret}</code>
      </details>
      <form onSubmit={e=>{e.preventDefault();if(!busy&&code.length===6){confirm(code);setCode('')}}}>
        <label><strong>{label('3. Sechsstelligen Code bestätigen','3. Confirm the six-digit code')}</strong>
          <span>{label('Geben Sie den aktuellen Code aus der App ein. Er wechselt alle 30 Sekunden.','Enter the current code from the app. It changes every 30 seconds.')}</span>
          <input autoComplete="one-time-code" inputMode="numeric" placeholder="000000" required pattern="[0-9]{6}" value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,'').slice(0,6))}/>
        </label>
        <Button type="submit" busy={busy} disabled={code.length!==6}><ShieldCheck size={18}/>{label('2FA aktivieren','Enable 2FA')}</Button>
      </form>
      <div>{label('Speichern Sie anschließend die Wiederherstellungscodes an einem sicheren Ort.','Next, save your recovery codes somewhere safe.')}</div>
    </>}
    <button className="totp-restart" type="button" disabled={busy} onClick={restart}><RotateCcw size={15}/>{label('Einrichtung neu starten','Restart setup')}</button>
  </div>;
}
