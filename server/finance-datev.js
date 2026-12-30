// EXTF 700 / Buchungsstapel 13. Only outgoing documents, one row per VAT group.
const quote=s=>'"'+String(s).replaceAll('"','""')+'"';
const amount=c=>(Math.abs(c)/100).toFixed(2).replace('.',',');
const reject=()=>{throw Object.assign(Error('FINANCE_DATEV_INVALID'),{status:422})};
export function datev(state,{period,advisor,client,accounts,summary=false}){
 if(state.country!=='DE'||!/^20\d\d-(0[1-9]|1[0-2])$/.test(period)||!/^\d{4,7}$/.test(advisor)||!/^\d{1,5}$/.test(client))reject();
 const [y,m]=period.split('-'),end=new Date(Date.UTC(+y,+m,0)).toISOString().slice(0,10).replaceAll('-','');
 const header=['"EXTF"',700,21,'"Buchungsstapel"',13,new Date().toISOString().replace(/\D/g,''),'','"RE"','""','""',advisor,client,y+'0101',4,y+m+'01',end,'"Equitensa"','""',1,0,1,'"EUR"','','""','','','','','','""','""'];
 const fields=['Umsatz (ohne Soll/Haben-Kz)','Soll/Haben-Kennzeichen','WKZ Umsatz','Kurs','Basis-Umsatz','WKZ Basis-Umsatz','Konto','Gegenkonto (ohne BU-Schlüssel)','BU-Schlüssel','Belegdatum','Belegfeld 1','Belegfeld 2','Skonto','Buchungstext'];
 const rows=summary?[['Belegdatum','Belegnummer','Konto','Gegenkonto','BU','Netto EUR','USt EUR','Brutto EUR','Steuerfall','Satz']]:[header,fields.map(quote).concat(Array(111).fill(''))];
 let count=0;
 for(const d of state.documents){
  if(d.status!=='issued'||d.kind==='offer'||!d.issueDate.startsWith(period))continue;
  if(!/^[A-Z]{2}-\d{4}-\d{5,6}$/.test(d.number))reject();
  for(const t of d.taxes){
   const key=d.taxTreatment+'_'+t.rate,entry=accounts?.[key],gross=t.netCents+t.taxCents;
   if(!entry||!/^\d{5}$/.test(entry.debtor)||!/^\d{4}$/.test(entry.revenue)||!/^\d{1,4}$/.test(entry.bu)||!gross)reject();
   const {debtor,revenue,bu}=entry;
   const memo='Netto '+amount(t.netCents)+' EUR USt '+amount(t.taxCents)+' EUR';
   const signed=c=>(c<0?'-':'')+amount(c);
   rows.push(summary?[d.issueDate,d.number,debtor,revenue,bu,signed(t.netCents),signed(t.taxCents),signed(gross),d.taxTreatment,t.rate]:
    [amount(gross),quote(gross<0?'H':'S'),'"EUR"','','','',debtor,revenue,quote(bu),d.issueDate.slice(-2)+m,quote(d.number),'','',quote(memo),...Array(111).fill('')]);
   count++;
  }
 }
 if(!count)reject();
 return Buffer.from(rows.map(row=>row.join(';')).join('\r\n')+'\r\n','latin1');
}