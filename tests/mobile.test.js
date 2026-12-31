import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {MemoryStore,PostgresStore} from '../server/store.js';
import {migrateSchema} from '../server/schema.js';
import {createApp} from './contract-fixture.js';
import {hashPassword} from '../server/auth.js';

for (const pg of [false,true]) test('Flutter PKCE, web parity, device rotation and revocation '+(pg?'PostgreSQL':'memory'),
  {skip:pg&&!process.env.POSTGRES_TEST_URL},async t=>{
  const store=pg?new PostgresStore(process.env.POSTGRES_TEST_URL):new MemoryStore();
  const company={id:randomUUID(),country:'DE',name:'Mobile QA'};
  if(pg){
    t.after(async()=>{ await store.pool.query('DELETE FROM finance_subscriptions WHERE company_id=$1',[company.id]); await store.pool.query('DELETE FROM companies WHERE id=$1',[company.id]); await store.close(); });
    await migrateSchema(store.pool);
  }
  const email=randomUUID()+'@test.invalid',password=randomUUID(),id=randomUUID();
  await store.createAccount(company,{id,email,role:'hr_manager',company_id:company.id,password_hash:await hashPassword(password),email_verified_at:new Date()});
  const origin='https://test.invalid';
  if(pg) process.env.FINANCE_RELEASE='enabled';
  const app=createApp({store,secure:pg,origins:[origin],mobile:true,secret:'1'.repeat(64)});
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const call=(path,options)=>fetch('http://127.0.0.1:'+server.address().port+path,options);
  const post=(path,data,headers)=>call(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
  const login=await post('/api/auth/login',{email,password},{origin});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const verifier=randomBytes(32).toString('base64url'),client_id='equitensa-flutter',redirect_uri='eu.equitensa.equitensa:/oauth2redirect';
  const params={client_id,redirect_uri,response_type:'code',code_challenge_method:'S256',state:randomBytes(32).toString('hex'),
    code_challenge:createHash('sha256').update(verifier).digest('base64url')};
  const consent={...params,email,company:company.id,decision:'allow'};
  const authorize='/api/mobile/authorize';
  assert.equal((await call('/oauth/authorize?'+new URLSearchParams(params))).status,200);
  assert.equal((await post(authorize,consent,{cookie})).status,403);
  assert.equal((await post(authorize,{...consent,redirect_uri:'https://test.invalid'},{cookie,origin})).status,400);
  const approve=async(data=consent)=>new URL((await (await post(authorize,data,{cookie,origin})).json()).redirect).searchParams;
  assert.equal((await approve({...consent,decision:'deny'})).get('error'),'access_denied');
  const exchange=async()=>({client_id,redirect_uri,grant_type:'authorization_code',code_verifier:verifier,code:(await approve()).get('code')});
  const token=(data,path='/oauth/token')=>call(path,{method:'POST',body:new URLSearchParams({client_id,...data})});
  const grant=await exchange();
  assert.equal((await token({...grant,code_verifier:'a'.repeat(43)})).status,400);
  const pair=await (await token(grant)).json();
  assert.equal((await token(grant)).status,400);
  const bearer=p=>({Authorization:'Bearer '+p.access_token});
  const headers=bearer(pair);
  const me='/api/v1/me';
  assert.equal((await call(me,{headers:{cookie}})).status,401);
  assert.equal((await call(me,{headers:{cookie,...headers}})).status,401);
  assert.equal((await call('/api/me',{headers})).status,401);
  assert.equal((await call('/api/v1/admin',{headers})).status,404);
  assert.equal((await post('/api/v1/billing/checkout',{},headers)).status,400);
  assert.equal((await post('/api/v1/billing/checkout',{},{})).status,401);
  assert.equal((await call('/api/v1/auth/security',{headers})).status,200);
  assert.equal((await post('/api/v1/auth/mfa/setup',{password:'incorrect'},headers)).status,401);
  for(const path of ['/me','/billing','/finance','/finance-spaces','/pay-office/spaces']){
    const a=await call('/api'+path,{headers:{cookie}}),b=await call('/api/v1'+path,{headers});
    assert.equal(b.status,a.status,path);
    if(!pg && b.status===503) assert.equal((await b.json()).error,'FINANCE_RELEASE_NOT_ENABLED');
    else assert.ok(b.status<500,path+await b.clone().text());
    if(path==='/me') assert.equal((await b.json()).company.id,company.id);
  }
  if(pg){
    const base='/api/v1/finance', contacts=base+'/contacts';
    assert.equal((await post(contacts,{},headers)).status,402);
    assert.equal((await call(base+'?workspace='+randomUUID(),{headers})).status,403);
    await store.pool.query("INSERT INTO finance_subscriptions(company_id,plan,seats,interval,status) VALUES($1,'finance_pro',3,'annual','active')",[company.id]);
    const customer={name:'Buyer',address:'Street 2',postalCode:'10000',city:'Berlin',country:'DE',business:true,publicBody:false,vatId:'DE987654321',revision:0};
    const created=await post(contacts,customer,headers);
    assert.equal(created.status,201,await created.clone().text());
    assert.equal((await post(contacts,customer,headers)).status,409);
    const web=(await (await call('/api/finance',{headers:{cookie}})).json()).state;
    assert.equal(web.contacts[0].name,customer.name);
    const updated=await post('/api/finance/contacts/'+web.contacts[0].id,{...customer,revision:web.revision,name:'Edited'},{cookie,origin});
    assert.equal(updated.status,200,await updated.clone().text());
    assert.equal((await (await call(base,{headers})).json()).state.contacts[0].name,'Edited');
  }
  if(!pg){
    const expired=await exchange();
    for(const flow of store.authFlows.values()) flow.document.until=0;
    assert.equal((await token(expired)).status,400);
    await store.createOrder({id:randomUUID(),company_id:company.id,plan:'growth',mode:'manual',status:'active',interval:'annual'});
    const bytes=Buffer.from('test,upload\n1,2');
    const upload=await post('/api/v1/pay-imports',{name:'example.csv',size:bytes.length},headers);
    assert.equal(upload.status,201,await upload.clone().text());
    const path='/api/v1/pay-imports/'+(await upload.json()).job.id;
    try {
      assert.equal((await call(path+'/chunks/0',{method:'PUT',body:bytes,headers:{...headers,'Content-Type':'application/octet-stream',
        'X-Chunk-SHA256':createHash('sha256').update(bytes).digest('hex')}})).status,200);
      assert.equal((await call(path.replace('/v1',''),{headers:{cookie}})).status,200);
    } finally {await call(path,{method:'DELETE',headers});}
  }
  const refresh=p=>token({grant_type:'refresh_token',refresh_token:p.refresh_token});
  const rotated=await (await refresh(pair)).json();
  const status=async p=>(await call(me,{headers:bearer(p)})).status;
  assert.equal(await status(pair),401);
  assert.equal(await status(rotated),200);
  assert.equal((await refresh(pair)).status,400);
  assert.equal(await status(rotated),401);
  const other=await (await token(await exchange())).json();
  assert.equal((await token({token:other.refresh_token},'/oauth/revoke')).status,200);
  assert.equal(await status(other),401);
  const concurrent=await (await token(await exchange())).json();
  const races=await Promise.all([refresh(concurrent),refresh(concurrent)]);
  assert.deepEqual(races.map(r=>r.status).sort(),[200,400]);
  assert.equal(await status(await races.find(r=>r.ok).json()),401);
  const final=await (await token(await exchange())).json();
  assert.equal((await post('/api/v1/auth/password',{password,newPassword:randomUUID()},bearer(final))).status,200);
  assert.equal(await status(final),200);
  assert.equal((await call('/api/me',{headers:{cookie}})).status,401);
  await store.deleteUserSessions(id);
  assert.equal(await status(final),401);
  assert.equal((await refresh(final)).status,400);
});
