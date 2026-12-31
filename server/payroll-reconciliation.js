import { add, fraction } from './pay.js';

const sourceFields = {
  payrollBase: 'base_annual',
  payrollVariable: 'bonuses_annual',
  payrollHours: 'paid_hours_annual',
};

function sourceTotal(value, precision) {
  if (typeof value !== 'string' || value.length > 32) return '';
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,16}(?:\.\d{1,15})?$/.test(normalized)) return '';
  if ((normalized.split('.')[1]?.length ?? 0) > precision) return '';
  return normalized;
}

export function reconciliationInput(profile) {
  const reference = typeof profile?.payrollReference === 'string' ? profile.payrollReference.trim() : '';
  return {
    payrollReference: reference.length <= 160 && !/[\x00-\x1f\x7f]/.test(reference) ? reference : '',
    payrollEmployees: sourceTotal(String(profile?.payrollEmployees ?? ''), 0),
    payrollBase: sourceTotal(profile?.payrollBase, 2),
    payrollVariable: sourceTotal(profile?.payrollVariable, 2),
    payrollHours: sourceTotal(profile?.payrollHours, 15),
  };
}

export function reconciliationFindings(profile, rows) {
  const input = reconciliationInput(profile);
  const findings = Object.entries(input)
    .filter(([, value]) => value === '')
    .map(([field]) => ({ field, detail: 'sourceTotalRequired' }));
  if (input.payrollEmployees && BigInt(input.payrollEmployees) !== BigInt(rows.length)) {
    findings.push({ field: 'payrollEmployees', detail: 'sourceTotalMismatch' });
  }
  for (const [field, column] of Object.entries(sourceFields)) {
    if (!input[field]) continue;
    const [sum, divisor] = rows.reduce((total, row) => add(total, fraction(row[column])), [0n, 1n]);
    const [declared, declaredDivisor] = fraction(input[field]);
    if (sum * declaredDivisor !== declared * divisor) findings.push({ field, detail: 'sourceTotalMismatch' });
  }
  return findings;
}
