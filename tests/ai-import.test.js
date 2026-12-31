import { prepareRecords } from '../server/data-quality.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createApp, acceptance } from './contract-fixture.js';
import { MemoryStore } from '../server/store.js';
import { MemoryControlStore, PostgresControlStore } from '../server/control-store.js';
import { createImportAI, estimate } from '../server/ai-import.js';
import { addOwner } from '../server/owner-auth.js';
import { verifyAll } from './helpers.js';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const key = 'sk-proj-' + randomBytes(24).toString('hex');
const cfg = { enabled: true, model: 'gpt-6.3-astra', key, eurRate: 0.91 };
const result = (body) => ({
  status: 'completed',
  usage: { input_tokens: 100, output_tokens: 10 },
  output_text: JSON.stringify({
    suggestions: JSON.parse(body.input).items.map(({ index }) => ({
      index,
      target_field: 'base_annual',
      confidence: 0.98,
      reason: 'Annual salary',
    })),
  }),
});

test('owner only, consent, masked configuration, zero payroll values, rejection and audit', async (t) => {
  const store = new MemoryStore(),
    control = new MemoryControlStore(),
    calls = [];
  let fail = false;
  const openAISend = async (k, body) => {
    assert.equal(k, key);
    calls.push(body);
    return fail ? { ...result(body), output_text: '{}' } : result(body);
  };
  const origin = 'http://localhost:3000',
    password = 'Test-password-456789';
  const server = createApp({ store, control, openAISend, origins: [origin], secret: 'z'.repeat(64) }).listen(
    0,
    '127.0.0.1',
  );
  t.after(() => server.close());
  await once(server, 'listening');
  const request = (path, cookie, body) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { Origin: origin, Cookie: cookie || '', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const cookie = (r) => r.headers.get('set-cookie').split(';')[0];
  for (const role of ['owner', 'auditor']) await addOwner(control, role + '@example.com', password, role);
  const login = async (role) =>
    cookie(await request('admin/auth/login', '', { email: role + '@example.com', password }));
  const owner = await login('owner'),
    auditor = await login('auditor');
  assert.equal((await request('admin/ai', auditor)).status, 403);
  assert.equal((await request('admin/ai', owner, cfg)).status, 403);
  const save = await request('admin/ai', owner, { ...cfg, action: 'save', currentPassword: password });
  assert.equal(save.status, 200);
  assert.ok(!(await save.text()).includes(key));
  const hr = cookie(
    await request('auth/register', '', {
      email: 'hr@example.com',
      password,
      ...acceptance('DE'),
      companyName: 'Invisible GmbH',
      country: 'DE',
    }),
  );
  verifyAll(store);
  const csv =
    'Invisible GmbH\n\nPersonalnummer;Geschlecht;Annual Salary Schmidt;OIB 987654321;Email\nA432;F;12345.67;123456789;private@example.com';
  const body = { csv, year: 2026, consent: true };
  const ask = async (extra) => request('import/map-ai', hr, { ...body, ...extra });
  assert.equal((await ask()).status, 402);
  store.orders.set('id', {
    id: 'id',
    company_id: [...store.companies.keys()][0],
    status: 'active',
    plan: 'starter',
  });
  assert.equal((await ask({ consent: false })).status, 422);
  const response = await ask();
  assert.equal(response.status, 200);
  const out = await response.json();
  assert.equal(out.suggestions.length, 5);
  assert.ok(out.suggestions[2].confidence < 0.9);
  assert.equal(calls.length, 2);
  for (const sample of ['lodas', 'lug', 'bmd', 'pantheon', 'sap', 'workday']) {
    const check = await request('admin/ai', owner, {
      ...cfg,
      key: '',
      action: 'test',
      sample,
      currentPassword: password,
    });
    assert.equal(check.status, 200);
    assert.equal((await check.json()).suggestions.length, 8);
    assert.doesNotMatch(JSON.stringify(calls.at(-1)), /48000|1001|Analyst/);
  }
  assert.doesNotMatch(JSON.stringify(calls), /Invisible|Schmidt|A432|12345|987654|@example|OIB/i);
  assert.equal(calls[1].store, false);
  assert.equal(calls[1].text.format.strict, true);
  fail = true;
  assert.equal((await ask()).status, 422);
  const logs = await (await request('admin/ai?tenant=Invisible', owner)).json();
  assert.equal(logs.rows.length, 2);
  assert.equal(logs.rows[0].status, 'error');
  assert.equal(logs.rows[1].status, 'review');
  assert.equal(logs.rows[1].usd, 0.0012);
  assert.ok(!JSON.stringify(logs).includes(key));
  assert.equal((await request('admin/ai', owner, { action: 'off', currentPassword: password })).status, 200);
  assert.equal((await ask()).status, 422);
  assert.equal(calls.length, 9);
  const sol = { ...cfg, model: 'gpt-6.2-sol', key: '', currentPassword: password };
  const options = await (await request('admin/ai', owner)).json();
  assert.ok(options.models.includes(sol.model));
  assert.deepEqual(options.pricing[sol.model], { input: 2, output: 10 });
  assert.equal((await request('admin/ai', owner, { ...sol, action: 'save' })).status, 502);
  assert.equal(control.state.importAI.model, cfg.model);
  assert.equal(control.state.importAI.enabled, false);
  fail = false;
  assert.equal((await request('admin/ai', owner, { ...sol, action: 'test' })).status, 200);
  assert.equal(control.state.importAI.model, cfg.model);
  assert.equal((await request('admin/ai', owner, { ...sol, action: 'save' })).status, 200);
  assert.equal((await ask()).status, 200);
  assert.equal(calls.at(-1).model, sol.model);
  const audit = await (await request('admin/ai?tenant=Invisible&model=gpt-6.2-sol', owner)).json();
  assert.equal(audit.rows.length, 1);
  assert.equal(audit.rows[0].usd, 0.0003);
  assert.equal(audit.rows[0].eur, 0.0003 * sol.eurRate);
});

test('Sol prices standard input, cache reads, writes and output separately', () => {
  const usage = {
    input_tokens: 3000,
    output_tokens: 1000,
    input_tokens_details: { cached_tokens: 1000, cache_write_tokens: 1000 },
  };
  assert.equal(estimate('gpt-6.2-sol', usage), 0.0146);
});

test('encrypted SQL storage and codebook isolation, numeric codes stay local', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec('CREATE TABLE billing_orders(id uuid); CREATE TABLE companies(id uuid PRIMARY KEY);');
  for (const name of ['003_platform_control', '018_ai_import'])
    await db.exec(await readFile(new URL('../db/' + name + '.sql', import.meta.url), 'utf8'));
  const control = new PostgresControlStore(
    { query: db.query.bind(db), connect: async () => ({ query: db.query.bind(db), release() {} }) },
    randomBytes(32),
  );
  await control.mutate((s) => {
    s.importAI = cfg;
  });
  assert.ok(!(await db.query('select ciphertext from platform_control')).rows[0].ciphertext.includes(key));
  const company = '11111111-1111-4111-8111-111111111111';
  await db.query('INSERT INTO companies VALUES ($1)', [company]);
  let calls = 0;
  const ai = createImportAI(control, async (_, body) => {
    calls++;
    return result(body);
  });
  const req = {
    session: { company: { id: company, name: 'Tenant' }, user: { email: 'test' } },
    body: { consent: true, year: 2026 },
  };
  const [s] = await ai.suggest(req, 'codes', ['1000'], [], 'payroll');
  assert.equal(s.target_field, 'unknown');
  assert.equal(calls, 0);
  await ai.suggest(req, 'annual', ['Annual salary'], [], 'xlsx');
  assert.equal((await db.query('select status from ai_usage_logs')).rows[0].status, 'mapped');
  await ai.profile(company, 'codes', 'SAP', ['1000'], { classification: 'ordinary' });
  assert.equal((await ai.profile(company, 'codes', 'SAP', ['1000'])).classification, 'ordinary');
  assert.equal(await ai.profile(company, 'codes', 'SAP', ['1000', '1001']), undefined);
  assert.equal(await ai.profile(company, 'codes', 'BMD', ['1000']), undefined);
  assert.equal(await ai.profile(company.replace('1111', '2222'), 'codes', 'SAP', ['1000']), undefined);
});

test('only an exact final summary is removed and mixed explicit decimals reconcile', () => {
  const rows = [
    { internal_id: 'A', base_annual: '1.250,50' },
    { internal_id: 'B', base_annual: '1,250.50' },
    { internal_id: 'Ukupno', base_annual: '2501' },
  ];
  const prepare = () => prepareRecords(rows, { headers: Object.keys(rows[0]) });
  assert.equal(prepare().applied.verifiedFooter, 1);
  assert.equal(prepare().records.length, 2);
  rows[2].base_annual = '2501.01';
  assert.equal(prepare().records.length, 3);
  rows[2].base_annual = '2501';
  rows[2].gender = 'F';
  assert.equal(prepare().records.length, 3);
});
