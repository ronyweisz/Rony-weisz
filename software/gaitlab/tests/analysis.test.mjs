import test from 'node:test';
import assert from 'node:assert/strict';
import {analyse,loadTrial} from '../js/analysis.js';
import {imuTable,frameTable,swingAxis,shankAngle} from '../js/timing.js';
import {DEFAULTS} from '../js/settings.js';
import {truth,body,PLAN} from '../js/demo-model.js';
import {STEP,readPose,poseTable} from '../js/posemodel.js';
import {simulate,targetFrequency} from '../js/feedback.js';
const near=(a,b,e)=>assert.ok(Math.abs(a-b)<=e,`${a} is not ${b} (within ${e})`);
const D=Math.PI/180;
// A sensor strapped at an awkward angle; pitch and roll as the firmware sends them.
const e1=[.98,.1,.1719],e2raw=[.1,.3,-.9],dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),unit=a=>a.map(x=>x/Math.sqrt(dot(a,a)));
const u1=unit(e1),u2=unit(e2raw.map((x,i)=>x-dot(e2raw,u1)*u1[i]));
const pr=a=>{const g=u1.map((x,i)=>x*Math.cos(a*D)+u2[i]*Math.sin(a*D));return {pitch:-Math.asin(g[0])/D,roll:Math.atan2(g[1],g[2])/D}};
const calibration={still:u1,axis:swingAxis(u1,u1.map((x,i)=>x*Math.cos(60*D)+u2[i]*Math.sin(60*D)))};
async function trial({offset=40,direction='right',phases=PLAN,drop}={}){
  const rows=[],end=25000,times=[],t=[];
  for(let x=0,k=0;x<=end;x+=10,k++){
    if(drop && x>drop[0] && x<drop[1]) continue;
    const {pitch,roll}=pr(truth(x+offset)+2);
    rows.push({t:x,arrival:x,ms:x+5000,index:k&255,yaw:0,pitch,roll,shank:shankAngle(calibration,pitch,roll),missing:0,errors:0});
  }
  for(let x=0;x<=end;x+=1000/60){times.push(x);t.push(x)}
  const meta={leg:'R',walking_direction_in_image:direction,video_width:1280,video_height:720,target_fps:60,actual_fps:60,calibration,phases:phases||undefined};
  const raw=await loadTrial({id:'x',meta,files:[['x_imu.csv',new Blob([imuTable(rows)])],['x_frames.csv',new Blob([frameTable(times,t,rows)])]]});
  const p=new Float32Array(times.length*STEP);
  times.forEach((x,r)=>{const b=body(x).near;['hip','knee','ankle','heel','toe'].forEach((n,q)=>{const k=r*STEP+15+q*3,px=b[n][0]/(16/9);p[k]=direction==='left'?1-px:px;p[k+1]=b[n][1];p[k+2]=.95})});
  return {raw,pose:{i:Int32Array.from(times.keys()),p,edited:{}}};
}
for(const direction of ['right','left']) test('the whole chain recovers the known offset and bias, walking '+direction,async()=>{
  const {raw,pose}=await trial({direction}),a=analyse(raw,{pose},DEFAULTS);
  near(a.sync.offset_ms,40,3);near(a.stats.bias,2,.15);near(a.stats.sd,0,.4);near(a.standImu,2,.05);
  assert.ok(a.stats.n>700);assert.ok(a.before.rmse>a.stats.rmse+3,'sync must improve the error');
  near(a.gait.items.find(i=>i.key==='stride_time').value,1.12,.01);assert.equal(a.quality.level,'pass');
});
test('auto direction gives the same result',async()=>{
  const {raw,pose}=await trial({direction:'left'});raw.meta.walking_direction_in_image='right';
  near(analyse(raw,{pose},{...DEFAULTS,direction:'auto'}).stats.bias,2,.15);
});
test('a file of the first app, without phases, is analysed between the kicks',async()=>{
  const {raw,pose}=await trial({phases:null}),a=analyse(raw,{pose},DEFAULTS);
  assert.equal(a.basis,'between-kicks');near(a.stats.bias,2,.3);
});
test('no video analysis: not assessed, and no error numbers',async()=>{
  const {raw}=await trial(),a=analyse(raw,{},DEFAULTS);
  assert.equal(a.quality.level,'na');assert.equal(a.stats.n,0);
});
test('lost samples are counted and never bridged',async()=>{
  const {raw,pose}=await trial({drop:[10000,11000]}),a=analyse(raw,{pose},DEFAULTS);
  assert.equal(a.imu.lost,99);assert.equal(a.pairs.filter(p=>p.t>10100 && p.t<10950).length,0);assert.equal(a.quality.level,'warn');
});
test('low confidence and jumps are rejected; a manual point is used',async()=>{
  const {raw,pose}=await trial();
  pose.p[600*STEP+15+2*3+2]=.1;pose.p[700*STEP+15+2*3]+=.2;
  let a=analyse(raw,{pose},DEFAULTS);assert.equal(a.video.why[600],'confidence');assert.equal(a.video.valid[700],false);
  pose.edited={600:{Rankle:[pose.p[600*STEP+21],pose.p[600*STEP+22]]}};
  a=analyse(raw,{pose},DEFAULTS);assert.equal(a.video.valid[600],true);
  const back=readPose(poseTable(pose,raw.frames,a.video));near(back.p[900*STEP+15],pose.p[900*STEP+15],1e-4);
});
test('feedback simulation: firmware mapping, and blocked on missing data',()=>{
  assert.deepEqual([-60,-30,0,45,90].map(targetFrequency),[50,65,80,120,160]);
  const s=simulate([0,300,600,900],[0,45,NaN,90]);
  assert.deepEqual(s.log.map(x=>x.frequency_hz),[80,120,160]);assert.equal(s.blocked[0].reason,'no-angle');
});
