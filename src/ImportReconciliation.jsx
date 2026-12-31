import React from 'react';

export default function ImportReconciliation({ totals, L }) {
  if (!totals) return null;
  const locale = L('de-DE', 'sl-SI', 'en-IE');
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const euro = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });
  const entries = [
    [L('Beschäftigte','Zaposleni','Employees'), number.format(totals.employees)],
    [L('Grundvergütung','Osnovno plačilo','Base pay'), euro.format(totals.basePayCents / 100)],
    [L('Variable Vergütung','Variabilno plačilo','Variable pay'),
      totals.variablePayMapped ? euro.format(totals.variablePayCents / 100) : L('Keine Spalte zugeordnet','Stolpec ni povezan','No column mapped')],
    [L('Bezahlte Stunden','Plačane ure','Paid hours'), number.format(totals.paidHours)],
    [L('Brutto je bezahlter Stunde (gesamt)','Bruto na uro','Gross per paid hour (overall)'), totals.paidHours>0&&totals.variablePayMapped?euro.format((totals.basePayCents+totals.variablePayCents)/100/totals.paidHours):'—'],
  ];
  return <section className="import-reconciliation">
    <h3>{L('Summen vor dem Import','Vsote pred uvozom','Totals before import')}</h3>
    <p>{L('Gleichen Sie diese Werte mit Ihrer Lohnabrechnung ab.','Primerjajte podatke z obračunom plač.','Compare these totals with your payroll export.')}</p>
    <div className="table-scroll"><table><tbody>{entries.map(([label, total]) =>
      <tr key={label}><th scope="row">{label}</th><td>{total}</td></tr>
    )}</tbody></table></div>
  </section>;
}
