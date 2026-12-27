// Trials, subjects and protocols as the screens see them. Raw files are never written here, only added or, with
// the researcher's confirmation, removed. Everything decided or computed later is in the "derived" row.
import * as store from './store.js';
import {analyse,loadTrial,synchronizedTable,validationTable} from './analysis.js';
import {readPose,poseTable} from './posemodel.js';
import {defaultProtocol,words} from './protocol.js';
import {settings,APP_VERSION,processing} from './settings.js';
import {localIso} from './recorder.js';
import {simulate} from './feedback.js';
import {unzip,sha256} from './files.js';
import {emit} from './bus.js';
import {L} from './i18n.js';

export const data={trials:[],subjects:[],protocols:[],recovered:[]};
const blank=id=>({id,review:{status:'pending'},cloud:{files:{}},log:[],rev:1});
export const cleanId=s=>s.trim().toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,16);
export async function refresh(){
  const [takes,derived,subjects,protocols]=await Promise.all(['takes','derived','subjects','protocols'].map(store.all));
  const d=new Map(derived.map(x=>[x.id,x]));
  const known=new Map(data.trials.map(t=>[t.id,t])); // the same object for a trial, an upload may be holding it
  data.trials=takes.map(t=>Object.assign(known.get(t.id)||{},{id:t.id,meta:t.meta,take:t,derived:d.get(t.id)||blank(t.id)}));
  // Trials whose local copy was removed after a verified upload stay in the history.
  for(const x of derived) if(x.removed && !takes.some(t=>t.id===x.id)) data.trials.push({id:x.id,meta:x.removed.meta,take:null,derived:x});
  data.trials.sort((a,b)=>b.meta.started_at<a.meta.started_at?-1:1);
  data.protocols=[defaultProtocol(),...protocols];
  data.subjects=subjects;
  for(const m of data.trials.map(t=>t.meta)) if(!data.subjects.some(s=>s.id===m.person)) // recordings of the first app
    data.subjects.push({id:m.person,created_at:m.started_at,leg:m.leg,implicit:true,synthetic:m.synthetic});
  data.subjects.sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
  emit('data');
}
export const trial=id=>data.trials.find(t=>t.id===id);
export const trialsOf=subject=>data.trials.filter(t=>t.meta.person===subject);
export const sessionOf=t=>{
  if(t.meta.session) return t.meta.session;
  const days=[...new Set(trialsOf(t.meta.person).filter(x=>!x.meta.session).map(x=>x.meta.started_at.slice(0,10)))].sort();
  return days.indexOf(t.meta.started_at.slice(0,10))+1;
};
export function nextNumbers(subject){
  const list=trialsOf(subject),today=localIso().slice(0,10),same=list.find(t=>(t.meta.local_date||localIso(new Date(t.meta.started_at)).slice(0,10))===today);
  return {trial:1+Math.max(0,...list.map(t=>t.meta.trial||0)),session:same?sessionOf(same):1+Math.max(0,...list.map(sessionOf))};
}
// log: a line for the change history, e.g. a sync correction with the values before and after.
export async function update(t,patch,log){
  const next={...t.derived,...patch,rev:(t.derived.rev||1)+(patch.cloud && Object.keys(patch).length===1?0:1)};
  if(log) next.log=[...(t.derived.log||[]),{at:new Date().toISOString(),...log}];
  t.derived=next; // before the write, so a second update builds on this one
  await store.put('derived',next);
  emit('trial',t);
}
const cache=new Map();
export async function analysis(t,s=settings()){
  if(!t.take) throw Error(L('העותק המקומי הוסר. הורד את הקבצים מהדרייב וייבא אותם.','The local copy was removed. Download the files from Drive and import them.'));
  const key=JSON.stringify([processing(s),t.derived.leg,t.derived.range,t.derived.sync,t.derived.pose?.made_at,t.derived.pose?.edited]);
  const old=cache.get(t.id);
  if(old?.key===key) return old;
  const raw=old?.raw||await loadTrial(t.take),a=analyse(raw,t.derived,s),x={key,raw,a};
  cache.delete(t.id);cache.set(t.id,x);
  if(cache.size>12) cache.delete(cache.keys().next().value);
  const summary={level:a.quality.level,n:a.stats.n,rmse:a.stats.rmse,bias:a.stats.bias,analysed:!!a.video,sync:!!a.sync?.ok};
  if(JSON.stringify(summary)!==JSON.stringify(t.derived.summary)){
    t.derived={...t.derived,summary};
    await store.put('derived',t.derived);
  }
  return x;
}
export async function saveSubject(s,old){
  if(!s.id) throw Error(L('כתוב קוד באותיות לועזיות או ספרות, למשל P01.','Enter a code in Latin letters or digits, such as P01.'));
  if(!old && data.subjects.some(x=>x.id===s.id && !x.implicit)) throw Error(L('הקוד הזה כבר קיים.','This code already exists.'));
  const now=new Date().toISOString(),{implicit,...rest}=s;
  await store.put('subjects',{...rest,created_at:old?.created_at||now,updated_at:now});
  await refresh();
}
export async function removeSubject(id){
  if(trialsOf(id).length) throw Error(L('לנבדק הזה יש ניסויים.','This subject has trials.'));
  await store.remove('subjects',id);await refresh();
}
export async function saveProtocol(p){await store.put('protocols',{...p,updated_at:new Date().toISOString()});await refresh()}
export async function removeProtocol(id){await store.remove('protocols',id);await refresh()}

// ---------- files of one trial ----------
export const video=t=>t.take?.files.find(f=>/\.(mp4|webm|mov)$/i.test(f[0]))?.[1];
const three=n=>String(n).padStart(3,'0');
export const trialPath=t=>t.derived.cloud?.path||`Subjects/${t.meta.person}/Session_${three(sessionOf(t))}/Trial_${three(t.meta.trial||1)}`;
export const rawFiles=t=>t.take.files.map(([name,blob])=>{
  const to=name.endsWith('_imu.csv')?'IMU.csv':name.endsWith('_frames.csv')?'Frames.csv':name.endsWith('_info.json')?'Info.json':'Video.'+name.split('.').pop().toLowerCase();
  return ['Raw/'+to,blob];
});
export function metadata(t,x){
  const m=t.meta,a=x?.a,d=t.derived,{log,pose,review,sync,range,leg}=d;
  return {schema:'gaitlab-metadata/2',
    ids:{experiment:m.protocol?`${m.protocol.id}@${m.protocol.version}`:'validation-walk (first app)',subject:m.person,session:sessionOf(t),trial:m.trial,recording:t.id},
    app_version:APP_VERSION,recorded_with:m.app,created_at:m.started_at,exported_at:new Date().toISOString(),synthetic:!!m.synthetic,
    raw:m,
    processed:{settings:processing(settings()),leg:a?.side||leg||m.leg,range_ms:range||null,
      pose:pose?{model:pose.model,made_at:pose.made_at,frames:pose.i.length,stride:pose.stride,delegate:pose.delegate,manual_frames:Object.keys(pose.edited||{}).map(Number),input:[pose.input_width,pose.input_height]}:null,
      sync:a?.sync||null,sync_input:sync||{mode:'auto'},standing_zero_video_deg:a?.video?.zero??null,analysed_windows_ms:a?.windows||null,window_basis:a?.basis||null},
    results:a?{agreement:a.stats,agreement_before_sync:a.before,excluded_frames_percent:a.excluded,frames_considered:a.considered,quality:a.quality,
      gait:a.gait.items.map(({key,value,unit,kind})=>({key,value,unit,kind}))}:null,
    anatomy_video:d.mapped?{...d.mapped,key:undefined,up_to_date:!!x && d.mapped.key===x.key,note:'illustration placed on the leg, not a measurement of nerves or muscles'}:null,
    warnings:m.warnings||[],review:review||null,change_log:log||[]};
}
const text=(body,type='text/csv')=>new Blob([body],{type});
export async function trialFiles(t,{report=true}={}){ // [path, blob, group, version of a large file]
  const x=await analysis(t),out=rawFiles(t).map(f=>[...f,'raw']);
  if(t.derived.pose) out.push(['Processed/Pose.csv',text(poseTable(t.derived.pose,x.raw.frames,x.a.video)),'processed']);
  out.push(['Processed/Synchronized.csv',text(synchronizedTable(x.raw,x.a)),'processed']);
  const map=t.derived.mapped;
  if(map && map.key===x.key){const f=await store.get('mapped',t.id);if(f) out.push(['Processed/Anatomy_Map.mp4',f.blob,'processed',map.at])} // never one that was made from an older analysis
  if(x.a.pairs.length) out.push(['Processed/Validation.csv',text(validationTable(x.a)),'processed']);
  if(report){
    const r=await import('./report.js');
    for(const [name,blob] of await r.plots(t,x)) out.push(['Plots/'+name,blob,'plots']);
    out.push(['Report.pdf',await r.trialReport(t,x),'report']);
  }
  out.push(['Metadata.json',text(JSON.stringify(metadata(t,x),null,2),'application/json'),'metadata']);
  return out;
}
export const simulation=x=>{const {log,blocked}=simulate(x.a.imu.tc,x.a.imu.v,x.a.imu.w);return {log,blocked}};

// ---------- import: loose files or a ZIP, of this app or of the first one ----------
export async function importFiles(list){
  let files=[];
  for(const f of list) files.push(...(/\.zip$/i.test(f.name)?await unzip(f):[[f.webkitRelativePath||f.name,f]]));
  files=files.map(([n,b])=>[n.replaceAll('\\','/'),b]);
  const done=[],skipped=[];
  for(const [name,blob] of files){
    const old=name.match(/^(.*?)_info\.json$/),now=name.match(/^(.*?)Raw\/Info\.json$/);
    if(!old && !now) continue;
    const meta=JSON.parse(await blob.text()),at=old?old[1]+'_':now[1]+'Raw/';
    const id=meta.id||at.split('/').pop().replace(/_$/,''),mine=files.filter(f=>f[0].startsWith(at) || old && new RegExp('^'+old[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\.(mp4|webm|mov)$','i').test(f[0]));
    const pick=r=>mine.find(f=>r.test(f[0]))?.[1],movie=mine.find(f=>/\.(mp4|webm|mov)$/i.test(f[0]));
    const imu=pick(/imu\.csv$/i),frames=pick(/frames\.csv$/i);
    if(!movie || !imu || !frames || !/^[\w-]+$/.test(id) || !meta.person || !meta.started_at){skipped.push(id+': '+L('חסרים קבצים','files missing'));continue}
    if(data.trials.some(t=>t.id===id && t.take)){skipped.push(id+': '+L('כבר קיים','already here'));continue}
    const type=/mp4|mov/i.test(movie[0].split('.').pop())?'video/mp4':'video/webm',ext=movie[0].split('.').pop().toLowerCase();
    const retype=(b,t)=>b.slice(0,b.size,t);
    await store.addTake({id,meta,uploaded:[],imported_at:new Date().toISOString(),files:[[`${id}.${ext}`,retype(movie[1],type)],[`${id}_imu.csv`,retype(imu,'text/csv')],[`${id}_frames.csv`,retype(frames,'text/csv')],[`${id}_info.json`,retype(blob,'application/json')]]});
    if(now){
      const side=n=>files.find(f=>f[0]===now[1]+n)?.[1],pose=side('Processed/Pose.csv'),extra=side('Metadata.json'),before=await store.get('derived',id),d={...blank(id),...before,removed:undefined};
      if(extra){
        const x=JSON.parse(await extra.text());
        d.review=x.review||d.review;d.range=x.processed?.range_ms||undefined;d.sync=x.processed?.sync_input;d.log=x.change_log||[];
        if(x.processed?.leg && x.processed.leg!==meta.leg) d.leg=x.processed.leg;
        if(pose && !d.pose){
          d.pose=readPose(await pose.text(),x.processed?.pose?.model);
          d.pose.made_at=x.processed?.pose?.made_at||d.pose.made_at;
          for(const f of x.processed?.pose?.manual_frames||[]){const r=d.pose.i.indexOf(f);if(r>=0) for(const s of ['L','R']) ['knee','ankle'].forEach((q,k)=>{const o=r*30+(s==='R'?15:0)+(k+1)*3;if(d.pose.p[o+2]===1) (d.pose.edited[f]??={})[s+q]=[d.pose.p[o],d.pose.p[o+1]]})}
        }
      }
      await store.put('derived',d);
    }
    done.push(id);
  }
  await refresh();
  return {done,skipped};
}
// ---------- removing a local copy ----------
export const cloudVerified=t=>!!t.take && rawFiles(t).every(([n,b])=>{const e=t.derived.cloud?.files?.[n];return e?.verified && e.size===b.size});
export async function removeLocal(t,keepRecord){
  if(keepRecord) await store.put('derived',{...t.derived,removed:{at:new Date().toISOString(),meta:t.meta}});
  await store.remove('takes',t.id);
  await store.remove('mapped',t.id);
  if(!keepRecord) await store.remove('derived',t.id);
  cache.delete(t.id);
  await refresh();
}
export async function intact(t){ // local files against the checksums stored at upload
  for(const [n,b] of rawFiles(t)) if(t.derived.cloud.files[n]?.sha256!==await sha256(b)) return false;
  return true;
}
// ---------- words for states ----------
export const reviewLevel=t=>({approved:'pass',rejected:'fail'}[t.derived.review?.status]||'na');
export const reviewName=t=>({approved:L('מאושר','Approved'),rejected:L('נפסל','Rejected')}[t.derived.review?.status]||L('ממתין לבדיקה','Awaiting review'));
export const levelName=l=>({pass:L('תקין','Passed'),warn:L('אזהרה','Warning'),fail:L('נכשל','Failed'),na:L('לא הוערך','Not Assessed')}[l||'na']);
export function cloudState(t){
  const c=t.derived.cloud||{},n=Object.keys(c.files||{}).length;
  if(!t.take) return 'removed';
  if(c.error) return 'error';
  if(!n) return 'none';
  return cloudVerified(t) && Object.values(c.files).every(f=>f.verified) && c.rev===t.derived.rev?'done':cloudVerified(t)?'changed':'part';
}
export const cloudName=s=>({done:L('בדרייב, אומת','In Drive, verified'),changed:L('הגולמי אומת, התוצאות השתנו','Raw verified, results changed'),part:L('עלה חלקית','Partly uploaded'),none:L('לא עלה','Not uploaded'),error:L('שגיאה','Error'),removed:L('בדרייב בלבד','Drive only')}[s]);
export const cloudLevel=s=>({done:'pass',changed:'warn',part:'warn',error:'fail',removed:'pass'}[s]||'na');
export const protocolName=m=>m.protocol?words(m.protocol.name):L('האפליקציה הקודמת','First app');
export const QUALITY_NAMES={
  fps_ratio:()=>L('קצב צילום מתוך היעד','Frame rate vs target'),imu_hz:()=>L('תדר דגימת IMU','IMU sampling rate'),imu_jitter:()=>L('Jitter של ה־IMU','IMU jitter'),
  missing:()=>L('דגימות חסרות','Missing samples'),outage:()=>L('משך ניתוקים','Outage duration'),stand_error:()=>L('סטיית IMU בעמידה מאפס','IMU standing error'),
  plane_tilt:()=>L('הטיית החיישן ממישור הכיול','Tilt out of the calibration plane'),pose_valid:()=>L('פריימים עם Pose תקין','Frames with valid pose'),sync_offset:()=>L('היסט סנכרון','Sync offset'),
  sync_drift:()=>L('סחיפת שעון לאורך הניסוי','Clock drift over the trial'),pairs:()=>L('זוגות לניתוח','Pairs analysed')};
export const GAIT_NAMES={
  range:()=>L('טווח זווית השוק','Shank angle range'),max:()=>L('זווית מרבית','Maximum angle'),min:()=>L('זווית מינימלית','Minimum angle'),vmax:()=>L('מהירות זוויתית מרבית','Peak positive angular velocity'),vmin:()=>L('מהירות זוויתית מינימלית','Peak negative angular velocity'),
  stride_range:()=>L('טווח ממוצע למחזור','Mean range per stride'),stride_time:()=>L('משך מחזור הליכה (stride)','Stride time'),stride_sd:()=>L('סטיית תקן בין מחזורים','Stride time SD'),stride_cv:()=>L('שונות בין מחזורים (CV)','Stride time CV'),cadence:()=>L('קצב צעדים','Cadence'),step_time:()=>L('זמן צעד','Step time')};
export const kindName=k=>({measured:L('נמדד','Measured'),derived:L('מחושב מהאות','Derived'),inferred:L('משוער: מניח סימטריה','Inferred: assumes symmetry')}[k]);
export const cloudEntry=(t,name)=>t.derived.cloud?.files?.[name];
export const pendingFiles=t=>{const k=t.derived.cloud?.files||{};return t.take?rawFiles(t).filter(([n])=>!k[n]?.verified).length:0};
