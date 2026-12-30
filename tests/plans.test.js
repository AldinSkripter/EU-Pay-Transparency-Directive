import {previewGap,displayGap,compactGap} from '../shared/pay-preview.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {plans,paySeats,recommendPlan,planRange,annualSavingsPercent,obligation,upcomingDeadlines} from '../shared/plans.js';
import {reportingSchedule} from '../server/pay.js';
import {reportingPlan} from '../server/regulatory.js';

test('package prices: monthly equivalents match the prepaid annual price',()=>{
  assert.deepEqual(plans.map(p=>[p.id,p.monthly,p.annual,p.limit]),[['starter',66,790,99],['prepare',291,3490,149],['growth',541,6490,249],['scale',824,9890,999],['enterprise',1324,15890,null]]);
  for(const plan of plans){const saving=annualSavingsPercent(plan);assert.equal(saving,0);assert.equal(Math.round(plan.annual/12),plan.monthly);}
  assert.ok(plans.every((p,i)=>!i||(p.monthly>plans[i-1].monthly&&p.annual>plans[i-1].annual&&(p.limit===null||p.limit>plans[i-1].limit))));
});

test('size recommendation picks the smallest package that covers the headcount',()=>{
  const pick=n=>recommendPlan(n)?.id??null;
  assert.deepEqual(plans.map(p=>paySeats[p.id]),[2,5,10,Infinity,Infinity]);
  for(const [lo,hi,id] of [[1,99,'starter'],[100,149,'prepare'],[150,249,'growth'],[250,999,'scale'],[1000,100000,'enterprise']]){
    assert.equal(pick(lo),id);assert.equal(pick(hi),id);
  }
  assert.deepEqual([Infinity,0,-5,1.5,NaN].map(pick),[null,null,null,null,null]);
  assert.deepEqual(plans.map(p=>planRange(p)),[{from:1,to:99},{from:100,to:149},{from:150,to:249},{from:250,to:999},{from:1000,to:null}]);
});

test('Directive 2023/970 Art. 9(2)-(5) thresholds and first deadlines',()=>{
  assert.deepEqual(obligation(250),{band:'250+',reporting:true,frequencyYears:1,firstDue:'2027-06-07',referenceYear:2026});
  assert.deepEqual(obligation(249),{band:'150-249',reporting:true,frequencyYears:3,firstDue:'2027-06-07',referenceYear:2026});
  assert.equal(obligation(150).band,'150-249');
  assert.deepEqual(obligation(149),{band:'100-149',reporting:true,frequencyYears:3,firstDue:'2031-06-07',referenceYear:2030});
  assert.equal(obligation(100).band,'100-149');
  assert.deepEqual(obligation(99),{band:'<100',reporting:false,frequencyYears:null,firstDue:null,referenceYear:null});
  assert.equal(obligation(0),null);assert.equal(obligation(12.5),null);
});

test('upcoming deadlines follow the reporting rhythm',()=>{
  assert.deepEqual(upcomingDeadlines(300,3),[{due:'2027-06-07',referenceYear:2026},{due:'2028-06-07',referenceYear:2027},{due:'2029-06-07',referenceYear:2028}]);
  assert.deepEqual(upcomingDeadlines(200,3).map(d=>d.due),['2027-06-07','2030-06-07','2033-06-07']);
  assert.deepEqual(upcomingDeadlines(120,2),[{due:'2031-06-07',referenceYear:2030},{due:'2034-06-07',referenceYear:2033}]);
  assert.deepEqual(upcomingDeadlines(50),[]);
});

test('server reporting schedule and plan use the same rules as the pricing page',()=>{
  assert.deepEqual(reportingSchedule(180),{first_due:'2027-06-07',frequency_years:3,reference_year:2026});
  assert.deepEqual(reportingSchedule(60),{first_due:null,frequency_years:null,reference_year:null});
  assert.equal(reportingPlan('SI',2026,300,'authority').euMinimum.dueForReferenceYear,'2027-06-07');
  assert.equal(reportingPlan('SI',2027,300,'authority').euMinimum.dueForReferenceYear,'2028-06-07');
  assert.equal(reportingPlan('DE',2027,180,'authority').euMinimum.dueForReferenceYear,null,'150-249 report every third year');
  assert.equal(reportingPlan('AT',2029,180,'authority').euMinimum.dueForReferenceYear,'2030-06-07');
  assert.equal(reportingPlan('AT',2030,120,'authority').euMinimum.dueForReferenceYear,'2031-06-07');
  assert.equal(reportingPlan('AT',2026,80,'authority').euMinimum.firstDue,null);
});
test('pay gap preview compares exact cents before display rounding',()=>{
  assert.equal(previewGap('4200','4500').percent.toFixed(1),'6.7');
  assert.equal(previewGap('9500,10','10000').atLeastFive,false);
  assert.equal(previewGap('9500.00','10000').atLeastFive,true);
  assert.equal(previewGap('9499.90','10000').atLeastFive,true);
  assert.equal(previewGap('10500','10000').percent,-5);
  for(const v of ['','-1','1,000.00','123.456','xx'])assert.equal(previewGap(v,'100'),null);
  assert.equal(previewGap('12','0'),null);
});
test('calculator distinguishes equal pay, rounding, direction and threshold boundaries',()=>{
  const de=(a,b)=>displayGap(previewGap(a,b),'de-DE');
  assert.equal(de('4500','4500'),'0');
  assert.equal(de('4200','4500'),'≈ 6,666667');
  assert.equal(de('4499,99','4500'),'≈ 0,000222');
  assert.equal(de('4500,01','4500'),'≈ −0,000222');
  assert.equal(de('4275','4500'),'5');
  assert.equal(de('9500000.01','10000000'),'< 5');
  assert.equal(de('9499999.99','10000000'),'> 5');
  assert.equal(de('9999999.99','10000000'),'< 0,000001');
  assert.equal(displayGap(previewGap('12.5','20'),'en-GB'),'37.5');
});

test('dial rounds exact half cents symmetrically and preserves threshold direction',()=>{
  const dial=v=>compactGap(previewGap(v,'10000'),'de-DE');
  assert.equal(dial('9899.50'),'≈ 1,01');
  assert.equal(dial('10100.50'),'≈ −1,01');
  assert.equal(dial('9500.10'),'4,999');
  assert.equal(dial('9499.90'),'5,001');
  assert.equal(dial('9999.99'),'0,0001');
});
