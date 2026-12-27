import test from 'node:test';
import assert from 'node:assert/strict';
import {stages,month,planned,progress,active,today} from '../js/center.js';
const t=(person,status,extra={},date='2026-12-20')=>({meta:{person,local_date:date},derived:{review:{status},...extra}});
test('stages count what passed, and rejected trials need no work',()=>{
  const list=[t('P01','approved',{pose:{},summary:{sync:true}}),t('P01','pending',{pose:{}}),t('P02','rejected')];
  const s=stages(list,()=>false);
  assert.equal(active(list).length,2);
  assert.deepEqual(s.map(x=>[x.id,x.count,x.total,x.rest.length]),[['analysed',2,2,0],['synced',1,2,1],['approved',1,2,1],['saved',0,2,2]]);
});
test('a month starts on Sunday and is made of whole weeks',()=>{
  const m=month(2026,11); // 1 December 2026 is a Tuesday
  assert.equal(m.indexOf('2026-12-01'),2);assert.equal(m.length%7,0);assert.equal(m.filter(Boolean).length,31);
  assert.equal(month(2028,1).filter(Boolean).length,29);
});
test('a planned trial is done only by the same subject on the same day',()=>{
  const plan=[{id:'b',date:'2026-12-21',time:'',subject:'P01'},{id:'a',date:'2026-12-20',time:'10:00',subject:'P01'},{id:'c',date:'2026-12-20',time:'09:00',subject:''}];
  assert.deepEqual(planned(plan,[t('P01','pending')]).map(p=>[p.id,p.done]),[['c',false],['a',true],['b',false]]);
});
test('goal: only approved trials, and extra repeats do not replace a missing subject',()=>{
  const list=[...Array(5)].map(()=>t('P01','approved')).concat(t('P02','approved'),t('P03','pending'));
  const p=progress({subjects:3,trials:2,date:today()},list);
  assert.deepEqual([p.have,p.need,p.complete,p.days],[3,6,1,0]);
  assert.equal(progress(null,list),null);
});
