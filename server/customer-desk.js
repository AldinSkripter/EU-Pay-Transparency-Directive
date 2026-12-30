import {randomBytes,randomUUID} from 'node:crypto';
import {rateLimit} from 'express-rate-limit';
import {hashPassword,hashToken} from './auth.js';
import {controlAudit} from './control-store.js';
import {contractSet,consent} from './consent.js';
import {plans} from '../shared/plans.js';
import {financePlans,financeQuote} from '../shared/finance-plans.js';
import {financeInitial} from './finance.js';
import {customerMail} from '../shared/customer-mail.js';

const secret=()=>randomBytes(32).toString('hex');
const valid=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const error=(res,code,status=400)=>res.status(status).json({error:code});
const catalog=[...plans.map(p=>({id:p.id,name:'Pay · '+p.name})),...financePlans.map(p=>({id:p.id,name:'Finance · '+p.name,seats:p.includedSeats}))];
const line=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const live=v=>v?.expires>Date.now();
function prune(s){
  s.invitations??={};
  for(const [key,v] of Object.entries(s.invitations))if(!live(v))delete s.invitations[key];
}
export function deskAdmin(router,{store,control,editable,emailPlatform,demo}){
  router.get('/desk',async(req,res)=>{
    if(req.owner.role!=='owner')return error(res,'OWNER_WRITE_REQUIRED',403);
    const s=await control.read();
    res.json({mode:await emailPlatform.mode(),plans:catalog.filter(p=>!p.seats||demo||process.env.FINANCE_RELEASE==='enabled'),
      legal:!!contractSet(s,'DE',demo),pending:Object.values(s.invitations||{}).filter(live).map(({id,email,name,plan,expires})=>({id,email,name,plan,expires}))});
  });
  const limit=rateLimit({windowMs:60000,limit:20,legacyHeaders:false});
  router.post('/desk/revoke',limit,editable,async(req,res)=>{
    await control.mutate(s=>{
      prune(s);
      for(const [key,v] of Object.entries(s.invitations))if(v.id===req.body.id){
        delete s.invitations[key];controlAudit(s,req.owner.email,'invitation_revoked',{id:v.id});
      }
    });
    res.json({ok:true});
  });
  router.post('/desk/send',limit,editable,async(req,res)=>{
    const {email:raw,kind,name,plan,subject,body}=req.body;
    if(!line(raw,255)||!/^[^\s@,;<>"]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(raw))return error(res,'INVALID_EMAIL');
    const email=raw.toLowerCase(),user=await store.findUser(email),origin=req.get('origin');
    if(await emailPlatform.mode()==='unconfigured')return error(res,'SMTP_REQUIRED',503);
    let message,key;
    if(kind==='invite'){
      if(user)return error(res,'EMAIL_EXISTS',409);
      const item=catalog.find(p=>p.id===plan);
      if(!item||!line(name,180)||item.seats&&!demo&&process.env.FINANCE_RELEASE!=='enabled')return error(res,'INVALID_REGISTRATION');
      if(!contractSet(await control.read(),'DE',demo))return error(res,'LEGAL_ACCEPTANCE_REQUIRED',409);
      const token=secret();
      key=hashToken(token);
      const saved=await control.mutate(s=>{
        prune(s);
        if(Object.values(s.invitations).some(v=>v.email===email))return false;
        s.invitations[key]={id:randomUUID(),email,name:name.trim(),plan,expires:Date.now()+48*3600000};
        return true;
      });
      if(!saved)return error(res,'INVITE_PENDING',409);
      message=customerMail('Ihr Zugang zu Equitensa '+item.name,'Guten Tag,\n\nfür '+name.trim()+' haben wir das Paket '+item.name+' reserviert. Sie erhalten ab Aktivierung 12 Monate kostenfreien Zugang ohne automatische Verlängerung.\n\nLegen Sie innerhalb von 48 Stunden Ihr Passwort fest und prüfen Sie die Vertragsunterlagen.','Einladung',{url:origin+'/welcome#invite='+token,label:'Firmenkonto aktivieren'},'Keine Einladung erwartet? Ignorieren Sie diese E-Mail.\n'+origin+'/impressum');
    }else{
      if(!['service','promotion'].includes(kind)||!line(subject,140)||typeof body!=='string'||!body.trim()||body.length>6000)return error(res,'INVALID_MESSAGE');
      if(!user?.email_verified_at||(await store.company(user.company_id))?.country!=='DE')return error(res,'RECIPIENT_UNKNOWN',404);
      const promo=kind==='promotion',s=await control.read(),pref=s.promotions?.[user.id];
      if(promo&&(!pref||pref.email!==email))return error(res,'OPT_IN_REQUIRED',403);
      message=customerMail(subject.trim(),body.trim(),promo?'Angebot':'Kundenservice',promo?{label:'Werbung abbestellen',url:origin+'/welcome#unsubscribe='+pref.token}:null,'Equitensa · '+origin+'/impressum\n'+origin+'/datenschutz');
    }
    let result;
    try{result=await emailPlatform.sendBilling(message,{kind,country:'DE',to:email,userId:user?.id});}
    catch(e){if(key)await control.mutate(s=>{delete s.invitations[key]});throw e;}
    await control.mutate(s=>controlAudit(s,req.owner.email,'customer_mail',{kind,deliveryId:result.id,userId:user?.id,plan:key?plan:undefined}));
    res.json(result);
  });
}

export function inviteRoutes(app,{control,store,authLimit,demo}){
  app.post('/api/auth/unsubscribe',authLimit,async(req,res)=>{
    if(!valid(req.body.token))return error(res,'INVALID_TOKEN');
    await control.mutate(s=>{
      for(const [id,p] of Object.entries(s.promotions||{}))if(p.token===req.body.token){
        delete s.promotions[id];controlAudit(s,id,'marketing_disabled');
      }
    });
    res.json({ok:true});
  });
  app.post(['/api/auth/invite/info','/api/auth/invite/activate'],authLimit,async(req,res)=>{
    const {token,password}=req.body;
    const key=valid(token)&&hashToken(token),v=key&&(await control.read()).invitations?.[key];
    if(!live(v))return error(res,'INVITE_EXPIRED',410);
    const item=catalog.find(p=>p.id===v.plan);
    if(!item||item.seats&&!demo&&process.env.FINANCE_RELEASE!=='enabled')return error(res,'INVALID_PLAN');
    if(req.path.endsWith('/info'))return res.json({name:v.name,email:v.email,plan:item.name});
    if(typeof password!=='string'||password.length<12||password.length>128)return error(res,'INVALID_REGISTRATION');
    const company={id:randomUUID(),country:'DE',name:v.name};
    const user={id:randomUUID(),company_id:company.id,email:v.email,role:'hr_manager',password_hash:await hashPassword(password),email_verified_at:new Date()};
    const receipt=await consent(req,res,control,demo,company,user,'register');
    if(!receipt)return;
    const grant={id:randomUUID(),plan:item.id,seats:item.seats};
    if(item.seats&&!store.pool)grant.finance={...financeInitial(company),subscription:{...financeQuote(item.id,item.seats,'annual'),status:'active'}};
    const activated=await control.mutate(async s=>{
      if(!live(s.invitations?.[key]))return false;
      await store.createAccount(company,user,receipt,grant);
      delete s.invitations[key];
      controlAudit(s,user.id,'invitation_activated',{id:v.id,company:company.id,plan:item.id});
      return true;
    });
    if(!activated)return error(res,'INVITE_EXPIRED',410);
    res.json({ok:true});
  });
}
export function preferenceRoutes(app,control){
  app.route('/api/account/offers')
    .get(async(req,res)=>res.json({enabled:!!(await control.read()).promotions?.[req.session.user.id]}))
    .post(async(req,res)=>{
      if(req.delegated||typeof req.body.enabled!=='boolean')return error(res,'INVALID_PREFERENCE');
      const {id,email}=req.session.user,enabled=req.body.enabled;
      await control.mutate(s=>{
        s.promotions??={};
        if(enabled)s.promotions[id]={email,token:secret(),at:Date.now()};
        else delete s.promotions[id];
        controlAudit(s,id,enabled?'marketing_enabled':'marketing_disabled',{version:'offers-v1'});
      });
      res.json({enabled});
    });
}
