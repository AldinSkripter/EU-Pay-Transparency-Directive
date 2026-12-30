import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import PDFDocument from 'pdfkit';
import {existsSync} from 'node:fs';
export const avvDraft=readFileSync(new URL('./avv-de.md',import.meta.url),'utf8');
export const avvDrafts={DE:avvDraft,AT:avvDraft,SI:readFileSync(new URL('./avv-sl.md',import.meta.url),'utf8')};

export function fill(template,fields){
  return template.replace(/\[([A-Z_]+)\]/g,(token,key)=>fields[key]??token);
}
export function providerFields(p){
  return {EURE_FIRMA_NAME:p.name,EURE_STRASSE:p.street,EURE_PLZ_ORT:p.city};
}
export function contractSet(state,country,demo){
  if(!['DE','AT','SI'].includes(country))return null;
  const docs={};
  for(const path of ['/agb','/datenschutz','/avv']){
    const pub=state.legalPages?.[country+path]?.published;
    if(!pub&&!demo)return null;
    docs[path]=pub?.text??('DEMO · '+path+' · Ohne Rechtswirkung / Brez pravnega učinka');
  }
  const version=createHash('sha256').update(JSON.stringify([country,demo,docs])).digest('hex');
  return {version,docs,demo};
}
export function personalize(text,company,user,client,at,ip){
  return fill(text,{KUNDEN_FIRMENNAME:client.name||company.name,KUNDEN_STRASSE:client.street,
    KUNDEN_PLZ_ORT:client.postal+' '+client.city,KUNDEN_LAND:company.country,
    BENUTZER_NAME:client.signer||user.email,BENUTZER_EMAIL:user.email,TIMESTAMP:at,IP_ADRESSE:ip});
}
export async function consent(req,res,control,demo,company,user,purpose){
  const set=contractSet(await control.read(),company.country,demo);
  const {legalAccepted,legalVersion,street,postal,city,signer}=req.body;
  if(!set||!(legalAccepted===true||legalAccepted==='yes')||legalVersion!==set.version||
    ![street,postal,city,signer].every(v=>typeof v==='string'&&v.trim()&&v.length<=200&&!/[\x00-\x1f]/.test(v))){
    res.status(409).json({error:'LEGAL_ACCEPTANCE_REQUIRED'});return null;
  }
  const at=new Date().toISOString(),client={street,postal,city,signer};
  return {company_id:company.id,user_id:user.id,company_name:company.name,accepted_version:set.version,
    timestamp_utc:at,ip_address:req.ip,purpose,snapshot:{...set,client,email:user.email,
    text:personalize(set.docs['/avv'],company,user,client,at,req.ip)}};
}
export async function recordAcceptance(db,r){
  if(!db.query){(db.consents??=[]).push(structuredClone(r));return}
  await db.query('INSERT INTO legal_acceptances(company_id,user_id,company_name,accepted_version,timestamp_utc,ip_address,purpose,snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [r.company_id,r.user_id,r.company_name,r.accepted_version,r.timestamp_utc,r.ip_address,r.purpose,r.snapshot]);
}
export async function receipts(store,companyId){
  const rows=store.pool?(await store.pool.query('SELECT * FROM legal_acceptances WHERE company_id=$1 ORDER BY id DESC',[companyId])).rows:(store.consents||[]).filter(r=>r.company_id===companyId).reverse();
  return rows.map(r=>({text:r.snapshot.text,email:r.snapshot.email,at:new Date(r.timestamp_utc).toISOString(),ip:r.ip_address,
    hash:createHash('sha256').update(JSON.stringify([r.accepted_version,r.timestamp_utc,r.user_id,r.purpose,r.snapshot.text])).digest('hex'),
    user:r.user_id,demo:r.snapshot.demo,version:r.accepted_version,client:r.snapshot.client}));
}
export function agreementPdf(res,v){
  res.set({'Content-Type':'application/pdf','Cache-Control':'no-store','Content-Disposition':'attachment; filename="Equitensa-AVV.pdf"'});
  const pdf=new PDFDocument({size:'A4',margin:52});pdf.pipe(res);
  const font=[process.env.PDF_FONT_PATH,'C:/Windows/Fonts/arial.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find(p=>p&&existsSync(p));
  if(font)pdf.font(font);
  pdf.fontSize(10).text((v.demo?'DEMO\n':'')+v.text.replace(/^#+ /gm,'').replaceAll('**',''),{lineGap:3});
  pdf.moveDown().fontSize(9).text([v.at,v.email,v.ip,v.version,v.hash].filter(Boolean).join('\n'));pdf.end();
}
