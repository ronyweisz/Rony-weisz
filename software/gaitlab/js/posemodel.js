// Pose data shared by the video analysis, the manual corrections and the imported results.
// pose = {i: frame numbers, p: Float32Array [x, y, confidence] * 10 points per frame, edited, model...}
// x and y are fractions of the picture width and height.
import {median} from './signal.js';
export const POINTS=['hip','knee','ankle','heel','toe'];
export const MEDIAPIPE={L:[23,25,27,29,31],R:[24,26,28,30,32]};
export const STEP=30;
export function pointAt(pose,row,side,name){
  const fixed=pose.edited?.[pose.i[row]]?.[side+name];
  if(fixed) return {x:fixed[0],y:fixed[1],c:1,edited:true};
  const k=row*STEP+(side==='R'?15:0)+POINTS.indexOf(name)*3;
  return {x:pose.p[k],y:pose.p[k+1],c:pose.p[k+2]};
}
// Shank angle in the picture: 0 = vertical, positive = ankle behind the knee for this walking direction.
export function shankInPicture(knee,ankle,aspect,facing){
  return Math.atan2(-(ankle.x-knee.x)*aspect*facing,ankle.y-knee.y)*180/Math.PI;
}
// Angle between two segments as a flexion angle; shown apart from the shank angle, never compared with the IMU.
export function jointAngle(a,b,c,aspect){
  const u=[(a.x-b.x)*aspect,a.y-b.y],v=[(c.x-b.x)*aspect,c.y-b.y];
  return 180-Math.abs(Math.atan2(u[0]*v[1]-u[1]*v[0],u[0]*v[0]+u[1]*v[1]))*180/Math.PI;
}
export function videoShank(pose,frames,{side,facing,aspect,minConfidence,auto}){
  const n=pose.i.length,t=new Array(n),raw=new Array(n),valid=new Array(n).fill(true),why=new Array(n).fill(''),length=new Array(n),conf=new Array(n),knee=new Array(n);
  const facings=[];
  for(let r=0;r<n;r++){
    const K=pointAt(pose,r,side,'knee'),A=pointAt(pose,r,side,'ankle'),H=pointAt(pose,r,side,'heel'),T=pointAt(pose,r,side,'toe'),P=pointAt(pose,r,side,'hip');
    t[r]=frames.t[pose.i[r]];
    conf[r]=Math.min(K.c,A.c);
    length[r]=Math.hypot((A.x-K.x)*aspect,A.y-K.y);
    facings.push(H.c>minConfidence && T.c>minConfidence?Math.sign(T.x-H.x):NaN);
    raw[r]=shankInPicture(K,A,aspect,1);
    knee[r]=P.c>=minConfidence?jointAngle(P,K,A,aspect):NaN;
    if(!Number.isFinite(t[r])){valid[r]=false;why[r]='time'}
    else if(!(conf[r]>=minConfidence)){valid[r]=false;why[r]='confidence'}
  }
  const usual=median(length.filter((_,r)=>valid[r]));
  for(let r=0;r<n;r++){
    let f=facing;
    if(auto){const w=facings.slice(Math.max(0,r-15),r+16).filter(Number.isFinite),m=w.reduce((s,x)=>s+x,0);f=m?Math.sign(m):facing}
    raw[r]*=f;
    if(valid[r] && Math.abs(length[r]/usual-1)>.35){valid[r]=false;why[r]='length'} // wrong leg or lost ankle
  }
  for(let r=1;r<n;r++) // faster than any shank: the detector jumped
    if(valid[r] && valid[r-1] && t[r]-t[r-1]<80 && Math.abs(raw[r]-raw[r-1])>1.2*(t[r]-t[r-1])){valid[r]=false;why[r]='jump'}
  return {t,raw,valid,why,conf,knee};
}
export function poseTable(pose,frames,video){
  const names=['L','R'].flatMap(s=>POINTS.map(p=>s+'_'+p)),f=(x,d)=>Number.isFinite(x)?x.toFixed(d):'';
  const lines=['frame,video_ms,t_ms,'+names.map(n=>`${n}_x,${n}_y,${n}_conf`).join(',')+',edited,shank_raw_deg,shank_deg,valid,reject_reason'];
  for(let r=0;r<pose.i.length;r++){
    const pts=['L','R'].flatMap(s=>POINTS.map(p=>{const q=pointAt(pose,r,s,p);return `${f(q.x,5)},${f(q.y,5)},${f(q.c,3)}`}));
    const i=pose.i[r];
    lines.push([i,f(frames.video[i],3),f(frames.t[i],3),...pts,pose.edited?.[i]?1:0,f(video?.raw[r],3),f(video?.v[r],3),video?.valid[r]?1:0,video?.why[r]||''].join(','));
  }
  return lines.join('\n');
}
// Reads Pose.csv, from a GaitLab export or from an external YOLO / OpenCV script with the same columns.
export function readPose(text,model='imported'){
  const [head,...lines]=text.trim().split(/\r?\n/).map(l=>l.split(',')),col=n=>head.indexOf(n);
  if(col('frame')<0 || !['L','R'].some(s=>col(s+'_knee_x')>=0 && col(s+'_ankle_x')>=0)) throw Error('Pose.csv needs frame and knee and ankle columns');
  const i=new Int32Array(lines.length),p=new Float32Array(lines.length*STEP);
  lines.forEach((l,r)=>{
    i[r]=+l[col('frame')];
    ['L','R'].forEach((s,a)=>POINTS.forEach((q,b)=>['x','y','conf'].forEach((c,d)=>{const k=col(`${s}_${q}_${c}`);p[r*STEP+a*15+b*3+d]=k>=0 && l[k]!==''?+l[k]:0})));
  });
  return {i,p,edited:{},model,stride:null,made_at:new Date().toISOString()};
}
