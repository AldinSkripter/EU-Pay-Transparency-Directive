import {calculateFinance,financePdf} from './finance.js';
import {validatedEinvoice} from './finance-einvoice.js';
import {paymentPayload} from './finance-qr.js';

export const issuerFields=['name','address','postalCode','city','director','taxId','vatId','bank','iban','bic','email','phone'];
const check=(condition,code)=>{if(!condition)throw Error(code)};
export function validateIssuer(data){
  const issuer={country:'DE'};
  for(const k of issuerFields){
    const optional=['director','vatId','bank','bic'].includes(k);
    const v=data?.[k]??'';
    check(typeof v==='string'&&(optional||v.trim())&&v.length<=120&&!/[\x00-\x1f]/.test(v),'ISSUER_'+k);
    issuer[k]=v.trim();
  }
  issuer.iban=issuer.iban.replaceAll(' ','').toUpperCase();
  check((!issuer.vatId||/^DE\d{9}$/.test(issuer.vatId))&&(!issuer.bic||/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(issuer.bic))&&/^[^\s@<>]+@[^\s@<>]+\.\w+$/.test(issuer.email),'ISSUER_INVALID');
  paymentPayload({kind:'invoice',number:'TEST',grossCents:100},issuer,'DE');
  return issuer;
}
export const dateOf=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date(t*1000));
export function documentInput(i,issuer){
  const p=validateIssuer(issuer),country=i.customer.country,sl=country==='SI',rc=country!=='DE';
  check(['DE','AT','SI'].includes(country)&&i.customer.email&&i.number,'INCOMPLETE');
  check(!rc||(p.vatId&&i.verified&&i.customer.vatId?.startsWith(country)),'VAT_REVIEW');
  const taxTreatment=rc?'eu_b2b_services':'small_business';
  const totals=calculateFinance([{description:i.description,quantity:'1',unit:'Stk.',unitPrice:(i.net/100).toFixed(2),rate:'0'}],'DE',taxTreatment);
  check(totals.grossCents===i.gross&&totals.netCents===i.net,'TAX_MISMATCH');
  const note=['Equitensa – ein Produkt von JDAxis.de',rc?'':'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.',rc?(sl?'Obrnjena davčna obveznost · Reverse Charge · člen 196 Direktive 2006/112/ES':'Steuerschuldnerschaft des Leistungsempfängers / Reverse Charge gemäß Art. 196 MwStSystRL'):'',
    i.paid&&i.stripe?(sl?'Plačano prek Stripe. Ne plačajte ponovno.':'Bezahlt über Stripe. Bitte nicht erneut überweisen.'):i.paid?(sl?'Plačano. Ne plačajte ponovno.':'Bezahlt. Bitte nicht erneut überweisen.'):(sl?'Sklic: ':'Verwendungszweck: ')+i.number].filter(Boolean).join('\n');
  const d={...totals,kind:'invoice',status:'issued',demo:false,number:i.number,reference:i.reference,customer:{...i.customer,business:true},
    issueDate:i.issue,dueDate:i.due,serviceDate:i.start,note,taxTreatment,einvoice:{contactName:p.director||p.name,contactPhone:p.phone},
    taxEvidence:{smallBusinessConfirmed:!rc,vatVerified:i.verified,reference:i.evidence,checkedOn:i.issue,generalRuleConfirmed:i.verified}};
  p.accent='#6542d8';
  p.design={template:'signature',tableStyle:'contrast',paymentQr:!i.paid};
  p.footer=[[p.bank,p.bic&&'BIC '+p.bic].filter(Boolean).join(' · '), (p.director||p.name)+' · '+p.phone,(sl?'Davčna številka':'Steuernummer')+' · '+p.taxId].join('\n');
  return {d,p,country};
}
export async function renderSubscription(i,issuer){
  const {d,p,country}=documentInput(i,issuer);
  const format={DE:'xrechnung',AT:'ebinterface',SI:'eslog'}[country];
  const options={seller:'DE',paid:!!i.paid};
  const pdfFactory=()=>financePdf(d,p,country,{pdfa:true,seller:'DE'});
  const xml=await validatedEinvoice(d,p,country,format,pdfFactory,options);
  const pdf=(await validatedEinvoice(d,p,'DE','zugferd',pdfFactory,options)).bytes;
  return {pdf:pdf.toString('base64'),xml:xml.bytes.toString('base64'),format};
}
