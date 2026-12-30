export const includesHrApi=plan=>['growth','scale','enterprise'].includes(plan);
export const connectors=[
  ['personio','Personio','Client ID','Client Secret'],
  ['hibob','HiBob','Service User ID','Token'],
  ['bamboohr','BambooHR','Subdomain','API Key'],
  ['factorial','Factorial',null,'API Key / OAuth access token'],
  ['kenjo','Kenjo',null,'API Key']
];
export const columns=['internal_id','gender','job_title','worker_category','base_annual','bonuses_annual','paid_hours_annual','hours_per_week'];
// Equitensa annual export layouts. They are not vendor-native payroll journals.
export const layouts=[
  ['lodas','DATEV LODAS','Pers.-Nr.;Geschlecht;Tätigkeit;Vergleichsgruppe;Grundentgelt Jahr;Sonderzahlungen Jahr;Bezahlte Jahresstunden;Wochenstunden'],
  ['lug','DATEV Lohn & Gehalt','Personalnummer;Geschlecht;Berufsbezeichnung;Entgeltgruppe;Jahresgrundgehalt;Variable Bezüge Jahr;Jahresstunden bezahlt;Wochenarbeitszeit'],
  ['bmd','BMD','DN-Nr;Geschlecht;Beschäftigung;Verwendungsgruppe;Grundbezug jährlich;Sonderzahlungen jährlich;Bezahlte Jahresstunden;Wochenstunden'],
  ['pantheon','PANTHEON','Šifra delavca;Spol;Delovno mesto;Enakovredna kategorija;Letna osnovna plača;Letni dodatki;Letne plačane ure;Tedenske ure'],
  ['sap','SAP SuccessFactors','User ID;Gender;Job Title;Pay Grade;Annual Base Salary;Annual Variable Pay;Annual Paid Hours;Standard Weekly Hours'],
  ['workday','Workday','Employee ID;Gender;Business Title;Compensation Grade;Annual Base Pay;Annual Bonus;Annual Paid Hours;Weekly Hours']
].map(([id,name,headers])=>({id,name,headers:headers.split(';')}));
export function templateMapping(layout,headers){
  const key=s=>s.trim().normalize('NFC').toLowerCase();
  const result={};
  for(const [i,name] of layout.headers.entries()){
    const hits=headers.filter(h=>key(h)===key(name));
    if(hits.length!==1)return null;
    result[columns[i]]=hits[0];
  }
  return result;
}
export function sampleFile(layout){
  return '\uFEFF'+layout.headers.join(';')+'\r\n1001;F;Analyst;A;48000;1200;1920;40\r\n1002;M;Analyst;A;36000;0;1440;30\r\n';
}
