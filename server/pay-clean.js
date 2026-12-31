// Do not skip possible records. Only sparse report titles may precede a known header.
export function detectHeader(rows) {
  for (let i = 0; i < Math.min(50, rows.length); i++) {
    const cells = rows[i]
      .map((v) =>
        String(v ?? '')
          .trim()
          .replace(/^"|"$/g, ''),
      )
      .filter(Boolean);
    if (cells.length < 2) continue;
    const keys = cells.map((v) => v.toLowerCase().replace(/[\W_]/gu, ''));
    if (
      keys.some((v) =>
        /^(internalid|personalnummer|personalnr|persnr|employeeid|workerid|personidexternal|dnNr|ifrazaposlenega|ifradelavca|pnr)$/i.test(
          v,
        ),
      ) &&
      keys.some((v) =>
        /^(gender|sex|geschlecht|spol|paycode|lohnart|betrag|amount|period|transactionid|baseannual|jobtitle)$/.test(
          v,
        ),
      )
    )
      return i + 1;
    break;
  }
  return 1;
}
export function textHeader(text) {
  return detectHeader(
    text
      .slice(0, 65536)
      .split(/\r\n|\n|\r/, 50)
      .map((line) => line.split(/[;,\t|]/)),
  );
}
// Require both marks and explicit cents. A lone separator is never a grouping hint.
export function groupedAmount(value, separator) {
  if (typeof value !== 'string') return value;
  if (/^-?\d{1,3}(?:\.\d{3})+,\d{2}$/.test(value)) return value.replaceAll('.', '').replace(',', separator);
  if (/^-?\d{1,3}(?:,\d{3})+\.\d{2}$/.test(value)) return value.replaceAll(',', '').replace('.', separator);
  return value;
}

// Only remove a final summary when every populated amount reconciles to the cent.
// In particular, "Total" by itself is not evidence that a row is disposable.
export function footerCheck(ids, amounts, separator = '.') {
  const fields = amounts.filter(Boolean);
  const sum = new Map(fields.map((k) => [k, 0n]));
  let seen = 0;
  function cents(value) {
    const s = groupedAmount(String(value ?? '').trim(), separator).replace(separator, '.');
    if (
      !/^-?\d{1,15}(\.\d{1,2})?$/.test(s) ||
      (separator === ',' && String(value).includes('.') && !String(value).includes(','))
    )
      return null;
    const [whole, fraction = ''] = s.split('.');
    return BigInt(whole + fraction.padEnd(2, '0'));
  }
  return (row, last) => {
    if (last && seen && fields.length) {
      const populated = Object.keys(row).filter((k) => String(row[k] ?? '').trim());
      const labels = populated.filter((k) => !sum.has(k));
      if (
        labels.length === 1 &&
        ids.includes(labels[0]) &&
        /^(summe|gesamt|gesamtsumme|ukupno|skupaj|total)$/i.test(String(row[labels[0]]).trim()) &&
        populated.includes(fields[0]) &&
        populated.every((k) => !sum.has(k) || (sum.get(k) !== null && cents(row[k]) === sum.get(k)))
      )
        return true;
    }
    seen++;
    for (const k of fields) {
      const v = cents(row[k]),
        prev = sum.get(k);
      sum.set(k, v === null || prev === null ? null : prev + v);
    }
    return false;
  };
}
