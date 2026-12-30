import {payEnabled} from '../shared/invoice-access.js';
import {suggestMapping,validateImportContext} from './importer.js';
import {columns} from '../shared/hr-import.js';
import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto';
import {rateLimit} from 'express-rate-limit';
import {connectors,includesHrApi} from '../shared/hr-import.js';
import {HrisIntegrationFactory} from './hris.js';
import {credentials,ConnectorError} from './hr-connectors.js';

export async function apiEnabled(store,id){
  const order=await store.activeOrder(id);
  return order?.mode!=='sandbox'&&order?.status!=='sandbox_active'&&payEnabled(order)&&includesHrApi(order.plan);
}

function seal(key,binding,object){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(binding));
  const body=Buffer.concat([cipher.update(JSON.stringify(object)),cipher.final()]);
  return {v:1,box:Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64')};
}
function open(key,binding,record){
  const bytes=Buffer.from(record.box,'base64');
  const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
  cipher.setAAD(Buffer.from(binding));
  cipher.setAuthTag(bytes.subarray(12,28));
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString());
}

export function hrRoutes(app,{store,accountKey,hrFetch,parseInput}){
  const key=hkdfSync('sha256',accountKey,'','equitensa/hr-credentials/v1',32);
  const kind=id=>'hr_connector_'+id;
  const path='/api/integrations/direct';
  const limit=rateLimit({windowMs:60000,limit:12,keyGenerator:req=>req.session.company.id});
  app.get(path,async(req,res)=>{
    const {company}=req.session;
    if(req.delegated||company.demoOnly)return res.sendStatus(403);
    const connected=[];
    for(const [id] of connectors)if((await store.companyDocument(company.id,kind(id)))?.box)connected.push(id);
    res.json({enabled:await apiEnabled(store,company.id),connected});
  });
  app.post(path+'/:provider/:action',limit,async(req,res)=>{
    const {company,user}=req.session,{provider,action}=req.params;
    if(req.delegated||company.demoOnly)return res.sendStatus(403);
    if(!connectors.some(([id])=>id===provider)||!['test','save','sync','delete','stage','annual'].includes(action))return res.sendStatus(404);
    const id=company.id,slot=kind(provider),binding=id+'/'+slot;
    const audit=extra=>store.audit(id,'hr_connector_'+action,{provider,user_id:user.id,...extra});
    // Revocation must remain possible after cancellation or downgrade.
    if(action==='delete'){
      await store.deleteCompanyDocument(id,slot);
      await audit({});
      return res.json({ok:true});
    }
    if(!await apiEnabled(store,id))return res.status(403).json({error:'HR_UPGRADE'});
    const {year}=req.body;
    if(['sync','stage','annual'].includes(action)&&(!Number.isInteger(year)||year<2000||year>2100))return res.status(400).json({error:'INVALID_YEAR'});
    const previous=await store.companyDocument(id,slot);
    const supplied=action==='save'||(action==='test'&&req.body.secret);
    if(!supplied&&!previous?.box)return res.status(409).json({error:'HR_NOT_CONNECTED'});
    if(action==='annual'){
      if(!previous?.box)return res.status(409).json({error:'HR_NOT_CONNECTED'});
      try{
        const {headers,rows,selectionRequired}=await parseInput(req);
        if(selectionRequired||!rows?.length||rows.length>10000||validateImportContext(headers,rows,{country:company.country,year}).length)throw Error();
        const {mapping}=suggestMapping(headers);
        if(!mapping.internal_id||!mapping.base_annual||!mapping.paid_hours_annual)throw Error();
        const records=rows.map(row=>Object.fromEntries(columns.filter(k=>mapping[k]).map(k=>[k,String(row[mapping[k]]??'').trim()])));
        const ids=new Set(records.map(r=>r.internal_id));
        if(ids.size!==rows.length||ids.has(''))throw Error();
        return res.json({records});
      }catch{return res.status(422).json({error:'HR_ANNUAL_INVALID'});}
    }
    if(action==='stage'){
      const records=req.body.records;
      if(!previous?.box||!Array.isArray(records)||!records.length||records.length>10000||
        records.some(row=>columns.some(k=>typeof row?.[k]!=='string'||!row[k].trim()||row[k].length>255)))
        return res.status(422).json({error:'HR_INCOMPLETE'});
      const payload=JSON.stringify(records.map(row=>Object.fromEntries(columns.map(k=>[k,row[k].trim()]))));
      if(await store.countPendingBatches(id)>=20)return res.status(429).json({error:'INGEST_QUEUE_FULL'});
      const batch=await store.createIngestBatch(id,{key_id:null,source:connectors.find(([key])=>key===provider)[1],reporting_year:year,record_count:records.length,payload});
      await audit({year,count:records.length,batch_id:batch.id});
      return res.json({batch:{id:batch.id,reporting_year:year,source:batch.source,record_count:records.length}});
    }
    let input,rows;
    try{
      input=supplied?credentials(provider,req.body):open(key,binding,previous);
      const adapter=HrisIntegrationFactory.getProvider(provider,input);
      if(action==='sync')rows=await adapter.fetchEmployees({fetcher:hrFetch,year});
      else await adapter.testConnection({fetcher:hrFetch});
    }catch(error){
      return res.status(error instanceof ConnectorError?422:502).json({error:error instanceof ConnectorError?error.message:'HR_CONNECTION_FAILED'});
    }
    if(!await apiEnabled(store,id))return res.status(403).json({error:'HR_UPGRADE'});
    if(previous?.box!==(await store.companyDocument(id,slot))?.box)return res.status(409).json({error:'HR_CHANGED'});
    if(action==='save')await store.saveCompanyDocument(id,slot,seal(key,binding,input));
    await audit(rows?{year,count:rows.length}:{});
    res.json({ok:true,rows});
  });
}
