import { analyze, SMALL_GROUP_MINIMUM, REVIEW_THRESHOLD_PERCENT } from './pay.js';
import { article9, article9Rows } from './article9.js';
import { readiness } from './workflow.js';
import { regulatory } from './regulatory.js';
import { reportLanguage, reportLocale, texts, countryNames } from './report-i18n.js';
import { evaluationSections } from './employer-input.js';
import { controlSections } from './employer-controls.js';

// Art. 12(3): small groups are only protected for workers and the public. The monitoring body (Art. 29) and the
// employer's own view receive the information without restriction.
export const suppressFor = audience => ['workers', 'public'].includes(audience);
export const audienceOf = snapshot => snapshot.audience || 'internal';
// Mask counts as well as amounts. Suppress overlapping totals in both recipient
// packages so a public export cannot undo protections in the workers' package.
export function analysisFor(snapshot){
  const protect=suppressFor(audienceOf(snapshot));
  const result=analyze(snapshot.rows,{suppress:protect});
  if(!protect)return result;
  for(const g of result.groups)if(g.other_count>0&&g.other_count<SMALL_GROUP_MINIMUM)g.suppressed=true;
  const hideTotals=result.groups.some(g=>g.suppressed);
  const mask=g=>{
    for(const k of Object.keys(g)){
      if(k.endsWith('count')||k.includes('gap')||k.endsWith('receivers')||k==='comparable')g[k]=null;
    }
    g.suppressed=true;
  };
  if(hideTotals)mask(result);
  for(const g of result.groups)if(g.suppressed)mask(g);
  for(const bands of [result.quartiles,result.annual_quartiles]){
    if(hideTotals||bands.some(q=>q.suppressed))for(const q of bands){
      Object.assign(q,{count:null,suppressed:true,male_percent:null,female_percent:null});
    }
  }
  return result;
}
export function reportedWorkforce(a){
  return {total:a.count,men:a.male_count,women:a.female_count,other:a.other_count};
}
const hasGroups = audience => ['internal', 'workers', 'authority'].includes(audience);
const knowsNames = audience => ['internal', 'authority'].includes(audience);

export const percentFormatter = language => value => value === null || value === undefined || Number.isNaN(value) ? '—'
  : `${Number(value).toLocaleString(reportLocale(language), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const criteriaLabels = {
  de: { skills: 'Fähigkeiten', effort: 'Belastung', responsibility: 'Verantwortung', conditions: 'Arbeitsbedingungen' },
  sl: { skills: 'Spretnosti', effort: 'Napor', responsibility: 'Odgovornost', conditions: 'Delovne razmere' },
};
const metricLabels = {
  de: { hourly: 'Pro Stunde', annual: 'Jährlich', male_percent: 'Männer', female_percent: 'Frauen' },
  sl: { hourly: 'Na uro', annual: 'Letno', male_percent: 'Moški', female_percent: 'Ženske' },
};

export function workforce(rows) {
  const count = gender => rows.filter(r => r.gender === gender).length;
  return { total: rows.length, men: count('M'), women: count('F'), other: count('O') };
}

// Art. 9(6): accuracy confirmed by management after consulting workers' representatives.
export function confirmationOf(snapshot) {
  const w = snapshot.workflow?.snapshotId === snapshot.id ? snapshot.workflow : {}, a = w.approval || {}, audience = audienceOf(snapshot);
  return {
    confirmed: !!a.confirmed, consulted: !!a.consulted, reportingDate: w.reportingDate || null,
    ...(knowsNames(audience) ? { manager: a.manager || null } : {}),
    ...(audience === 'internal' ? { representatives: a.representatives || null } : {}),
  };
}

// Art. 10(1)(a): categories whose average pay level differs by 5 % or more.
export function article10Of(analysis, workflow = {}) {
  return {
    thresholdPercent: REVIEW_THRESHOLD_PERCENT,
    categories: analysis.groups.map(g => {
      const review = workflow.reviews?.[g.category] || {};
      return { category: g.category, comparable: g.comparable, gapHourly: g.review_gap_hourly, gapAnnual: g.review_gap_annual, atOrAboveThreshold: g.review_required, justified: !!review.justified, remedied: !!review.remedied };
    }),
  };
}

// Previous years, newest first (Art. 9(9): the previous four years on request; Art. 29(3)(c): four years published).
export function historyOf(company, snapshot) {
  const audience = audienceOf(snapshot);
  if (audience === 'public') return [];
  return (snapshot.history || []).filter(h => h.rows?.length).map(h=>{
    const analysis=analysisFor({rows:h.rows,audience});
    return {year:h.year,workforce:reportedWorkforce(analysis),indicators:article9(analysis,{country:company.country,audience})};
  });
}

export const statusOf = snapshot => snapshot.prepared ? 'PREPARED_INTERNAL_UNVERIFIED' : 'DRAFT_UNVERIFIED';
const statusText = (t, snapshot) => snapshot.prepared ? t.statusPrepared : t.statusDraft;

// ---- Document model for text and PDF -------------------------------------------------------------------------
// section: { title, paragraphs?, items?: [[label, value]], table?: { head, rows, widths? } }
export function buildDocument(company, snapshot) {
  const language = reportLanguage(company.country), t = texts[language], audience = audienceOf(snapshot);
  const analysis = analysisFor(snapshot), pct = percentFormatter(language), items = article9(analysis, { country: company.country, audience });
  const by = Object.fromEntries(items.map(i => [i.letter, i]));
  const people = reportedWorkforce(analysis), confirmation = confirmationOf(snapshot), yesNo = value => value ? t.yes : t.no;
  const sections = [];

  sections.push({ id: 'meta', title: null, items: [
    [t.company, company.name], [t.country, countryNames[language][company.country]], [t.year, String(snapshot.reporting_year)],
    [t.period, t.periodValue(snapshot.reporting_year)], [t.recipient, t.recipients[audience]], [t.rules, regulatory.version], [t.snapshot, snapshot.id],
  ] });
  sections.push({ id: 'workforce', title: t.workforce, items: [[t.workers, String(people.total ?? '—')], [t.men, String(people.men ?? '—')], [t.women, String(people.women ?? '—')], [t.other, String(people.other ?? '—')]] });

  const pair = item => [pct(item.values.hourly), pct(item.values.annual)];
  sections.push({ id: 'indicators', title: t.indicators, table: {
    head: ['', `${t.hourly}`, `${t.annual}`],
    rows: ['a', 'b', 'c', 'd'].map(letter => [`(${letter}) ${by[letter].title}`, ...pair(by[letter])]),
    widths: [0.6, 0.2, 0.2],
  } });
  sections.push({ id: 'recipients', title: null, table: {
    head: ['', t.menShort, t.womenShort],
    rows: [[`(e) ${by.e.title}`, pct(by.e.values.male_percent), pct(by.e.values.female_percent)]],
    widths: [0.6, 0.2, 0.2],
  } });
  sections.push({ id: 'quartiles', title: `(f) ${by.f.title} · ${t.hourly}`, table: {
    head: [t.quartile, t.menShort, t.womenShort, t.count],
    rows: by.f.values.map(q => [`Q${q.quartile}`, q.suppressed ? `— (${t.protectedValue})` : pct(q.male_percent), q.suppressed ? `— (${t.protectedValue})` : pct(q.female_percent), String(q.count ?? '—')]),
    widths: [0.25, 0.25, 0.25, 0.25],
  } });
  sections.push({ id: 'quartiles-annual', title: `(f) ${by.f.title} · ${t.annual}`, table: {
    head: [t.quartile, t.menShort, t.womenShort, t.count],
    rows: by.f.values.map(q => [`Q${q.quartile}`, q.annual_suppressed ? `— (${t.protectedValue})` : pct(q.annual_male_percent), q.annual_suppressed ? `— (${t.protectedValue})` : pct(q.annual_female_percent), String(q.annual_count ?? '—')]),
    widths: [0.25, 0.25, 0.25, 0.25],
  } });
  if (by.g) {
    const internal = audience === 'internal';
    const unavailable=by.g.values.filter(g=>g.comparable===false);
    if(unavailable.length)sections.push({id:'comparison',title:null,paragraphs:unavailable.map(g=>g.category+' · '+t.notComparable)});
    sections.push({ id: 'categories', title: `(g) ${by.g.title}`, table: {
      head: [t.category, `${t.menShort} / ${t.womenShort}`, `${t.total} (${t.hourly})`, `${t.base} (${t.hourly})`, `${t.variable} (${t.hourly})`, ...(internal ? ['≥ 5 %'] : [])],
      rows: by.g.values.map(g => {
        const mark = g.suppressed ? ` (${t.protectedValue})` : '';
        return [g.category, g.suppressed ? '—' : `${g.male_count} / ${g.female_count}`, g.suppressed ? `—${mark}` : pct(g.mean_gap_hourly), g.suppressed ? '—' : pct(g.base_gap_hourly), g.suppressed ? '—' : pct(g.variable_gap_hourly), ...(internal ? [g.review_required ? t.yes : g.comparable ? t.no : '—'] : [])];
      }),
      widths: internal ? [0.28, 0.14, 0.18, 0.16, 0.16, 0.08] : [0.32, 0.14, 0.18, 0.18, 0.18],
    } });
    sections.push({ id: 'categories-annual', title: `(g) ${by.g.title} · ${t.annual}`, table: {
      head: [t.category, `${t.menShort} / ${t.womenShort}`, `${t.base} (${t.annual})`, `${t.variable} (${t.annual})`],
      rows: by.g.values.map(g => [g.category, g.suppressed ? '—' : `${g.male_count} / ${g.female_count}`, g.suppressed ? `— (${t.protectedValue})` : pct(g.base_gap_annual), g.suppressed ? `— (${t.protectedValue})` : pct(g.variable_gap_annual)]),
      widths: [0.34, 0.18, 0.24, 0.24],
    } });
  }

  sections.push({ id: 'confirmation', title: t.confirmation, paragraphs: [t.confirmationText], items: [
    [t.confirmedBy, confirmation.confirmed ? t.yes : t.notConfirmed],
    ...(confirmation.manager !== undefined ? [[t.owner, confirmation.manager || '—']] : []),
    [t.consultation, yesNo(confirmation.consulted)],
    ...(confirmation.representatives !== undefined ? [[t.consultation + ' · ' + t.reasons, confirmation.representatives || '—']] : []),
    [t.reportingDate, confirmation.reportingDate || '—'],
  ] });

  if (audience === 'internal') {
    const ten = article10Of(analysis, snapshot.workflow?.snapshotId === snapshot.id ? snapshot.workflow : {}), flagged = ten.categories.filter(c => c.atOrAboveThreshold);
    const view = readiness(snapshot.workflow, analysis, snapshot);
    sections.push({ id: 'article10', title: t.assessment, paragraphs: [t.assessmentIntro, flagged.length ? '' : t.assessmentNone].filter(Boolean), ...(flagged.length ? { table: {
      head: [t.category, t.gapHourly, t.gapAnnual, t.justified, t.remedied, t.deadline, t.required],
      rows: flagged.map(c => { const a = view.assessments.find(x => x.category === c.category) || {}; return [c.category, pct(c.gapHourly), pct(c.gapAnnual), yesNo(c.justified), yesNo(c.remedied), a.deadline || '—', yesNo(a.jointAssessmentRequired)]; }),
      widths: [0.2, 0.13, 0.13, 0.12, 0.12, 0.16, 0.14],
    } } : {}) });
  }

  const history = historyOf(company, snapshot);
  if (audience !== 'public') {
    sections.push({ id: 'history', title: t.history, paragraphs: history.length ? [] : [t.historyNone] });
    for (const h of history) {
      // Use exactly the same recipient filtering and complete tables as the current year.
      const previous = buildDocument(company, { id: `${snapshot.id}:${h.year}`, reporting_year: h.year, rows: snapshot.history.find(entry => entry.year === h.year).rows, audience });
      for (const section of previous.sections.filter(s => ['indicators', 'recipients', 'quartiles', 'quartiles-annual', 'categories', 'categories-annual'].includes(s.id))) {
        sections.push({ ...section, id: `history-${h.year}-${section.id}`, title: `${h.year} · ${section.title || '(e)'}` });
      }
    }
  }

  const w = snapshot.workflow?.snapshotId === snapshot.id ? snapshot.workflow : null;
  if (audience === 'internal' && w) {
    sections.push(...evaluationSections(w.jobEvaluation, language));
    sections.push({ id: 'review', title: t.review, items: [
      [t.legalEntity, w.profile?.legalName || '—'], [t.confirmedHeadcount, String(w.profile?.headcount ?? '—')], [t.payrollComplete, yesNo(w.profile?.payrollComplete)],
      [t.criteriaAgreement, ({ agreed: t.criteriaAgreed, no_representatives: t.criteriaNoRepresentatives, pending: t.criteriaPending })[w.criteriaAgreement?.status] || '—'],
      ...analysis.groups.flatMap(g => [
        ...Object.entries(w.classification?.[g.category] || {}).map(([key, value]) => [`${g.category} · ${criteriaLabels[language][key] || key}`, value || '—']),
        ...Object.entries({ [t.reasons]: w.reviews?.[g.category]?.explanation, [t.action]: w.reviews?.[g.category]?.action, [t.owner]: w.reviews?.[g.category]?.owner, [t.due]: w.reviews?.[g.category]?.due }).filter(([, v]) => v).map(([key, value]) => [`${g.category} · ${key}`, value]),
        ...Object.entries(w.reviews?.[g.category]?.proof || {}).filter(([, value]) => value).map(([key, value]) => [`${g.category} · ${t.proofLabels[key] || key}`, value]),
      ]),
    ] });
  }

  const notes = [analysis.methodology_version,...t.methodLines,
    language==='sl'?'Pri (b) in (d) so vključene tudi ničle. Pri (e) je imenovalec celotna skupina posameznega spola.':'Bei (b) und (d) zählen auch Nullbeträge. Bei (e) umfasst der Nenner alle Beschäftigten des jeweiligen Geschlechts.'];
  if(suppressFor(audience)&&analysis.suppressed)notes.push(language==='sl'?'Zaradi zaščite majhnih skupin so skriti tudi povezani skupni podatki.':'Zum Schutz kleiner Gruppen sind auch übergreifende Gesamtwerte ausgeblendet.');
  notes.push(audience === 'authority' ? t.protectionAuthority : audience === 'internal' ? t.protectionInternal : t.protectionWorkers);
  if (audience === 'public') notes.push(t.publicLimit);
  notes.push(t.notOfficial, `${t.source}: ${regulatory.source}`);
  sections.push({ id: 'methodology', title: t.methodology, paragraphs: notes });
  if (audience === 'internal') sections.push(...controlSections(snapshot.workflow?.employerControls, language, snapshot.id));

  return { language, title: t.title, subtitle: t.subtitle, status: statusText(t, snapshot), sections, coverLine: `${company.name} · ${snapshot.reporting_year} · ${countryNames[language][company.country]}`, recipientLine: `${t.recipient}: ${t.recipients[audience]}`, keyFigures: [[`(a) ${t.hourly}`, pct(by.a.values.hourly)], [`(c) ${t.hourly}`, pct(by.c.values.hourly)]] };
}

export { article9Rows };
