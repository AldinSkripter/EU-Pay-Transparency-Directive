import React,{useSyncExternalStore} from 'react';
import english from './english.json';
import './language.css';

const key='equitensa-language';
let language='de';
try{if(localStorage.getItem(key)==='en')language='en'}catch{}
if(typeof document!=='undefined')document.documentElement.lang=language;
const subscribers=new Set();
function update(value){
  language=value==='en'?'en':'de';
  document.documentElement.lang=language;
  subscribers.forEach(fn=>fn());
}
if(typeof window!=='undefined')window.addEventListener('storage',e=>{if(e.key===key)update(e.newValue)});
function subscribe(fn){subscribers.add(fn);return ()=>subscribers.delete(fn)}
const german=de=>de;
const translate=(de,sl,en)=>en??(typeof de==='string'&&Object.hasOwn(english,de)?english[de]:de);
export function useLanguage(){
  const lang=useSyncExternalStore(subscribe,()=>language);
  return {lang,L:lang==='en'?translate:german};
}
export function Language(){
  const {lang}=useLanguage();
  return <div className="eq-language" role="group" aria-label={lang==='en'?'Language':'Sprache'}>
    {['de','en'].map(code=><button type="button" lang={code} key={code} aria-pressed={lang===code}
      title={code==='en'?'English':'Deutsch'} onClick={()=>{
        try{localStorage.setItem(key,code)}catch{}
        update(code);
      }}>{code.toUpperCase()}</button>)}
  </div>;
}
