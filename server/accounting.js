import {hkdfSync,randomUUID} from 'node:crypto';
import {rateLimit} from 'express-rate-limit';
import {encryptControl,decryptControl} from './control-store.js';
import {changeDocument} from './pay-commercial.js';
import {provider,providers,credentials,reject} from './accounting-providers.js';
import {financeHasFeature} from '../shared/finance-plans.js';
import {isContactCountry} from '../shared/contact-countries.js';

const kind='finance_accounting';
const path='/api/finance/accounting';
export function accountingRoutes(app,{demo,store,accountKey,vault,emailPlatform,load,mutate,contactFields,send}){
  const key=(company,id)=>hkdfSync('sha256',accountKey,'','finance-accounting/'+company+'/'+id,32);
  app.use(path,rateLimit({windowMs:60000,limit:30}), (req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(demo||req.delegated||req.session.company.country!=='DE'||req.session.user.company_id!==req.session.company.id)return res.status(403).json({error:'ACCOUNTING_LOCKED'});
    if(req.method==='POST'&&/^\/(lexware|sevdesk|butler|candis)\/delete\/?$/.test(req.path))return next();
    if(!req.financeSubscription?.plan||!financeHasFeature(req.financeSubscription.plan,'accounting'))return res.status(403).json({error:'FINANCE_PLAN_UPGRADE_REQUIRED'});
    next();
  });
  app.get(path,async(req,res)=>{
    const data=await store.companyDocument(req.session.company.id,kind)||{};
    res.json({connected:Object.keys(data.connections||{}),history:data.history||{}});
  });
  app.post(path+'/:provider/:action',async(req,res)=>{
    const {provider:id,action}=req.params,company=req.session.company.id,user=req.session.user.id;
    const update=fn=>changeDocument(store,company,kind,s=>{
      s.connections??={};s.history??={};fn(s);return s;
    });
    try{
      if(!providers.includes(id))reject('ACCOUNTING_INPUT');
      if(action==='delete'){
        await update(s=>{delete s.connections[id]});
        return res.json({ok:true});
      }
      const encrypted=(await store.companyDocument(company,kind))?.connections?.[id];
      const saving=action==='connect';
      if(!saving&&!encrypted)reject('ACCOUNTING_CONNECT');
      const c=saving?credentials(id,req.body):decryptControl(encrypted,key(company,id));
      const api=provider(id,c,send);
      if(saving||action==='test'){
        if(id==='candis'&&await emailPlatform.mode()!=='smtp')reject('ACCOUNTING_SMTP');
        await api.contacts(0,true);
        if(saving)await update(s=>{s.connections[id]=encryptControl(c,key(company,id))});
        return res.json({ok:true,mailOnly:id==='candis'&&!c.key});
      }
      if(action==='contacts'&&id!=='candis'){
        const {page}=req.body;
        if(!Number.isSafeInteger(page)||page<0||page>9999)reject('ACCOUNTING_INPUT');
        const {items,more}=await api.contacts(page);
        return res.json({more,items:items.map(v=>({...v,country:isContactCountry(v.country)?v.country:''}))});
      }
      if(action==='import'&&id!=='candis'){
        const {items}=req.body;
        if(!Array.isArray(items)||!items.length||items.length>50)reject('ACCOUNTING_INPUT');
        return res.json(await mutate(req,s=>{
          let added=0;
          for(const row of items){
            const contact=contactFields(row),source=String(row.source||'');
            if(!source||source.length>150)reject('ACCOUNTING_INPUT');
            if(s.contacts.some(v=>v.origin===id&&v.originId===source||
              contact.email&&v.email?.toLowerCase()===contact.email.toLowerCase()||
              v.name.toLowerCase()===contact.name.toLowerCase()&&v.postalCode===contact.postalCode))continue;
            if(s.contacts.length>=500)reject('ACCOUNTING_LIMIT');
            s.contacts.push({...contact,id:randomUUID(),origin:id,originId:source});added++;
          }
          return {added,skipped:items.length-added};
        }));
      }
      const guidance=action==='accounts'&&id==='sevdesk';
      if(!guidance&&(action!=='send'||req.body.confirm!==true))reject('ACCOUNTING_INPUT');
      const d=(await load(req)).documents.find(v=>v.id===req.body.document);
      const file=d?.originals?.find(v=>['zugferd','xrechnung'].includes(v.format));
      if(!file||d.kind!=='invoice'||d.status!=='issued'||d.demo||d.cancelledBy||d.reversalOf||d.finalization?.status!=='FINALIZED')reject('ACCOUNTING_ORIGINAL');
      if(['lexware','sevdesk'].includes(id)&&(!['domestic','small_business'].includes(d.taxTreatment)||d.customer.country!=='DE'))reject('ACCOUNTING_TAX');
      if(id==='sevdesk'){
        const accounts=await api.accounts(d);
        if(guidance)return res.json({accounts});
        if(!accounts.some(a=>a.id===req.body.account))reject('ACCOUNTING_ACCOUNT');
      }
      if(id==='candis'&&await emailPlatform.mode()!=='smtp')reject('ACCOUNTING_SMTP');
      const bytes=await vault.get(company,file),ref=id+':'+d.id;
      if(id==='lexware'&&bytes.length>5_000_000)reject('ACCOUNTING_FILE_LIMIT');
      // Claim before any outbound write. Ambiguous failures require reconciliation,
      // never issue a second voucher after a lost response.
      await update(s=>{
        if(s.connections[id]!==encrypted)reject('ACCOUNTING_CONNECT');
        if(s.history[ref])reject('ACCOUNTING_DUPLICATE',409);
        s.history[ref]={status:'pending',user,at:new Date().toISOString()};
      });
      const record=fields=>update(s=>Object.assign(s.history[ref],fields));
      try{
        let remote;
        if(id==='candis'){
          const result=await emailPlatform.sendBilling({subject:'Rechnungsausgang '+d.number,text:'Ausgangsrechnung '+d.number,
            attachments:[{filename:file.filename,content:bytes,contentType:file.mime}]},{kind:'finance_candis',country:'DE',to:c.inbox});
          if(result.status!=='accepted')reject('ACCOUNTING_SMTP');
          remote=result.id;
        }else remote=await api.transfer(d,file,bytes,req.body.account,remote=>record({remote}));
        await record({remote,status:id==='candis'?'smtp':'sent'});
        res.json({ok:true});
      }catch(e){
        await record({status:'review'});
        reject(e.message==='ACCOUNTING_DUPLICATE'?e.message:'ACCOUNTING_REVIEW',409);
      }
    }catch(e){
      if(e.status&&/^(ACCOUNTING_|FINANCE_)/.test(e.message))return res.status(e.status).json({error:e.message});
      res.status(502).json({error:'ACCOUNTING_REQUEST'});
    }
  });
}
