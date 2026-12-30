import {randomUUID} from 'node:crypto';
import {establishSession} from '../server/auth.js';

// Upload and paid-feature integration tests need an authenticated tenant, not
// the public demo whose only data is the built-in synthetic payroll.
export async function tenantSession(store,country,email,name){
  const company={id:randomUUID(),country,name:name||'QA '+country};
  const user={id:randomUUID(),company_id:company.id,email:email||randomUUID()+'@example.com',role:'hr_manager',email_verified_at:new Date(),password_hash:''};
  await store.createAccount(company,user);
  let cookie;
  await establishSession(store,{cookie(name,value){cookie=name+'='+value;}},user.id,false);
  return {cookie,user,company};
}
