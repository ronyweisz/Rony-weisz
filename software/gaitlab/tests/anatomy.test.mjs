import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {NERVES,MUSCLES,GAIT_PHASES,SPECIMEN,activeAt,nervesOf,phaseAt} from '../js/anatomy.js';
import {nerveMap,shown} from '../js/nerve-map.js';

test('nerves and muscles refer to each other consistently, in both languages',()=>{
  for(const [k,m] of Object.entries(MUSCLES)) assert.ok(NERVES[m.nerve]?.muscles.includes(k),k);
  for(const [k,n] of Object.entries(NERVES)){
    for(const m of n.muscles) assert.equal(MUSCLES[m]?.nerve,k);
    if(n.parent) assert.ok(NERVES[n.parent],k);
    for(const t of [n.name,n.skin,n.course,n.note].filter(Boolean)) assert.ok(t.he && t.en,k);
  }
  for(const s of SPECIMEN) assert.ok((s.muscle?MUSCLES[s.muscle]:s.nerve?NERVES[s.nerve]:s.name) && (s.d||s.line),s.id);
});
test('every nerve and muscle is drawn in at least one view',()=>{
  const a=shown('side'),b=shown('back');
  for(const k of Object.keys(NERVES)) assert.ok([...a.nerves,...b.nerves].includes(k),k);
  for(const k of Object.keys(MUSCLES)) assert.ok([...a.muscles,...b.muscles].includes(k),k);
  const svg=nerveMap('side',{layers:{nerves:true,muscles:true,bones:true},lit:{nerves:new Set(['tibial']),muscles:new Set()},names:k=>k,english:true,label:'x'});
  assert.ok(!/undefined|NaN/.test(svg));
});
test('gait phases cover the cycle and give the expected muscles',()=>{
  assert.equal(GAIT_PHASES[0][0],0);assert.equal(GAIT_PHASES.at(-1)[1],100);
  GAIT_PHASES.slice(1).forEach((p,i)=>assert.equal(p[0],GAIT_PHASES[i][1]));
  assert.equal(phaseAt(100)[2].en,'Terminal swing');
  assert.deepEqual(nervesOf(activeAt(80)),['deepFibular']);          // foot lift in swing
  assert.deepEqual(nervesOf(activeAt(45)),['tibial']);               // calf before push-off
  assert.ok(activeAt(100).includes('quadriceps'));
});
test('the offline list names every module and only files that exist',()=>{
  const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8'),root=new URL('../',import.meta.url);
  const list=new Function('return '+sw.match(/const FILES=(\[[\s\S]*?\]);\n/)[1])();
  for(const f of list) assert.ok(existsSync(new URL(f,root)),f);
  for(const d of ['js','js/screens']) for(const f of readdirSync(new URL(d,root)).filter(f=>f.endsWith('.js'))) assert.ok(list.includes(d+'/'+f),d+'/'+f);
});
