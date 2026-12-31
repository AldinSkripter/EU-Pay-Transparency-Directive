import React from 'react';
import { Field } from './ui';

export default function PayrollSourceTotals({ L, profile, edit }) {
  const fields = [
    ['payrollReference', L('Referenz der Lohnabrechnung', 'Sklic obračuna', 'Payroll summary reference')],
    ['payrollEmployees', L('Personen in der Abrechnung', 'Osebe v obračunu', 'People covered')],
    ['payrollBase', L('Grundvergütung in EUR', 'Osnovna plača v EUR', 'Base pay in EUR')],
    ['payrollVariable', L('Ergänzende und variable Vergütung in EUR', 'Dodatki v EUR', 'Additional and variable pay in EUR')],
    ['payrollHours', L('Bezahlte Stunden', 'Plačane ure', 'Paid hours')],
  ];
  return <section className="import-reconciliation">
    <h3>{L('Abgleich mit der Lohnabrechnung', 'Uskladitev z obračunom plač', 'Reconcile with payroll')}</h3>
    <p>{L(
      'Übernehmen Sie die Summen aus der Abrechnung für dieses Berichtsjahr und denselben Personenkreis. Verwenden Sie keine Tausendertrennzeichen. Geben Sie 0 ein, wenn die Abrechnung keine zusätzlichen Vergütungen enthält.',
      'Vnesite vsote iz obračuna za isto leto in iste osebe. Ne uporabljajte ločil tisočic. Če ni dodatkov, vnesite 0.',
      'Enter the totals from the payroll summary for the same reporting year and people. Omit thousands separators. Enter 0 if the summary shows no additional pay.',
    )}</p>
    <div className="form-grid">
      {fields.map(([id, label]) => <Field key={id} label={label} value={profile?.[id] ?? ''}
        inputMode={id === 'payrollReference' ? 'text' : id === 'payrollEmployees' ? 'numeric' : 'decimal'}
        maxLength={id === 'payrollReference' ? 160 : 32} onChange={event => edit('profile', id, event.target.value)}/>)}
    </div>
  </section>;
}
