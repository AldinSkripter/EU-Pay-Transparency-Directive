import {agreementPdf,personalize,receipts} from './consent.js';
import { createHash, randomUUID } from 'node:crypto';
import { contractKey, createContract } from './subscription-contract.js';

export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const reject = (error, status = 400) => {
  throw Object.assign(Error(error), { payStatus: status });
};
export const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e.payStatus) res.status(e.payStatus).json({ error: e.message });
    else next(e);
  }
};

// Serialize decisions about the last seat, accepted versions and pending invoice orders.
export async function changeDocument(store, id, kind, change) {
  if (!store.pool) {
    const key = id + ':' + kind;
    const value = await change(structuredClone(store.companyDocuments.get(key) || {}));
    store.companyDocuments.set(key, structuredClone(value));
    return value;
  }
  const client = await store.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [id]);
    const current = await client.query(
      'SELECT document FROM company_documents WHERE company_id=$1 AND kind=$2 FOR UPDATE',
      [id, kind],
    );
    const value = await change(current.rows[0]?.document || {},client);
    await client.query(
      'INSERT INTO company_documents(company_id,kind,document) VALUES($1,$2,$3) ON CONFLICT(company_id,kind) DO UPDATE SET document=$3,updated_at=now()',
      [id, kind, JSON.stringify(value)],
    );
    await client.query('COMMIT');
    return value;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export function details(body, country, invoice=false) {
  const data = { country };
  for (const field of ['name', 'street', 'city', 'postal', 'vat']) {
    const v = body?.[field];
    if(invoice&&field==='vat'&&country==='DE'&&(v==null||v===''))return {...data,vat:''};
    if (typeof v !== 'string' || !v.trim() || v.length > 150 || /[\x00-\x1f]/.test(v))
      reject('INVALID_COMPANY_DETAILS');
    data[field] = v.trim();
  }
  data.vat = data.vat.toUpperCase();
  if (!{ DE: /^DE\d{9}$/, AT: /^ATU\d{8}$/, SI: /^SI\d{8}$/ }[country].test(data.vat)) reject('INVALID_VAT');
  return data;
}

export function agreementRoutes(app, store, demo, control) {
  async function historyFor(id){
    return [...await receipts(store,id),...((await store.companyDocument(id,'pay_avv'))?.versions||[])];
  }
  app.get('/api/pay-office/avv/:hash/pdf',handle(async(req,res)=>{
    const history=await historyFor(req.session.company.id);
    const v=history.find(v=>v.hash===req.params.hash);
    if(!v)reject('NOT_FOUND',404);
    agreementPdf(res,v);
  }));
  app.get(
    '/api/pay-office/avv',
    handle(async (req, res) => {
      res.json({history:await historyFor(req.session.company.id)});
    }),
  );
  app.post(
    '/api/pay-office/avv',
    handle(async (req, res) => {
      const { company, user } = req.session;
      const si = company.country === 'SI',
        client = details(req.body.client, company.country);
      const configured=(await control.read()).legalPages?.[company.country+'/avv']?.published?.text;
      const template = configured || (demo
        ? si
          ? 'DEMO · Poskusni dogovor o obdelavi podatkov. Brez pravnega učinka.'
          : 'DEMO · Testvereinbarung zur Auftragsverarbeitung. Ohne Rechtswirkung.'
        : process.env['PAY_AVV_' + company.country]);
      if (!template?.trim()) reject('AVV_NOT_CONFIGURED', 503);
      const text = configured?personalize(template,company,user,client,'[TIMESTAMP]','[IP_ADRESSE]'):[
        client.name,
        client.street,
        client.postal + ' ' + client.city + ', ' + company.country,
        client.vat,
        '',
        template,
      ].join('\n');
      const hash = digest({ company: company.id, text, client });
      if (!req.body.accept) return res.json({ hash, text, demo });
      if (req.body.accept !== true || req.body.hash !== hash) reject('AVV_CHANGED', 409);
      const at=new Date().toISOString();
      const receipt = {
        hash,
        text:configured?personalize(template,company,user,client,at,req.ip):text,
        demo,
        at,
        user: user.id,
        email: user.email,
        ip: req.ip,
      };
      const history = await changeDocument(store, company.id, 'pay_avv', (d) => ({
        versions: d.versions?.some((v) => v.hash === hash) ? d.versions : [receipt, ...(d.versions || [])],
      }));
      res.json({versions:await historyFor(company.id)});
    }),
  );
}

export async function invoiceCheckout({ req, res, store, billing, plan, interval, sandbox, stripeFetch }) {
  if(req.session.company.country!=='DE')reject('MARKET_DISABLED',403);
  if (interval !== 'annual') reject('INVALID_ORDER');
  const { company, user } = req.session,
    client = details(req.body.invoice, company.country,true);
  const fingerprint = digest({
    plan: plan.id,
    interval,
    client,
    user: user.id,
    sandbox,
    price: billing.prices?.[plan.id + '_' + interval],
  });
  const id = randomUUID();
  const previous = await store.companyDocument(company.id, 'pay_invoice');
  const old = previous?.id ? await store.order(previous.id) : null;
  const intent = await changeDocument(store, company.id, 'pay_invoice', (d) => {
    if (
      d.id === old?.id &&
      old &&
      (['cancelled', 'canceled', 'incomplete_expired'].includes(old.status) ||
        (sandbox && old.status === 'sandbox_active' && d.fingerprint !== fingerprint))
    )
      return { id, fingerprint, created: Date.now() };
    if (d.id && d.fingerprint !== fingerprint) reject('INVOICE_ALREADY_REQUESTED', 409);
    return d.id ? d : { id, fingerprint, created: Date.now() };
  });
  const order = {
    id: intent.id,
    company_id: company.id,
    plan: plan.id,
    mode: sandbox ? 'sandbox' : 'stripe',
    stripe_environment: sandbox ? null : billing.secretKey.startsWith('sk_test_') ? 'test' : 'live',
    status: 'pending',
    interval,
  };
  const contract = {
    ...createContract(plan, interval, user.id, new Date(intent.created)),
    invoice: client,
    daysUntilDue: 14,
  };
  if (!(await store.order(order.id))) {
    await store.createOrder(order);
    await store.audit(company.id, 'invoice_order_accepted', {
      orderId: order.id,
      user: user.id,
      version: contract.version,
    });
  }
  if (!(await store.companyDocument(company.id, contractKey(order.id))))
    await store.saveCompanyDocument(company.id, contractKey(order.id), contract);
  if (sandbox) return res.status(201).json({ order, mode: 'sandbox', daysUntilDue: 14 });
  if (intent.url) return res.json({ url: intent.url });
  if (Date.now() - intent.created > 23 * 3600000) reject('INVOICE_REVIEW_REQUIRED', 409);
  const post = async (path, params) => {
    const response = await stripeFetch('https://api.stripe.com/v1/' + path, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + billing.secretKey,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': order.id + '-' + path,
      },
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (!response.ok || !result.id) reject('INVOICE_UNAVAILABLE', 502);
    return result;
  };
  const customer = req.stripeBuyer?{id:req.stripeBuyer}:await post('customers', {
    email: user.email,
    name: client.name,
    'address[line1]': client.street,
    'address[city]': client.city,
    'address[postal_code]': client.postal,
    'address[country]': company.country,
    ...(client.vat?{'tax_id_data[0][type]':'eu_vat','tax_id_data[0][value]':client.vat}:{}),
  });
  const sub = await post('subscriptions', {
    customer: customer.id,
    'items[0][price]': billing.prices[plan.id + '_' + interval],
    collection_method: 'send_invoice',
    days_until_due: '14',
    'automatic_tax[enabled]':'false',
    'metadata[order_id]': order.id,
    'metadata[contract_version]': contract.version,
  });
  await store.applyBillingEvent('invoice-link:' + order.id, {
    orderId: order.id,
    companyId: company.id,
    subscription: sub.id,
    status: 'pending',
  });
  const invoice = await post('invoices/' + encodeURIComponent(sub.latest_invoice) + '/finalize', {});
  if(invoice.status!=='open'||invoice.currency!=='eur'||invoice.total!==plan.annual*100||invoice.amount_due!==invoice.total||!invoice.due_date)reject('INVOICE_REVIEW_REQUIRED',409);
  await store.applyBillingEvent('invoice-open:'+invoice.id,{subscription:sub.id,status:'awaiting_payment',due:invoice.due_date});
  await req.onInvoiceFinalized?.(invoice,sub.id);
  if (!invoice.hosted_invoice_url || !invoice.hosted_invoice_url.startsWith('https://'))
    reject('INVOICE_UNAVAILABLE', 502);
  await changeDocument(store, company.id, 'pay_invoice', (d) => ({ ...d, url: invoice.hosted_invoice_url }));
  res.status(201).json({ url: invoice.hosted_invoice_url,paymentStatus:'PENDING_PAYMENT' });
}
