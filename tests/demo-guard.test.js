import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {createApp,acceptance} from './contract-fixture.js';
import {MemoryStore} from '../server/store.js';

async function marked(response,label){
  assert.equal(response.status,200);
  const task=getDocument({data:new Uint8Array(await response.arrayBuffer()),isEvalSupported:false});
  try{
    const pdf=await task.promise;
    assert.ok(pdf.numPages>0);
    for(let i=1;i<=pdf.numPages;i++){
      const {items}=await (await pdf.getPage(i)).getTextContent();
      const mark=items.find(item=>item.str===label);
      assert.ok(mark,'watermark on page '+i+' '+items.slice(-3).map(x=>x.str));
      assert.ok(Math.abs(mark.transform[1])>10,'large diagonal text');
    }
  }finally{await task.destroy()}
}
for(const country of ['DE'])test(country+' free demo keeps built-in payroll, blocks alternate exports and marks PDFs',async t=>{
  const store=new MemoryStore(),server=createApp({demo:true,store,secret:'t'.repeat(64)}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close()});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const call=(path,body)=>fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
  for(const disabled of ['AT','SI'])assert.equal((await call('demo',{country:disabled})).status,400);
  const login=await call('demo',{country,demoOnly:false});
  cookie=login.headers.get('set-cookie').split(';')[0];
  const me=await (await call('me')).json();
  assert.equal(me.company.demoOnly,true);
  for(const path of ['import','import/preview','pay-imports','payroll/stage','payroll/finalize','integrations/keys','national-report/document','finance/datev','finance/einvoice-preview','finance/documents/example/issue']){
    const r=await call(path,{country,demo:false,format:'zugferd',csv:'fake'});
    assert.equal(r.status,403,path);
  }
  for(const format of ['xml','json','csv','xlsx','txt','html','%63sv','pdf?prepared=true']){
    assert.equal((await call('reports/'+format)).status,403,format);
  }
  assert.equal(store.snapshots.length,1);
  assert.equal(store.snapshots[0].source,'synthetic-demo');
  for(const type of ['report','assessment']){
    const pdf=await call('reports/pdf?year=2026&type='+type);
    await marked(pdf,'MUSTER / DEMO – NICHT RECHTSGÜLTIG');
    assert.equal((await call('pay-report-archive/'+pdf.headers.get('x-report-id'))).status,403);
  }
  const sub=await call('finance/demo-subscription',{...acceptance(country,true),revision:0,plan:'finance_pro',interval:'monthly',paidSeats:3,accepted:true});
  assert.equal(sub.status,200);
  assert.equal((await call('finance/datev',{})).status,403);
  for(const format of ['xrechnung','zugferd','eslog','ebinterface','ubl']){
    assert.equal((await call('finance/einvoice-preview',{format})).status,403);
  }
  let revision=(await sub.json()).state.revision;
  async function save(path,data){
    const r=await call('finance/'+path,{...data,revision});
    assert.ok(r.ok,await r.clone().text());
    const result=await r.json();revision=result.state.revision;return result.result;
  }
  const vatId={DE:'DE123456789',AT:'ATU12345678',SI:'SI12345678'}[country];
  const profile={country,name:'Sample',address:'Street 1',postalCode:'1000',city:'Town',vatId};
  await save('settings',{...profile,confirmCountry:true,iban:'DE89370400440532013000',accent:'#315eac'});
  const contact=await save('contacts',{...profile,name:'Buyer',business:false,publicBody:false,vatId:''});
  for(const kind of ['invoice','offer']){
    const d=await save('documents',{kind,contactId:contact.id,issueDate:'2026-01-01',serviceDate:'2026-01-01',dueDate:'2026-02-01',
      lines:Array.from({length:35},()=>({description:'Consulting',quantity:'1',unitPrice:'100',unit:'h',rate:{DE:'19',AT:'20',SI:'22'}[country]}))});
    const path='documents/'+d.id;
    await marked(await call('finance/'+path+'/pdf'),'MUSTER – DEMO');
    const issued=await save(path+'/issue',{confirm:true,taxScopeConfirmed:true});
    assert.equal(issued.originals.length,1);
    await marked(await call('finance/'+path+'/originals/'+issued.originals[0].id),'MUSTER – DEMO');
  }
});
