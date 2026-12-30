// CI only. Never run this against the production database.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { request } from 'node:http';
import { once } from 'node:events';
import { PostgresStore } from '../server/store.js';
import { runtimeControl } from '../server/control-store.js';
import { createApp } from '../server/app.js';
import { migrateSchema } from '../server/schema.js';

const url = process.env.POSTGRES_TEST_URL;
assert.ok(url && url !== process.env.DATABASE_URL);
const store = new PostgresStore(url);
let server;
try {
  await migrateSchema(store.pool);
  const control = await runtimeControl(store,true,{ADMIN_ENCRYPTION_KEY:randomBytes(32).toString('hex')});
  process.env.EQUITENSA_LOCAL_PROXY='1';
  const app = createApp({store, control, secure:true, demo:false, origins:['https://equitensa.de'],
    secret:randomBytes(32).toString('hex'), accountKey:randomBytes(32)});
  server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  for (const path of ['/api/health','/api/context']) {
    const req=request({hostname:'127.0.0.1',port:server.address().port,path,
      headers:{host:'equitensa.de','X-Forwarded-Proto':'https','X-Forwarded-For':'192.0.2.1'}});
    req.end();
    const [res]=await once(req,'response');
    let body='';
    for await(const chunk of res)body+=chunk;
    assert.equal(res.statusCode,200);
    if(path==='/api/health')assert.equal(JSON.parse(body).mode,'database');
    else assert.equal(JSON.parse(body).demo,false);
  }
  console.log('Database and production proxy checks passed');
} finally {
  server?.close();
  await store.close();
}
