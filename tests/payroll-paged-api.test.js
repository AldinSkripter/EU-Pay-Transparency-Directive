import {tenantSession} from './tenant-session.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {createApp} from '../server/app.js';
import {MemoryStore} from '../server/store.js';
import {normalizeEmployee} from '../server/pay.js';
import {reportData} from '../server/reports.js';
import {documentedEvaluation} from './helpers.js';

for(const country of ['DE','AT','SI'])test(`${country}: encrypted row pages reach the complete annual snapshot and all seven EU indicator groups`,async t=>{
 const store=new MemoryStore(),secret='s'.repeat(64),server=createApp({store,secret,demo:true}).listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const origin=`http://127.0.0.1:${server.address().port}`,send=(path,body,cookie)=>fetch(origin+'/api'+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const {cookie,company}=await tenantSession(store,country),jobs=[];
 const employeeCount=country==='DE'?249:10;
 const femaleCount=Math.floor(employeeCount/2);
 if(country==='DE')await store.createOrder({id:randomUUID(),company_id:company.id,plan:'growth',status:'sandbox_active',interval:'annual'});
 const upload=async(name,csv,kind)=>{
  const bytes=Buffer.from(csv),created=await send('/pay-imports',{name,size:bytes.length},cookie);assert.equal(created.status,201);const {job}=await created.json();jobs.push(job.id);
  const put=await fetch(origin+`/api/pay-imports/${job.id}/chunks/0`,{method:'PUT',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/octet-stream','X-Chunk-SHA256':createHash('sha256').update(bytes).digest('hex')},body:bytes});assert.equal(put.status,200);
  await send(`/pay-imports/${job.id}/process`,{kind},cookie);let state;
  for(let i=0;i<100;i++){state=await (await send(`/pay-imports/${job.id}`,undefined,cookie)).json();if(!['queued','processing'].includes(state.job.status))break;await new Promise(r=>setTimeout(r,100));}assert.equal(state.job.status,'ready',JSON.stringify(state));return {file:{uploadId:job.id,name},kind,year:2026};
 };
 const hr=['internal_id;gender;job_title;worker_category;hours_per_week',...Array.from({length:employeeCount},(_,i)=>`${i+1};${i<femaleCount?'F':'M'};Engineer;Engineering;40`)].join('\n');
 const lines=['transaction_id;internal_id;period;pay_code;amount;currency;paid_hours'];
 for(let id=1;id<=employeeCount;id++)for(let month=1;month<=12;month++){const period=`2026-${String(month).padStart(2,'0')}`;lines.push(`${id}-${month}-B;${id};${period};BASE;${id<=femaleCount?4500:5000};EUR;160`,`${id}-${month}-V;${id};${period};BONUS;1000;EUR;`);}
 const customExport = country === 'DE'
  ? lines.map((line, index) => {
    if (index === 0) return line.replace(';amount;', ';KanzleiX27;');
    if (index === 1) return line.replace(';4500;', ';invalid-amount;');
    return line.replace(';BONUS;', ';LG100;');
  })
  : lines;
 let version=0;const hrInput=await upload('hr.csv',hr,'hr'),txInput=await upload('payroll.csv',customExport.join('\n'),'transactions');
 if(country==='DE'){
  const extra=await upload('additional-column.csv',lines.slice(0,2).map((line,i)=>line+(i?';220':';Extra Bonus')).join('\n'),'transactions');
  const preview=await (await send('/payroll/preview',extra,cookie)).json();
  assert.ok(preview.payrollColumns.includes('Extra Bonus'));
  const blocked=await send('/payroll/stage',{...extra,mapping:preview.mapping,version,source:'Payroll',contextConfirmed:true},cookie);
  assert.equal(blocked.status,422);
  assert.equal((await blocked.json()).error,'IMPORT_UNMAPPED_PAYROLL_CONFIRMATION_REQUIRED');
  const unchanged=await (await send('/payroll?year=2026',undefined,cookie)).json();
  assert.equal(unchanged.version,0);
  assert.equal(unchanged.transactionCount,0);
 }
 const annualMisuse=await send('/import/preview',txInput,cookie);assert.equal(annualMisuse.status,422);assert.equal((await annualMisuse.json()).error,'PAYROLL_TRANSACTION_IMPORT_REQUIRED');
 for(const input of [hrInput,txInput]){
  const preview=await send('/payroll/preview',input,cookie);assert.equal(preview.status,200,await preview.clone().text());const data=await preview.json();assert.equal(data.count,input.kind==='hr'?employeeCount:employeeCount*24);assert.equal(data.rows.length,input.kind==='hr'?Math.min(employeeCount,30):30);
  const stage = {...input,version,source:'Payroll',mapping:data.mapping,contextConfirmed:true};
  if (country === 'DE' && input.kind === 'transactions') {
   assert.equal(stage.mapping.amount, undefined);
   assert.equal((await send('/payroll/stage',stage,cookie)).status,422);
   stage.mapping = {...stage.mapping,amount:'KanzleiX27'};
   const invalid = await send('/payroll/stage',stage,cookie);
   assert.equal(invalid.status,422);
   assert.ok((await invalid.json()).errors.some(issue => issue.error === 'INVALID_AMOUNT'));
   assert.equal((await (await send('/payroll?year=2026',undefined,cookie)).json()).transactionCount,0);
   stage.edits = [{record:1,field:'amount',value:'4500'}];
   assert.equal((await send('/payroll/stage',{...stage,contextConfirmed:false},cookie)).status,422);
  }
  const staged=await send('/payroll/stage',stage,cookie);assert.equal(staged.status,200,await staged.clone().text());version=(await staged.json()).version;
 }
 if (country === 'DE') {
  const unresolved = await (await send('/payroll?year=2026',undefined,cookie)).json();
  assert.ok(unresolved.codes.some(code => code.code === 'LG100' && code.classification === 'unknown'));
  const blocked = await send('/payroll/finalize',{year:2026,version,contextConfirmed:true},cookie);
  assert.equal(blocked.status,422);
  assert.equal((await blocked.json()).error,'PAYROLL_INCOMPLETE');
  assert.equal(await store.latestSnapshot(company.id,2026),null);
 }
 const approved=await send('/payroll/codes',{year:2026,version,codes:[{source:'Payroll',code:'BASE',classification:'ordinary',reason:'Confirmed base pay'},{source:'Payroll',code:country==='DE'?'LG100':'BONUS',classification:'variable',reason:'Confirmed bonus pay using source codebook'}]},cookie);assert.equal(approved.status,200,await approved.clone().text());const classified=await approved.json();assert.equal(classified.ready,true);version=classified.version;
 assert.deepEqual(classified.reconciliation,{
  employees:employeeCount,
  basePayCents:(femaleCount*54000+(employeeCount-femaleCount)*60000)*100,
  variablePayCents:employeeCount*12000*100,
  variablePayMapped:true,
  paidHours:employeeCount*1920,
 });
 const finalized=await send('/payroll/finalize',{year:2026,version,contextConfirmed:true},cookie);assert.equal(finalized.status,201,await finalized.clone().text());assert.equal((await finalized.json()).snapshot.count,employeeCount);
 const snapshot=await store.latestSnapshot(company.id,2026);assert.equal(snapshot.rows.length,employeeCount);
 const reference=Array.from({length:employeeCount},(_,i)=>normalizeEmployee({internal_id:String(i+1),gender:i<femaleCount?'F':'M',job_title:'Engineer',worker_category:'Engineering',base_annual:i<femaleCount?54000:60000,bonuses_annual:12000,paid_hours_annual:1920,hours_per_week:40},company.id,secret));
 const exported=await send('/reports/json?year=2026',undefined,cookie);assert.equal(exported.status,200);const report=await exported.json();assert.deepEqual(report.article9,reportData(company,{...snapshot,rows:reference}).article9);assert.equal(report.language,country==='SI'?'sl':'de');assert.equal(report.officialSubmission,false);assert.equal(report.confirmation.confirmed,false);
 const prepared=await send('/reports/json?year=2026&prepared=true',undefined,cookie);assert.ok([402,409].includes(prepared.status));
 if (country === 'DE') {
  const workflow = {
   snapshotId:snapshot.id,
   profile:{
    headcount:employeeCount,payrollComplete:true,payrollReference:'Synthetic annual payroll summary',
    payrollEmployees:'249',payrollBase:'14196000',payrollVariable:'2988000',payrollHours:'478080',
   },
   criteriaAgreement:{status:'agreed'},
   jobEvaluation:documentedEvaluation(['Engineering']),
   classification:{Engineering:{skills:'Documented skills',effort:'Documented effort',responsibility:'Documented responsibility',conditions:'Documented conditions'}},
   reviews:{Engineering:{explanation:'Synthetic documented explanation',justified:true}},
   approval:{manager:'Synthetic management',representatives:'Synthetic consultation',confirmed:true,consulted:true},
  };
  const saved = await send('/workflow',{year:2026,workflow},cookie);
  assert.equal(saved.status,200);
  const readiness = (await saved.json()).readiness;
  assert.equal(readiness.ready,true,JSON.stringify(readiness.missing));
  const finalReport = await send('/reports/json?year=2026&prepared=true',undefined,cookie);
  assert.equal(finalReport.status,200);
  const finalData = await finalReport.json();
  assert.equal(finalData.status,'PREPARED_INTERNAL_UNVERIFIED');
  assert.deepEqual(finalData.article9,report.article9);
 }
 const replay=await send('/payroll/finalize',{year:2026,version:version+1,contextConfirmed:true},cookie);assert.equal(replay.status,200,await replay.clone().text());assert.equal((await replay.json()).replayed,true);
 for(const id of jobs)await fetch(origin+'/api/pay-imports/'+id,{method:'DELETE',headers:{Origin:origin,Cookie:cookie}});
});
