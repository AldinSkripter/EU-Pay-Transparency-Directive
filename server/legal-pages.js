import {avvDrafts,fill,providerFields} from './consent.js';
function editor(state){
 const pages={...state.legalPages};
 const issuer=state.invoicing?.issuer;
 const provider=state.avvProvider||{name:issuer?.name||'',street:issuer?.address||'Omerskopfstr. 60',city:issuer?issuer.postalCode+' '+issuer.city:'77855 Achern'};
 for(const [country,draft] of Object.entries(avvDrafts)){
   if(issuer)pages[country+'/impressum']??={revision:0,published:null,draft:['Equitensa – ein Produkt von JDAxis.de',issuer.name,issuer.address,issuer.postalCode+' '+issuer.city,country==='SI'?'Nemčija':'Deutschland',issuer.phone,issuer.email,issuer.vatId].filter(Boolean).join('\n')};
   pages[country+'/avv']??={revision:0,draft,published:null};
 }
 return {pages,provider};
}
import { legalLinks } from '../shared/legal-links.js';

import { controlAudit } from './control-store.js';

const escapeText = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export function legalAdminRoutes(router, control, editable) {
  router.get('/legal', async (req,res) => res.json(editor(await control.read())));
  router.post('/legal', editable, async (req,res) => {
    const {country,path,action,text,revision} = req.body;
    if (!['DE','AT','SI'].includes(country) || !legalLinks.some(link=>link.path===path)
        || !['save','publish','withdraw'].includes(action) || typeof text!=='string'
        || text.length>60000 || (action==='publish'&&!text.trim()))
      return res.status(400).json({error:'INVALID_LEGAL_PAGE'});
    const p=req.body.provider||{};
    const provider=Object.fromEntries(['name','street','city'].map(k=>[k,typeof p[k]==='string'?p[k].trim().slice(0,200):'']));
    if(path==='/avv'&&action==='publish'&&Object.values(provider).some(v=>!v))return res.status(400).json({error:'PROVIDER_REQUIRED'});
    const result = await control.mutate(state=>{
      const pages=state.legalPages ??= {};
      const key=country+path;
      const previous=pages[key] || {revision:0, published:null};
      if(previous.revision!==revision) throw Error('SETTINGS_CHANGED');
      const now=new Date().toISOString();
      if(path==='/avv'&&action!=='withdraw')state.avvProvider=provider;
      const published=action==='publish'?{text:path==='/avv'?fill(text,providerFields(provider)):text,at:now}:action==='withdraw'?null:previous.published;
      pages[key]={draft:text,published,updatedAt:now,revision:revision+1};
      controlAudit(state,req.owner.email,'legal_'+action,{country,path,revision:revision+1});
      return editor(state);
    });
    res.json(result);
  });
}

export function legalPages(app, control) {
  for (const { path, de, sl } of legalLinks) {
    app.get(path, async (req, res) => {
      const country = req.marketContext.country;
      const lang = 'de';
      const title = lang === 'sl' ? sl : de;
      const published = (await control.read()).legalPages?.[country+path]?.published;
      res.set('Referrer-Policy', 'no-referrer');
      if (!published) res.set('X-Robots-Tag', 'noindex');
      res.set('Cache-Control', 'no-store');
      const message = lang === 'sl'
        ? 'Dokument še ni objavljen. Ta stran je namenjena predogledu.'
        : 'Dieses Dokument ist noch nicht veröffentlicht. Diese Seite dient der Vorschau.';
      res.type('html').send(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${title} · Equitensa</title><link rel="stylesheet" href="/legal.css"></head>
        <body><main><a href="/?home=1">← ${country==='SI'?'Domov':'Startseite'}</a><h1>${title}</h1><article lang="${country==='SI'?'sl':'de'}">${published?escapeText(published.text):message}</article>
        <nav>${legalLinks.map(item => `<a href="${item.path}?lang=${lang}">${item[lang]}</a>`).join('')}</nav>
        </main></body></html>`);
    });
  }
}
