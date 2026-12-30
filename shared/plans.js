// Single source of truth for packages and the EU reporting thresholds. Imported by the server
// (billing, reporting plan) and by the browser (pricing page, size checker), so they cannot drift.

// Final B2B prices in EUR. Monthly amounts are display equivalents only. Charge the annual price in advance.
// Stripe prices must carry exactly these amounts; the owner panel refuses mismatching prices.
export const plans = [
  { id: 'starter', name: 'Starter', monthly: 66, annual: 790, limit: 99 },
  { id: 'prepare', name: 'Prepare', monthly: 291, annual: 3490, limit: 149 },
  { id: 'growth', name: 'Growth', monthly: 541, annual: 6490, limit: 249 },
  { id: 'scale', name: 'Scale', monthly: 824, annual: 9890, limit: 999 },
  { id: 'enterprise', name: 'Enterprise', monthly: 1324, annual: 15890, limit: null },
];
export const paySeats = {starter:2, prepare:5, growth:10, scale:Infinity, enterprise:Infinity};
export const contractVersion = 'pay-2026-12-30-annual-v3';
export const minimumTermMonths = 12;
export const annualSavingsPercent = () => 0; // No monthly alternative to compare against.

// The smallest package whose employee limit covers the headcount. A null limit means no commercial ceiling.
export const recommendPlan = headcount => Number.isSafeInteger(headcount) && headcount > 0 ? plans.find(plan => plan.limit===null || headcount <= plan.limit) || null : null;
export const planRange = plan => { const index = plans.findIndex(p=>p.id===plan.id); return { from: index ? plans[index - 1].limit + 1 : 1, to: plan.limit }; };

// Directive (EU) 2023/970, Art. 9: 250+ annually, 150-249 every three years (both first due 7 June 2027
// for 2026), 100-149 every three years (first due 7 June 2031 for 2030). Below 100 there is no Art. 9
// duty. Member States may go further; Arts. 5 and 7 apply to employers of any size.
export function obligation(headcount) {
  if (!Number.isInteger(headcount) || headcount < 1) return null;
  if (headcount >= 250) return { band: '250+', reporting: true, frequencyYears: 1, firstDue: '2027-06-07', referenceYear: 2026 };
  if (headcount >= 150) return { band: '150-249', reporting: true, frequencyYears: 3, firstDue: '2027-06-07', referenceYear: 2026 };
  if (headcount >= 100) return { band: '100-149', reporting: true, frequencyYears: 3, firstDue: '2031-06-07', referenceYear: 2030 };
  return { band: '<100', reporting: false, frequencyYears: null, firstDue: null, referenceYear: null };
}
export function upcomingDeadlines(headcount, count = 3) {
  const duty = obligation(headcount);
  if (!duty?.reporting) return [];
  const firstYear = Number(duty.firstDue.slice(0, 4));
  return Array.from({ length: count }, (_, i) => ({ due: `${firstYear + i * duty.frequencyYears}-06-07`, referenceYear: duty.referenceYear + i * duty.frequencyYears }));
}

// Whether this calendar year's payroll belongs to an EU-minimum mandatory report.
// This does not decide stricter national rules or changes of headcount across years.
export function isEuReportingYear(headcount, year) {
  const duty = obligation(headcount);
  return !!duty?.reporting && Number.isInteger(year) && year >= duty.referenceYear && (year - duty.referenceYear) % duty.frequencyYears === 0;
}
