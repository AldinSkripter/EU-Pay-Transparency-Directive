import {randomUUID,randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {gzip,gunzip} from 'node:zlib';
import {promisify} from 'node:util';
import {PAY_METHOD} from './pay.js';
import {regulatory} from './regulatory.js';

const compress=promisify(gzip),decompress=promisify(gunzip);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const binding=entry=>Buffer.from(['pay-report-v1',entry.company_id,entry.id,entry.sha256,entry.methodology_version].join('/'));

export async function archivePayReport(store,key,{company,user,snapshot,output,format,type,mime,filename}){
  const bytes=Buffer.from(output);
  const entry={
    id:randomUUID(),company_id:company.id,snapshot_id:snapshot.id,
    source_ids:[snapshot.id,...snapshot.history.map(h=>h.id)],
    user_id:user.id,created_at:new Date().toISOString(),methodology_version:PAY_METHOD,
    rules_version:snapshot.nationalRule?.id??regulatory.version,reporting_year:snapshot.reporting_year,audience:snapshot.audience,
    format,report_type:type,prepared:Boolean(snapshot.prepared),sha256:hash(bytes)
  };
  const compressed=await compress(JSON.stringify({company,snapshot,entry,mime,filename,output:bytes.toString('base64')}));
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(binding(entry));
  const body=Buffer.concat([cipher.update(compressed),cipher.final()]);
  const record={...entry,encrypted_payload:Buffer.concat([iv,cipher.getAuthTag(),body])};
  if(store.pool){
    const fields=Object.keys(record);
    const result=await store.pool.query(
      'WITH sources AS (SELECT id FROM snapshots WHERE company_id=$2 AND id=ANY($4::uuid[]) FOR KEY SHARE) '+
      'INSERT INTO pay_report_archive('+fields.join(',')+') SELECT '+fields.map((_,i)=>'$'+(i+1)).join(',')+
      ' WHERE (SELECT count(*) FROM sources)=cardinality($4::uuid[])',Object.values(record));
    if(!result.rowCount)throw Error('PAY_REPORT_SOURCE_CHANGED');
  }else{
    if(!entry.source_ids.every(id=>store.snapshots.some(s=>s.id===id&&s.company_id===company.id)))throw Error('PAY_REPORT_SOURCE_CHANGED');
    (store.payReports??=new Map()).set(entry.id,record);
  }
  return entry;
}
export async function readPayReport(store,key,companyId,id){
  const row=store.pool?(await store.pool.query('SELECT * FROM pay_report_archive WHERE company_id=$1 AND id=$2',[companyId,id])).rows[0]:store.payReports?.get(id);
  if(!row||row.company_id!==companyId)return null;
  const bytes=row.encrypted_payload;
  const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
  cipher.setAAD(binding(row));cipher.setAuthTag(bytes.subarray(12,28));
  const result=JSON.parse((await decompress(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]))).toString());
  result.output=Buffer.from(result.output,'base64');
  if(hash(result.output)!==row.sha256)throw Error('INVALID_REPORT_ARCHIVE');
  return result;
}
export function archiveRoutes(app,store,key){
  app.get('/api/pay-report-archive/:id',async(req,res)=>{
    const {company,user}=req.session;
    if(req.delegated||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(req.params.id))return res.sendStatus(404);
    const data=await readPayReport(store,key,company.id,req.params.id);
    if(!data)return res.sendStatus(404);
    await store.audit(company.id,'archived_report_downloaded',{report_id:data.entry.id,user_id:user.id});
    res.set({'Content-Type':data.mime,'Content-Disposition':data.filename,'X-Report-Methodology':data.entry.methodology_version,
      'X-Report-Id':data.entry.id,'X-Report-SHA256':data.entry.sha256,'X-Report-Status':data.entry.prepared?'PREPARED_INTERNAL_UNVERIFIED':'DRAFT_UNVERIFIED'}).send(data.output);
  });
}
