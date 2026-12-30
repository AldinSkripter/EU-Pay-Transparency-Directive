import {setTimeout as wait} from 'node:timers/promises';

const bases={
  lexware:'https://api.lexware.io/v1/',
  sevdesk:'https://my.sevdesk.de/api/v1/',
  butler:'https://webapp.buchhaltungsbutler.de/api/v1/',
  candis:'https://api.candis.io/v1/'
};
export const providers=Object.keys(bases);
export function reject(code,status=422){throw Object.assign(Error(code),{status});}
const check=(v,code='ACCOUNTING_RESPONSE')=>{if(!v)reject(code)};
const token=v=>typeof v==='string'&&/^[!-~]{1,2048}$/.test(v);
export function credentials(id,b){
  check(providers.includes(id),'ACCOUNTING_INPUT');
  if(id==='candis'){
    check(typeof b.inbox==='string'&&b.inbox.length<=254&&/^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)*candis\.io$/i.test(b.inbox),'ACCOUNTING_INBOX');
    if(b.key)check(token(b.key),'ACCOUNTING_INPUT');
    return {inbox:b.inbox,key:b.key||''};
  }
  check(token(b.key)&&(id!=='sevdesk'||b.key.length===32),'ACCOUNTING_INPUT');
  if(id==='butler'){
    check(token(b.client)&&!b.client.includes(':')&&token(b.secret),'ACCOUNTING_INPUT');
    return {key:b.key,client:b.client,secret:b.secret};
  }
  return {key:b.key};
}
const pageSize=50;
export function provider(id,c,send=fetch){
  const authorization=id==='sevdesk'?c.key:id==='butler'?'Basic '+Buffer.from(c.client+':'+c.secret).toString('base64'):'Bearer '+c.key;
  async function call(path,body){
    const headers={Authorization:authorization,Accept:'application/json','User-Agent':'Equitensa Finance'};
    if(id==='butler')body={api_key:c.key,...body};
    if(body&&!(body instanceof FormData)){
      headers['Content-Type']='application/json';
      body=JSON.stringify(body);
    }
    const r=await send(bases[id]+path,{method:body?'POST':'GET',headers,body,redirect:'error',signal:AbortSignal.timeout(18000)});
    if(!r.ok)reject([401,403].includes(r.status)?'ACCOUNTING_AUTH':r.status===429?'ACCOUNTING_RATE':'ACCOUNTING_REQUEST');
    const parts=[];let size=0;
    for await(const part of r.body){size+=part.length;check(size<=5*1024*1024);parts.push(part)}
    const data=JSON.parse(Buffer.concat(parts).toString());
    check(data&&typeof data==='object'&&(id!=='butler'||data.success===true));
    return data;
  }
  async function contacts(page,test=false){
    const limit=test?1:pageSize,offset=page*limit;
    if(id==='candis'){
      if(c.key)check((await call('organizations/info')).id);
      return {items:[],more:false};
    }
    let rows,more;
    if(id==='lexware'){
      const data=await call('contacts?customer=true&page='+page+'&size='+limit);
      check(Array.isArray(data.content));
      rows=data.content.map(v=>{
        const a=v.addresses?.billing?.[0]||{};
        return {source:v.id,name:v.company?.name||[v.person?.firstName,v.person?.lastName].filter(Boolean).join(' '),business:!!v.company,
          address:a.street,postalCode:a.zip,city:a.city,country:a.countryCode,vatId:v.company?.vatRegistrationId,email:v.emailAddresses?.business?.[0]||v.emailAddresses?.office?.[0]};
      });
      more=data.last===false;
    }else if(id==='butler'){
      const data=await call('settings/get/debtors',{limit,offset});
      check(Array.isArray(data.data));
      rows=data.data.map(v=>({source:v.postingaccount_number,name:v.name,address:v.street,postalCode:v.zip,city:v.city,country:v.country,email:v.email,vatId:v.sales_tax_id_eu}));
    }else{
      const data=await call('Contact?depth=1&category[id]=3&category[objectName]=Category&limit='+limit+'&offset='+offset);
      check(Array.isArray(data.objects));
      rows=data.objects.map(v=>({source:v.id,name:v.name||[v.surename,v.familyname].filter(Boolean).join(' '),business:!!v.name,vatId:v.vatNumber}));
      if(!test&&rows.length){
        // The address and email collections are separate in sevdesk.
        const list=async path=>{
          const result=[];
          for(let offset=0;offset<10000;offset+=500){
            const r=await call(path+'limit=500&offset='+offset);
            check(Array.isArray(r.objects));
            result.push(...r.objects);
            if(r.objects.length<500)return result;
          }
          reject('ACCOUNTING_LIMIT');
        };
        const addresses=await list('ContactAddress?embed=country&'),emails=await list('CommunicationWay?type=EMAIL&');
        for(const row of rows){
          const same=v=>String(v.contact?.id)===String(row.source);
          const a=addresses.find(same)||{};
          Object.assign(row,{address:a.street,postalCode:a.zip,city:a.city,country:a.country?.code||a.country?.code2,email:emails.find(same)?.value});
        }
      }
    }
    check(rows.length<=limit);
    return {items:rows,more:more??rows.length===limit};
  }
  async function transfer(d,file,bytes,account,record){
    const form=new FormData();
    form.set('file',new Blob([bytes],{type:file.mime}),file.filename);
    if(id==='butler'){
      const r=await call('receipts/upload',{file:bytes.toString('base64'),file_name:file.filename,type:'invoice outbound',
        invoice_number:d.number,date:d.issueDate,date_payment_due:d.dueDate,date_delivery:d.serviceDate,currency:'EUR',amount:(d.grossCents/100).toFixed(2),counterparty:d.customer.name});
      check(r.id_by_customer||r.filename);
      return String(r.id_by_customer||r.filename);
    }
    if(id==='lexware'){
      const found=await call('vouchers?voucherNumber='+encodeURIComponent(d.number));
      check(Array.isArray(found.content));
      if(found.content.some(v=>v.voucherNumber===d.number&&v.type==='salesinvoice'))reject('ACCOUNTING_DUPLICATE');
      await wait(550);
      const categoryId=d.taxTreatment==='small_business'?'f5c7fee8-f184-4e7a-ab04-8f7e7ad6c207':'8f8664a1-fd86-11e1-a21f-0800200c9a66';
      const r=await call('vouchers',{type:'salesinvoice',voucherNumber:d.number,voucherDate:d.issueDate,shippingDate:d.serviceDate,dueDate:d.dueDate,
        totalGrossAmount:d.grossCents/100,totalTaxAmount:d.taxCents/100,taxType:'gross',useCollectiveContact:true,contactName:d.customer.name,remark:d.customer.name,
        voucherItems:d.taxes.map(t=>({amount:(t.netCents+t.taxCents)/100,taxAmount:t.taxCents/100,taxRatePercent:Number(t.rate),categoryId}))});
      check(typeof r.id==='string'&&/^[a-zA-Z0-9-]+$/.test(r.id));
      await record(r.id);
      await wait(550);
      const attachment=await call('vouchers/'+r.id+'/files',form);
      check(attachment.id||attachment.fileId);
      return r.id;
    }
    check(id==='sevdesk');
    const upload=await call('Voucher/Factory/uploadTempFile',form);
    const filename=upload.objects?.filename;
    check(filename);
    const date=v=>v.split('-').reverse().join('.');
    const result=await call('Voucher/Factory/saveVoucher',{filename,voucher:{
      objectName:'Voucher',mapAll:true,voucherType:'VOU',creditDebit:'D',status:50,currency:'EUR',supplierName:d.customer.name,
      description:d.number,voucherDate:date(d.issueDate),deliveryDate:date(d.serviceDate),paymentDeadline:date(d.dueDate),
      taxRule:{id:d.taxTreatment==='small_business'?11:1,objectName:'TaxRule'}},
      voucherPosSave:d.taxes.map(t=>({objectName:'VoucherPos',mapAll:true,accountDatev:{id:Number(account),objectName:'AccountDatev'},
        taxRate:Number(t.rate),net:true,sumNet:t.netCents/100,sumGross:(t.netCents+t.taxCents)/100}))});
    const remote=(result.objects||result).voucher?.id;
    check(remote);
    return String(remote);
  }
  async function accounts(d){
    check(id==='sevdesk');
    const data=await call('ReceiptGuidance/forRevenue');
    check(Array.isArray(data.objects));
    const rule=d.taxTreatment==='small_business'?11:1;
    const rates={0:'ZERO',7:'SEVEN',19:'NINETEEN'};
    return data.objects.filter(a=>a.accountDatevId&&a.allowedTaxRules?.some(r=>Number(r.id)===rule&&
      d.taxes.every(t=>r.taxRates?.some(rate=>rate===rates[Number(t.rate)]||Number(rate)===Number(t.rate)))))
      .map(a=>({id:String(a.accountDatevId),label:a.accountNumber+' · '+a.accountName}));
  }
  return {contacts,transfer,accounts};
}
