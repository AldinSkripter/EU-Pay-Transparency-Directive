import {createHash,randomUUID} from 'node:crypto';

// Keep payment and delivery events separate from the finalized content.
function content({payments,deliveries,share,cancelledBy,hash,...rest}) {
  return JSON.parse(JSON.stringify(rest));
}
function canonical(value) {
  if(Array.isArray(value))return value.map(canonical);
  if(value && typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
const digest=d=>createHash('sha256').update(JSON.stringify(canonical(content(d)))).digest('hex');
export function seal(d){
  d.finalized_at=d.issuedAt;
  d.finalization={status:'FINALIZED'};
  d.hash=digest(d);
}
export function protect(before,after){
  const map=new Map(after.documents.map(d=>[d.id,d]));
  const invalid=()=>{throw Object.assign(Error('FINANCE_IMMUTABLE'),{status:409})};
  for(const old of before.documents){
    if(old.status!=='issued'||old.kind==='offer')continue;
    const d=map.get(old.id);
    if(!d||d.hash!==old.hash||digest(d)!==digest(old)||(old.cancelledBy&&old.cancelledBy!==d.cancelledBy))invalid();
  }
  for(const d of map.values()){
    if(d.finalization&&digest(d)!==d.hash)invalid();
    if(d.cancelledBy&&map.get(d.cancelledBy)?.reversalOf!==d.id)invalid();
  }
}
export function reverse(original,number,date,kind){
  const d=structuredClone(original);
  for(const field of ['originals','issuanceRequest','deliveries','share','sourceOfferId','hash','finalization','finalized_at'])delete d[field];
  Object.assign(d,{kind,id:randomUUID(),number,issueDate:date,dueDate:date,createdAt:new Date().toISOString(),
    issuedAt:new Date().toISOString(),payments:[],reversalOf:original.id,reference:original.number,note:''});
  for(const row of [d,...d.lines,...d.taxes]){
    for(const k of ['netCents','taxCents','grossCents','discountCents'])if(row[k])row[k]=-row[k];
  }
  for(const row of d.lines)row.quantity='-'+row.quantity;
  return d;
}