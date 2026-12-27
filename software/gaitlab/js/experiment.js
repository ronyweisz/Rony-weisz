// The experiment being prepared: chosen subject, protocol and set-up, and the checks before recording.
import {data,nextNumbers} from './data.js';
import {sensor,rate,fresh,calibrationDoubts,doubtText,connectDemo,demoPose} from './sensor.js';
import {camera,previewFps,openCamera} from './camera.js';
import {start,bytesNeeded} from './recorder.js';
import {settings} from './settings.js';
import * as store from './store.js';
import {words} from './protocol.js';
import {L,num,bytes,qty} from './i18n.js';
const KEY='gaitlab-draft';
const FRESH={subject:'',protocol:'validation-walk',side:'R',heading:'right',distance:'3',condition:'',speed:'',rep:1,notes:'',tensOff:false};
let old={};
try{const f=JSON.parse(localStorage.getItem('gait-fields')||'{}');old={side:f.side||'R',heading:f.heading||'right',distance:f.distance||'3'}}catch{}
export let draft;
try{draft={...FRESH,...old,...JSON.parse(localStorage.getItem(KEY)||'null')}}catch{draft={...FRESH,...old}}
draft.tensOff=false; // confirmed again every time the app opens
export const hasDraft=()=>!!localStorage.getItem(KEY) && !!draft.subject;
export function setDraft(patch){Object.assign(draft,patch);localStorage.setItem(KEY,JSON.stringify(draft))}
export function newDraft(){draft={...FRESH,side:draft.side,heading:draft.heading,distance:draft.distance};localStorage.removeItem(KEY)}
export const subject=()=>data.subjects.find(s=>s.id===draft.subject);
export const protocol=()=>data.protocols.find(p=>p.id===draft.protocol);
let free=null;
export const measureSpace=async()=>{free=await store.space();return free};
// level: pass, warn (may start), bad (blocks the start)
export function checks(){
  const s=subject(),p=protocol(),hz=rate(),fps=previewFps(),want=Number(settings().fps),c=sensor.calibration,doubts=calibrationDoubts(),need=bytesNeeded();
  const item=(key,name,level,note,go)=>({key,name,level,note,go});
  return [
    item('subject',L('נבחר נבדק','Subject selected'),s?'pass':'bad',s?.id||L('בחר או צור נבדק','Choose or create a subject'),'setup'),
    item('protocol',L('נבחר פרוטוקול','Protocol selected'),p?'pass':'bad',p?`${words(p.name)} v${p.version}`:L('בחר פרוטוקול','Choose a protocol'),'setup'),
    item('sensor',L('חיישן מחובר','Sensor connected'),sensor.linked?'pass':'bad',sensor.linked?sensor.name:L('חבר את LILYGO-IMU','Connect LILYGO-IMU'),'calibrate'),
    item('samples',L('הדגימות מגיעות בקצב יציב','Samples arrive at a steady rate'),!fresh()||hz<50?'bad':hz<95?'warn':'pass',fresh()?qty(hz,'Hz',0):L('אין דגימות','No samples'),'calibrate'),
    item('calibration',L('החיישן מכויל','Sensor calibrated'),!c?.axis?'bad':doubts.length?'warn':'pass',!c?.axis?L('בצע כיול בשתי תנוחות','Calibrate in two poses'):doubts.length?doubtText(doubts[0]):L('כיול תקף','Calibration valid'),'calibrate'),
    item('camera',L('מצלמה פעילה','Camera active'),camera.stream?'pass':'bad',camera.stream?(camera.demo?'DEMO':L('פעילה','Active')):L('הפעל את המצלמה','Start the camera'),'live'),
    item('fps',L('קצב הצילום','Frame rate'),!camera.stream?'bad':!Number.isFinite(fps)||fps<want*.95?'warn':'pass',Number.isFinite(fps)?`\u2066${num(fps,0)} / ${want} fps\u2069`:L('נמדד אחרי הפעלת המצלמה','Measured once the camera is on'),'live'),
    item('space',L('מקום פנוי לשמירה','Free storage'),free && free.free<need?'bad':free?'pass':'warn',free?`${bytes(free.free)}, ${L('נדרש עד','needs up to')} ${bytes(need)}`:L('הדפדפן לא מדווח','Not reported by the browser'),'settings'),
    item('tens',L('מכשיר ה־TENS כבוי ומנותק מהגוף','TENS is off and disconnected from the body'),draft.tensOff?'pass':'bad',draft.tensOff?L('אושר','Confirmed'):L('נדרש אישור שלך','Needs your confirmation'),'setup'),
    item('consent',L('הסכמה לצילום מתועדת','Consent to filming recorded'),s?.consent?.video||s?.synthetic?'pass':'warn',s?.consent?.video?L('תועדה','Recorded'):L('לא תועדה בכרטיס הנבדק','Not recorded in the subject card'),'subjects')];
}
export const ready=()=>checks().every(c=>c.level!=='bad');
export async function begin(){
  await measureSpace();
  const bad=checks().find(c=>c.level==='bad');
  if(bad) throw Error(`${bad.name}: ${bad.note}`);
  if(sensor.demo){demoPose.mode='run';demoPose.start=performance.now()}
  await start({...draft,subject:subject(),protocol:protocol(),...nextNumbers(draft.subject)});
}
export async function demoDevices(){
  connectDemo();demoPose.mode='still';
  await openCamera({demo:true});
  if(!data.subjects.some(s=>s.id==='DEMO')){
    const {saveSubject}=await import('./data.js');
    await saveSubject({id:'DEMO',synthetic:true,leg:'R',notes:''});
  }
  setDraft({subject:'DEMO',protocol:'validation-walk',side:'R',heading:'right'});
}
