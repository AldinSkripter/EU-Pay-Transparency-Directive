import React, { useEffect, useState } from 'react';
import { api, Button, Notice } from './ui';
import { payTarget, payFetch } from './pay-scope';
import './pay-office.css';

export function CompanyFields({ value, set, L, optionalVat=false }) {
  return (
    <div className="po-fields">
      {Object.entries({
        name: L('Firmenname', 'Podjetje'),
        street: L('Straße und Nr.', 'Ulica in številka'),
        postal: L('PLZ', 'Poštna številka'),
        city: L('Ort', 'Kraj'),
        vat: L('USt-IdNr. / UID', 'ID za DDV')+(optionalVat?' (optional)':''),
      }).map(([k, label]) => (
        <label key={k}>
          {label}
          <input
            required={k!=='vat'||!optionalVat}
            maxLength={150}
            value={value[k] || ''}
            onChange={(e) => set({ ...value, [k]: e.target.value })}
          />
        </label>
      ))}
    </div>
  );
}

export function ScopedWorkspace({ me, L, children }) {
  const [space, set] = useState(null),
    [year, choose] = useState(2026),
    [error, fail] = useState(false);
  useEffect(() => {
    if (payTarget)
      api('/pay-office/spaces')
        .then((d) => {
          const s = d.clients.find((c) => c.company.id === payTarget);
          if (s) set(s);
          else fail(true);
        })
        .catch(() => fail(true));
  }, []);
  if (!payTarget) return children(me, L);
  const home = <a href="/">← {L('Mein Arbeitsbereich', 'Moj delovni prostor')}</a>;
  if (!space)
    return (
      <main className="panel">
        {home}
        <p>{error ? L('Kein Zugriff', 'Ni dostopa') : '…'}</p>
      </main>
    );
  const local = L;
  if (space.role !== 'reader')
    return children({ ...me, company: space.company, user: { ...me.user, role: space.role } }, local);
  async function read() {
    fail(false);
    const r = await payFetch('/api/reports/pdf?prepared=true&audience=workers&year=' + year);
    if (!r.ok) return fail(true);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob());
    a.download = 'Pay-' + year + '.pdf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return (
    <main className="panel po">
      {home}
      <h2>{space.company.name}</h2>
      <p>
        {local(
          'Leserechte · Freigegebener Beschäftigtenbericht',
          'Samo branje · potrjeno poročilo za zaposlene',
        )}
      </p>
      <input type="number" value={year} onChange={(e) => choose(Number(e.target.value))} />
      <Button onClick={() => read().catch(() => fail(true))}>PDF ↓</Button>
      {error && (
        <Notice>{local('Kein freigegebener Bericht verfügbar.', 'Potrjeno poročilo ni na voljo.')}</Notice>
      )}
    </main>
  );
}

export function Agreement({ me, L, run, profile }) {
  const [client, set] = useState({ name:profile?.name||me.company.name,street:profile?.address||'',city:profile?.city||'',postal:profile?.postalCode||'',vat:profile?.vatId||'' }),
    [preview, show] = useState(null),
    [history, save] = useState([]);
  const path = '/pay-office/avv';
  useEffect(() => {
    run(async () => {
      const {history}=await api(path);
      save(history);
      const client=history.find(v=>v.client)?.client;
      if(client&&!profile)set(c=>({...c,...client}));
    });
  }, []);
  return (
    <section className="panel po">
      <h2>{L('Auftragsverarbeitung · AVV', 'Pogodba o obdelavi podatkov')}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => show(await api(path, { client })));
        }}
      >
        <CompanyFields
          L={L}
          value={client}
          set={(v) => {
            set(v);
            show(null);
          }}
        />
        <Button type="submit">{L('Vertrag prüfen', 'Preglej pogodbo')}</Button>
      </form>
      {preview && (
        <>
          <pre>{preview.text}</pre>
          <Button
            onClick={() =>
              run(async () => {
                save((await api(path, { client, hash: preview.hash, accept: true })).versions);
                show(null);
              })
            }
          >
            {preview.demo ? 'DEMO · ' : ''}
            {L('Als Vertretungsberechtigte/r akzeptieren', 'Sprejmem kot pooblaščena oseba')}
          </Button>
        </>
      )}
      {history.map((v) => (
        <details key={v.hash}>
          <summary>
            {v.at} · {v.email}
          </summary>
          <pre>{v.text}</pre><a href={'/api/pay-office/avv/'+v.hash+'/pdf'}>AVV · PDF</a>
          <a
            download="Equitensa-AVV.txt"
            href={
              'data:text/plain;charset=utf-8,' +
              encodeURIComponent([v.text, v.hash, v.at, v.email, v.user, v.ip].join('\n'))
            }
          >
            {L('Vertrag & Nachweis speichern', 'Shrani pogodbo in dokazilo')}
          </a>
        </details>
      ))}
    </section>
  );
}

function Clients({ L, run }) {
  const [state, set] = useState(null),
    [partner, toggle] = useState(false);
  useEffect(() => {
    api('/pay-office/spaces')
      .then(set)
      .catch((e) => run(() => Promise.reject(e)));
  }, []);
  if (!state) return null;
  return (
    <section className="panel po">
      <div className="po-row">
        {[false, true].map((p) => (
          <Button key={String(p)} secondary={partner !== p} onClick={() => toggle(p)}>
            {p ? L('Partnerportal', 'Partnerski portal') : L('Meine Firmen', 'Moja podjetja')}
          </Button>
        ))}
      </div>
      <p>
        {partner
          ? L(
              'Provision & Rabatt in EUR · interne Erfassung je Monat, keine Auszahlung. Erneutes Speichern ersetzt den Monat.',
              'Provizija in popust v EUR · mesečna evidenca brez izplačil. Ponovno shranjevanje nadomesti mesec.',
            )
          : L(
              'Hier erscheinen Firmen, die Ihnen Zugriff erteilt haben.',
              'Tu so podjetja, ki so vam odobrila dostop.',
            )}
      </p>
      {state.clients
        .filter((c) => (c.role === 'partner') === partner)
        .map(({ company: c, role }) => (
          <article key={c.id}>
            <a href={'/?payCompany=' + c.id}>
              {c.name} · {c.country} ↗
            </a>{' '}
            · {role}
            {partner && (
              <>
                <form
                  className="po-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.target);
                    run(async () =>
                      set({
                        ...state,
                        ...(await api('/pay-office/partner', {
                          client: c.id,
                          month: f.get('month'),
                          commission: Math.round(Number(f.get('commission')) * 100),
                          discount: Math.round(Number(f.get('discount')) * 100),
                        })),
                      }),
                    );
                  }}
                >
                  <input aria-label={L('Monat', 'Mesec')} type="month" name="month" required />
                  {['commission', 'discount'].map((k, i) => (
                    <label key={k}>
                      {i ? L('Rabatt', 'Popust') : L('Provision', 'Provizija')} €
                      <input name={k} type="number" step=".01" min="0" required />
                    </label>
                  ))}
                  <Button type="submit">{L('Speichern', 'Shrani')}</Button>
                </form>
                {state.entries
                  .filter((e) => e.client === c.id)
                  .map((e) => (
                    <p key={e.month}>
                      {e.month} · {L('Provision', 'Provizija')} €{(e.commission / 100).toFixed(2)} ·{' '}
                      {L('Rabatt', 'Popust')} €{(e.discount / 100).toFixed(2)}
                    </p>
                  ))}
              </>
            )}
          </article>
        ))}
    </section>
  );
}

export default function PayOffice({ L, me }) {
  const [team, set] = useState(null),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const path = '/pay-office/team';
  async function run(fn) {
    wait(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      fail(
        {
          SCALE_MANAGER_REQUIRED: L(
            'Für die Firmenverwaltung benötigt das Zielkonto Scale oder Enterprise.',
            'Za upravljanje podjetij potrebuje ciljni račun paket Scale.',
          ),
          AVV_NOT_CONFIGURED: L(
            'Kein Vertrag für dieses Land hinterlegt.',
            'Pogodba za to državo še ni na voljo.',
          ),
          INVALID_VAT: L('UID mit Ländercode prüfen.', 'Preverite ID za DDV s kodo države.'),
          VERIFIED_ACCOUNT_REQUIRED: L(
            'Bestätigtes Equitensa-Konto erforderlich.',
            'Potreben je potrjen račun Equitensa.',
          ),
          SEAT_LIMIT: L('Alle Plätze belegt.', 'Vsa mesta so zasedena.'),
        }[e.message] ||
          L(
            'Änderung nicht möglich. Bitte Eingaben und Zugriff prüfen.',
            'Sprememba ni mogoča. Preverite vnos in dostop.',
          ),
      );
    } finally {
      wait(false);
    }
  }
  const refresh = async () => set(await api(path));
  useEffect(() => {
    run(refresh);
  }, []);
  const roles = {
    hr: 'HR Manager',
    reader: L('Betriebsrat · nur Lesen', 'Svet delavcev · branje'),
    partner: L('Berater · HR-Zugriff', 'Svetovalec · dostop HR'),
    ...(!payTarget ? { admin: L('Team-Admin', 'Skrbnik ekipe') } : {}),
    entity: L('Firmenverwaltung · Scale / Enterprise', 'Upravljanje podjetij · Scale'),
  };
  return (
    <div className="po">
      {error && <Notice tone="error">{error}</Notice>}
      {team && (
        <section className="panel po">
          <h2>
            {L('Team & Freigaben', 'Ekipa in dostop')} · {team.members.length + 1} / {team.limit ?? '∞'}
          </h2>
          <p>
            {L(
              'Der Kontoinhaber verwaltet Abrechnung und AVV. Freigaben gelten sofort für bestätigte Konten. Dieselbe E-Mail erneut speichern, um die Rolle zu ändern.',
              'Lastnik upravlja plačila in pogodbo. Dostop za potrjene račune velja takoj. Vlogo spremenite s ponovnim vnosom iste e-pošte.',
            )}
          </p>
          {team.limit === 1 ? (
            <p>{L('Teamzugang ab Starter.', '', 'Team access from Starter')}</p>
          ) : (
            <form
              className="po-row"
              onSubmit={(e) => {
                e.preventDefault();
                const data = Object.fromEntries(new FormData(e.target));
                run(async () => {
                  await api(path, data);
                  await refresh();
                });
              }}
            >
              <input type="email" placeholder="E-Mail" aria-label="E-Mail" name="email" required />
              <select name="role" aria-label={L('Rolle', 'Vloga')}>
                {Object.entries(roles).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
              <Button type="submit" busy={busy}>
                {L('Zugriff erteilen', 'Odobri dostop')}
              </Button>
            </form>
          )}
          {team.members.map((m) => (
            <div className="po-row" key={m.id}>
              <strong>{m.email}</strong>
              {roles[m.role] || m.role} {!m.enabled && ' · ' + L('inaktiv', 'neaktivno')}
              {!(payTarget && m.role === 'admin') && (
                <Button
                  secondary
                  onClick={() =>
                    run(async () => {
                      await api(path, { remove: m.id });
                      await refresh();
                    })
                  }
                >
                  {L('Entfernen', 'Odstrani')}
                </Button>
              )}
            </div>
          ))}
        </section>
      )}
      {!payTarget && (
        <>
          <Clients L={L} run={run} />
          <Agreement L={L} me={me} run={run} />
        </>
      )}
    </div>
  );
}
