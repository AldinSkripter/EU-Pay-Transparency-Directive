import {payCapacity} from './pay-capacity.js';
import {parseImportInput} from './file-parser.js';
import {validateImportContext} from './importer.js';
import {emptyLedger,suggestPayrollMapping,ledgerHash} from './payroll-ledger.js';
import {PayrollRecords} from './payroll-records.js';
import {editPayrollInput,validatePayrollEdits} from './payroll-edits.js';
import {payrollReconciliation,unmappedPayrollColumns} from './data-quality.js';

const contents=document=>{const {finalizedSnapshot,finalizedFingerprint,...data}=document;return data;};
const wrap=handler=>async(req,res,next)=>{try{await handler(req,res);}catch(error){if(/^[A-Z_]+$/.test(error.message))res.status(error.message==='PAYROLL_VERSION_CONFLICT'?409:422).json({error:error.message,...(error.errors?{errors:error.errors,errorCount:error.errorCount}:{}),...(error.columns?{columns:error.columns}:{})});else next(error);}};
export function payrollRoutes(app,{importAI,store,secret,yearValue,parseInput=req=>parseImportInput(req.body),inputPages=async function*(req,parsed){for(let i=0;i<parsed.rows.length;i+=1000)yield parsed.rows.slice(i,i+1000);}}) {
  const records=new PayrollRecords(store);
  const options=(req,year)=>({company:req.session.company.id,secret,year,country:req.session.company.country,actor:req.session.user.id});
  const summary=({state,calculation})=>{
    const document=state.document||emptyLedger();
    const {rows,...result}=calculation;
    const reconciliation = result.ready ? payrollReconciliation({
      employees: rows.length,
      basePay: rows.map(row => row.base_annual),
      variablePay: rows.map(row => row.bonuses_annual),
      paidHours: rows.map(row => row.paid_hours_annual),
      variablePayMapped: true,
    }) : null;
    return {version:state.version,...result,codes:result.codes.map(c=>({...c})),reconciliation,finalizedSnapshot:document.finalizedSnapshot,changedSinceFinalized:document.finalizedFingerprint!==ledgerHash(contents(document)),methodology:'monthly-ledger-v1; actual annual amounts and declared paid hours; classifications approved per source'};
  };
  const stateFor=async(req,year)=>{
    const state=await store.payrollLedger(req.session.company.id,year);
    if(!Number.isInteger(req.body.version)||req.body.version!==state.version)throw new Error('PAYROLL_VERSION_CONFLICT');
    return {...state,document:state.document||emptyLedger()};
  };
  const cachedCodes=async(req,result,save=false)=>{
    if(!result.codes.length)return result;
    const keys=result.codes.map(c=>JSON.stringify([c.source,c.code])).sort();
    const approved=result.codes.filter(c=>c.classification!=='unknown');
    const saved=await importAI.profile(req.session.company.id,'codebook','v1',keys,
      save&&approved.length===keys.length?Object.fromEntries(approved.map(c=>[JSON.stringify([c.source,c.code]),c.classification])):undefined);
    if(saved)for(const c of result.codes)if(c.classification==='unknown')c.suggested=saved[JSON.stringify([c.source,c.code])];
    return result;
  };
  const inspect=async(req,year)=>summary(await records.inspect(req.session.company.id,year,options(req,year)));
  const profile=(req,parsed,value)=>importAI.profile(req.session.company.id,req.body.kind,[req.body.source||'payroll',parsed.format,parsed.sheet||'',parsed.recordPath||''],parsed.headers,value);
  app.get('/api/payroll',wrap(async(req,res)=>{const year=yearValue(req.query.year);res.json({...await cachedCodes(req,await inspect(req,year)),aiMapping:await importAI.available()});}));
  app.post('/api/payroll/preview',wrap(async(req,res)=>{
    let parsed=await parseInput(req);const year=yearValue(req.body.year);
    if(parsed.selectionRequired)return res.json({...parsed,count:0});
    validatePayrollEdits(parsed,req.body);
    const contextErrors=[],payrollColumns=new Set();let offset=0;
    for await(const page of inputPages(req,parsed)){
      const edits=(req.body.edits||[]).filter(e=>e.record>offset&&e.record<=offset+page.length).map(e=>({...e,record:e.record-offset}));
      const checked=editPayrollInput({...parsed,rows:page},{...req.body,edits});
      for (const column of unmappedPayrollColumns(parsed.headers, checked.rows, {})) payrollColumns.add(column);
      for(const issue of validateImportContext(parsed.headers,checked.rows,{country:req.session.company.country,year,mode:'transactions'}))if(contextErrors.length<50)contextErrors.push({...issue,row:issue.row?issue.row+offset:issue.row});offset+=page.length;
    }
    const previewEdits=(req.body.edits||[]).filter(e=>e.record<=30);const preview=editPayrollInput({...parsed,rows:parsed.rows.slice(0,30)},{...req.body,edits:previewEdits});
    const saved=await profile(req,parsed);
    res.json({...parsed,saved:!!saved,aiMapping:!saved&&await importAI.available(),count:parsed.rowCount??parsed.rows.length,rows:preview.rows,mapping:saved?.mapping||suggestPayrollMapping(parsed.headers,req.body.kind),contextErrors,payrollColumns:[...payrollColumns]});
  }));
  app.post('/api/payroll/stage',wrap(async(req,res)=>{
    const year=yearValue(req.body.year),state=await stateFor(req,year);
    if(req.body.contextConfirmed!==true)throw new Error('IMPORT_CONFIRMATION_REQUIRED');
    const parsed=await parseInput(req);if(parsed.selectionRequired)throw Error('IMPORT_SELECTION_REQUIRED');
    const result=await records.stage(req.session.company.id,year,state.version,parsed,inputPages(req,parsed),{...options(req,year),...req.body,company:req.session.company.id,secret,actor:req.session.user.id,year,country:req.session.company.country});
    await profile(req,parsed,{mapping:req.body.mapping}).catch(()=>console.warn('PAYROLL_PROFILE_WRITE_FAILED'));
    res.json({...await cachedCodes(req,summary(result)),aiMapping:await importAI.available(),verifiedFooter:result.verifiedFooter,added:result.added,duplicates:result.duplicates});
  }));
  app.post('/api/payroll/codes',wrap(async(req,res)=>{
    const year=yearValue(req.body.year),state=await stateFor(req,year);
    const result=summary(await records.approve(req.session.company.id,year,state.version,req.body.codes,req.session.user.id,options(req,year)));
    await cachedCodes(req,result,true).catch(()=>console.warn('PAYROLL_CODE_CACHE_FAILED'));
    res.json({...result,aiMapping:await importAI.available()});
  }));
  app.post('/api/payroll/reset',wrap(async(req,res)=>{
    const year=yearValue(req.body.year),state=await stateFor(req,year);
    if(req.body.confirmReset!==true)throw new Error('IMPORT_CONFIRMATION_REQUIRED');
    res.json(summary(await records.reset(req.session.company.id,year,state.version,req.session.user.id,options(req,year))));
  }));
  app.post('/api/payroll/finalize',wrap(async(req,res)=>{
    const year=yearValue(req.body.year),state=await stateFor(req,year);
    if(req.body.contextConfirmed!==true)throw new Error('IMPORT_CONFIRMATION_REQUIRED');
    const inspected=await records.inspect(req.session.company.id,year,options(req,year));if(inspected.state.version!==state.version)throw Error('PAYROLL_VERSION_CONFLICT');const calculation=inspected.calculation;
    if(!calculation.ready)return res.status(422).json({error:'PAYROLL_INCOMPLETE',errors:calculation.errors});
    const {limit}=await payCapacity(store,req.session.company.id);
    if(calculation.rows.length>limit)return res.status(422).json({error:'PLAN_EMPLOYEE_LIMIT',limit});
    const fingerprint=ledgerHash(contents(state.document));
    const latest=await store.latestSnapshot(req.session.company.id,year);
    if(state.document.finalizedFingerprint===fingerprint && latest?.id===state.document.finalizedSnapshot)return res.json({snapshot:{id:latest.id,year,count:calculation.rows.length},replayed:true,...summary(inspected)});
    const profile={mapping:{},confirmed:true,methodology:'monthly-ledger-v1',ledger_hash:fingerprint,codes:calculation.codes};
    const snapshot=await store.saveSnapshot(req.session.company.id,year,calculation.rows,'monthly-ledger',{fingerprint,fileHash:state.document.revisionHash||ledgerHash(Object.values(state.document.transactions).map(t=>t.file_hash).sort()),structureHash:ledgerHash({kind:'monthly-ledger',year,country:req.session.company.country}),profile,actor:req.session.user.id,payroll:{expectedVersion:state.version,document:state.document}});
    res.status(snapshot.replayed?200:201).json({snapshot:{id:snapshot.id,year,count:calculation.rows.length},replayed:!!snapshot.replayed,...summary(await records.inspect(req.session.company.id,year,options(req,year)))});
  }));
  return inspect;
}
