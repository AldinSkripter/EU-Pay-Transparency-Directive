import {demoRows} from '../server/demo.js';
import {tenantSession} from './tenant-session.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import {createApp,acceptance} from './contract-fixture.js';
import { MemoryStore } from '../server/store.js';
import { contractVersion } from '../shared/plans.js';
import { scenario } from '../shared/pay-scenario.js';
import { invoiceCheckout } from '../server/pay-commercial.js';

const client = { name: 'ACME', street: 'Dorf 1', postal: '10115', city: 'Berlin', vat: 'DE123456789' };
async function fixture(t) {
  const store = new MemoryStore(),
    server = createApp({ store, demo: true, secret: 's'.repeat(64) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function signup() {
    const {cookie,user,company}=await tenantSession(store,'DE');
    await store.saveSnapshot(company.id,2026,demoRows(company.id,'s'.repeat(64)),'fixture');
    const api = (path, body, target) =>
      fetch(origin + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          origin,
          cookie,
          'Content-Type': 'application/json',
          ...(target ? { 'X-Pay-Company': target } : {}),
        },
        body: JSON.stringify(body),
      });
    return { company, user, api };
  }
  return { store, signup };
}
test('invoice checkout, versioned AVV, role isolation, seat limits and revocation', async (t) => {
  const { store, signup } = await fixture(t),
    owner = await signup(),
    id = owner.company.id,
    hr = await signup(),
    reader = await signup();
  const api = owner.api,
    team = 'pay-office/team',
    avv = 'pay-office/avv';
  const invoice = { plan: 'growth', interval: 'annual', contractVersion, ...acceptance(owner.company.country,true),accepted:true, invoice: client };
  assert.equal(
    (await api('billing/checkout', { ...invoice, invoice: { ...client, vat: 'no' } })).status,
    400,
  );
  const { order, daysUntilDue } = await (await api('billing/checkout', invoice)).json();
  assert.equal(daysUntilDue, 14);
  assert.equal(await store.activeOrder(id), null);
  assert.equal((await api(team, { email: hr.user.email, role: 'hr' })).status, 409);
  assert.equal((await api('billing/sandbox-confirm', { orderId: order.id })).status, 200);
  const { hash } = await (await api(avv, { client })).json();
  assert.ok(hash);
  assert.equal((await api(avv, { client: { ...client, name: 'Another' }, hash, accept: true })).status, 409);
  for (let i = 0; i < 2; i++) assert.equal((await api(avv, { client, hash, accept: true })).status, 200);
  const { history } = await (await api(avv)).json();
  assert.equal(history.filter(v=>v.hash===hash).length, 1);
  assert.ok(history.some(v=>v.version));
  assert.equal((await api(avv+'/'+hash+'/pdf')).headers.get('content-type'),'application/pdf');
  assert.equal(history[0].user, owner.user.id);
  assert.ok(history[0].ip);
  const grant = (account, role) => api(team, { email: account.user.email, role });
  assert.equal((await grant(hr, 'entity')).status, 403);
  assert.equal((await grant(hr, 'hr')).status, 200);
  assert.equal((await grant(reader, 'reader')).status, 200);
  assert.equal((await reader.api('analysis', undefined, id)).status, 403);
  assert.equal((await reader.api('reports/json?audience=internal&prepared=true', undefined, id)).status, 403);
  assert.equal((await reader.api('reports/pdf?audience=workers&prepared=true', undefined, id)).status, 409);
  assert.equal((await hr.api('analysis', undefined, id).then((r) => r.json())).company.id, id);
  assert.equal((await hr.api('billing/checkout', invoice, id)).status, 403);
  assert.equal((await hr.api(team, {}, id)).status, 403);
  assert.equal((await hr.api('pay-office/simulation', undefined, id)).status, 200);
  assert.equal((await hr.api('pay-office/simulation')).status, 402);
  const partner = await signup();
  await grant(partner, 'partner');
  assert.equal(
    (
      await partner.api('pay-office/partner', {
        client: id,
        month: '2026-12',
        commission: 1000,
        discount: 50,
      })
    ).status,
    200,
  );
  const extra = await Promise.all(Array.from({length:7},()=>signup()));
  assert.deepEqual(
    (await Promise.all(extra.map((a) => grant(a, 'hr')))).map((r) => r.status).sort(),
    [200, 200, 200, 200, 200, 200, 409],
  );
  await api(team, { remove: hr.user.id });
  assert.equal((await hr.api('analysis', undefined, id)).status, 403);
  assert.equal((await hr.api('pay-office/spaces').then((r) => r.json())).clients.length, 0);
  await store.createOrder({
    id: 'group',
    company_id: hr.company.id,
    plan: 'scale',
    status: 'sandbox_active',
  });
  assert.equal((await grant(hr, 'entity')).status, 200);
  assert.equal((await hr.api('analysis', undefined, id)).status, 200);
  store.orders.get('group').status = 'cancelled';
  assert.equal((await hr.api('analysis', undefined, id)).status, 403);
  Object.assign(store.orders.get('group'), {plan: 'enterprise', status: 'sandbox_active'});
  assert.equal((await hr.api('analysis', undefined, id)).status, 200);
  store.orders.get(order.id).status = 'cancelled';
  assert.equal((await hr.api('analysis', undefined, id)).status, 403);
  assert.equal((await hr.api('pay-office/spaces').then((r) => r.json())).clients.length, 0);
});
test('simulation uses both bases and unrounded gaps, with no mutation', () => {
  const rows = [
    { id: 'a', gender: 'M', total: 100000, hours: 1600 },
    { id: 'b', gender: 'F', total: 95000, hours: 1600 },
  ];
  assert.equal(scenario(rows).alert, true);
  const result = scenario(rows, { b: 1 });
  assert.equal(result.cost, 1);
  assert.equal(result.alert, false);
  assert.equal(result.annual.toFixed(4), '5.0000');
  assert.equal(rows[1].total, 95000);
  assert.equal(scenario(rows.slice(1)).alert, null);
  assert.equal(scenario([rows[0], { ...rows[1], hours: 800 }], { b: 1 }).alert, true);
});
test('Stripe invoice dispatch waits for payment and reuses the hosted invoice', async (t) => {
  const store = new MemoryStore(),
    calls = [];
  const queued=[];
  const run = () =>
    invoiceCheckout({
      store,
      req: {
        session: { company: { id: 'test', country: 'DE' }, user: { id: 'user', email: 'test@example.com' } },
        onInvoiceFinalized:(bill,id)=>queued.push([bill.id,id]),
        body: { invoice: client },
      },
      res: {
        status() {
          return this;
        },
        json(x) {
          return x;
        },
      },
      billing: { prices: { growth_annual: 'price' }, secretKey: 'sk_test_example' },
      plan: { id: 'growth', monthly: 541, annual: 6490 },
      interval: 'annual',
      stripeFetch: async (url, options) => {
        calls.push(Object.fromEntries(options.body));
        return Response.json(
          [
            { id: 'cus' },
            { id: 'sub', latest_invoice: 'in' },
            { id: 'in', status:'open',currency:'eur',total:649000,amount_due:649000,due_date:Math.floor(Date.now()/1000)+14*86400, hosted_invoice_url: 'https://invoice.stripe.com/test' },
          ][calls.length - 1],
        );
      },
    });
  await run();
  await run();
  assert.equal(calls.length, 3);
  assert.equal(calls[1]['items[0][price]'],'price');
  assert.deepEqual(queued,[['in','sub']]);
  assert.equal(calls[1].days_until_due, '14');
  assert.equal(calls[1].collection_method, 'send_invoice');
  assert.equal((await store.activeOrder('test')).status, 'awaiting_payment');
  const billing = {
    secretKey: 'sk_test_example',
    webhookSecret: 'whsec_test',
    prices: { growth_annual: 'price' },
  };
  const server = createApp({ store, billing, secret: 's'.repeat(64) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const deliver = async (type, object, id) => {
    const stamp = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({
      id,
      type,
      created: stamp,
      livemode: false,
      data: { object: { collection_method: 'send_invoice', ...object } },
    });
    const signature = createHmac('sha256', billing.webhookSecret)
      .update(stamp + '.' + payload)
      .digest('hex');
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/billing/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': 't=' + stamp + ',v1=' + signature },
      body: payload,
    });
    assert.equal(response.status, 200);
    return (await store.activeOrder('test')).status;
  };
  const items = { data: [{ price: { id: 'price' }, quantity: 1 }] };
  assert.equal(
    await deliver('customer.subscription.updated', { id: 'sub', status: 'active', items }, 'evt1'),
    'awaiting_payment',
  );
  const paid = {
    parent: { subscription_details: { subscription: 'sub' } },
    status: 'paid',
    collection_method:'send_invoice',amount_paid: 649000,
    amount_remaining: 0,
    currency: 'eur',
  };
  assert.equal(
    await deliver(
      'invoice.paid',
      { ...paid, lines: { data: [{ price: { id: 'bad' }, quantity: 1 }] } },
      'evt2',
    ),
    'awaiting_payment',
  );
  assert.equal(await deliver('invoice.paid', { ...paid, lines: items }, 'evt3'), 'active');
});

test('unpaid Pay blocks work and exports after grace, keeps billing and restores access after settlement',async t=>{
 const {store,signup}=await fixture(t),{company,api}=await signup();
 const order={id:'open-1',company_id:company.id,status:'awaiting_payment',provider_subscription:'sub_pending',mode:'stripe',plan:'growth',interval:'annual',invoice_due:Math.floor(Date.now()/1000)-2*86400};
 await store.createOrder(order);
 assert.equal((await (await api('billing')).json()).order.paymentStatus,'PENDING_PAYMENT');
 assert.equal((await api('analysis?year=2026')).status,200);
 store.orders.get(order.id).invoice_due-=2*86400;
 assert.equal((await (await api('billing')).json()).order.paymentStatus,'PAYMENT_REQUIRED');
 for(const url of ['analysis?year=2026','reports/csv?year=2026','workflow?year=2026'])assert.equal((await api(url)).status,402);
 await store.applyBillingEvent('evt_settle',{subscription:'sub_pending',status:'active',created:1});
 assert.equal((await api('analysis?year=2026')).status,200);
});
test('Starter invoice freezes 790 EUR, denies upgrades and caps prepared exports at 99',async t=>{
  const {signup}=await fixture(t);
  const {api}=await signup();
  const body={plan:'starter',interval:'annual',contractVersion,...acceptance('DE',true),accepted:true,invoice:client};
  assert.equal((await api('billing/checkout',{...body,interval:'monthly'})).status,400);
  const {order,daysUntilDue}=await (await api('billing/checkout',body)).json();
  assert.equal(daysUntilDue,14);
  assert.equal((await api('billing/sandbox-confirm',{orderId:order.id})).status,200);
  const billing=await (await api('billing')).json();
  assert.equal(billing.order.contract.minimumNetTotal,790);
  assert.equal(billing.order.contract.employeeLimit,99);
  assert.equal((await api('requests/unknown/answer',{})).status,402);
  assert.equal((await api('workflow',{year:2026,workflow:{jobEvaluation:{mode:'scored'}}})).status,402);
  assert.equal((await api('pay-office/simulation')).status,402);
  const result=await api('reports/pdf?prepared=true&year=2026');
  assert.equal(result.status,402);
  assert.equal((await result.json()).limit,99);
});
test('plan boundaries hold on stored data, drafts, national reports and prepared exports',async t=>{
  const {signup,store}=await fixture(t);
  for(const [plan,limit] of [['starter',99],['prepare',149],['growth',249],['scale',999],['enterprise',null]]){
    const {api,company}=await signup();
    const res=await api('billing/checkout',{plan,interval:'annual',contractVersion,...acceptance('DE',true),accepted:true,invoice:client});
    const {order}=await res.json();
    assert.equal((await api('billing/sandbox-confirm',{orderId:order.id})).status,200);
    const base=demoRows(company.id,'s'.repeat(64));
    const save=n=>store.saveSnapshot(company.id,2026,Array.from({length:n},(_,i)=>({...base[i%base.length],id:String(i)})),'fixture');
    const snapshot=await save(limit??1000);
    assert.equal((await api('reports/json?year=2026')).status,200,plan);
    if(!limit){
      assert.equal((await api('pay-office/simulation')).status,200);
      assert.equal((await (await api('billing')).json()).order.contract.netCharge,15890);
      continue;
    }
    await store.saveWorkflow(company.id,2026,{snapshotId:snapshot.id,profile:{headcount:limit+1}});
    assert.equal((await api('reports/json?year=2026')).status,402);
    await save(limit+1);
    assert.equal((await api('reports/json?year=2026')).status,402);
    if(plan==='growth')await save(500);
    for(const format of ['csv','pdf','xml','txt','json','xlsx','html']){
      for(const flag of ['','&prepared=true']){
        const reply=await api('reports/'+format+'?year=2026'+flag);
        assert.equal(reply.status,402);
        assert.equal((await reply.json()).limit,limit);
      }
    }
    assert.equal((await api('analysis?year=2026')).status,402);
    assert.equal((await api('evidence/json?year=2026')).status,402);
    assert.equal((await api('national-report/document',{year:2026})).status,402);
  }
});

for (const [plan,price,cap,seats,simulation] of [
  ['starter',790,99,2,false],['prepare',3490,149,5,false],
  ['growth',6490,249,10,true],['scale',9890,999,null,true],
  ['enterprise',15890,null,null,true],
]) test(plan+' annual checkout through report capacity and team access',async t=>{
  const {store,signup}=await fixture(t);
  const {api,company}=await signup();
  const purchase={plan,interval:'annual',contractVersion,...acceptance('DE',true),accepted:true};
  assert.equal((await api('billing/checkout',{...purchase,interval:'monthly'})).status,400);
  const response=await api('billing/checkout',purchase);
  assert.equal(response.status,201);
  const {order}=await response.json();
  assert.equal((await api('billing/sandbox-confirm',{orderId:order.id})).status,200);
  const billing=await (await api('billing')).json();
  assert.equal(billing.order.contract.netCharge,price);
  assert.equal(billing.order.contract.employeeLimit,cap);
  assert.equal(billing.order.contract.minimumMonths,12);
  const team=await (await api('pay-office/team')).json();
  assert.equal(team.plan,plan);
  assert.equal(team.limit,seats);
  const sample=demoRows(company.id,'s'.repeat(64));
  const save=n=>store.saveSnapshot(company.id,2026,Array.from({length:n},(_,i)=>({...sample[i%sample.length],anonymized_id:String(i).padStart(64,'0')})),'fixture');
  await save(cap??1000);
  assert.equal((await api('pay-office/simulation?year=2026')).status,simulation?200:402);
  const report='reports/json?audience=authority&year=2026';
  assert.equal((await api(report)).status,200);
  if(cap){
    await save(cap+1);
    for(const suffix of ['', '&prepared=true']){
      const blocked=await api(report+suffix);
      assert.equal(blocked.status,402);
      assert.equal((await blocked.json()).error,'PLAN_EMPLOYEE_LIMIT');
    }
  }
});
