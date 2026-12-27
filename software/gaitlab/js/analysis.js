// From the raw files and the stored decisions of one trial to every number on screen.
// Pure functions: the same inputs and settings always give the same result.
import {autoSync,manualSync,correct,IMU_GAP} from './sync.js';
import {interpolator,median,sd,velocity} from './signal.js';
import {agreement} from './stats.js';
import {gaitMeasures} from './gait.js';
import {videoShank} from './posemodel.js';
import {gravity} from './timing.js';
import {PHASES} from './protocol.js';

const table=text=>{
  const [head,...rows]=text.trim().split(/\r?\n/).map(l=>l.split(','));
  return name=>{const k=head.indexOf(name);return rows.map(r=>k<0||r[k]===''||r[k]===undefined?NaN:+r[k])};
};
export async function loadTrial(take){
  const file=end=>take.files.find(f=>f[0].endsWith(end))?.[1];
  const imu=table(await file('_imu.csv').text()),frames=table(await file('_frames.csv').text());
  return {id:take.id,meta:take.meta,
    imu:{t:imu('t_ms'),device:imu('device_ms'),index:imu('packet_index'),v:imu('shank_deg'),yaw:imu('yaw_deg'),pitch:imu('pitch_deg'),roll:imu('roll_deg'),uart:imu('uart_errors_total')},
    frames:{t:frames('t_ms'),video:frames('video_ms')}};
}
function standing(trial){
  const p=(trial.meta.phases||[]).find(p=>p.type==='stand');
  if(p) return [p.start_ms+100,p.end_ms];
  // Recordings of the first app: the still period at the beginning, if there is one.
  const {t,v}=trial.imu,first=t.findIndex(Number.isFinite);
  if(first<0) return null;
  const base=median(v.slice(first,first+40));
  let k=first;
  while(k<t.length && !(Math.abs(v[k]-base)>4)) k++;
  return k>first && t[k-1]-t[first]>=600?[t[first],t[k-1]-150]:null;
}
function imuPart(trial){
  const {t,index,device,v,pitch,roll}=trial.imu,n=t.length;
  let lost=0,outage=0;
  const steps=[];
  for(let i=1;i<n;i++){
    const d=(index[i]-index[i-1])&255,dt=device[i]-device[i-1];
    if(d>1 && d<128) lost+=d-1;
    else if(dt>1000) lost+=Math.round(dt/10)-1;
    if(dt>IMU_GAP) outage+=dt;
    else if(dt>0) steps.push(dt/Math.max(1,d));
  }
  const axis=trial.meta.calibration?.axis,tilt=axis?median(t.map((_,i)=>{
    const g=gravity(pitch[i],roll[i]);
    return Math.abs(Math.asin(Math.max(-1,Math.min(1,g[0]*axis[0]+g[1]*axis[1]+g[2]*axis[2]))))*180/Math.PI;
  })):NaN;
  const gaps=[];
  for(let i=1;i<n;i++) if(t[i]-t[i-1]>IMU_GAP) gaps.push([t[i-1],t[i]]);
  return {hz:n>1?(n-1)*1000/(t[n-1]-t[0]):NaN,jitter:sd(steps),lost,missing:n?lost/(n+lost)*100:NaN,outage,gaps,tilt,w:velocity(t,v)};
}
const level=(limit,value)=>{
  if(!Number.isFinite(value)) return 'na';
  const over=x=>x!==null && x!=='' && Number.isFinite(+x) && (limit.side==='min'?value<+x:value>+x);
  return over(limit.fail)?'fail':over(limit.warn)?'warn':'pass';
};
export function assess(values,limits){
  const items=Object.keys(limits).map(key=>({key,value:values[key],limit:limits[key],level:level(limits[key],values[key])}));
  const has=l=>items.some(i=>i.level===l);
  // Missing checks are never reported as a pass.
  return {items,level:has('fail')?'fail':has('na')?'na':has('warn')?'warn':'pass'};
}
export function analyse(trial,derived={},s){
  const {meta,imu,frames}=trial,phases=meta.phases||[],pose=derived.pose,side=derived.leg||meta.leg||'R';
  const info=imuPart(trial),still=standing(trial),inside=(x,r)=>r && x>=r[0] && x<=r[1];
  const standImu=still?median(imu.v.filter((v,i)=>inside(imu.t[i],still) && Number.isFinite(v))):NaN;
  let video=null;
  if(pose?.i.length){
    video=videoShank(pose,frames,{side,facing:meta.walking_direction_in_image==='left'?-1:1,
      aspect:(meta.video_width||16)/(meta.video_height||9),minConfidence:s.min_confidence,auto:s.direction==='auto'});
    const rest=video.raw.filter((_,r)=>video.valid[r] && inside(video.t[r],still));
    video.zero=s.video_zero==='stand' && rest.length>=10?median(rest):0;
    video.zeroed=s.video_zero==='stand' && rest.length>=10;
    video.v=video.raw.map((a,r)=>video.valid[r]?a-video.zero:NaN);
  }
  const imuSignal={t:imu.t,v:imu.v};
  const sync=derived.sync?.mode==='manual'?manualSync(derived.sync.pairs||[])
    :video?autoSync(imuSignal,{t:video.t,v:video.v},phases,{minR:s.min_sync_r}):null;
  const tc=imu.t.map(t=>correct(sync,t));

  // What may enter the analysis: walking phases, without the kicks and the standing.
  let windows=phases.filter(p=>PHASES[p.type]?.analysed).map(p=>[p.start_ms,p.end_ms]),basis='protocol';
  if(!windows.length){
    const a=sync?.events?.find(e=>e.place==='start' && e.ok)?.to,b=sync?.events?.find(e=>e.place==='end' && e.ok)?.from;
    windows=[[a??frames.t[0]??0,b??frames.t.at(-1)??0]];
    basis=a!==undefined||b!==undefined?'between-kicks':'whole';
  }
  if(derived.range){windows=windows.map(([a,b])=>[Math.max(a,derived.range[0]),Math.min(b,derived.range[1])]).filter(([a,b])=>b>a);basis+='+range'}
  const analysed=t=>windows.some(w=>inside(t,w));

  let pairs=[],before=[],considered=0,usable=0;
  if(video){
    const f=interpolator(tc,imu.v,IMU_GAP),f0=interpolator(imu.t,imu.v,IMU_GAP);
    video.t.forEach((t,r)=>{
      if(!analysed(t)) return;
      considered++;
      if(!video.valid[r]) return;
      usable++;
      const a=f(t),b=f0(t);
      if(Number.isFinite(a)) pairs.push({t,frame:pose.i[r],imu:a,video:video.v[r],e:a-video.v[r]});
      if(Number.isFinite(b)) before.push({imu:b,video:video.v[r]});
    });
  }
  // Without a trusted sync the pairs are not measurements of the same moment.
  const trusted=!!sync?.ok;
  const stats=trusted?agreement(pairs):{n:0};
  const walkT=[],walkV=[];
  tc.forEach((t,i)=>{if(analysed(t)){walkT.push(t);walkV.push(imu.v[i])}});
  const fps=meta.actual_fps||(frames.video.length>1?(frames.video.length-1)*1000/frames.video.at(-1):NaN);
  const values={fps_ratio:fps/(meta.target_fps||60)*100,imu_hz:info.hz,imu_jitter:info.jitter,missing:info.missing,outage:info.outage,
    stand_error:Math.abs(standImu),plane_tilt:info.tilt,
    pose_valid:considered?usable/considered*100:NaN,
    sync_offset:trusted?Math.abs(sync.offset_ms):NaN,sync_drift:trusted && sync.drift_known?Math.abs(sync.drift_ms):NaN,
    pairs:trusted?pairs.length:NaN};
  return {side,imu:{t:imu.t,tc,v:imu.v,w:info.w,gaps:info.gaps,lost:info.lost,hz:info.hz},video,sync,windows,basis,still,standImu,
    pairs:trusted?pairs:[],before:agreement(before),stats,considered,
    excluded:considered?(1-(trusted?pairs.length:0)/considered)*100:NaN,
    gait:gaitMeasures(walkT,walkV),fps,quality:assess(values,s.limits)};
}
const f=(x,d=3)=>Number.isFinite(x)?x.toFixed(d):'';
export const synchronizedTable=(trial,a)=>['t_ms,t_corrected_ms,shank_deg,angular_velocity_deg_s,phase',
  ...a.imu.t.map((t,i)=>[f(t),f(a.imu.tc[i]),f(a.imu.v[i],2),f(a.imu.w[i],1),(trial.meta.phases||[]).find(p=>t>=p.start_ms && t<p.end_ms)?.type||''].join(','))].join('\n');
export const validationTable=a=>['frame,t_ms,imu_deg,video_deg,error_deg',...a.pairs.map(p=>[p.frame,f(p.t),f(p.imu),f(p.video),f(p.e)].join(','))].join('\n');
