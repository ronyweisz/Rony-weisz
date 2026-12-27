// Video to sensor synchronisation from the kick events only, never from the walking data.
//
//   t_corrected = t + offset + drift * (t - reference)
//
// t is the original t_ms of an IMU sample. The original column is always kept.
import {interpolator,median,sd} from './signal.js';

export const MAX_LAG=600;      // ms searched each way
export const IMU_GAP=50;       // ms, IMU is never interpolated across more than this
export const VIDEO_GAP=100;    // ms

// Three swings after a quiet period, inside [from, to].
// rest: the standing angle; when unknown it is read from the first 400 ms of the range.
export function kickWindow(t,v,from,to,{count=3,rest}={}){
  const idx=[];
  for(let i=0;i<t.length;i++) if(t[i]>=from && t[i]<=to && Number.isFinite(v[i])) idx.push(i);
  if(idx.length<30) return null;
  rest??=median(idx.filter(i=>t[i]<=t[idx[0]]+400).map(i=>v[i]));
  // The first swing sets the scale, so walking that follows cannot.
  const first=idx.find(i=>Math.abs(v[i]-rest)>6);
  if(first===undefined) return null;
  let peak=0;
  for(const i of idx) if(t[i]>=t[first] && t[i]<=t[first]+1200 && Math.abs(v[i]-rest)>Math.abs(peak)) peak=v[i]-rest;
  const sign=Math.sign(peak),high=Math.max(12,Math.abs(peak)*.4),low=high*.5;
  let up=false,n=0,end=null;
  for(const i of idx){
    const s=v[i]-rest;
    if(!up && s*sign>high) up=true;
    else if(up && s*sign<low){up=false;if(++n===count){end=t[i];break}}
  }
  if(n<2) return null;
  return {from:Math.max(from,t[first]-300),to:Math.min(to,(end??t[idx.at(-1)])+300),swings:n};
}
// The last swings of the range, found by reading time backwards. What comes before them may be walking.
function lastKicks(t,v,from,to,options){
  const w=kickWindow(t.map(x=>-x).reverse(),v.slice().reverse(),-to,-from,options);
  return w && {from:-w.to,to:-w.from,swings:w.swings};
}
// Without recorded phases: the first movement after the initial standing, and the last one before the final standing.
export function quietEdges(t,v,limit=1.5,least=600){
  const run=(list)=>{ // length of the still run at the beginning of list
    let k=0;const seen=[];
    for(;k<list.length;k++){
      seen.push(v[list[k]]);
      if(seen.length>50) seen.shift();
      if(seen.length>=20 && sd(seen.filter(Number.isFinite))>limit) break;
    }
    return list[Math.max(0,Math.min(k,list.length-1)-20)];
  };
  const order=[...t.keys()],first=run(order),last=run(order.slice().reverse());
  return {
    start:t[first]-t[0]>=least?t[first]:null,
    end:t.at(-1)-t[last]>=least?t[last]:null
  };
}
// Lag L that best aligns imu(t-L) with video(t) inside the window. An event at IMU time x is seen at video time x+L.
export function matchLag(imu,video,from,to,{maxLag=MAX_LAG,step=5}={}){
  const f=interpolator(imu.t,imu.v,IMU_GAP),g=interpolator(video.t,video.v,VIDEO_GAP);
  const grid=[];
  for(let x=from;x<=to;x+=10){const y=g(x);if(Number.isFinite(y)) grid.push([x,y])}
  const all=Math.floor((to-from)/10)+1;
  if(grid.length<30 || grid.length<all*.7) return {ok:false,reason:'video',coverage:grid.length/all};
  const score=lag=>{
    let n=0,sx=0,sy=0,xx=0,yy=0,xy=0;
    for(const [t,y] of grid){
      const x=f(t-lag);
      if(!Number.isFinite(x)) continue;
      n++;sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;
    }
    if(n<grid.length*.8) return -1;
    const vx=xx-sx*sx/n,vy=yy-sy*sy/n;
    return vx>n*9 && vy>n*9?(xy-sx*sy/n)/Math.sqrt(vx*vy):-1; // both must really move (SD over 3 deg)
  };
  let best=-1,lag=0;
  const r=new Map();
  for(let l=-maxLag;l<=maxLag;l+=step){const s=score(l);r.set(l,s);if(s>best){best=s;lag=l}}
  if(best<=0) return {ok:false,reason:'flat'};
  if(Math.abs(lag)>=maxLag) return {ok:false,reason:'edge',r:best};
  const a=r.get(lag-step),c=r.get(lag+step),bend=a-2*best+c;
  if(a>-1 && c>-1 && bend<0) lag+=step*(a-c)/(2*bend);
  return {ok:true,lag,r:best,coverage:grid.length/all};
}

// phases: [{type,start_ms,end_ms}] or empty. Returns the windows to use at the start and at the end.
export function syncWindows(imu,phases=[]){
  const kicks=phases.filter(p=>p.type==='sync'),out={};
  if(kicks.length){
    const rest=median(imu.v.filter((x,i)=>Number.isFinite(x) && imu.t[i]<Math.max(imu.t[0]+400,Math.min(kicks[0].start_ms,imu.t[0]+2000))));
    const a=kickWindow(imu.t,imu.v,kicks[0].start_ms-300,kicks[0].end_ms+500,{rest});
    if(a) out.start={...a,source:'protocol'};
    if(kicks.length>1){
      const p=kicks.at(-1),b=lastKicks(imu.t,imu.v,p.start_ms-300,p.end_ms+500,{rest});
      if(b) out.end={...b,source:'protocol'};
    }
    return out;
  }
  const {start,end}=quietEdges(imu.t,imu.v),total=imu.t.at(-1);
  if(start!==null){const w=kickWindow(imu.t,imu.v,start-500,Math.min(total,start+6000));if(w) out.start={...w,source:'detected'}}
  if(end!==null){
    const w=lastKicks(imu.t,imu.v,Math.max(0,end-6000),end+500);
    if(w) out.end={...w,source:'detected'};
  }
  if(out.start && out.end && out.end.from<out.start.to) delete out.end;
  return out;
}
export function autoSync(imu,video,phases,{minR=.9}={}){
  const windows=syncWindows(imu,phases),events=[];
  for(const place of ['start','end']){
    const w=windows[place];
    if(!w){events.push({place,ok:false,reason:'no-kicks'});continue}
    const m=matchLag(imu,video,w.from,w.to);
    events.push({place,...w,...m,ok:m.ok && m.r>=minR,reason:m.ok && m.r<minR?'weak':m.reason});
  }
  return fromEvents(events,'auto');
}
// pairs: [{place, imu, video}] times of the same visible event in each signal.
export function manualSync(pairs){
  const events=['start','end'].map(place=>{
    const p=pairs.filter(x=>x.place===place && Number.isFinite(x.imu) && Number.isFinite(x.video));
    if(!p.length) return {place,ok:false,reason:'not-marked'};
    const lags=p.map(x=>x.video-x.imu),m=p.reduce((s,x)=>s+x.video,0)/p.length;
    return {place,ok:true,lag:median(lags),spread:p.length>1?Math.max(...lags)-Math.min(...lags):null,from:m,to:m,marks:p.length};
  });
  return {...fromEvents(events,'manual'),pairs};
}
function fromEvents(events,method){
  const good=events.filter(e=>e.ok),mid=e=>(e.from+e.to)/2;
  if(!good.length) return {method,ok:false,events,offset_ms:0,drift:0,reference_ms:0};
  const [a,b]=good,drift=b && mid(b)>mid(a)?(b.lag-a.lag)/(mid(b)-mid(a)):0;
  return {method,ok:true,events,offset_ms:a.lag,drift,reference_ms:mid(a),
    drift_known:good.length>1,drift_ms:good.length>1?b.lag-a.lag:null,drift_ms_per_min:good.length>1?drift*60000:null};
}
export const correct=(sync,t)=>sync?.ok?t+sync.offset_ms+sync.drift*(t-sync.reference_ms):t;
