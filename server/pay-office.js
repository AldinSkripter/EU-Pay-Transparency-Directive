import {payCapacity} from './pay-capacity.js';
import {payEnabled} from '../shared/invoice-access.js';
import { paySeats } from '../shared/plans.js';
import { agreementRoutes, changeDocument, reject, handle } from './pay-commercial.js';

const key = 'pay_members';
const planOf = async (store, id) => {
  const order = await store.activeOrder(id);
  return payEnabled(order) ? order.plan : null;
};
const seats = (plan) => paySeats[plan] || 1;
const allowed = (members, plan, user, managerPlan) => {
  const index = members.findIndex((m) => m.id === user.id);
  if (index < 0 || index + 1 >= seats(plan)) return null;
  const m = members[index];
  return m.role === 'entity' && !['scale','enterprise'].includes(managerPlan) ? null : m;
};
async function spaces(store, user, control) {
  const list = store.pool
    ? (
        await store.pool.query(
          "SELECT company_id,document FROM company_documents WHERE kind=$1 AND document->'members' @> $2::jsonb",
          [key, JSON.stringify([{ id: user.id }])],
        )
      ).rows
    : [...store.companyDocuments]
        .filter(([k, d]) => k.endsWith(':' + key) && d.members?.some((m) => m.id === user.id))
        .map(([k, document]) => ({ company_id: k.split(':')[0], document }));
  const managerPlan = await planOf(store, user.company_id);
  const result = [],
    suspended = (await control.read()).suspended;
  for (const { company_id: id, document } of list) {
    if (suspended[id]) continue;
    const grant = allowed(document.members, await planOf(store, id), user, managerPlan);
    if (grant) result.push({ company: await store.company(id), role: grant.role });
  }
  return result;
}

export function payOffice(app, { store, control, demo, yearValue }) {
  app.use('/api', async (req, res, next) => {
    const target = req.get('X-Pay-Company');
    if (target === undefined) return next();
    if (!target || req.session.company.demoOnly) return res.status(403).json({ error: 'PAY_ACCESS_DENIED' });
    const { user } = req.session;
    const deny = () => res.status(403).json({ error: 'PAY_ACCESS_DENIED' });
    if (
      !user.email_verified_at ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target) ||
      target === user.company_id ||
      (await control.read()).suspended[target]
    )
      return deny();
    const team = await store.companyDocument(target, key);
    if (!team) return deny();
    const plan = await planOf(store, target);
    const grant = allowed(team.members, plan, user, await planOf(store, user.company_id));
    if (!grant) return deny();
    const { role } = grant;
    if (role === 'reader') {
      if (
        req.method !== 'GET' ||
        !/^\/reports\/[a-z]+$/.test(req.path) ||
        req.query.audience !== 'workers' ||
        req.query.prepared !== 'true' ||
        req.query.type
      )
        return deny();
    } else {
      if (!['admin', 'hr', 'entity', 'partner'].includes(role)) return deny();
      if (req.path === '/billing' && req.method === 'GET')
        return res.json({ order: { plan, status: 'active' }, mode: 'delegated' });
      const pay =
        /^\/(analysis|workflow|reports|reporting-plan|national-report|employer-context|employer-controls|evidence|pay-criteria|requests|rights-notice|import|payroll|pay-imports|integrations|pay-office\/simulation)(\/|$)/.test(
          req.path,
        );
      const admin = role === 'admin' && req.path === '/pay-office/team';
      if (!pay && !admin) return deny();
      if (req.path.startsWith('/integrations/') || (/^\/payroll\/reset\/?$/.test(req.path) && role !== 'admin'))
        return deny();
    }
    const company = await store.company(target);
    if (!company) return deny();
    req.session = { company, user: { ...user, role, company_id: target } };
    req.delegated = true;
    next();
  });
  agreementRoutes(app, store, demo, control);
  app.get(
    '/api/pay-office/spaces',
    handle(async (req, res) => {
      const { company, user } = req.session;
      const clients = await spaces(store, user, control);
      const ledger = await store.companyDocument(company.id, 'pt_' + user.id);
      res.json({ clients, entries: ledger?.entries || [] });
    }),
  );
  app.post(
    '/api/pay-office/partner',
    handle(async (req, res) => {
      const { company, user } = req.session;
      const { client, month, commission, discount } = req.body;
      if (!(await spaces(store, user, control)).some((c) => c.company.id === client && c.role === 'partner'))
        reject('PAY_ACCESS_DENIED', 403);
      if (
        !/^20\d\d-(0[1-9]|1[0-2])$/.test(month) ||
        typeof month !== 'string' ||
        ![commission, discount].every((v) => Number.isSafeInteger(v) && v >= 0 && v <= 1e9)
      )
        reject('INVALID_ENTRY');
      const entry = { client, month, commission, discount, at: new Date().toISOString() };
      res.json(
        await changeDocument(store, company.id, 'pt_' + user.id, (d) => ({
          entries: [entry, ...(d.entries || []).filter((e) => e.client !== client || e.month !== month)],
        })),
      );
    }),
  );
  app.get(
    '/api/pay-office/team',
    handle(async (req, res) => {
      const { company } = req.session,
        plan = await planOf(store, company.id);
      const members = (await store.companyDocument(company.id, key))?.members || [];
      res.json({
        plan,
        limit: seats(plan),
        members: await Promise.all(
          members.map(async (m) => ({
            ...m,
            enabled: !!allowed(members, plan, m, m.role === 'entity' ? await planOf(store, m.manager) : null),
          })),
        ),
      });
    }),
  );
  app.post(
    '/api/pay-office/team',
    handle(async (req, res) => {
      const { company, user } = req.session,
        plan = await planOf(store, company.id);
      const { remove, role, email } = req.body;
      const target = typeof email === 'string' ? await store.findUser(email.trim().toLowerCase()) : null;
      if (!remove) {
        if (seats(plan) === 1) reject('SEAT_LIMIT', 409);
        if (
          !['admin', 'hr', 'reader', 'partner', 'entity'].includes(role) ||
          (req.delegated && role === 'admin')
        )
          reject('PAY_ACCESS_DENIED', 403);
        if (!target?.email_verified_at || target.company_id === company.id || target.id === user.id)
          reject('VERIFIED_ACCOUNT_REQUIRED');
        if (role === 'entity' && !['scale','enterprise'].includes(await planOf(store, target.company_id)))
          reject('SCALE_MANAGER_REQUIRED', 403);
      }
      const data = await changeDocument(store, company.id, key, (d) => {
        const members = d.members || [];
        const current = members.find((m) => m.id === (remove || target.id));
        if (req.delegated && current?.role === 'admin') reject('PAY_ACCESS_DENIED', 403);
        if (remove && !current) reject('UNKNOWN_MEMBER');
        if (!remove && !current && members.length + 1 >= seats(plan)) reject('SEAT_LIMIT', 409);
        const replacement = remove
          ? null
          : {
              id: target.id,
              email: target.email,
              role,
              ...(role === 'entity' ? { manager: target.company_id } : {}),
            };
        const next = current
          ? members.map((m) => (m === current ? replacement : m)).filter(Boolean)
          : [...members, replacement];
        return {
          members: next,
          events: [
            ...(d.events || []),
            {
              at: new Date().toISOString(),
              actor: user.id,
              member: remove || target.id,
              role: remove ? 'removed' : role,
            },
          ],
        };
      });
      res.json({ count: data.members.length + 1 });
    }),
  );
  app.get(
    '/api/pay-office/simulation',
    handle(async (req, res) => {
      const id = req.session.company.id,
        year = yearValue(req.query.year);
      if (!['growth','scale','enterprise'].includes(await planOf(store, id))) reject('GROWTH_REQUIRED', 402);
      const snapshot = await store.latestSnapshot(id, year);
      const {limit}=await payCapacity(store,id);
      if(snapshot?.rows.length>limit)return res.status(402).json({error:'PLAN_EMPLOYEE_LIMIT',limit});
      res
        .set('Cache-Control', 'no-store')
        .json({
          rows: (snapshot?.rows || []).map((r) => ({
            id: r.anonymized_id,
            category: r.worker_category,
            gender: r.gender,
            title: r.job_title,
            total: r.base_annual + r.bonuses_annual,
            hours: r.paid_hours_annual,
          })),
        });
    }),
  );
}
