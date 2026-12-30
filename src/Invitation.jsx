import React,{useEffect,useState} from 'react';
import {api,Button,Field,Logo} from './ui';
import {Contracts} from './Contracts';
import {useLanguage} from './Language';

export default function Invitation(){
 const {L,lang}=useLanguage(),tr=(de,en)=>lang==='en'?en:de;
 const [info,setInfo]=useState(null),[done,finish]=useState(false),[busy,setBusy]=useState(false),[failed,fail]=useState(false);
 const [params]=useState(()=>new URLSearchParams(location.hash.slice(1)));
 const unsubscribe=params.has('unsubscribe'),token=params.get(unsubscribe?'unsubscribe':'invite');
 useEffect(()=>{
   history.replaceState({},'','/welcome');
   if(!unsubscribe)api('/auth/invite/info',{token}).then(setInfo).catch(()=>fail(true));
 },[]);
 const submit=async e=>{
   e.preventDefault();setBusy(true);fail(false);
   try{
     await api(unsubscribe?'/auth/unsubscribe':'/auth/invite/activate',{token,...Object.fromEntries(new FormData(e.currentTarget))});
     finish(true);
   }catch{fail(true)}finally{setBusy(false)}
 };
 return <main style={{background:'#f4f2fc',minHeight:'100dvh',padding:'5vh 14px'}}>
 <div className="panel" style={{maxWidth:620,margin:'auto',padding:'clamp(18px,5vw,40px)',overflowWrap:'anywhere'}}>
 <Logo onClick={()=>location.assign("/")}/><h2>{unsubscribe?tr('Werbung abbestellen','Unsubscribe from offers'):tr('Firmenkonto aktivieren','Activate company account')}</h2>
 {failed&&<p role="alert">{tr('Bitte prüfen Sie den Link und Ihre Angaben oder fordern Sie eine neue Einladung an.','Check your link and details or request another invitation.')}</p>}
 {done?<><p>{unsubscribe?tr('Werbung abbestellt.','Unsubscribed.'):tr('Ihr Zugang ist aktiv.','Your account is active.')}</p><a href={unsubscribe?'/':info.plan.startsWith('Finance')?'/?finance=1':'/?login=1'}>{unsubscribe?'Equitensa':tr('Anmelden','Sign in')} →</a></>:unsubscribe||info?
 <form style={{display:'grid',gap:18}} onSubmit={submit}>
 {info&&<><strong>{info.name} · {info.email}</strong><div>{info.plan} · {tr('12 Monate kostenlos, keine automatische Verlängerung','12 months free, no automatic renewal')}</div>
 <Field label={tr('Passwort (mind. 12 Zeichen)','Password (12 characters minimum)')} required type="password" autoComplete="new-password" name="password" minLength={12} maxLength={128}/>
 <Contracts country="DE" L={L} registration={info}/></>}
 <Button type="submit" busy={busy}>{unsubscribe?tr('Abmeldung bestätigen','Confirm unsubscribe'):tr('Kostenfrei aktivieren','Activate for free')}</Button>
 </form>:!failed&&'…'}
 </div></main>;
}