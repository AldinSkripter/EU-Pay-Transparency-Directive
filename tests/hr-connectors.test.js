import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server/app.js';
import {MemoryStore} from '../server/store.js';
import {tenantSession} from './tenant-session.js';
import {fetchStaff} from '../server/hr-connectors.js';
import {layouts,sampleFile,columns} from '../shared/hr-import.js';
import {parseDelimited,suggestMapping,mapImportRecord} from '../server/importer.js';
import {normalizeEmployee} from '../server/pay.js';

const secret='fixture-secret-992',input={client:'sample',secret};
const basic=s=>'Basic '+Buffer.from(s).toString('base64');
const reply=data=>Response.json(data);
for(const layout of layouts)test(layout.name+' annual example maps without editing',()=>{
  const {headers,rows}=parseDelimited(sampleFile(layout));
  const result=suggestMapping([...headers].reverse());
  assert.equal(result.layout,layout.id);
  assert.deepEqual(Object.keys(result.mapping),columns);
  assert.deepEqual(rows.map(row=>normalizeEmployee(mapImportRecord(row,result.mapping),'c',secret).total_hourly),[25.625,25]);
});

test('Personio JSON credentials and complete offset paging',async()=>{
  const rows=await fetchStaff('personio',input,{fetcher:async(url,init)=>{
    assert.equal(init.redirect,'error');
    if(url.endsWith('/auth')){
      assert.deepEqual(JSON.parse(init.body),{client_id:'sample',client_secret:secret});
      return reply({data:{token:'access'}});
    }
    assert.equal(init.headers.Authorization,'Bearer access');
    const offset=Number(new URL(url).searchParams.get('offset'));
    return reply({metadata:{total_elements:2},data:[{attributes:{id:{value:offset+1},gender:{value:'female'},weekly_working_hours:{value:20},fix_salary:{value:6000}}}]});
  }});
  assert.deepEqual(rows.map(r=>[r.internal_id,r.base_annual,r.hours_per_week]),[['1','','20'],['2','','20']]);
});
test('HiBob machine fields and minimal scope',async()=>{
  const [r]=await fetchStaff('hibob',input,{fetcher:async(url,init)=>{
    assert.equal(init.headers.Authorization,basic('sample:'+secret));
    assert.equal(JSON.parse(init.body).showInactive,true);
    return reply({employees:[{'/root/id':{value:'98'},'/work/title':{value:'Dev'},email:'private'}]});
  }});
  assert.equal(r.job_title,'Dev');assert.ok(!JSON.stringify(r).includes('private'));
});
test('BambooHR restricts host, requests v2 fields and rejects incomplete deliveries',async()=>{
  for(const client of ['demo.example','demo@evil','a:444','../a'])await assert.rejects(fetchStaff('bamboohr',{...input,client},{fetcher:()=>assert.fail()}),/INVALID_CREDENTIALS/);
  const fetcher=async(url,init)=>{
    assert.equal(url,'https://sample.bamboohr.com/api/v2/datasets/employee/data');
    assert.equal(init.headers.Authorization,basic(secret+':x'));
    const {page}=JSON.parse(init.body);
    return reply({data:[{fields:{eeid:page,jobInformationJobTitle:'QA'}}],meta:{page,totalItems:2}});
  };
  assert.equal((await fetchStaff('bamboohr',input,{fetcher})).length,2);
  await assert.rejects(fetchStaff('bamboohr',input,{fetcher:()=>reply({data:[],meta:{page:1,totalItems:2}})}),/INVALID/);
});
test('Factorial cursor and compensation join by employee ID only',async()=>{
  for(const oauth of [true,false]){
    const [a,b]=await fetchStaff('factorial',{secret,oauth},{year:2026,fetcher:async(url,init)=>{
      assert.equal(oauth?init.headers.Authorization:init.headers['x-api-key'],oauth?'Bearer '+secret:secret);
      const params=new URL(url).searchParams;
      if(url.includes('additional_compensations')){
        assert.deepEqual(params.getAll('employee_ids[]'),['1','2']);
        return reply({data:[{employee_id:2,amount:1500}],meta:{has_next_page:false}});
      }
      assert.equal(params.get('only_active'),'false');
      assert.equal(params.get('only_managers'),'false');
      const next=!url.includes('after_id=abc');
      return reply({data:[{id:next?1:2}],meta:{has_next_page:next,end_cursor:'abc',total:2}});
    }});
    assert.equal(a.references.length,0);assert.equal(b.references[0].amount,'1500');assert.equal(b.bonuses_annual,'');
  }
});
test('Kenjo bearer prefix, salary periods and unmatched records',async()=>{
  const fetcher=async(url,init)=>{
    if(url.endsWith('/auth/login'))return reply({token:'Bearer access'});
    assert.equal(init.headers.Authorization,'Bearer access');
    if(url.endsWith('/user-accounts'))return reply([{_id:'k',jobTitle:'QA'}]);
    const page=Number(new URL(url).searchParams.get('offset'));
    return reply({metadata:{total:2},data:[{_userId:'k',amount:900,startDate:page===1?'2026-01-01':'2027-01-01'}]});
  };
  const [r]=await fetchStaff('kenjo',{secret},{year:2026,fetcher});
  assert.equal(r.references.length,1);assert.equal(r.base_annual,'');
  await assert.rejects(fetchStaff('kenjo',{secret},{year:2026,fetcher:(u,i)=>u.endsWith('user-accounts')?reply([{_id:'different'}]):fetcher(u,i)}),/UNMATCHED/);
});
test('direct API checks live plan, AAD, revocation, redaction and review before import',async t=>{
  const store=new MemoryStore(),calls=[];
  const hrFetch=async(url,init)=>{
    calls.push(url);
    if(init.headers.Authorization===basic('sample:invalid'))return new Response(secret,{status:401});
    return reply({employees:[{id:'98',personal:{gender:'F'},work:{title:'Dev'}}]});
  };
  const server=createApp({store,hrFetch,secret,demo:true}).listen(0,'127.0.0.1');
  await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close()});
  const origin='http://127.0.0.1:'+server.address().port;
  const a=await tenantSession(store,'DE'),b=await tenantSession(store,'AT');
  const api=(path,body,cookie=a.cookie)=>fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const base='integrations/direct/hibob/';
  const demo=(await api('demo',{country:'DE'},'')).headers.get('set-cookie').split(';')[0];
  assert.equal((await api(base+'save',input,demo)).status,403);
  const order={company_id:a.company.id,plan:'prepare',status:'active'};
  store.orders.set('a',order);
  assert.equal((await api(base+'save',input)).status,403);
  assert.equal((await api('integrations/keys',{label:'Test'})).status,403);
  order.plan='scale';order.status='sandbox_active';
  assert.equal((await api(base+'save',input)).status,403);assert.equal(calls.length,0);
  order.status='active';
  const save=await api(base+'save',input);
  assert.equal(save.status,200);assert.ok(!(await save.text()).includes(secret));
  const slot='hr_connector_hibob',doc=await store.companyDocument(a.company.id,slot);
  assert.ok(doc.box&&!JSON.stringify(doc).includes(secret));
  assert.equal((await api(base+'test',{})).status,200);
  const denied=await api(base+'save',{...input,secret:'invalid'});
  assert.equal(denied.status,422);assert.ok(!(await denied.text()).includes(secret));
  await store.saveCompanyDocument(b.company.id,slot,doc);
  store.orders.set('b',{...order,company_id:b.company.id});
  assert.equal((await api(base+'sync',{year:2026},b.cookie)).status,502);
  order.plan='growth';
  const annual=await api(base+'annual',{year:2026,file:{base64:Buffer.from(sampleFile(layouts[0])).toString('base64')}});
  assert.equal(annual.status,200);assert.equal((await annual.json()).records[0].base_annual,'48000');
  const {rows}=await (await api(base+'sync',{year:2026})).json();
  assert.equal((await api(base+'stage',{year:2026,records:rows})).status,422);
  Object.assign(rows[0],{worker_category:'A',hours_per_week:'40',base_annual:'42000',bonuses_annual:'0',paid_hours_annual:'2000'});
  const {batch}=await (await api(base+'stage',{year:2026,records:rows})).json();
  assert.equal(store.snapshots.filter(s=>s.company_id===a.company.id).length,0);
  const body={batchId:batch.id,year:2026,contextConfirmed:true};
  const preview=await api('import/preview',body);assert.equal(preview.status,200,await preview.clone().text());
  const {mapping}=await preview.json();
  const imported=await api('import',{...body,mapping});assert.equal(imported.status,201,await imported.clone().text());
  assert.equal(store.snapshots.find(s=>s.company_id===a.company.id).rows[0].total_hourly,21);
  order.status='past_due';
  assert.equal((await api(base+'sync',{year:2026})).status,402);
  assert.equal((await api(base+'delete',{})).status,200);
  assert.equal(await store.companyDocument(a.company.id,slot),null);
  assert.ok(!JSON.stringify(store.auditEvents).includes(secret));
});
