import { mobileApi, mobileConsent } from './mobile.js';
import {inviteRoutes,preferenceRoutes} from './customer-desk.js';
import {stripeBuyer} from './stripe-buyer.js';
import {payCapacity,overCapacity} from './pay-capacity.js';
import {invoiceAccess} from '../shared/invoice-access.js';
import {createLedger} from './subscription-ledger.js';
import {hrRoutes,apiEnabled} from './hr-routes.js';
import {sampleGuard} from './demo-guard.js';
import {archivePayReport,archiveRoutes} from './pay-report-archive.js';
import {financeEvent} from './finance-stripe.js';
import {consent,contractSet,recordAcceptance,receipts} from './consent.js';
import {payImportLimits} from '../shared/pay-import-limits.js';
import {PayUploads,payUploadRoutes} from './pay-uploads.js';
import {companyBrandRoutes} from './company-brand.js';
import express from 'express';
import {financeRoutes} from './finance.js';
import helmet from 'helmet';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { createAccountService } from './account.js';
import { MemoryMailer } from './mailer.js';
import { createEmailPlatform } from './email-platform.js';
import { parseImportInput } from './file-parser.js';
import { payrollRoutes } from './payroll-routes.js';
import { workerRightsRoutes } from './worker-rights.js';
import { payCriteriaRoutes } from './pay-criteria.js';
import { nationalReportRoutes } from './national-reports.js';
import { evidenceRoutes } from './evidence.js';
import { employerControlRoutes, controlState } from './employer-controls.js';
import { lifecycleRoutes } from './data-lifecycle.js';
import { directiveArticles } from '../shared/employer-controls.js';
import { ingestPushRoutes, integrationKeyRoutes, resolveBatch } from './ingest.js';
import { parseDelimited, suggestMapping, mapImportRecord, validateMapping, inspectImport, validateImportContext } from './importer.js';
import { assessQuality, validateFixes, prepareRecords, normalizeMapping, unmappedPayrollColumns } from './data-quality.js';
import { createAssistant, buildAssistantContext, AssistantError } from './ai-assistant.js';
import { legalPages } from './legal-pages.js';
import { marketContext } from './market.js';
import { hashPassword, verifyPassword, establishSession, sessionToken, hashToken } from './auth.js';
import { normalizeEmployee, analyze, reportingSchedule } from './pay.js';
import { providers } from './hris.js';
import { integrationGuides, requiredData } from './integration-guides.js';
import {payOffice} from './pay-office.js';
import { demoRows } from './demo.js';
import { reportCsv, reportXml, reportPdf, reportText, reportJson, reportXlsx, reportHtml } from './reports.js';
import { assessmentAudiences, assessmentJson, assessmentText, assessmentPdf, assessmentCsv, assessmentXlsx, assessmentXml, assessmentHtml } from './assessment.js';
import { bindWorkflowEmployer, validateWorkflow, readiness } from './workflow.js';
import { billingRoutes, plans, verifyStripeEvent, subscriptionPlan } from './billing.js';
import { regulatory, reportingPlan } from './regulatory.js';
import { MemoryControlStore } from './control-store.js';
import { createImportAI } from './ai-import.js';
import { adminRoutes } from './admin.js';
import { effectivePayment } from './payment-config.js';
import {defaultGoogle,googleForRequest} from './google-config.js';
import {googleRoutes} from './google-auth.js';

export function createApp({ store, mobile = process.env.EQUITENSA_MOBILE === "1", demo = false, secret, hrFetch=fetch, secure = false, origins = [], billing = {}, control = new MemoryControlStore(), stripeFetch = fetch, googleFetch = fetch, mailer = new MemoryMailer(), emailTransportFactory, accountKey = randomBytes(32), requireOwnerMfa = secure, openAISend, assistant = createAssistant({enabled:false}) }) {
  const app = express();
  if (secure && process.env.EQUITENSA_LOCAL_PROXY==='1') app.set('trust proxy','loopback');
  const payUploads=new PayUploads({key:accountKey,demo});
  const parseInput=async req=>{const parsed=req.body.file?.uploadId?await payUploads.result(req.session.company.id,req.body.file.uploadId,req.body):await parseImportInput(req.body);if(parsed.paged&&!/^\/api\/payroll\//.test(req.path))throw Error('PAYROLL_TRANSACTION_IMPORT_REQUIRED');return parsed;};
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: secure ? undefined : false }));
  app.use(marketContext);
  legalPages(app, control);
  if (mobile) mobileApi(app,store);
  else app.use(['/oauth','/api/v1'],(req,res)=>res.status(404).json({error:'MOBILE_DISABLED'}));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 100, standardHeaders: 'draft-8', legacyHeaders: false,skip:req=>req.method==='PUT'&&/^\/pay-imports\/[a-f0-9-]+\/chunks\/\d+$/.test(req.path) }));
  // Provider webhooks are authenticated by the signature over the raw body.
  app.post('/api/billing/webhook',express.raw({type:'application/json',limit:'1mb'}),async(req,res)=> {
    const currentBilling=await effectivePayment(control,billing,demo,req);
    let event;
    const secrets=[currentBilling.webhookSecret,...(currentBilling.previousWebhooks||[]).filter(s=>s.expiresAt>Date.now()).map(s=>s.secret)];
    let secretUsed;
    for(const secret of secrets){try{secretUsed=secret;event=verifyStripeEvent(req.body,req.get('stripe-signature'),secret);break;}catch{}}
    if(!event || !event.id || !event.data?.object)return res.status(400).json({error:'INVALID_SIGNATURE'});
    if(typeof event.livemode==='boolean' && event.livemode!==currentBilling.secretKey?.startsWith('sk_live_'))return res.status(400).json({error:'STRIPE_ENVIRONMENT_MISMATCH'});
    const object=event.data?.object;
    await ledger.enqueue(event);
    const recordWebhook=()=>control.mutate(s=>{s.lastWebhook={at:new Date().toISOString(),eventId:event.id,type:event.type,live:event.livemode===true&&secretUsed===currentBilling.webhookSecret};});
    if(await financeEvent(event,store.pool,currentBilling,stripeFetch)){
      await recordWebhook();return res.json({received:true});
    }
    let update;
    if(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed'].includes(event.type)&&object.mode==='subscription'&&object.subscription){
      const paid=object.payment_status==='paid'&&event.type!=='checkout.session.async_payment_failed';
      update={session:object.id,subscription:object.subscription,status:paid?'active':event.type.endsWith('failed')?'past_due':'pending',created:event.created};
    }
    if(['invoice.paid','invoice.finalized','invoice.voided','invoice.marked_uncollectible'].includes(event.type)){
      const sub=object.parent?.subscription_details?.subscription||object.subscription;
      if(typeof sub==='string'&&(event.type!=='invoice.finalized'||object.collection_method==='send_invoice')){
        const order=await store.invoiceOrder(sub);
        if(!order)return res.status(409).json({error:'ORDER_NOT_LINKED'});
        const price=currentBilling.prices[order.plan+'_'+order.interval];
        const expected=plans.find(p=>p.id===order.plan)?.[order.interval]*100;
        const contract=await store.companyDocument(order.company_id,'bc_'+order.id);
        const manual=!!contract?.invoice;
        const lines=object.lines?.data;
        if(price&&manual===(object.collection_method==='send_invoice')&&
          !['cancelled','canceled','test_retired'].includes(order.status)&&object.currency==='eur'&&lines?.length===1
          &&(lines[0].pricing?.price_details?.price||lines[0].price?.id)===price&&lines[0].quantity===1){
          if(event.type==='invoice.paid'&&object.status==='paid'&&object.amount_paid===expected&&object.amount_remaining===0)
            update={subscription:sub,status:'active',created:event.created};
          if(manual&&event.type==='invoice.finalized'&&object.status==='open'&&object.amount_due===expected&&object.due_date&&Number(order.invoice_due||0)<object.due_date)
            update={subscription:sub,status:'awaiting_payment',due:object.due_date,created:event.created};
          if(manual&&['invoice.voided','invoice.marked_uncollectible'].includes(event.type)&&Number(order.invoice_due)===object.due_date)
            update={subscription:sub,status:'past_due',created:event.created};
        }
      }
    }
    if(event.type==='customer.subscription.updated'){
      const entitlement=subscriptionPlan(object,currentBilling.prices);
      // Subscription state alone is not evidence that a transfer settled.
      const current=await store.invoiceOrder(object.id);
      if(current&&!(current.status==='awaiting_payment'&&object.status==='past_due')&&(!entitlement||object.status!=='active'))
        update={subscription:object.id,status:entitlement?object.status:'price_unverified',created:event.created};
    }
    if (event.type==='customer.subscription.deleted') update={subscription:object.id,status:'cancelled',created:event.created};
    if(update?.session&&update.status==='pending'&&object.client_reference_id){
      const linked=await store.order(object.client_reference_id);
      if(linked?.provider_subscription===object.subscription&&linked.status!=='pending')update=null;
    }
    if(update?.session&&update.status==='active'&&event.livemode){
      const linked=await store.order(object.client_reference_id);
      const plan=plans.find(p=>p.id===linked?.plan);
      if(!plan||linked.provider_session!==object.id||object.currency!=='eur'||object.amount_total!==plan.annual*100||object.automatic_tax?.enabled!==false)
        return res.status(409).json({error:'CHECKOUT_REVIEW'});
    }
    if (update && !await store.applyBillingEvent(event.id,update)) return res.status(409).json({error:'ORDER_NOT_LINKED'});
    if(update?.session&&update.status==='active'&&event.livemode&&typeof object.invoice==='string')
      await ledger.enqueue({livemode:true,type:'invoice.paid',data:{object:{id:object.invoice,subscription:update.subscription}}});
    await recordWebhook();
    res.json({received:true});
  });
  // Machine-to-machine delivery: authenticated by a company API key, so no cookie/Origin rules apply.
  ingestPushRoutes(app, { store, control });
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!req.mobileSession && !['GET','HEAD','OPTIONS'].includes(req.method)) {
      const origin = req.get('origin');
      const allowed = demo ? [ `http://${req.get('host')}`, ...origins ] : origins;
      if (!origin || !allowed.includes(origin)) return res.status(403).json({ error: 'INVALID_ORIGIN' });
      if (req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ error: 'INVALID_ORIGIN' });
    }
    next();
  });
  app.use(['/api/import','/api/payroll','/api/national-report'],express.json({limit:payImportLimits.jsonBytes}));
  app.use(['/api/finance/receipt-import','/api/finance/receipt-scan','/api/finance/expenses/:id/attachments'],express.json({limit:'14mb'}));
  app.use(express.json({ limit: '6mb' }));
  app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))) return res.status(400).json({ error: 'INVALID_JSON' });
    next();
  });
  app.get('/api/context', async (req, res) => res.json({ market: req.marketContext, demo, googleEnabled:!!googleForRequest((await control.read()).google||defaultGoogle(),req,secure), reportStatus: 'draft', supportedMarkets: [req.marketContext] }));
  app.get('/api/health', (req, res) => res.json({ status: 'ok', mode: demo ? 'demo' : 'database' }));
  app.get('/api/regulatory', (req,res)=>res.json(regulatory));
  const authLimit = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });
  const emailPlatform=createEmailPlatform({control,fallback:mailer,demo,transportFactory:emailTransportFactory});
  const account = createAccountService({ store, mailer, accountKey, emailPlatform });
  googleRoutes(app,{mobile,consumeMfa:account.consumeMfa,demo,store,control,secure,authLimit,googleFetch,onNewAccount:(user,origin)=>account.sendEvent(user,'welcome',origin)});
  inviteRoutes(app,{control,store,authLimit,demo});
  account.publicRoutes(app, authLimit);
  app.get('/api/contracts/:country',async(req,res)=>res.set('Cache-Control','no-store').json(req.params.country==='DE'?contractSet(await control.read(),'DE',demo)||{}:{}));
  app.post('/api/auth/register', authLimit, async (req, res) => {
    const { email, password, companyName } = req.body;
    if (typeof email !== 'string' || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== 'string' || password.length < 12 || password.length > 128 || typeof companyName !== 'string' || !companyName.trim() || companyName.length > 255) return res.status(400).json({ error: 'INVALID_REGISTRATION' });
    const country = req.body.country;
    if (country!=='DE') return res.status(400).json({error:'INVALID_COUNTRY'});
    const company = { id: randomUUID(), name: companyName.trim(), country };
    const user = { id: randomUUID(), company_id: company.id, email: email.trim().toLowerCase(), password_hash: await hashPassword(password), role: 'hr_manager', email_verified_at: null };
    const receipt=await consent(req,res,control,demo,company,user,'register');if(!receipt)return;
    await store.createAccount(company,user,receipt);
    await account.sendToken(user, 'verify', country, req.get('origin'),req.body.finance);
    await establishSession(store, res, user.id, secure);
    res.status(201).json({ company });
  });
  app.post('/api/auth/login', authLimit, async (req, res) => {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string' || password.length > 128) return res.status(400).json({ error: 'INVALID_LOGIN' });
    const user = await store.findUser(email.toLowerCase());
    // Scrypt runs for unknown users too, limiting account enumeration via timing.
    const encoded = user?.password_hash || '00000000000000000000000000000000:' + '00'.repeat(64);
    if (!await verifyPassword(password, encoded) || !user) return res.status(401).json({ error: 'INVALID_LOGIN' });
    if (user.mfa_secret_enc) {
      if (!req.body.code) return res.status(401).json({ error: 'MFA_REQUIRED' });
      if (!await account.consumeMfa(user, req.body.code)) return res.status(401).json({ error: 'INVALID_MFA_CODE' });
    }
    await establishSession(store, res, user.id, secure); res.json({ ok: true });
  });
  app.post('/api/demo', authLimit, async (req, res) => {
    if (!demo) return res.status(404).json({ error: 'NOT_FOUND' });
    const country = req.body.country || req.marketContext.country;
    if (country!=='DE') return res.status(400).json({ error: 'INVALID_COUNTRY' });
    const company = { id: randomUUID(), name: 'Acme Europe', country, demoOnly:true };
    const user = { id: randomUUID(), company_id: company.id, email: `${randomUUID()}@demo.invalid`, role: 'hr_manager', password_hash: '', email_verified_at: new Date() };
    await store.createAccount(company, user);
    await store.saveSnapshot(company.id, 2026, demoRows(company.id, secret), 'synthetic-demo');
    const oldToken = sessionToken(req); if (oldToken) await store.deleteSession(hashToken(oldToken));
    await establishSession(store, res, user.id, secure); res.json({ company });
  });
  const ledger=createLedger({financeStatus:()=>app.locals.financeStatus,store,control,accountKey,mail:emailPlatform,stripeFetch,billing:()=>effectivePayment(control,billing,demo)});
  app.locals.subscriptionWorker=ledger.run;
  const importAI=createImportAI(control,openAISend);
  adminRoutes(app,{importAI,ledger,control,store,billing,demo,secure,stripeFetch,emailPlatform,requireMfa:requireOwnerMfa});
  app.use('/api', async (req, res, next) => {
    const token = sessionToken(req);
    const session = req.mobileSession || (token ? await store.session(hashToken(token)) : null);
    if (!session) return res.status(401).json({ error: 'AUTH_REQUIRED' });
    // The authenticated tenant determines data jurisdiction; the host chooses the
    // public market/language only. A user-controlled company_id is never accepted.
    req.session = session; next();
  });
  app.use('/api',async(req,res,next)=>{
    if(req.path==='/auth/logout')return next();
    if((await control.read()).suspended[req.session.company.id])return res.status(403).json({error:'COMPANY_SUSPENDED'});
    next();
  });
  // Unverified accounts may only reach the screens needed to verify (and sign out).
  const unverifiedPaths = ['/me', '/auth/logout', '/auth/resend-verification', '/auth/security'];
  app.use('/api', (req, res, next) => {
    if (!req.session.user.email_verified_at && !unverifiedPaths.includes(req.path)) return res.status(403).json({ error: 'EMAIL_NOT_VERIFIED' });
    next();
  });
  if (mobile) mobileConsent(app,store);
  payOffice(app,{store,control,demo,yearValue});
  app.use('/api',sampleGuard);
  app.use('/api',async(req,res,next)=>{
    if(/^\/(me|auth|billing|subscription-invoices|finance-spaces|finance|account|brand|legal)(\/|$)/i.test(req.path))return next();
    const order=await store.activeOrder(req.session.company.id);
    if(/^\/integrations\/direct\/[^/]+\/delete$/.test(req.path))return next();
    if(invoiceAccess(order).paymentStatus==='PAYMENT_REQUIRED'||order?.status==='past_due')
      return res.status(402).json({error:'PAYMENT_REQUIRED'});
    next();
  });
  preferenceRoutes(app,control);
  account.sessionRoutes(app, authLimit);
  payUploadRoutes(app,payUploads);
  companyBrandRoutes(app,store);
  app.post('/api/auth/logout', async (req, res) => {
    await store.deleteSession(hashToken(sessionToken(req)));
    res.clearCookie('equitensa_session', { path: '/', httpOnly: true, sameSite: 'strict', secure }); res.json({ ok: true });
  });
  app.get('/api/me', async (req, res) => res.json({ company: req.session.company, user: { email: req.session.user.email, role: req.session.user.role, emailVerified: !!req.session.user.email_verified_at, mfaEnabled: !!req.session.user.mfa_enabled }, demo,mailDeliveryMode:await emailPlatform.mode(),verificationDelivery:!req.session.user.email_verified_at?await emailPlatform.verificationStatus(req.session.user.id):null }));
  app.get('/api/contract-profile',async(req,res)=>{
    const {company,user}=req.session;
    if(req.delegated)return res.sendStatus(403);
    const latest=(await receipts(store,company.id)).find(v=>v.user===user.id);
    res.json({client:latest?.client||{},name:company.name,email:user.email});
  });
  app.post(['/api/billing/checkout','/api/finance/demo-subscription','/api/finance/checkout'],async(req,res,next)=>{
    if(req.session.company.country!=='DE'||[req.body.country,req.body.invoice?.country,req.body.buyer?.country].some(c=>c!==undefined&&c!=='DE'))
      return res.status(403).json({error:'MARKET_DISABLED'});
    if(req.delegated||req.body.accepted!==true)return res.status(400).json({error:'INVALID_ORDER'});
    if(!demo&&req.path.endsWith('/checkout')){
      const config=await effectivePayment(control,billing,demo,req);
      if(config.secretKey?.startsWith('sk_live_')&&!await ledger.ready(req.session.company.country))return res.status(503).json({error:'INVOICING_UNAVAILABLE'});
    }
    const receipt=await consent(req,res,control,demo,req.session.company,req.session.user,req.path);
    if(!receipt)return;
    if(!demo&&req.path.endsWith('/checkout')){
      const config=await effectivePayment(control,billing,demo,req);
      if(config.secretKey?.startsWith('sk_live_')){
        // Queue the finalized live invoice immediately. Signed Stripe events also
        // enqueue the same invoice ID if the direct hand-off is interrupted.
        req.onInvoiceFinalized=(invoice,subscription)=>ledger.enqueue({
          livemode:true,type:'invoice.finalized',data:{object:{id:invoice.id,subscription,collection_method:'send_invoice'}}
        }).catch(()=>console.error('INVOICE_QUEUE_HANDOFF_FAILED'));
        try{req.stripeBuyer=await stripeBuyer(req,config.secretKey,stripeFetch)}
        catch(e){return res.status(400).json({error:['INVALID_VAT','INVALID_COMPANY_DETAILS'].includes(e.message)?e.message:'BUYER_UNAVAILABLE'})}
      }
    }
    await recordAcceptance(store.pool||store,receipt);next();
  });
  ledger.customer(app);
  billingRoutes(app,{store,demo,billing,getBilling:req=>effectivePayment(control,billing,demo,req),stripeFetch});
  financeRoutes(app,{store,demo,accountKey,control,secure,emailPlatform,getBilling:req=>effectivePayment(control,billing,demo,req),stripeFetch});
  function yearValue(value) {
    const year = Number(value ?? 2026);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error('INVALID_YEAR');
    return year;
  }
  app.get('/api/analysis', async (req, res) => {
    const year = yearValue(req.query.year), snapshot = await store.latestSnapshot(req.session.company.id, year);
    if(snapshot){
      const {limit}=await payCapacity(store,req.session.company.id);
      if(snapshot.rows.length>limit)return res.status(402).json({error:'PLAN_EMPLOYEE_LIMIT',limit});
    }
    const analysis = analyze(snapshot?.rows || []);
    res.json({ company: req.session.company, year, snapshot: snapshot ? { id: snapshot.id, source: snapshot.source, created_at: snapshot.created_at } : null, analysis, schedule: reportingSchedule(analysis.count), scheduleBasis: 'EU_DIRECTIVE_MINIMUM_NATIONAL_RULES_UNVERIFIED' });
  });
  app.get('/api/integrations', async (req, res) => {
    const enabled=!req.delegated&&await apiEnabled(store,req.session.company.id);
    res.json({ providers:providers.map(p=>({...p,locked:p.status==='direct'&&!enabled})), apiEnabled:enabled, csv: { status: 'available' }, guides: integrationGuides, requiredData, push: { status: enabled?'available':'locked', endpoint: '/api/ingest/v1/employees', maxRecords: 10000, maxBytes: payImportLimits.fileBytes } });
  });
  app.get('/api/employer-context', async (req,res) => {
    const snapshot = await store.latestSnapshot(req.session.company.id,yearValue(req.query.year));
    const rows = snapshot?.rows || [];
    res.json({snapshotId:snapshot?.id || null,categories:[...new Set(rows.map(r=>r.worker_category))].sort().map(category=>({category,titles:[...new Set(rows.filter(r=>r.worker_category===category).map(r=>r.job_title))].sort()}))});
  });
  app.get('/api/workflow',async(req,res)=> {
    const company = req.session.company;
    const year = yearValue(req.query.year);
    const [snapshot, saved] = await Promise.all([store.latestSnapshot(company.id, year), store.getWorkflow(company.id, year)]);
    const workflow = bindWorkflowEmployer(saved, company.name);
    res.json({workflow,readiness:readiness(workflow,analyze(snapshot?.rows || []),snapshot)});
  });
  app.get('/api/reporting-plan',async(req,res)=> {
    const year=yearValue(req.query.year);
    const [workflow,snapshot]=await Promise.all([store.getWorkflow(req.session.company.id,year),store.latestSnapshot(req.session.company.id,year)]);
    const audience=req.query.audience || 'internal';
    if (!regulatory.recipients.some(r=>r.id===audience)) return res.status(400).json({error:'INVALID_AUDIENCE'});
    res.json(reportingPlan(req.session.company.country,year,snapshot && workflow.snapshotId===snapshot.id ? workflow.profile?.headcount : null,audience));
  });
  app.post('/api/workflow',async(req,res)=> {
    if(req.body.workflow?.jobEvaluation?.mode==='scored' && (await store.activeOrder(req.session.company.id))?.plan==='starter')return res.status(402).json({error:'PREPARE_REQUIRED'});
    const company = req.session.company;
    const year = yearValue(req.body.year), snapshot = await store.latestSnapshot(company.id, year);
    let workflow;
    try {
      const input = req.body.workflow;
      const previous = bindWorkflowEmployer(await store.getWorkflow(company.id, year), company.name);
      const withEmployer = input && !input.profile?.legalName
        ? { ...input, profile: { ...input.profile, legalName: company.name } }
        : input;
      workflow = validateWorkflow(withEmployer, snapshot, previous);
      workflow = bindWorkflowEmployer(workflow, company.name);
    } catch (e) {
      return res.status(409).json({error:e.message});
    }
    await store.saveWorkflow(req.session.company.id,year,workflow);
    const reportReadiness = readiness(workflow,analyze(snapshot.rows),snapshot);
    await store.audit(req.session.company.id,'workflow_saved',{
      year,
      snapshot_id:snapshot.id,
      actor:req.session.user.id,
      payroll_control_totals_match:!reportReadiness.missing.some(item => item.detail === 'sourceTotalRequired' || item.detail === 'sourceTotalMismatch'),
    });
    res.json({workflow,readiness:reportReadiness});
  });
  const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const structure = (parsed,country) => digest({format:parsed.format,headers:parsed.headers,sheet:parsed.sheet||null,path:parsed.recordPath||null,country});
  app.get('/api/import/history',async(req,res)=>res.json({batches:await store.importHistory(req.session.company.id,yearValue(req.query.year))}));
  app.post('/api/import', async (req, res) => {
    const year = yearValue(req.body.year);
    let parsed,batch=null;
    try {batch=await resolveBatch(req,store);if(batch&&batch.reporting_year!==year)throw new Error('BATCH_YEAR_MISMATCH');parsed=await parseInput(req);if(parsed.selectionRequired)throw new Error('IMPORT_SELECTION_REQUIRED');validateMapping(req.body.mapping,parsed.headers);}
    catch(error){return res.status(422).json({error:error.message});}
    if(req.body.file && req.body.contextConfirmed!==true)return res.status(422).json({error:'IMPORT_CONFIRMATION_REQUIRED'});
    if(!parsed.rows.length || parsed.rows.length>10000)return res.status(422).json({error:'INVALID_ROW_COUNT'});
    let prepared;
    try {const fixes=validateFixes(req.body.fixes,{headers:parsed.headers,mapping:req.body.mapping,count:parsed.rows.length,headerRow:parsed.headerRow});prepared=prepareRecords(parsed.rows,{headers:parsed.headers,mapping:req.body.mapping,fixes,decimalSeparator:req.body.decimalSeparator??'.',headerRow:parsed.headerRow});}
    catch(error){return res.status(422).json({error:error.message});}
    const records=prepared.records;
    if(!records.length)return res.status(422).json({error:'INVALID_ROW_COUNT'});
    const contextErrors = validateImportContext(parsed.headers,records,{country:req.session.company.country,year}).map(problem=>({...problem,row:prepared.rows[problem.row-2]}));
    if(contextErrors.length)return res.status(422).json({error:'IMPORT_VALIDATION_FAILED',errors:contextErrors});
    const rows=[],errors=[],ids=new Set();
    records.forEach((record,index)=>{
      try {
        const mapped=mapImportRecord(record,req.body.mapping,req.body.decimalSeparator??'.');
        const row=normalizeEmployee(mapped,req.session.company.id,secret);
        if(ids.has(row.anonymized_id))throw new Error('DUPLICATE_EMPLOYEE');
        ids.add(row.anonymized_id);rows.push(row);
      }catch(error){if(errors.length<25)errors.push({row:prepared.rows[index],error:error.message});}
    });
    if(errors.length)return res.status(422).json({error:'IMPORT_VALIDATION_FAILED',errors});
    const {limit}=await payCapacity(store,req.session.company.id);
    if(rows.length>limit)return res.status(422).json({error:'PLAN_EMPLOYEE_LIMIT',limit});
    const unusedPayroll = unmappedPayrollColumns(parsed.headers, records, req.body.mapping);
    if(unusedPayroll.length && req.body.unmappedPayrollConfirmed!==true)
      return res.status(422).json({error:'IMPORT_UNMAPPED_PAYROLL_CONFIRMATION_REQUIRED',columns:unusedPayroll.slice(0,12)});
    const mapping=Object.fromEntries(['internal_id','gender','job_title','worker_category','job_category_kv','base_annual','bonuses_annual','paid_hours_annual','hours_per_week'].map(field=>[field,req.body.mapping?req.body.mapping[field]||'':parsed.headers.includes(field)?field:'']));
    const profile={mapping,decimalSeparator:req.body.decimalSeparator??'.',encoding:parsed.encoding||null,confirmed:true};
    const fingerprint=digest({rows,profile,version:'annual-v1',year,country:req.session.company.country});
    const snapshot=await store.saveSnapshot(req.session.company.id,year,rows,parsed.format,{fingerprint,fileHash:parsed.fileHash,structureHash:structure(parsed,req.session.company.country),profile,actor:req.session.user.id});
    if(batch)await store.closeIngestBatch(req.session.company.id,batch.id,'imported');
    if(unusedPayroll.length&&!snapshot.replayed)
      await store.audit(req.session.company.id,'import_unmapped_payroll_confirmed',{year,snapshot_id:snapshot.id,column_count:unusedPayroll.length});
    // Counts only, never the corrected values: the audit trail shows that corrections were applied at import.
    if(Object.values(prepared.applied).some(Boolean))await store.audit(req.session.company.id,'import_corrections_applied',{year,snapshot_id:snapshot.id,...prepared.applied});
    res.status(snapshot.replayed?200:201).json({snapshot:{id:snapshot.id,count:rows.length,year},replayed:!!snapshot.replayed});
  });
  // Findings for the file as it would be imported with the chosen mapping, separator and corrections.
  const prepare=(parsed,body)=>{
    const headers=parsed.headers,decimalSeparator=body.decimalSeparator===','?',':'.',mapping=normalizeMapping(body.mapping??suggestMapping(headers).mapping,headers);
    const fixes=validateFixes(body.fixes,{headers,mapping,count:parsed.rows.length,headerRow:parsed.headerRow});
    return {headers,decimalSeparator,mapping,...prepareRecords(parsed.rows,{headers,mapping,fixes,decimalSeparator,headerRow:parsed.headerRow})};
  };
  const qualityOf=(parsed,body)=>{const p=prepare(parsed,body);return {...assessQuality({headers:p.headers,rows:p.rows,records:p.records,mapping:p.mapping,decimalSeparator:p.decimalSeparator,applied:p.applied}),applied:p.applied};};
  const analysisLimit=rateLimit({windowMs:60_000,limit:40,standardHeaders:'draft-8',legacyHeaders:false,keyGenerator:req=>req.session?.company?.id??ipKeyGenerator(req.ip)});
  const assistLimit=rateLimit({windowMs:60*60_000,limit:15,standardHeaders:'draft-8',legacyHeaders:false,keyGenerator:req=>req.session?.company?.id??ipKeyGenerator(req.ip)});
  const loadForAnalysis=async req=>{await resolveBatch(req,store);const parsed=await parseInput(req);if(parsed.selectionRequired)throw new Error('IMPORT_SELECTION_REQUIRED');return parsed;};
  app.post('/api/import/quality',analysisLimit,async(req,res)=>{
    try {res.json(qualityOf(await loadForAnalysis(req),req.body));}
    catch(error){res.status(422).json({error:error.message});}
  });
  app.post(['/api/import/map-ai','/api/payroll/map-ai'],assistLimit,async(req,res)=>{
    const kind=req.path.includes('payroll')?req.body.kind:'annual';
    if(!['annual','hr','transactions','codes'].includes(kind)||req.body.consent!==true)return res.status(422).json({error:'AI_CONSENT_REQUIRED'});
    if(!(await payCapacity(store,req.session.company.id)).paid)return res.status(402).json({error:'PAYMENT_REQUIRED'});
    try{
      const year=yearValue(req.body.year);req.body.year=year;
      let labels,rows=[],format;
      if(kind==='codes'){
        const {codes}=await payrollSummary(req,year);
        labels=codes.filter(x=>x.classification==='unknown').map(x=>x.code);
        format='payroll';
      }else{
        const parsed=await loadForAnalysis(req);
        labels=parsed.headers;rows=parsed.rows;format=parsed.format;
      }
      const suggestions=await importAI.suggest(req,kind,labels,rows,format);
      res.json({suggestions:suggestions.map(s=>({...s,label:labels[s.index]}))});
    }catch{res.status(422).json({error:'AI_FAILED'});}
  });
  // Optional AI suggestions. Only runs on an explicit request with consent; see ai-assistant.js for what is sent.
  app.post('/api/import/assist',assistLimit,async(req,res)=>{
    if(!assistant.available)return res.status(503).json({error:'AI_NOT_CONFIGURED'});
    if(req.body.consent!==true)return res.status(422).json({error:'AI_CONSENT_REQUIRED'});
    try {
      const parsed=await loadForAnalysis(req),p=prepare(parsed,req.body),context=buildAssistantContext({headers:p.headers,rows:p.records,mapping:p.mapping});
      const result=await assistant.suggest({context,language:req.body.language==='sl'?'sl':'de'});
      await store.audit(req.session.company.id,'ai_assist_used',{year:yearValue(req.body.year),rows:context.rowCount,columns:context.columns.length,categories:context.categories.length,suggested_mapping:result.mapping.length,suggested_groups:result.categories.length,model:result.model});
      res.json({...result,sent:{columns:context.columns.length,categories:context.categories.length,jobTitles:context.jobTitles.length}});
    }catch(error){res.status(error instanceof AssistantError?error.status:422).json({error:error.message});}
  });
  app.post('/api/import/preview',async(req,res)=>{
    try {
      await resolveBatch(req,store);
      const parsed=await parseInput(req),year=yearValue(req.body.year);
      if(parsed.selectionRequired)return res.json({...parsed,count:0});
      const {headers,rows}=parsed,suggested=suggestMapping(headers);
      const saved=await store.importProfile(req.session.company.id,structure(parsed,req.session.company.country));
      const mapping=saved?.document.mapping||suggested.mapping;
      const context={...inspectImport(headers,rows,mapping),reportingCountry:req.session.company.country};
      res.json({...parsed,rows:rows.slice(0,30),count:rows.length,...suggested,mapping,savedProfile:saved?{version:saved.version,decimalSeparator:saved.document.decimalSeparator}:null,context,contextErrors:validateImportContext(headers,rows,{country:req.session.company.country,year}),quality:qualityOf(parsed,{mapping,decimalSeparator:saved?.document.decimalSeparator||context.decimalSeparator||'.'}),aiMapping:!saved&&await importAI.available(),assistant:{available:assistant.available}});
    }catch(error){res.status(422).json({error:error.message});}
  });
  const payrollSummary=payrollRoutes(app,{importAI,store,secret,yearValue,parseInput,inputPages:async function*(req,parsed){if(req.body.file?.uploadId){yield* payUploads.pages(req.session.company.id,req.body.file.uploadId,req.body);}else {for(let i=0;i<parsed.rows.length;i+=1000)yield parsed.rows.slice(i,i+1000);}}});
  workerRightsRoutes(app,{store,secret,yearValue});
  payCriteriaRoutes(app,{store,yearValue});
  nationalReportRoutes(app,{store,secret,yearValue,accountKey});
  evidenceRoutes(app,{store,yearValue});
  employerControlRoutes(app,{store,yearValue});
  lifecycleRoutes(app,{store,yearValue,demo});
  hrRoutes(app,{store,accountKey,hrFetch,parseInput});
  integrationKeyRoutes(app,{store});
  archiveRoutes(app,store,accountKey);
  app.get('/api/reports/:format', async (req, res) => {
    const format = req.params.format;
    if(req.session.company.demoOnly && format!=='pdf')return res.status(403).json({error:'DEMO_SAMPLE_ONLY'});
    if (!['csv','xml','pdf','txt','xlsx','json','html'].includes(format)) return res.status(400).json({ error: 'INVALID_FORMAT' });
    const year = yearValue(req.query.year), company = req.session.company;
    const storedSnapshot = await store.latestSnapshot(company.id, year);
    if (!storedSnapshot) return res.status(404).json({ error: 'NO_DATA' });
    // Export metadata belongs to this request, never to the immutable payroll snapshot.
    const snapshot = {...storedSnapshot,prepared:false};
    const audience=req.query.audience || 'internal';
    if (!regulatory.recipients.some(r=>r.id===audience)) return res.status(400).json({error:'INVALID_AUDIENCE'});
    snapshot.audience=audience;
    const type=req.query.type==='assessment'?'assessment':'report';
    if (type==='assessment' && !assessmentAudiences.includes(audience)) return res.status(400).json({error:'INVALID_AUDIENCE'});
    // Art. 9(9) and Art. 29(3)(c): the previous four years stay available (not in the public summary).
    snapshot.history=[];
    if (audience!=='public') for (let back=1;back<=4 && year-back>=2000;back++) {const previous=await store.latestSnapshot(company.id,year-back);if(previous)snapshot.history.push({id:previous.id,year:year-back,rows:previous.rows});}
    snapshot.workflow=bindWorkflowEmployer(await store.getWorkflow(company.id,year), company.name);
    if (snapshot.workflow.snapshotId !== snapshot.id) snapshot.workflow={};
    const {paid,limit}=await payCapacity(store,company.id);
    if(req.query.prepared==='true'&&!paid)return res.status(402).json({error:'SUBSCRIPTION_REQUIRED'});
    if(overCapacity(limit,snapshot,snapshot.workflow)||snapshot.history.some(previous=>overCapacity(limit,previous)))
      return res.status(402).json({error:'PLAN_EMPLOYEE_LIMIT',limit});
    if (req.query.prepared === 'true') {
      const checks = readiness(snapshot.workflow,analyze(snapshot.rows),snapshot);
      if (!checks.ready) return res.status(409).json({error:'REPORT_INCOMPLETE',missing:checks.missing});
      if (type === 'assessment' && !checks.assessment.ready) return res.status(409).json({error:'ASSESSMENT_INCOMPLETE',missing:checks.assessment.missing});
      snapshot.prepared=true;
    }
    if (audience === 'internal') {
      const controls=await store.companyDocument(company.id,`employer_controls_${year}`);
      snapshot.workflow = {...snapshot.workflow, employerControls:{...controls,state:controlState(controls,snapshot.id),articles:directiveArticles,retentionPolicy:await store.companyDocument(company.id,'data_retention')}};
    }
    const mime = { xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',json:'application/json',csv: 'text/csv', xml: 'application/xml', pdf: 'application/pdf', txt: 'text/plain', html: 'text/html; charset=utf-8' };
    const writers = type==='assessment' ? {xlsx:assessmentXlsx,json:assessmentJson,pdf:assessmentPdf,csv:assessmentCsv,xml:assessmentXml,txt:assessmentText,html:assessmentHtml} : {xlsx:reportXlsx,json:reportJson,pdf:reportPdf,csv:reportCsv,xml:reportXml,txt:reportText,html:reportHtml};
    const output = await writers[format](company,snapshot);
    const filename=`attachment; filename="equitensa-${company.country}-${year}-${audience}${type==='assessment'?'-assessment':''}-${snapshot.prepared?'prepared':'draft'}.${format}"`;
    const entry=await archivePayReport(store,accountKey,{company,user:req.session.user,snapshot,output,format,type,mime:mime[format],filename});
    await store.audit(company.id,snapshot.prepared?'prepared_report_exported':'draft_exported',{
      format,audience,type,snapshot_id:snapshot.id,rules_version:regulatory.version,user_id:req.session.user.id,
      report_id:entry.id,methodology_version:entry.methodology_version,created_at:entry.created_at,sha256:entry.sha256
    });
    res.set({'X-Report-Methodology':entry.methodology_version,'X-Report-Id':entry.id,'X-Report-SHA256':entry.sha256});
    res.setHeader('X-Report-Status', snapshot.prepared?'PREPARED_INTERNAL_UNVERIFIED':'DRAFT_UNVERIFIED');
    res.setHeader('X-Report-Rules',regulatory.version);
    res.setHeader('X-Report-Recipient',audience);
    res.setHeader('Content-Disposition', filename);
    res.type(mime[format]).send(output);
  });
  app.use('/api', (req, res) => res.status(404).json({ error: 'NOT_FOUND' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const known = ['EMAIL_EXISTS','INVALID_YEAR','MFA_LOCKED'];
    const status = error.message === 'MFA_LOCKED' ? 429 : error.type === 'entity.too.large' ? 413 : error.type === 'entity.parse.failed' ? 400 : known.includes(error.message) ? 400 : 500;
    if (status === 500) console.error('Request failed:', error.code || error.name);
    res.status(status).json({ error: status === 500 ? 'INTERNAL_ERROR' : error.type === 'entity.too.large' ? 'PAYLOAD_TOO_LARGE' : error.type === 'entity.parse.failed' ? 'INVALID_JSON' : error.message });
  });
  return app;
}
