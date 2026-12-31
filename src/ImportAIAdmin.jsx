import { layouts } from '../shared/hr-import.js';
import React, { useState } from 'react';
import { api, Button, Field, Notice, Tag } from './ui';

export default function ImportAIAdmin({ lang, data }) {
  const t = (de, en) => (lang === 'de' ? de : en);
  const [sample, choose] = useState(''),
    [results, show] = useState([]),
    [settings, set] = useState(data),
    [key, secret] = useState(''),
    [password, pass] = useState('');
  const [status, message] = useState(''),
    [busy, wait] = useState(false),
    [logs, rows] = useState(data.rows),
    [filters, filter] = useState({}),
    [offset, page] = useState(0);
  async function load(skip = 0) {
    const result = await api('/admin/ai?' + new URLSearchParams({ ...filters, skip }));
    rows(result.rows);
    page(skip);
  }

  const edit = (patch) => {
    set({ ...settings, ...patch });
    show([]);
    message('');
  };
  const price = settings.pricing?.[settings.model];
  async function run(action) {
    wait(true);
    message('');
    show([]);
    try {
      const { model, enabled, eurRate } = settings;
      const result = await api('/admin/ai', {
        model,
        enabled,
        eurRate: eurRate ? Number(eurRate) : null,
        key,
        currentPassword: password,
        action,
        sample,
        language: lang,
      });
      show(result.suggestions || []);
      if (action !== 'test') {
        set(result);
        secret('');
        pass('');
      }
      message(action === 'test' ? 'connected' : 'saved');
    } catch {
      message('error');
    } finally {
      await load().catch(() => message('error'));
      wait(false);
    }
  }
  const columns = {
    created_at: 'UTC',
    tenant: t('Firma', 'Company'),
    actor: t('Benutzer', 'User'),
    file_type: t('Importtyp', 'Import type'),
    model: 'Model',
    status: 'Status',
  };
  return (
    <>
      {status === 'error' && (
        <Notice tone="error">
          {t(
            'Aktion fehlgeschlagen. Passwort, API-Zugriff und Modell prüfen.',
            'Action failed. Check your password, API access and model.',
          )}
        </Notice>
      )}
      {settings && (
        <section className="panel">
          <div className="panel-title">
            <h2>OpenAI · Pay</h2>
            {status && status !== 'error' && (
              <Tag tone="mint">{status === 'connected' ? '✓ Connected' : t('Gespeichert', 'Saved')}</Tag>
            )}
          </div>
          <p>
            {t(
              'Optionaler Zuordnungsvorschlag nach Zustimmung. Test mit synthetischen Beispielen. Beim Speichern wird ein Feld getestet. API-Kosten fallen an.',
              'Optional mapping suggestions with consent. Tests use synthetic data. Saving tests one field. API charges apply.',
            )}
          </p>
          <fieldset disabled={busy}>
            <div className="form-grid">
              <Field
                type="password"
                autoComplete="new-password"
                label="OpenAI API Key"
                value={key}
                placeholder={settings.mask || 'sk-proj-…'}
                onChange={(e) => {
                  secret(e.target.value.trim());
                  show([]);
                  message('');
                }}
              />
              <label className="field">
                {t('Modell', 'Model')}
                <select value={settings.model} onChange={(e) => edit({ model: e.target.value })}>
                  {settings.models.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                {price && (
                  <small>
                    {t('USD je 1 Mio. Token', 'USD per 1M tokens')} · {t('Eingabe', 'Input')} {price.input}
                    {' · '}{t('Ausgabe', 'Output')} {price.output}
                  </small>
                )}
              </label>
              <Field
                label="1 USD → EUR (optional)"
                type="number"
                step="any"
                min="0"
                value={settings.eurRate ?? ''}
                onChange={(e) => edit({ eurRate: e.target.value })}
              />
              <Field
                label={t('Aktuelles Owner-Passwort', 'Current owner password')}
                autoComplete="current-password"
                type="password"
                value={password}
                onChange={(e) => pass(e.target.value)}
              />
            </div>
            <label className="field">
              {t('Verbindung testen mit', 'Test connection with')}
              <select
                value={sample}
                onChange={(e) => {
                  choose(e.target.value);
                  show([]);
                  message('');
                }}
              >
                <option value="">{t('Ein Testfeld', 'One test field')}</option>
                {layouts.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} · {t('Beispieldaten', 'Sample data')}
                  </option>
                ))}
              </select>
            </label>
            {!!results.length && (
              <div className="table-scroll">
                <table>
                  <tbody>
                    {results.map((s) => (
                      <tr key={s.index}>
                        <th>{s.label}</th>
                        <td>{s.target_field}</td>
                        <td>{Math.floor(s.confidence * 100)}%</td>
                        <td>{s.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <label>
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => edit({ enabled: e.target.checked })}
              />{' '}
              {t('KI für Pay-Importe aktivieren', 'Enable AI for Pay imports')}
            </label>
            <div className="button-row">
              {['test', 'save', 'off', 'delete'].map((a, i) => (
                <Button
                  key={a}
                  secondary={i !== 1}
                  disabled={!password}
                  onClick={() => {
                    if (a !== 'delete' || confirm(t('Schlüssel löschen?', 'Delete key?'))) run(a);
                  }}
                >
                  {
                    t(
                      ['Verbindung testen', 'Speichern', 'Sofort ausschalten', 'Schlüssel löschen'],
                      ['Test connection', 'Save', 'Turn off now', 'Delete key'],
                    )[i]
                  }
                </Button>
              ))}
            </div>
          </fieldset>
        </section>
      )}
      <section className="panel">
        <h2>Audit · {t('Geschätzte Kosten', 'Estimated costs')}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load().catch(() => message('error'));
          }}
        >
          <div className="form-grid">
            {Object.entries(columns).map(([k, v]) => (
              <Field
                key={k}
                label={v}
                placeholder={k === 'created_at' ? 'YYYY-MM-DD HH:MM' : ''}
                value={filters[k] || ''}
                onChange={(e) => filter({ ...filters, [k]: e.target.value })}
              />
            ))}
          </div>
          <Button secondary>{t('Filtern', 'Filter')}</Button>
        </form>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[...Object.values(columns), 'Tokens in / out', 'USD', 'EUR'].map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {logs.map((r) => (
                <tr key={r.id}>
                  {Object.keys(columns).map((k) => (
                    <td key={k}>{k === 'created_at' ? r[k].replace('T', ' ').slice(0, 19) : r[k]}</td>
                  ))}
                  <td>
                    {r.input_tokens ?? '—'} / {r.output_tokens ?? '—'}
                  </td>
                  <td>{r.usd ?? '—'}</td>
                  <td>{r.eur ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="button-row">
          {[-50, 50].map((n) => (
            <Button
              secondary
              key={n}
              disabled={n < 0 ? !offset : logs.length < 50}
              onClick={() => load(offset + n).catch(() => message('error'))}
            >
              {n < 0 ? '←' : '→'}
            </Button>
          ))}
        </div>
      </section>
    </>
  );
}
