import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {MemoryStore} from '../server/store.js';
import {createApp,acceptance} from './contract-fixture.js';
import {contractVersion} from '../shared/plans.js';

for(const appFirst of [true,false]) test('Shared company registration and Pay order from '+(appFirst?'Flutter':'web'),async t=>{
  const store=new MemoryStore();
  const server=createApp({store,demo:true,mobile:true,secret:randomBytes(32).toString('hex')}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const request=async(path,headers={},data)=>{
    const response=await fetch(origin+path,{headers:{...(headers.Authorization?{}:{origin}),'Content-Type':'application/json',...headers},
      method:data?'POST':'GET',body:JSON.stringify(data)});
    const result=await response.json();
    assert.ok(response.ok,path+' '+JSON.stringify(result));
    return {result,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  const credentials={email:randomUUID()+'@test.invalid',password:randomUUID()};
  const registration=await request('/api/auth/register',{}, {...credentials,companyName:'Mobile QA',country:'DE',...acceptance('DE',true)});
  const user=await store.findUser(credentials.email);
  await store.updateUser(user.id,{email_verified_at:new Date()});
  const login=await request('/api/auth/login',{},credentials);
  const web={cookie:appFirst?login.cookie:registration.cookie};
  const client_id='equitensa-flutter',redirect_uri='eu.equitensa.equitensa:/oauth2redirect';
  const code_verifier=randomBytes(32).toString('base64url');
  const approval=await request('/api/mobile/authorize',{cookie:appFirst?registration.cookie:login.cookie},{
    client_id,redirect_uri,response_type:'code',code_challenge_method:'S256',state:randomBytes(32).toString('hex'),
    code_challenge:createHash('sha256').update(code_verifier).digest('base64url'),email:user.email,company:user.company_id,decision:'allow'});
  const code=new URL(approval.result.redirect).searchParams.get('code');
  const token=await (await fetch(origin+'/oauth/token',{method:'POST',body:new URLSearchParams({
    client_id,redirect_uri,code_verifier,code,grant_type:'authorization_code'})})).json();
  const mobile={Authorization:'Bearer '+token.access_token};
  const channels=[['/api',web],['/api/v1',mobile]];
  const [base,headers]=channels[Number(appFirst)];
  const {result:{order}}=await request(base+'/billing/checkout',headers,{
    plan:'growth',interval:'annual',accepted:true,contractVersion,...acceptance('DE',true),
    invoice:{name:'Mobile QA',country:'DE',street:'Street 1',postal:'12345',city:'Berlin'}});
  await request('/api/billing/sandbox-confirm',web,{orderId:order.id});
  const choice={plan:'finance_business',paidSeats:2,interval:'monthly'};
  const quote=(await request(base+'/finance/quote',headers,choice)).result;
  assert.equal(quote.chargeCents,1999);
  // Only the web sandbox can simulate settlement. Mobile never gets that privilege.
  await request('/api/finance/demo-subscription',web,{...choice,...acceptance('DE',true),revision:0,accepted:true});
  for(const [prefix,auth] of channels){
    assert.equal((await request(prefix+'/me',auth)).result.company.id,registration.result.company.id);
    const active=(await request(prefix+'/billing',auth)).result.order;
    assert.equal(active.id,order.id);
    assert.equal(active.plan,'growth');
    assert.equal(active.status,'sandbox_active');
    const finance=(await request(prefix+'/finance',auth)).result;
    assert.equal(finance.company.id,registration.result.company.id);
    assert.equal(finance.state.subscription.plan,choice.plan);
    assert.equal(finance.state.subscription.status,'sandbox_active');
  }
});
