import {parseDelimited,suggestMapping,mapImportRecord} from '../server/importer.js';
import {analyze,normalizeEmployee} from '../server/pay.js';
import {reportData,reportJson,reportXml,reportText,reportCsv,reportPdf} from '../server/reports.js';
import {readFileSync} from 'node:fs';
const parsed=parseDelimited(readFileSync('tests/fixtures/pay-golden-20.csv','utf8'));
const {mapping}=suggestMapping(parsed.headers);
const normalize=r=>normalizeEmployee(r,'test','test');
const records=parsed.rows.map(r=>mapImportRecord(r,mapping));
const rows=records.map(normalize);
const company={name:'Golden',country:'DE'};
const snapshot=(audience,rowsIn=rows)=>({id:'s',audience,rows:rowsIn,reporting_year:2026});
import test from 'node:test';
import assert from 'node:assert/strict';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';

for(const country of ['DE','AT','SI'])test(country+' golden control, see fixtures/pay-golden-20.md',()=>{
  const indicators=reportData({...company,country},snapshot('authority')).article9;
  assert.equal(indicators.map(i=>i.letter).join(''),'abcdefg');
  const [a,b,c,d,e,f,g]=indicators.map(i=>i.values);
  assert.deepEqual([a,b,c,d,e],[
    {hourly:3.333333,annual:3.157895},{hourly:40,annual:40},
    {hourly:3.333333,annual:3.296703},{hourly:40,annual:57.142857},
    {male_percent:80,female_percent:60}
  ]);
  assert.deepEqual(f.map(q=>[q.count,q.male_percent,q.female_percent,q.annual_count,q.annual_male_percent,q.annual_female_percent]),
    [[5,40,60,5,40,60],[5,60,40,5,60,40],[5,40,60,5,40,60],[5,60,40,5,60,40]]);
  assert.deepEqual(g.map(r=>[r.category,r.base_gap_hourly,r.base_gap_annual,r.variable_gap_hourly,r.variable_gap_annual,r.mean_gap_hourly]),
    [['A',0.869565,0.869565,40,40,4],['B',-1.935484,-1.935484,40,40,2.857143]]);
  const full=analyze(rows,{suppress:false});
  assert.deepEqual(full.groups.map(r=>[r.median_gap,r.annual_median_gap,r.median_variable_gap,r.annual_median_variable_gap]),[[4,4,50,50],[2.857143,2.857143,50,50]]);
  assert.deepEqual(full.recipient_medians,{male:{annual:4000,hourly:3.5},female:{annual:3500,hourly:2.5}});
  const odd=analyze(rows.slice(0,19),{suppress:false});
  for(const bands of [odd.quartiles,odd.annual_quartiles])
    assert.deepEqual(bands.map(q=>[q.count,q.male_percent]),[[4,50],[5,40],[5,60],[5,40]]);
});

test('missing comparison and invalid working time',()=>{
  for(const gender of ['F','M']){
    const one=snapshot('internal',rows.filter(r=>r.gender===gender));
    assert.match(reportText(company,one),/Keine Vergleichsgruppe \(nur ein Geschlecht vorhanden\)/);
    assert.doesNotMatch(reportText(company,one),/NaN|Infinity/);
    assert.ok(reportData(company,one).groups.every(g=>g.mean_gap===null));
  }
  for(const key of ['hours_per_week','paid_hours_annual'])
    for(const value of [undefined,null,'',' ',0,-1])
      assert.throws(()=>normalize({...records[0],[key]:value}),/INVALID_.*HOURS/);
});

test('Article 10 numerical condition before rounding',()=>{
  for(const [female,expected] of [[95001,false],[95000,true],[94999,true],[95000.0000001,false]]){
    const sample=rows.slice(0,10).map((r,i)=>normalize({...records[i],base_annual:r.gender==='M'?100000:female,bonuses_annual:0}));
    assert.equal(analyze(sample).groups[0].review_required,expected);
  }
});

import {assessmentJson,assessmentXml,assessmentCsv,assessmentPdf} from '../server/assessment.js';
async function pdfText(c,s,render=reportPdf){
  const task=getDocument({data:new Uint8Array(await render(c,s)),isEvalSupported:false});
  try{
    const doc=await task.promise,pages=[];
    for(let i=1;i<=doc.numPages;i++){
      const text=(await (await doc.getPage(i)).getTextContent()).items.map(t=>t.str).join(' ').replace(/\s+/g,' ');
      assert.ok(text.includes('Berechnungsgrundlage: Richtlinie (EU) 2023/970 (EU-Standardmethodik · Vorbehaltlich nationaler Durchführungsbestimmungen in DE/AT/SI)'),text.slice(-260));
      pages.push(text);
    }
    assert.ok(pages.length);
    return pages;
  }finally{await task.destroy()}
}
test('every page has the transition notice for each country',async()=>{
  for(const country of ['DE','AT','SI'])await pdfText({...company,country},snapshot('internal'));
});

for(const audience of ['workers','public'])test(audience+' exports invariant to protected pay, including historic totals',async()=>{
  const make=rs=>({...snapshot(audience,rs),history:[{year:2025,rows:rs}]});
  const first=make(rows.slice(1)),second=make([normalize({...records[1],base_annual:987654,bonuses_annual:123456}),...rows.slice(2)]);
  const data=reportData(company,first);
  if(audience==='workers'){
    assert.equal(data.groups[0].male_count,null);
    assert.equal(data.groups[0].female_count,null);
    assert.equal(data.groups[1].mean_gap,2.857143);
  }
  assert.equal(data.article9[0].values.hourly,null);
  const exports=[reportJson,reportXml,reportCsv,reportText,pdfText];
  if(audience==='workers')exports.push(assessmentJson,assessmentXml,assessmentCsv,(c,s)=>pdfText(c,s,assessmentPdf));
  for(const render of exports){
    const before=await render(company,first),after=await render(company,second);
    assert.ok(JSON.stringify(before)===JSON.stringify(after),render.name);
    assert.doesNotMatch(String(after),/987654|123456|NaN|Infinity/);
  }
});
