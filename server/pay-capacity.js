import {plans} from '../shared/plans.js';
import {payEnabled} from '../shared/invoice-access.js';
import {contractKey} from './subscription-contract.js';

// Only persisted contract terms can grandfather a higher cap. Never trust a client limit.
export async function payCapacity(store,companyId){
  const order=await store.activeOrder(companyId);
  if(!payEnabled(order))return {paid:false,limit:250}; // existing draft workspace
  const plan=plans.find(p=>p.id===order.plan);
  if(!plan)return {paid:false,limit:0};
  const contract=await store.companyDocument(companyId,contractKey(order.id));
  const saved=contract?.plan===order.plan?contract.employeeLimit:null;
  const limit=Number.isSafeInteger(saved)&&saved>0?saved:(plan.limit??Infinity);
  return {paid:true,limit};
}

export function overCapacity(limit,snapshot,workflow){
  const declared=workflow?.snapshotId===snapshot.id?Number(workflow?.profile?.headcount)||0:0;
  return Math.max(snapshot.rows.length,declared)>limit;
}
