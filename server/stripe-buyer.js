import {details,digest} from './pay-commercial.js';

// Bind both payment paths to the registered German company before taking payment.
export async function stripeBuyer(req,key,send){
 const {company,user}=req.session;
 const supplied=req.body.invoice||req.body.buyer;
 if(company.country!=='DE'||(supplied?.country!==undefined&&supplied.country!=='DE'))throw Error('MARKET_DISABLED');
 const info=details(req.body.invoice||req.body.buyer,company.country,true);
 if(!/^\d{5}$/.test(info.postal))throw Error('INVALID_COMPANY_DETAILS');
 const headers={Authorization:'Bearer '+key};
 const post=await send('https://api.stripe.com/v1/customers',{
   method:'POST',signal:AbortSignal.timeout(12000),
   headers:{...headers,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'buyer-'+digest([company.id,user.email,info])},
   body:new URLSearchParams({email:user.email,name:info.name,'address[line1]':info.street,
     'address[postal_code]':info.postal,'address[city]':info.city,'address[country]':info.country,
     ...(info.vat?{'tax_id_data[0][type]':'eu_vat','tax_id_data[0][value]':info.vat}:{})})
 });
 const customer=await post.json();
 if(!post.ok||!customer.livemode||!/^cus_\w+$/.test(customer.id))throw Error('BUYER_UNAVAILABLE');
 return customer.id;
}
export function attachBuyer(body,customer){
 if(!customer)return body;
 body.delete('customer_email');
 body.delete('tax_id_collection[enabled]');
 body.delete('billing_address_collection');
 body.set('customer',customer);
 return body;
}
