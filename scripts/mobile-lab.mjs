// Ephemeral loopback only. No production config, database, external mail or payments.
import {randomUUID,randomBytes} from 'node:crypto';
import {MemoryStore} from '../server/store.js';
import {createApp} from '../tests/contract-fixture.js';
import {hashPassword} from '../server/auth.js';
const store=new MemoryStore();
const company={id:randomUUID(),country:'DE',name:'Equitensa Mobile Lab'};
const email='flutter@example.invalid',password=randomBytes(16).toString('hex');
await store.createAccount(company,{id:randomUUID(),company_id:company.id,role:'hr_manager',email,
  email_verified_at:new Date(),password_hash:await hashPassword(password)});
const app=createApp({store,mobile:true,demo:true,secret:randomBytes(32).toString('hex')});
app.listen(3107,'127.0.0.1',()=>{
  console.log('Mobile lab http://127.0.0.1:3107 · synthetic data only · Ctrl+C to discard');
  console.log('Temporary login',email,password);
});
