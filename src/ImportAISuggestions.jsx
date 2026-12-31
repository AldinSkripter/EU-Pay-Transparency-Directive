import React, { useState } from 'react';
import { api, Button, Tag, Notice } from './ui';

export default function ImportAISuggestions({ L, path, body, busy, label, apply }) {
  const [items, set] = useState([]),
    [pending, wait] = useState(false),
    [error, fail] = useState(false);
  const t = (de, en) => L(de, de, en);
  async function suggest() {
    wait(true);
    fail(false);
    try {
      set((await api(path, { ...body, language: t('de', 'en'), consent: true })).suggestions);
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="import-reconciliation">
      <h3>{t('KI-Zuordnung · optional', 'AI mapping · optional')}</h3>
      <p>
        {t(
          'Mit Klick stimmen Sie zu, dass freigegebene Begriffe aus Spalten oder Entgeltarten und Datentypen an OpenAI gehen. Keine Zellwerte oder Beträge. Alle Vorschläge vor der Übernahme prüfen.',
          'Click to consent to sending approved terms from headings or pay codes and data types to OpenAI. No payroll amounts or raw records. Review each suggestion.',
        )}
      </p>
      {!items.length && (
        <Button secondary busy={pending} disabled={busy} onClick={suggest}>
          {t('Vorschläge anfordern', 'Request suggestions')}
        </Button>
      )}
      {error && (
        <Notice tone="error">
          {t('KI nicht verfügbar. Bitte manuell zuordnen.', 'AI unavailable. Please map manually.')}
        </Notice>
      )}
      {!!items.length && (
        <div className="table-scroll">
          <table>
            <tbody>
              {items.map((s) => (
                <tr key={s.index}>
                  <th>{s.label}</th>
                  <td>
                    <Tag tone={s.confidence >= 0.9 ? 'mint' : 'amber'}>
                      {s.confidence >= 0.9 ? '✓' : '⚠'} {Math.floor(s.confidence * 100)}%
                    </Tag>
                  </td>
                  <td>{label(s.target_field) || t('Manuell prüfen', 'Manual review')}</td>
                  <td>{s.reason}</td>
                  <td>
                    {s.confidence >= 0.9 && apply && (
                      <Button secondary disabled={busy} onClick={() => apply(s)}>
                        {t('Übernehmen', 'Apply')}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
