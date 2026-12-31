import { layouts, sampleFile } from '../shared/hr-import.js';
import { parseImportInput } from './file-parser.js';
import { rateLimit } from 'express-rate-limit';
import OpenAI from 'openai';
import { createHash, randomUUID } from 'node:crypto';
import { controlAudit, encryptControl, decryptControl } from './control-store.js';
import { importFields } from './importer.js';

// Standard text rates in USD per million tokens, including cache reads and writes.
const rates = new Map([
  ['gpt-6.3-astra', [8, 40, 0.4, 10]],
  ['gpt-6.2-sol', [2, 10, 0.1, 2.5]],
  ['gpt-4.1-mini', [0.4, 1.6, 0.1, 0.4]],
]);
const defaults = { model: 'gpt-6.3-astra', enabled: false, eurRate: null };
const expose = ({ model, enabled, key, eurRate }) => ({
  model,
  enabled,
  eurRate,
  models: [...rates.keys()],
  pricing: Object.fromEntries([...rates].map(([id, [input, output]]) => [id, { input, output }])),
  mask: key ? 'sk-••••••••' + key.slice(-4) : '',
});
const targets = {
  annual: importFields,
  hr: [
    'internal_id',
    'gender',
    'job_title',
    'worker_category',
    'hours_per_week',
    'first_month',
    'last_month',
  ],
  transactions: [
    'transaction_id',
    'internal_id',
    'period',
    'pay_code',
    'amount',
    'currency',
    'paid_hours',
    'correction_ref',
  ],
  codes: ['ordinary', 'variable'],
};
// Only dictionary constants can cross the network boundary, even for hostile headers.
const vocabulary = new Set(
  (
    'pers personalnr dn grundentgelt sonderzahlungen grundbezug beschäftigung verwendungsgruppe berufsbezeichnung bezüge wochenarbeitszeit delavca enakovredna kategorija letni letne business compensation personalnummer pers nr mitarbeiter personal id nummer worker employee number employeeid staff person internal external user gender geschlecht sex job title position stelle funktion tätigkeit beruf gruppe category role band grade level family worker category entgeltgruppe tarifgruppe kv stufe vergleichsgruppe ' +
    'year yearmonth month date datum monat jahr periode period abrechnungsmonat pay code lohnart lohnarten entgeltart transaction buchung beleg referenz korrektur correction ref currency eur währung amount betrag first last ' +
    'annual yearly monthly salary wage wages compensation earnings pay paid basic regular base fixed gross brutto gehalt lohn grundlohn grundgehalt jahresgrundgehalt jahresgrundvergütung jahresbonus jahresbrutto jahresstunden jahresarbeitsstunden bezahlte bezahlt jährlich stunden arbeitszeit wochenstunden weekly hours week per fte standard normal variable bonuses bonus overtime überstunden zulage zulagen zuschlag prämie prämien provision commission benefits sachbezug urlaubsgeld weihnachtsgeld sonderzahlung fahrtkosten spesen reisekosten reimbursement travel allowance sick leave krankengeld transport ' +
    'spol šifra zaposlenega delovno mesto kategorija razred letna letno bruto osnovna plača plačilo dodatki uspešnost ure tedenske plačane'
  ).split(' '),
);
function descriptor(label, rows) {
  const words =
    String(label)
      .normalize('NFC')
      .toLowerCase()
      .match(/\p{L}+/gu) || [];
  const safe = words.filter((w) => vocabulary.has(w)).slice(0, 7);
  const values = rows
    .slice(0, 30)
    .map((r) => String(r[label] ?? '').trim())
    .filter(Boolean);
  const type = !values.length
    ? 'unknown'
    : values.every((v) => /^\d{4}-\d\d(-\d\d)?$/.test(v))
      ? 'date'
      : values.every((v) => /^-?[\d.,]+$/.test(v))
        ? 'number'
        : 'text';
  return { label: safe.join(' '), type, partial: safe.length !== words.length };
}
export function estimate(model, usage) {
  if (!usage) return null;
  const [input, output, read, write] = rates.get(model);
  const details = usage.input_tokens_details || {};
  const cached = details.cached_tokens || 0,
    written = details.cache_write_tokens || 0;
  return (
    ((usage.input_tokens - cached - written) * input +
      cached * read +
      written * write +
      usage.output_tokens * output) /
    1e6
  );
}
function request(model, kind, items, language) {
  const fields = [...targets[kind], 'excluded', 'unknown'];
  const properties = {
    index: { type: 'integer' },
    target_field: { type: 'string', enum: fields },
    confidence: { type: 'number' },
    reason: { type: 'string' },
  };
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['suggestions'],
    properties: {
      suggestions: {
        type: 'array',
        items: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties },
      },
    },
  };
  return {
    model,
    store: false,
    max_output_tokens: Math.min(12000, 600 + items.length * 110),
    instructions:
      'Suggest payroll mappings for EU 2023/970 Art. 3 and 9. Return one entry per index with confidence 0 to 1 and a short reason in ' +
      (language === 'en' ? 'English' : 'German') +
      '. Ordinary is basic pay. Variable includes additional cash and in-kind pay, overtime and bonuses. Tax exemption or illness alone never warrants exclusion. Use unknown for ambiguous cases, numeric codes, unclear reimbursements or missing basis. Never equate FTE with hours, gross totals with base or monthly with annual. Titles are not equal-value categories. No legal decisions.',
    input: JSON.stringify({ kind, items }),
    text: { format: { type: 'json_schema', name: 'pay_mapping', strict: true, schema } },
  };
}
export function createImportAI(
  control,
  send = async (key, body) =>
    new OpenAI({
      apiKey: key,
      baseURL: 'https://api.openai.com/v1',
      maxRetries: 0,
      timeout: 45000,
      logLevel: 'off',
    }).responses.create(body),
) {
  const pool = control.pool,
    logs = new Map(),
    profiles = new Map();
  const config = async () => (await control.read()).importAI || defaults;
  async function record(row) {
    if (!pool) {
      logs.set(row.id, row);
      return;
    }
    await pool.query(
      'INSERT INTO ai_usage_logs(id,tenant,actor,file_type,model,status,input_tokens,output_tokens,usd,eur) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(id) DO UPDATE SET status=$6,input_tokens=$7,output_tokens=$8,usd=$9,eur=$10',
      [
        row.id,
        row.tenant,
        row.actor,
        row.file_type,
        row.model,
        row.status,
        row.input_tokens,
        row.output_tokens,
        row.usd,
        row.eur,
      ],
    );
  }
  async function call(c, meta, kind, labels, rows = [], language) {
    if (!Object.hasOwn(targets, kind) || !labels.length || labels.length > 200) throw Error('AI_INPUT');
    const suggestions = labels.map((_, index) => ({
      index,
      target_field: 'unknown',
      confidence: 0,
      reason: '—',
    }));
    const items = labels
      .map((label, index) => ({ index, ...descriptor(label, rows) }))
      .filter((x) => x.label);
    if (!items.length) return suggestions;
    const log = {
      id: randomUUID(),
      created_at: new Date().toISOString(),
      ...meta,
      model: c.model,
      status: 'pending',
    };
    await record(log);
    try {
      const response = await send(c.key, request(c.model, kind, items, language));
      const u = response.usage;
      if (u) {
        log.input_tokens = u.input_tokens;
        log.output_tokens = u.output_tokens;
        log.usd = estimate(c.model, u);
        log.eur = c.eurRate ? log.usd * c.eurRate : null;
      }
      if (response.status !== 'completed') throw Error('AI_INCOMPLETE');
      const result = JSON.parse(response.output_text).suggestions;
      if (!Array.isArray(result) || result.length !== items.length) throw Error('AI_INCOMPLETE');
      const used = new Set();
      for (const { index, target_field, confidence, reason } of result) {
        const item = items.find((i) => i.index === index);
        if (
          !item ||
          used.has(index) ||
          !Number.isFinite(confidence) ||
          confidence < 0 ||
          confidence > 1 ||
          typeof reason !== 'string' ||
          ![...targets[kind], 'excluded', 'unknown'].includes(target_field)
        )
          throw Error('AI_INVALID');
        used.add(index);
        const review =
          item.partial ||
          item.label.split(' ').includes('fte') ||
          ['excluded', 'unknown'].includes(target_field) ||
          (kind !== 'codes' && result.filter((x) => x.target_field === target_field).length > 1);
        suggestions[index] = {
          index,
          target_field,
          confidence: review ? Math.min(0.89, confidence) : confidence,
          reason: reason.slice(0, 200),
        };
      }
      log.status = suggestions.some((x) => x.confidence < 0.9) ? 'review' : 'mapped';
      return suggestions;
    } catch {
      log.status = 'error';
      throw Error('AI_FAILED');
    } finally {
      await record(log);
    }
  }
  const fingerprint = (company, kind, source, labels) =>
    createHash('sha256')
      .update(JSON.stringify([company, kind, source, labels]))
      .digest('hex');
  async function profile(company, kind, source, labels, value) {
    const hash = fingerprint(company, kind, source, labels);
    if (!pool) {
      if (value) profiles.set(hash, value);
      return profiles.get(hash);
    }
    if (value) {
      await pool.query(
        'INSERT INTO ai_import_profiles VALUES($1,$2,$3) ON CONFLICT(company_id,fingerprint) DO UPDATE SET ciphertext=$3',
        [company, hash, encryptControl({ hash, value }, control.key)],
      );
      return value;
    }
    const cipher = (
      await pool.query('SELECT ciphertext FROM ai_import_profiles WHERE company_id=$1 AND fingerprint=$2', [
        company,
        hash,
      ])
    ).rows[0]?.ciphertext;
    if (cipher) {
      const data = decryptControl(cipher, control.key);
      if (data.hash === hash) return data.value;
    }
  }
  function admin(router, editable, demo) {
    const owner = (req, res, next) => (req.owner.role === 'owner' ? next() : res.sendStatus(403));
    router.get('/ai', owner, async (req, res) => {
      const filters = ['tenant', 'actor', 'file_type', 'model', 'status', 'created_at'].map((k) =>
        String(req.query[k] || '').slice(0, 120),
      );
      const skip = Math.max(0, Math.min(1000000, parseInt(req.query.skip) || 0));
      const rows = pool
        ? (
            await pool.query(
              "SELECT * FROM ai_usage_logs WHERE strpos(lower(tenant),lower($1))>0 AND strpos(lower(actor),lower($2))>0 AND strpos(lower(file_type),lower($3))>0 AND strpos(model,$4)>0 AND strpos(status,$5)>0 AND strpos(to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'),$6)>0 ORDER BY created_at DESC LIMIT 50 OFFSET $7",
              [...filters, skip],
            )
          ).rows
        : [...logs.values()]
            .reverse()
            .filter((row) =>
              ['tenant', 'actor', 'file_type', 'model', 'status', 'created_at'].every((k, i) =>
                row[k].toLowerCase().includes(filters[i].toLowerCase()),
              ),
            )
            .slice(skip, skip + 50);
      res.set('Cache-Control', 'no-store').json({ ...expose(await config()), rows });
    });
    router.post('/ai', owner, rateLimit({ windowMs: 60000, limit: 12 }), editable, async (req, res) => {
      const old = await config(),
        { model, enabled, key, eurRate, action } = req.body;
      if (action === 'off' || action === 'delete') {
        await control.mutate((s) => {
          s.importAI = { ...(s.importAI || defaults), enabled: false };
          if (action === 'delete') delete s.importAI.key;
          controlAudit(s, req.owner.email, 'ai_' + action);
        });
        return res.json(expose(await config()));
      }
      const c = { model, enabled, key: key || old.key, eurRate: eurRate || null };
      if (
        demo ||
        !rates.has(model) ||
        typeof enabled !== 'boolean' ||
        typeof c.key !== 'string' ||
        !/^sk-[a-zA-Z0-9_-]{20,500}$/.test(c.key) ||
        (eurRate != null && (!Number.isFinite(eurRate) || eurRate <= 0 || eurRate > 100)) ||
        !['test', 'save'].includes(action)
      )
        return res.status(422).json({ error: 'AI_INPUT' });
      const layout = action === 'test' && layouts.find((l) => l.id === req.body.sample);
      const sample = layout ? await parseImportInput({ csv: sampleFile(layout) }) : null;
      let suggestions = [];
      try {
        const labels = sample?.headers || ['annual base pay'];
        suggestions = (
          await call(
            c,
            {
              tenant: 'Platform',
              actor: req.owner.email,
              file_type: layout ? 'test · ' + layout.name : 'test',
            },
            'annual',
            labels,
            sample?.rows,
            req.body.language,
          )
        ).map((s) => ({ ...s, label: labels[s.index] }));
      } catch {
        return res.status(502).json({ error: 'AI_FAILED' });
      }
      if (action === 'save')
        await control.mutate((s) => {
          if (JSON.stringify(s.importAI || defaults) !== JSON.stringify(old))
            throw Error('AI_SETTINGS_CHANGED');
          s.importAI = c;
          controlAudit(s, req.owner.email, 'ai_saved', { model, enabled });
        });
      res.json({ ...expose(await config()), suggestions: layout ? suggestions : [] });
    });
  }
  return {
    admin,
    profile,
    available: async () => !!(await config()).enabled,
    async suggest(req, kind, labels, rows, format) {
      const c = await config();
      if (!c.enabled || !c.key || req.body.consent !== true) throw Error('AI_DISABLED');
      const { company, user } = req.session;
      return call(
        c,
        {
          tenant: company.name + ' · ' + company.id,
          actor: user.email || user.id,
          file_type: kind + ' · ' + format + ' · ' + req.body.year,
        },
        kind,
        labels,
        rows,
        req.body.language,
      );
    },
  };
}
