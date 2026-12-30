import React, { useEffect, useState } from 'react';
import { scenario } from '../shared/pay-scenario';
import { api, Button, Notice } from './ui';

export default function PayScenario({ year, L, enabled }) {
  const [rows, set] = useState([]),
    [category, select] = useState(''),
    [raises, change] = useState({}),
    [error, fail] = useState(false),
    [budget, limit] = useState('');
  useEffect(() => {
    let live = true;
    if (enabled)
      api('/pay-office/simulation?year=' + year)
        .then((d) => {
          if (live) {
            set(d.rows);
            select(d.rows[0]?.category || '');
          }
        })
        .catch(() => fail(true));
    return () => {
      live = false;
    };
  }, [enabled, year]);
  if (!enabled)
    return <Notice>{L('Verfügbar ab Growth.','','Available from Growth.')}</Notice>;
  if (!rows.length)
    return (
      <Notice>
        {error
          ? L('Kein Zugriff', 'Ni dostopa')
          : L('Keine Jahresdaten geladen.', 'Ni naloženih letnih podatkov.')}
      </Notice>
    );
  const groups = rows.reduce((map, r) => {
      if (!map.has(r.category)) map.set(r.category, []);
      map.get(r.category).push(r);
      return map;
    }, new Map()),
    group = groups.get(category) || [];
  const before = scenario(group),
    after = scenario(group, raises),
    cost = Object.values(raises).reduce((a, b) => a + b, 0);
  const money = (c) =>
    new Intl.NumberFormat(L('de-DE', 'sl-SI'), { style: 'currency', currency: 'EUR' }).format(c / 100);
  const pct = (v) =>
    v === null
      ? '—'
      : Math.abs(v) < 5 - 1e-9 && Math.abs(v) >= 4.99995
        ? v < 0
          ? '−5 % < Δ < 0'
          : '0 < Δ < 5 %'
        : v.toFixed(4) + ' %';
  return (
    <section className="panel po">
      <p>
        {L(
          'Simulation · Brutto pro Jahr ohne Arbeitgebernebenkosten. Keine Änderung am Bericht.',
          'Simulacija · letni bruto brez dodatnih stroškov delodajalca. Poročilo ostane nespremenjeno.',
        )}
      </p>
      <div className="po-row">
        <select
          aria-label={L('Kategorie', 'Kategorija')}
          value={category}
          onChange={(e) => select(e.target.value)}
        >
          {Array.from(groups, ([k, g]) => (
            <option key={k} value={k}>
              {scenario(g, raises).alert ? '⚠ ' : ''}
              {k}
            </option>
          ))}
        </select>
        <Button secondary onClick={() => change({})}>
          {L('Alle zurücksetzen', 'Ponastavi vse')}
        </Button>
      </div>
      <div className="po-stats">
        {[
          ['annual', L('Jahr', 'Leto')],
          ['hourly', L('Stunde', 'Ura')],
        ].map(([k, label]) => (
          <article key={k}>
            {label} · {pct(before[k])} → <strong>{pct(after[k])}</strong>
          </article>
        ))}
        <article>
          {L('Gesamtkosten', 'Skupni strošek')} <strong>{money(cost)}</strong>
        </article>
      </div>
      <div className="po-row">
        <strong role="status" style={{ color: after.alert ? '#a13248' : 'inherit' }}>
          {after.alert === null ? L('Nicht vergleichbar', 'Ni primerljivo') : after.alert ? '≥ 5 %' : '< 5 %'}
        </strong>
        <label>
          {L('Budget für alle Kategorien', 'Proračun vseh kategorij')} €{' '}
          <input type="number" min="0" step=".01" value={budget} onChange={(e) => limit(e.target.value)} />
        </label>
        {budget !== '' && (
          <span>
            {L('Restbudget', 'Preostanek')} {money(Math.round(Number(budget) * 100) - cost)}
          </span>
        )}
      </div>
      <div style={{ overflow: 'auto', maxHeight: 480 }}>
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>{L('Position', 'Delovno mesto')}</th>
              <th>{L('Jahresbrutto', 'Letni bruto')}</th>
              <th>{L('Erhöhung', 'Povišanje')} €</th>
            </tr>
          </thead>
          <tbody>
            {group.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.id.slice(0, 10)} · {r.gender}
                </td>
                <td>{r.title}</td>
                <td>{money(Math.round(r.total * 100))}</td>
                <td>
                  <input
                    aria-label={r.id}
                    type="number"
                    min="0"
                    max="100000000"
                    step=".01"
                    placeholder="0"
                    value={raises[r.id] == null ? '' : raises[r.id] / 100}
                    onChange={(e) => {
                      if (e.target.validity.valid)
                        change({
                          ...raises,
                          [r.id]: e.target.value === '' ? null : Math.round(e.target.valueAsNumber * 100),
                        });
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
