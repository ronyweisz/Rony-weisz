import test from 'node:test';
import assert from 'node:assert/strict';
import {agreement,repeatedAgreement,box} from '../js/stats.js';
import {autoSync,manualSync,correct,matchLag} from '../js/sync.js';
import {gaitMeasures,symmetry} from '../js/gait.js';
import {interpolator,quantile,sd} from '../js/signal.js';
import {truth,PLAN} from '../js/demo-model.js';
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<=e,`${a} is not ${b} (within ${e})`);

test('error measures on a hand-checked set',()=>{
  // errors: 1, -1, 2, 0, 3
  const s=agreement([[11,10],[19,20],[32,30],[40,40],[53,50]].map(([imu,video])=>({imu,video})));
  near(s.bias,1);near(s.sd,Math.sqrt(2.5));near(s.rmse,Math.sqrt(3));near(s.mae,1.4);near(s.medae,1);near(s.maxae,3);
  near(s.loa_low,1-1.96*Math.sqrt(2.5));near(s.r2,1-15/1000);near(s.r,0.996615895540124) // numpy.corrcoef

});
test('a constant offset keeps r at 1 but not R² or the bias',()=>{
  const s=agreement([1,2,3,4,5].map(v=>({imu:v+10,video:v})));
  near(s.r,1);near(s.bias,10);near(s.rmse,10);assert.ok(s.r2<0);
});
test('repeated measures: textbook one-way ANOVA components',()=>{
  // groups 1..3 / 3..5 / 5..7: MSW=1, MSB=12, n0=3, between=11/3
  const s=repeatedAgreement({a:[1,2,3],b:[3,4,5],c:[5,6,7]});
  near(s.bias,4);near(s.sd_within,1);near(s.sd_between**2,11/3);near(s.sd_total**2,14/3);
  near(s.ci_high-4,4.303*2/Math.sqrt(3),1e-6);
});
test('quantiles and box',()=>{near(quantile([1,2,3,4],.25),1.75);const b=box([1,2,3,4,100]);assert.equal(b.outside,1);assert.equal(b.high,4)});
test('interpolation never bridges a gap',()=>{
  const f=interpolator([0,10,100,110],[0,10,100,110],50);
  near(f(5),5);assert.ok(Number.isNaN(f(50)));near(f(105),105);assert.ok(Number.isNaN(f(200)));
});
function signals({offset=0,ppm=0,noise=0,bias=0}={}){
  let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647-.5};
  const imu={t:[],v:[]},video={t:[],v:[]},end=PLAN.at(-1).end_ms;
  for(let x=0;x<=end;x+=10){imu.t.push(x);const seen=x+offset+ppm*(x-4000);imu.v.push(truth(seen)+bias+rnd()*noise)}
  for(let x=0;x<=end;x+=1000/60){video.t.push(x);video.v.push(truth(x)+rnd()*noise)}
  return {imu,video};
}
for(const [offset,ppm] of [[0,0],[37,0],[-85,0],[60,.0015]]) test(`sync finds ${offset} ms and a drift of ${ppm*6e4} ms/min`,()=>{
  const {imu,video}=signals({offset,ppm,noise:2,bias:3});
  for(const phases of [PLAN,[]]){
    const s=autoSync(imu,video,phases);
    assert.ok(s.ok && s.drift_known,JSON.stringify(s.events));
    near(correct(s,4000),4000+offset,3);near(s.drift*6e4,ppm*6e4,12);
    const mid=12000;near(correct(s,mid),mid+offset+ppm*(mid-4000),6);
  }
});
test('no kicks in the video: sync refuses instead of guessing',()=>{
  const {imu,video}=signals();
  const s=autoSync(imu,{t:video.t,v:video.v.map(()=>0)},PLAN);
  assert.equal(s.ok,false);near(correct(s,500),500);
});
test('manual sync from marked pairs',()=>{
  const s=manualSync([{place:'start',imu:3000,video:3040},{place:'start',imu:3800,video:3842},{place:'end',imu:20000,video:20060}]);
  near(s.offset_ms,41);near(s.drift_ms,19);assert.equal(s.events[0].spread,2);
});
test('stride time, cadence and range on a known sine',()=>{
  const t=[],v=[];for(let x=0;x<20000;x+=10){t.push(x);v.push(5+30*Math.sin(2*Math.PI*x/1100))}
  const g=gaitMeasures(t,v),of=k=>g.items.find(i=>i.key===k).value;
  near(of('stride_time'),1.1,.005);near(of('cadence'),120/1.1,.5);near(of('range'),60,.1);near(of('vmax'),30*2*Math.PI/1.1,3);
  near(symmetry(1.1,1),9.52,.01);
});
