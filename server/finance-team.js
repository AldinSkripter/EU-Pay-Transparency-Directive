import {changeDocument} from './pay-commercial.js';
import {rateLimit} from 'express-rate-limit';
import {recipientOk} from './finance-mail.js';

const key='finance_members';
const deny=res=>res.status(403).json({error:'FINANCE_ACCESS_DENIED'});
export function financeTeam(app,{store,released,control,emailPlatform}){
 app.get('/api/finance-spaces',async(req,res)=>{
  if(!released||req.delegated||req.session.company.demoOnly)return res.json([]);
  const user=req.session.user;
  const {rows}=await store.pool.query("SELECT company_id,document FROM company_documents WHERE kind=$1 AND document->'members' @> $2::jsonb",[key,JSON.stringify([{email:user.email}])]);
  const spaces=[];
  for(const row of rows){
   const m=row.document.members.find(m=>m.email===user.email);
   if(m&&(!m.id||m.id===user.id)&&!(await control.read()).suspended[row.company_id]){
    const c=await store.company(row.company_id);
    if(c)spaces.push({id:c.id,name:c.name,role:m.role});
   }
  }
  res.json(spaces);
 });
 app.use('/api/finance',async(req,res,next)=>{
  const id=req.query.workspace;
  if(id===undefined)return next();
  if(!released||req.delegated||req.session.company.demoOnly||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||id===req.session.company.id||(await control.read()).suspended[id])return deny(res);
  const team=await store.companyDocument(id,key);
  const index=team?.members?.findIndex(m=>m.email===req.session.user.email&&(!m.id||m.id===req.session.user.id))??-1;
  if(index<0)return deny(res);
  const role=team.members[index].role;
  const read=['GET','HEAD'].includes(req.method)&&/^\/(?:documents\/[\w-]+\/(?:pdf|originals\/[\w-]+|bundle\.zip)|attachments\/[\w-]+|export\.csv|archive\.zip|receivables\.csv|export)?$/i.test(req.path);
  const write=req.method==='POST'&&(/^\/datev$/i.test(req.path)||role==='editor'&&/^\/(?:documents(?:\/[\w-]+\/(?:edit|duplicate|convert|payment|offer-status))?|contacts|products|expenses|receipt-scan|receipt-import|preview|qr-preview|einvoice-preview)$/i.test(req.path));
  if(!read&&!write)return deny(res);
  const company=await store.company(id);
  if(!company||company.country!=='DE')return deny(res);
  req.session={...req.session,company};req.financeMember={role,index};next();
 });
}
export function teamManagement(app,{store,released,emailPlatform,wrap}){
 app.get('/api/finance/team',wrap(async(req,res)=>{
   if(!released)return deny(res);
   res.json((await store.companyDocument(req.session.company.id,key))?.members||[]);
 }));
 app.post('/api/finance/team',rateLimit({windowMs:60000,limit:10}),wrap(async(req,res)=>{
   if(!released)return deny(res);
   const email=String(req.body.email||'').trim().toLowerCase(),role=req.body.role;
   if(!recipientOk(email)||email===req.session.user.email||!['editor','accountant','remove'].includes(role))return deny(res);
   const company=req.session.company;
   const user=await store.findUser(email);
   const result=await changeDocument(store,company.id,key,async(doc,client)=>{
     const members=doc.members||[];
     if(role==='remove')return {members:members.filter(m=>m.email!==email)};
     const row=(await client.query('SELECT * FROM finance_subscriptions WHERE company_id=$1 FOR UPDATE',[company.id])).rows[0];
     const cap=row?.management?.sid===row?.subscription_id?row?.management?.pending?.paidSeats:null;
     if(members.length+1>=Math.min(req.financeSubscription.paidSeats,row?.seats||0,cap??Infinity)||members.some(m=>m.email===email))throw Object.assign(Error('FINANCE_SEAT_UNAVAILABLE'),{status:409});
     return {members:[...members,{email,role,id:user?.id||null,at:new Date().toISOString()}]};
   });
   let notified=false;
   if(role!=='remove'&&await emailPlatform.mode()==='smtp'){
    try{
     const text='Sie wurden zu Equitensa Finance eingeladen. Melden Sie sich mit dieser E-Mail-Adresse unter https://equitensa.de/?finance=1 an oder erstellen Sie ein Konto. Wählen Sie anschließend den freigegebenen Arbeitsbereich. Sie benötigen kein eigenes Paket.';
     notified=(await emailPlatform.sendBilling({subject:'Einladung zu Equitensa Finance',text,html:'<p>'+text+'</p>'},{kind:'finance_team',country:'DE',to:email})).status==='accepted';
    }catch{}
   }
   res.json({members:result.members,notified});
 }));
}
