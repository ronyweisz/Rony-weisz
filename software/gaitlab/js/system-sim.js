// The whole system as numbers: how the leg moves, and what the controller and the TENS would do. Nothing is sent anywhere.
// The rules are those of the firmware (imu_bridge): it changes the frequency only by pressing the RATE buttons of the TENS.
import {targetFrequency} from './feedback.js';
export const PERIOD=1120,PRESS=100,TOP=47,ZERO=31; // one press is 100 ms down and 100 ms up; 48 rates; 31 is 80 Hz
export const rateOf=i=>i<20?i+1:20+5*(i-19);
export const indexOf=hz=>hz<=20?hz-1:19+(hz-20)/5;
export class Controller{
  constructor(index=ZERO){this.index=index;this.queue=[];this.auto=true;this.phase=0;this.dir=0;this.wait=0}
  zero(){this.queue=[...Array(TOP).fill(-1),...Array(ZERO).fill(1)];this.auto=false} // down to the first rate, then up to 80 Hz
  // One step of `ms`. The rate changes when the button is released.
  step(ms,angle){
    this.target=this.auto?indexOf(targetFrequency(angle)):ZERO;
    if(this.wait>0){
      const before=this.wait;this.wait-=ms;
      if(before>PRESS && this.wait<=PRESS){this.index=Math.max(0,Math.min(TOP,this.index+this.dir));this.dir=0}
    }
    if(this.wait<=0){
      this.wait=0;
      if(this.queue.length) this.dir=this.queue.shift();
      else{this.auto=true;this.dir=Math.sign(this.target-this.index)}
      if(this.dir) this.wait=2*PRESS;
    }
    return this.dir;
  }
}
// ---------- movement ----------
// One gait cycle from heel strike to heel strike, in degrees: typical healthy walking, rounded from the general shape of published curves.
// An illustration, not a measurement. thigh: positive with the knee forward. foot: against the floor, positive with the heel up.
const THIGH=[[0,24],[.1,22],[.2,14],[.3,5],[.4,-4],[.5,-11],[.6,-6],[.7,10],[.8,22],[.9,27]];
const KNEE=[[0,4],[.07,11],[.14,18],[.25,12],[.36,5],[.42,5],[.5,12],[.6,36],[.68,58],[.73,61],[.8,50],[.9,18],[.96,5]];
const FOOT=[[0,-19],[.05,-9],[.1,-1],[.14,0],[.34,0],[.4,3],[.5,18],[.6,54],[.66,62],[.74,46],[.83,14],[.92,-14]];
const curve=keys=>p=>{ // smooth and periodic
  p-=Math.floor(p);
  const n=keys.length,k=keys.findLastIndex(f=>f[0]<=p),at=i=>{const w=Math.floor(i/n);return [keys[i-w*n][0]+w,keys[i-w*n][1]]},[a,b,c,d]=[-1,0,1,2].map(i=>at(k+i));
  const s=c[0]-b[0],u=(p-b[0])/s,m1=(c[1]-a[1])/(c[0]-a[0])*s,m2=(d[1]-b[1])/(d[0]-b[0])*s;
  return b[1]*(2*u**3-3*u*u+1)+m1*(u**3-2*u*u+u)+c[1]*(3*u*u-2*u**3)+m2*(u**3-u*u);
};
const thigh=curve(THIGH),knee=curve(KNEE),foot=curve(FOOT);
const leg=p=>({shank:knee(p)-thigh(p),thigh:thigh(p),foot:foot(p)}); // shank: 0 when standing, positive with the ankle behind the knee
const mix=(a,b,w)=>({shank:a.shank+(b.shank-a.shank)*w,thigh:a.thigh+(b.thigh-a.thigh)*w,foot:a.foot+(b.foot-a.foot)*w});
const STAND={shank:0,thigh:0,foot:0};
// A shank angle held on purpose: the foot leaves the floor and the thigh helps a little.
export const held=a=>({right:{shank:a,thigh:a>0?a*.14:-a*.75,foot:a>0?a*.8:a*.7},left:STAND});
const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
const S=1000;
export const walkPose=t=>{const p=t/PERIOD;return {right:leg(p),left:leg(p+.5)}};
const PARTS={
  zero:{ms:17*S,pose:()=>held(0)},
  slow:{ms:24*S,pose:t=>held(32*(1-Math.cos(2*Math.PI*t/(12*S))))},
  walk:{ms:14*S,pose:t=>{const w=ease(t/900)*(1-ease((t-13.1*S)/900)),q=walkPose(t);return {right:mix(STAND,q.right,w),left:mix(STAND,q.left,w)}}}};
export const SCENES={walk:['walk'],slow:['slow'],zero:['zero'],full:['zero','slow','walk']};
export const STEP=10;
// The whole scene in advance, so that it can be played, dragged and drawn: angle, wanted rate, actual rate and button for every 10 ms.
export function scenario(id){
  const phases=[],t=[],angle=[],target=[],hz=[],press=[];
  let at=0;
  for(const name of SCENES[id]){phases.push({type:name,start_ms:at,end_ms:at+PARTS[name].ms});at+=PARTS[name].ms}
  const pose=ms=>{const p=phases.find(p=>ms<p.end_ms)||phases.at(-1);return PARTS[p.type].pose(ms-p.start_ms)};
  const c=new Controller(phases[0].type==='zero'?indexOf(100):ZERO); // before the zeroing the controller does not know the rate; 100 Hz is an example
  if(phases[0].type==='zero') c.zero();
  for(let ms=0;ms<=at;ms+=STEP){
    const a=pose(ms).right.shank,dir=c.step(STEP,a);
    t.push(ms);angle.push(a);target.push(rateOf(c.target));hz.push(rateOf(c.index));press.push(dir);
  }
  return {id,phases,duration:at,pose,t,angle,target,hz,press};
}
export const gap=s=>{const from=s.phases.find(p=>p.type!=='zero');if(!from) return 0;const k=from.start_ms/STEP,d=s.t.slice(k).map((_,i)=>Math.abs(s.target[k+i]-s.hz[k+i]));return d.reduce((a,b)=>a+b,0)/d.length};

// ---------- electrode places, in centimetres. up: above the kneecap; side: from the middle line, positive to the outside ----------
export const RECOMMENDED=[
  {id:'1a',channel:1,face:'front',up:19,side:0},{id:'1b',channel:1,face:'front',up:10,side:0},
  {id:'2a',channel:2,face:'back',up:19,side:0},{id:'2b',channel:2,face:'back',up:10,side:0}];
export const PAD=4;
// distance(a,b): along the skin, in cm. Every problem names the pads it is about.
export function checkPads(pads,distance){
  const out=[];
  for(const p of pads){
    if(p.up<5) out.push({level:'bad',why:p.face==='back'?'hollow':'knee',pads:[p.id]});
    else if(p.up<8) out.push({level:'warn',why:'low',pads:[p.id]});
    if(p.up>25) out.push({level:'warn',why:'high',pads:[p.id]});
    if(Math.abs(p.side)>3) out.push({level:'warn',why:'aside',pads:[p.id]});
    if(p.touches) out.push({level:'bad',why:'device',pads:[p.id]});
  }
  for(const c of [1,2]){
    const [a,b]=pads.filter(p=>p.channel===c),d=distance(a,b);
    if(d<PAD+1) out.push({level:'bad',why:'touch',pads:[a.id,b.id]});
    else if(d<7) out.push({level:'warn',why:'close',pads:[a.id,b.id]});
    else if(d>14) out.push({level:'warn',why:'far',pads:[a.id,b.id]});
  }
  for(const a of pads.filter(p=>p.channel===1)) for(const b of pads.filter(p=>p.channel===2)) if(distance(a,b)<7) out.push({level:'warn',why:'channels',pads:[a.id,b.id]});
  return out;
}
