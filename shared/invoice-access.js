// Stripe dates are UTC seconds. Never calculate a new grace period on retries.
export function invoiceAccess(row, now=Date.now()){
  const pending=row?.status==='awaiting_payment'||(row?.status==='pending'&&row?.checkout_id?.startsWith('in_'));
  if(!pending)return {};
  const due=Number(row.invoice_due);
  const until=Number.isSafeInteger(due)&&due>0?(due+3*86400)*1000:0;
  return {paymentStatus:now<until?'PENDING_PAYMENT':'PAYMENT_REQUIRED',accessUntil:until||null};
}
export function payEnabled(row){
  return ['active','sandbox_active'].includes(row?.status)||invoiceAccess(row).paymentStatus==='PENDING_PAYMENT';
}
