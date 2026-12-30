import {planRange,paySeats} from '../shared/plans.js';
import {connectors,includesHrApi,layouts} from '../shared/hr-import.js';

export function payRange(plan,L) {
  const {from,to}=planRange(plan);
  if(to===null)return L('Ab 1.000 Mitarbeitende','','1,000+ employees');
  const end=to.toLocaleString(L('de-DE','sl-SI'));
  return (from===1?L('Bis','','Up to')+' ':from+'–')+end+' '+L('Mitarbeitende','','employees');
}

export function benefits(plan,L){
  const t=(de,en)=>L(de,'',en);
  const seats=paySeats[plan.id];
  const users=Number.isFinite(seats)?seats+t(' Nutzer',' users'):t('Unbegrenzte Nutzer','Unlimited users');
  const features={
    starter:[t('EU-Bericht · 7 Kennzahlengruppen','EU pay report with all 7 indicator groups'),t('AVV inklusive','Data processing agreement included')],
    prepare:[t('Alles aus Starter','Everything in Starter'),t('Stellenbewertung mit Punkten','Equal work evaluation with scoring'),t('1-Klick-Auskünfte','One-click employee replies')],
    growth:[t('Alles aus Prepare','Everything in Prepare'),t('What-If-Simulator','What-if simulator'),t('HR-Stammdaten synchronisieren','Sync employee data')],
    enterprise:[t('Alles aus Scale','Everything in Scale'),t('Priorisiertes Onboarding','Priority onboarding'),t('SLA-Support','SLA support')],
    scale:[t('Alles aus Growth','Everything in Growth'),t('Mehrere Firmen zentral verwalten','Manage multiple companies'),t('Priorisierter Support','Priority support')]
  };
  return [users,...features[plan.id]];
}

export function connections(plan,L){
  const api=includesHrApi(plan.id);
  return {
    api,
    files:'CSV · Excel (XLSX) · XML · JSON',
    templates:layouts.map(item=>item.name).join(', '),
    title:api?L('Direkte HR-API inklusive','','Direct HR API included'):L('Nur Dateiimport','','File import only'),
    details:api?connectors.map(([,name])=>name).join(', '):L('Direkte HR-API ab Growth','','Direct HR API from Growth')
  };
}
