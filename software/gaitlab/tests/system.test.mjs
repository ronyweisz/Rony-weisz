import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Controller,rateOf,indexOf,scenario,held,walkPose,PERIOD,RECOMMENDED,checkPads,gap,STEP} from '../js/system-sim.js';
import {targetFrequency} from '../js/feedback.js';
const run=(c,ms,angle)=>{for(let t=0;t<ms;t+=STEP) c.step(STEP,angle)};
test('rates and their numbers match the firmware',()=>{
  assert.deepEqual([0,18,19,20,31,47].map(rateOf),[1,19,20,25,80,160]);
  for(let i=0;i<48;i++) assert.equal(indexOf(rateOf(i)),i);
});
test('one press is 5 Hz and takes 200 ms, never faster',()=>{
  const c=new Controller();
  run(c,100,90);assert.equal(rateOf(c.index),80);
  c.step(STEP,90);assert.equal(rateOf(c.index),85);
  run(c,1000,90);assert.equal(rateOf(c.index),110);
  run(c,5000,90);assert.equal(rateOf(c.index),160);
  run(c,10000,-90);assert.equal(rateOf(c.index),50);
});
test('zeroing reaches 80 Hz from any rate, in about 16 seconds',()=>{
  for(const start of [0,31,47]){
    const c=new Controller(start);c.zero();
    let n=0;while(!c.auto && n<30000){c.step(STEP,60);n+=STEP}
    assert.equal(rateOf(c.index),80);assert.ok(Math.abs(n-78*200)<=20,String(n));
  }
});
test('scenes are complete and the stimulation follows a slow bend but not a walk',()=>{
  for(const id of ['walk','slow','zero','full']){
    const s=scenario(id);
    for(const k of ['t','angle','target','hz','press']){assert.equal(s[k].length,s.duration/STEP+1);assert.ok(s[k].every(Number.isFinite),id+k)}
    const from=s.phases[0].type==='zero'?s.phases[0].end_ms/STEP:0;
    for(let i=from;i<s.t.length;i+=7) assert.equal(s.target[i],targetFrequency(s.angle[i]));
  }
  assert.ok(gap(scenario('slow'))<2);assert.ok(gap(scenario('walk'))>10);
});
test('the walk is smooth, periodic and never bends the knee backwards',()=>{
  let last=walkPose(0);
  for(let t=0;t<=PERIOD;t+=5){
    const p=walkPose(t);
    for(const s of ['right','left']){assert.ok(p[s].shank+p[s].thigh>=0,s+t);for(const k of ['shank','thigh','foot']) assert.ok(Math.abs(p[s][k]-last[s][k])<4,s+k+t)}
    last=p;
  }
  assert.ok(Math.abs(walkPose(0).right.shank-walkPose(PERIOD).right.shank)<1e-6);
  assert.equal(held(0).right.shank,0);
});
test('the recommended electrodes raise no problem, bad places do',()=>{
  const flat=(a,b)=>Math.hypot(a.up-b.up,a.face===b.face?a.side-b.side:22),change=(id,x)=>RECOMMENDED.map(p=>p.id===id?{...p,...x}:p),why=l=>checkPads(l,flat).map(p=>p.why);
  assert.deepEqual(why(RECOMMENDED),[]);
  assert.ok(why(change('1b',{up:15})).includes('touch'));assert.ok(why(change('2b',{up:4})).includes('hollow'));assert.ok(why(change('1b',{up:4})).includes('knee'));
  assert.ok(why(change('2b',{side:-5})).includes('aside'));assert.ok(why(change('1a',{up:26})).includes('high'));assert.ok(why(change('1a',{touches:true})).includes('device'));assert.ok(why(change('1a',{up:13,side:3})).includes('touch'));
});
test('the screen has no way to reach a device, and its files are kept for offline use',()=>{
  const code=['js/system-sim.js','js/system-scene.js','js/screens/system.js'].map(f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')).join('\n');
  assert.ok(!/bluetooth|980fc3|sensor\.js|writeValue/i.test(code));
  const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
  for(const f of ['assets/system.bin','vendor/three/three.js','assets/LICENSE-system.txt']){assert.ok(sw.includes(`'${f}'`),f);assert.ok(statSync(new URL('../'+f,import.meta.url)).size>100)}
  assert.ok(sw.includes("'system-scene','system-sim'") && existsSync(new URL('../vendor/three/LICENSE.txt',import.meta.url)));
  for(const f of ['server.mjs','start-windows.ps1']) assert.ok(readFileSync(new URL('../'+f,import.meta.url),'utf8').includes('.bin'),f);
});
test('the 3D data opens and holds the figure, the board and the sensor',()=>{
  const b=gunzipSync(readFileSync(new URL('../assets/system.bin',import.meta.url))),n=b.readUInt32LE(0),d=JSON.parse(b.subarray(4,4+n));
  for(const k of ['body','board_core','imu_base_leg','imu_lid']) assert.ok(d.meshes[k].i>100,k);
  for(const k of ['J1','J2','J3','J4','J5']) assert.equal(d.at[k].length,2);
});
