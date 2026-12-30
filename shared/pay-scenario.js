// Changes are annual gross raises in integer cents. Never round a gap before comparison.
export function scenario(rows, raises = {}) {
  const sums = { M: { n: 0, annual: 0, hourly: 0 }, F: { n: 0, annual: 0, hourly: 0 } };
  let cost = 0;
  for (const r of rows) {
    const cents = raises[r.id] ?? 0;
    if (!Number.isSafeInteger(cents) || cents < 0 || cents > 1e10) throw Error('INVALID_RAISE');
    cost += cents;
    if (r.gender === 'O') continue;
    const group = sums[r.gender],
      annual = r.total + cents / 100;
    group.n++;
    group.annual += annual;
    group.hourly += annual / r.hours;
  }
  const { M, F } = sums;
  const gap = (k) => (M.n && F.n && M[k] ? 100 * (1 - F[k] / F.n / (M[k] / M.n)) : null);
  const annual = gap('annual'),
    hourly = gap('hourly');
  return {
    cost,
    annual,
    hourly,
    alert: annual === null || hourly === null ? null : [annual, hourly].some((x) => Math.abs(x) + 1e-9 >= 5),
  };
}
