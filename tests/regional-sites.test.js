import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {createApp} from '../server/app.js';
import {MemoryStore} from '../server/store.js';
import {regionalSites,regionalUrl} from '../shared/regional-sites.js';

// Node fetch overrides Host; use HTTP directly to exercise virtual hosts.
function fetch(url,options={}) {
  return new Promise((resolve,reject)=>{
    const req=request(url,options,res=>{
      let body='';res.setEncoding('utf8');res.on('data',chunk=>body+=chunk);
      res.on('end',()=>resolve({status:res.statusCode,json:async()=>JSON.parse(body),headers:{get:key=>Array.isArray(res.headers[key])?res.headers[key][0]:res.headers[key]}}));
    });
    req.on('error',reject);req.end(options.body);
  });
}

test('regional links preserve only the public module and never authentication parameters',()=>{
  for(const country of ['DE']) {
    assert.equal(regionalUrl(country,'/finance'),regionalSites[country].origin+'/finance');
    assert.equal(regionalUrl(country,'/?reset=secret'),regionalSites[country].origin+'/');
    assert.equal(regionalUrl(country,'/admin'),regionalSites[country].origin+'/');
  }
  assert.throws(()=>regionalUrl('FR'),/INVALID_COUNTRY/);
});

test('only DE accepts sales, alias domains redirect without forwarding sensitive URLs',async t=>{
  const app=createApp({store:new MemoryStore(),demo:true,secret:'regional-test-secret'});
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const base=`http://127.0.0.1:${server.address().port}`;
  for(const [country,locale] of [['DE','de-DE']]) {
    const host=`equitensa.${country.toLowerCase()}`;
    for(const alias of [host,`www.${host}`]) {
      const response=await fetch(base+'/api/context',{headers:{host:alias}});
      assert.equal(response.status,200);
      assert.equal((await response.json()).market.locale,locale);
    }
  }
  for(const country of ['AT','SI']){
    assert.throws(()=>regionalUrl(country),/INVALID_COUNTRY/);
    const domain='equitensa.'+country.toLowerCase();
    for(const host of [domain,'www.'+domain]){
      const r=await fetch(base+'/finance?reset=secret',{headers:{host}});
      assert.equal(r.status,301);assert.equal(r.headers.get('location'),'https://equitensa.de');
      assert.equal((await fetch(base+'/api/demo',{method:'POST',headers:{host}})).status,403);
    }
    for(const endpoint of ['demo','auth/register']){
      const r=await fetch(base+'/api/'+endpoint,{method:'POST',headers:{host:'equitensa.de',origin:'http://equitensa.de','content-type':'application/json'},body:JSON.stringify({country,email:'buyer@example.com',companyName:'Example',password:'strong-password-123'})});
      assert.equal(r.status,400);assert.equal((await r.json()).error,'INVALID_COUNTRY');
    }
  }
  assert.equal((await fetch(base+'/api/context',{headers:{host:'equitensa.si.attacker.test'}})).status,421);
});
