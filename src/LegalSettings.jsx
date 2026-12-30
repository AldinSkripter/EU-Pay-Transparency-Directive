import './legal-editor.css';
import React, {useState} from 'react';
import {useAdminLang} from './admin-i18n';
import {api, Button, Field, Tag} from './ui';
import {legalLinks} from '../shared/legal-links.js';
import {regionalSites} from '../shared/regional-sites.js';

export default function LegalSettings({data, busy, perform, canWrite, onSaved}) {
  const {lang}=useAdminLang();
  const L=(de,en)=>lang==='de'?de:en;
  const [country,select]=useState('DE');
  const [path,choose]=useState('/impressum');
  const [provider,update]=useState(data.provider||{});
  const [edits,edit]=useState({});
  const [password,setPassword]=useState('');
  const [preview,toggle]=useState(false);
  const key=country+path;
  const current=data.pages[key]||{revision:0,draft:''};
  const text=edits[key]??current.draft;
  const dirty=text!==current.draft||(path==='/avv'&&JSON.stringify(provider)!==JSON.stringify(data.provider||{}));
  const name=link=>link[country==='SI'?'sl':'de'];
  function save(action){
    if(action==='withdraw'&&!window.confirm(L('Seite wirklich zurückziehen? Der Entwurf bleibt gespeichert.','Withdraw this page? The draft will be retained.')))return;
    perform(async()=>{
      const result=await api('/admin/legal',{country,path,text,provider,revision:current.revision,action,currentPassword:password});
      setPassword('');
      onSaved(result);
      edit(values=>{const next={...values};delete next[key];return next});
    });
  }
  return <section className="panel legal-editor">
    <div className="button-row">{Object.entries(regionalSites).map(([id,site])=>
      <Button key={id} disabled={busy} secondary={country!==id} aria-pressed={country===id} onClick={()=>select(id)}>{id} · {new URL(site.origin).hostname}</Button>
    )}</div>
    <div className="button-row">{legalLinks.map(link=>
      <Button key={link.path} disabled={busy} secondary={path!==link.path} aria-pressed={path===link.path} onClick={()=>choose(link.path)}>{name(link)} {data.pages[country+link.path]?.published?'✓':''}</Button>
    )}</div>
    <div className="button-row">
      <Tag tone={current.published?'mint':'violet'}>{current.published?L('Veröffentlicht','Published')+' · '+new Date(current.published.at).toLocaleString():L('Nicht veröffentlicht','Unpublished')}</Tag>
      {dirty?L('Ungespeicherte Änderungen','Unsaved changes'):current.revision>0&&text!==current.published?.text?L('Entwurf gespeichert','Draft saved'):null}
      <button type="button" className="text-button" onClick={()=>toggle(!preview)}>{preview?L('Bearbeiten','Edit'):L('Vorschau','Preview')}</button>
    </div>
    {path==='/avv'&&<fieldset><legend>{L('Anbieter · vor Veröffentlichung prüfen','Provider · review before publication')}</legend>
      {['name','street','city'].map((k,i)=><Field key={k} label={['Firma','Straße','PLZ / Ort'][i]} disabled={!canWrite} value={provider[k]||''} onChange={e=>update({...provider,[k]:e.target.value})}/>)}
      <p>{L('Hosting, Fristen, TOM und Unterauftragnehmer vorab prüfen. Kundendaten werden für jeden Vertrag eingesetzt.','Verify hosting, retention, safeguards and processors. Customer data is merged per agreement.')}</p>
    </fieldset>}
    <label htmlFor="legal-content">{name(legalLinks.find(item=>item.path===path))} · {country} · {text.length.toLocaleString()} / 60 000</label>
    {preview?<article>{text}</article>:<textarea id="legal-content" lang={country==='SI'?'sl':'de'} maxLength={60000} readOnly={!canWrite||busy} value={text} onChange={e=>edit({...edits,[key]:e.target.value})} placeholder={L('Text mit Absätzen einfügen. HTML wird als Text angezeigt.','Paste plain text with paragraphs. HTML is shown as text.')}/>}
    {canWrite&&<>
      <Field label={L('Aktuelles Passwort','Current password')} type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/>
      <div className="button-row">
        <Button busy={busy} disabled={!password||!dirty} secondary onClick={()=>save('save')}>{L('Entwurf speichern','Save draft')}</Button>
        <Button busy={busy} disabled={!password||!text.trim()||text===current.published?.text} onClick={()=>save('publish')}>{L('Jetzt veröffentlichen','Publish now')}</Button>
        {current.published&&<Button busy={busy} secondary disabled={!password||dirty} onClick={()=>save('withdraw')}>{L('Zurückziehen','Withdraw')}</Button>}
      </div>
    </>}
    {current.published&&<details><summary>{L('Öffentlichen Text ansehen','Show published text')}</summary><article>{current.published.text}</article></details>}
  </section>;
}
