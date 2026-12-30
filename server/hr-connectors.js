import {connectors} from '../shared/hr-import.js';

export class ConnectorError extends Error {}
const fail=code=>{throw new ConnectorError(code)};
const requireData=value=>{if(!value)fail('HR_RESPONSE_INVALID')};
const basic=(user,password)=>'Basic '+Buffer.from(user+':'+password).toString('base64');
const bearer=token=>{
  requireData(typeof token==='string'&&token.trim());
  return 'Bearer '+token.replace(/^Bearer\s+/i,'');
};
export function credentials(provider,body){
  const config=connectors.find(([id])=>id===provider);
  const {client='',secret,oauth=false}=body;
  if(!config||typeof secret!=='string'||!/^[\x21-\x7e]{1,4096}$/.test(secret)||
    typeof client!=='string'||client.length>255||(config[2]&&!/^[\x21-\x7e]+$/.test(client))||
    (provider==='hibob'&&client.includes(':'))||
    (provider==='bamboohr'&&!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(client)))fail('HR_INVALID_CREDENTIALS');
  return {client:config[2]?client:'',secret,oauth:provider==='factorial'&&oauth===true};
}
const scalar=x=>typeof x==='string'||typeof x==='number'?String(x).trim():'';
function person(id,gender,title,hours){
  const internal_id=scalar(id);
  requireData(internal_id&&(!Number.isInteger(id)||Number.isSafeInteger(id)));
  return {internal_id,gender:scalar(gender),job_title:scalar(title),worker_category:'',
    base_annual:'',bonuses_annual:'',paid_hours_annual:'',hours_per_week:scalar(hours),references:[]};
}
// Never use a provider-supplied URL for a next page or follow a redirect with credentials.
export async function fetchStaff(provider,input,{fetcher=fetch,test=false,year}={}){
  const {client,secret,oauth}=credentials(provider,input);
  const signal=AbortSignal.timeout(90000);
  let budget=48*1024*1024;
  async function request(url,authorization,body){
    const headers={Accept:'application/json'};
    if(authorization)headers.Authorization=authorization;
    if(provider==='factorial'&&!oauth)headers['x-api-key']=secret;
    if(body)headers['Content-Type']='application/json';
    const response=await fetcher(url,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
      redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(18000)])});
    if(!response.ok){
      await response.body?.cancel();
      fail([401,403].includes(response.status)?'HR_ACCESS_DENIED':response.status===429?'HR_RATE_LIMIT':'HR_UPSTREAM_ERROR');
    }
    const chunks=[];
    for await(const part of response.body){
      budget-=part.length;
      if(budget<0)fail('HR_LIMIT');
      chunks.push(part);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  async function pages(load,firstOnly=test){
    const all=[],seen=new Set();
    let cursor='',total;
    for(let page=1;page<=150;page++){
      const result=await load(page,all.length,cursor);
      requireData(Array.isArray(result.rows));
      if(result.total!=null){
        requireData(Number.isSafeInteger(result.total)&&result.total>=0&&(total===undefined||total===result.total));
        total=result.total;
      }
      if(all.length+result.rows.length>10000)fail('HR_LIMIT');
      all.push(...result.rows);
      if(firstOnly)return all;
      if(result.next===false||(result.next===undefined&&all.length===total)){
        requireData(total===undefined||total===all.length);
        return all;
      }
      requireData(result.rows.length&&(total===undefined||all.length<total));
      if(result.next===true){
        cursor=scalar(result.cursor);
        requireData(cursor&&!seen.has(cursor));seen.add(cursor);
      }
    }
    fail('HR_LIMIT');
  }
  let staff,extras=[];
  if(provider==='personio'){
    const auth=await request('https://api.personio.de/v1/auth',null,{client_id:client,client_secret:secret});
    const token=bearer(auth.data?.token);
    const list=await pages(async(_,offset)=>{
      const r=await request('https://api.personio.de/v1/company/employees?limit=100&offset='+offset,token);
      requireData(r.metadata?.total_elements!=null);
      return {rows:r.data,total:r.metadata.total_elements};
    });
    staff=list.map(({attributes:a})=>person(a.id?.value,a.gender?.value,a.position?.value,a.weekly_working_hours?.value));
  }else if(provider==='hibob'){
    const r=await request('https://api.hibob.com/v1/people/search',basic(client,secret),
      {fields:['root.id','personal.gender','work.title'],showInactive:true,humanReadable:'REPLACE'});
    requireData(Array.isArray(r.employees));
    staff=r.employees.map(e=>person(e['/root/id']?.value??e.id,e['/personal/gender']?.value??e.personal?.gender,e['/work/title']?.value??e.work?.title));
  }else if(provider==='bamboohr'){
    const list=await pages(async page=>{
      const r=await request('https://'+client+'.bamboohr.com/api/v2/datasets/employee/data',basic(secret,'x'),
        {fields:['eeid','jobInformationJobTitle','gender'],page,pageSize:250});
      requireData(r.meta?.page===page&&r.meta.totalItems!=null);
      return {rows:r.data,total:r.meta.totalItems};
    });
    staff=list.map(({fields:f})=>person(f.eeid,f.gender,f.jobInformationJobTitle));
  }else if(provider==='factorial'){
    const list=(resource,employeeIds=[])=>pages(async(_,offset,cursor)=>{
      const query=new URLSearchParams({limit:'100'});
      if(resource==='employees/employees'){
        query.set('only_active','false');
        query.set('only_managers','false');
      }
      for(const id of employeeIds)query.append('employee_ids[]',id);
      if(offset)query.set('after_id',cursor);
      const r=await request('https://api.factorialhr.com/api/2026-10-01/resources/'+resource+'?'+query,oauth?bearer(secret):null);
      requireData(typeof r.meta?.has_next_page==='boolean');
      return {rows:r.data,total:r.meta.total,next:r.meta.has_next_page,cursor:r.meta.end_cursor};
    });
    const employees=await list('employees/employees');
    requireData(new Set(employees.map(e=>e.company_id)).size<=1);
    staff=employees.map(e=>person(e.id,e.gender));
    // employee_id is a real join key. payroll_run_employee_id on employees_compensations is not.
    for(let i=0;i<staff.length;i+=50){
      const ids=staff.slice(i,i+50).map(row=>row.internal_id);
      const records=await list('compensations/additional_compensations',ids);
      if(extras.length+records.length>10000)fail('HR_LIMIT');
      for(const e of records){
        requireData(ids.includes(scalar(e.employee_id)));
        extras.push({employee:scalar(e.employee_id),amount:scalar(e.amount),period:scalar(e.recurrence),start:scalar(e.first_payment_on)});
      }
    }
  }else if(provider==='kenjo'){
    const root='https://api.kenjo.io/api/v1';
    const token=bearer((await request(root+'/auth/login',null,{apiKey:secret})).token);
    const employees=await request(root+'/user-accounts',token);
    requireData(Array.isArray(employees)&&new Set(employees.map(e=>e.companyId)).size<=1);
    staff=employees.map(e=>person(e._id,null,e.jobTitle));
    const salaries=await pages(async page=>{
      const r=await request(root+'/compensation/salaries?limit=100&offset='+page,token);
      requireData(r.metadata?.total!=null);
      return {rows:r.data,total:r.metadata.total};
    });
    extras=salaries.map(e=>({employee:scalar(e._userId),amount:scalar(e.amount),currency:scalar(e.currency),
      period:scalar(e.paymentPeriod),start:scalar(e.startDate),end:scalar(e.endDate)}));
  }
  if(!staff.length)fail('HR_EMPTY');
  if(staff.length>10000)fail('HR_LIMIT');
  const index=new Map(staff.map(row=>[row.internal_id,row]));
  requireData(index.size===staff.length);
  if(test)return;
  for(const {employee,...ref} of extras){
    if(ref.start&&ref.start.slice(0,10)>year+'-12-31'||ref.end&&ref.end.slice(0,10)<year+'-01-01')continue;
    if(!index.has(employee))fail('HR_UNMATCHED');
    index.get(employee).references.push(ref);
  }
  return staff;
}
