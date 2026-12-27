// One press records the video and the sensor together. The capture and timing method is the one of the
// first recorder app; protocol steps, notes and events are added around it.
import {videoTimes,alignFrames,alignSensor,cycleCounter,imuTable,frameTable} from './timing.js';
import * as store from './store.js';
import {sensor,calibrationDoubts} from './sensor.js';
import {camera,previewFps} from './camera.js';
import {settings,APP_VERSION} from './settings.js';
import {on,emit} from './bus.js';
import {L,localIso} from './i18n.js';

const clock=()=>performance.now();
export let session=null;
export {localIso};

on('sample',s=>{
  if(session?.phase!=='running') return;
  session.rows.push(s);
  session.cycles=session.count(s.arrival,s.shank);
});
on('camera-lost',()=>stop('camera'));

export function videoType(){
  return ['video/mp4;codecs=avc1.640028','video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=h264','video/webm;codecs=vp8','video/webm']
    .find(t=>MediaRecorder.isTypeSupported(t));
}
const bitrate=height=>height>720?20e6:12e6;
export const bytesNeeded=()=>bitrate(Number(settings().quality))/8*Number(settings().limit)*1.1;
export const reasonText=r=>({
  camera:L('המצלמה הפסיקה באמצע ההקלטה.','The camera stopped during the recording.'),
  encoder:L('שגיאה בקידוד הווידאו.','Video encoder error.'),
  background:L('האפליקציה עברה לרקע באמצע ההקלטה.','The app went to the background during the recording.'),
  limit:L('ההקלטה הגיעה למשך המרבי.','The recording reached its maximum length.'),
  recovered:L('ההקלטה שוחזרה אחרי שהדף נסגר באמצע.','Recovered after the page closed during the recording.')}[r]||r);

// setup: {subject, protocol, side, heading, distance, condition, speed, rep, notes, session, trial}
export async function start(setup){
  const s=settings(),type=videoType(),track=camera.stream.getVideoTracks()[0].getSettings(),now=new Date(),local=localIso(now);
  const x=session={phase:'starting',rows:[],caps:[],chunks:[],events:[],notes:[],phases:[],n:0,saved:0,savedCaps:0,writes:[],cycles:0,count:cycleCounter(),type,step:-1,steps:setup.protocol.steps,
    id:`${setup.subject.id}_T${String(setup.trial).padStart(2,'0')}_${local.slice(0,10).replaceAll('-','')}_${local.slice(11,19).replaceAll(':','')}`,
    meta:{app:APP_VERSION,format:2,person:setup.subject.id,trial:setup.trial,session:setup.session,started_at:now.toISOString(),local_date:local.slice(0,10),
      synthetic:sensor.demo||camera.demo||undefined,
      leg:setup.side,walking_direction_in_image:setup.heading,camera_distance_m:Number(setup.distance)||null,notes:setup.notes||'',
      condition:setup.condition||'',walking_speed:setup.speed||'',repetition:setup.rep,protocol:structuredClone(setup.protocol),
      subject:{...setup.subject,consent:undefined,notes:undefined},consent_recorded:!!setup.subject.consent?.video,
      video_type:type,video_width:track.width,video_height:track.height,target_fps:Number(s.fps),
      preview_fps_before_start:Math.round(previewFps()*10)/10||null,
      calibration:sensor.calibration,calibration_doubts:calibrationDoubts(),
      sensor:{name:sensor.name,firmware:null,firmware_note:'imu_bridge does not report a version',link:'BLE notify, UART-RVC source'},
      user_agent:navigator.userAgent}};
  try{
    // A key frame every second lets Chrome hand over MP4 fragments often, so a crash loses about 2 seconds.
    x.rec=new MediaRecorder(camera.stream,{mimeType:type,videoBitsPerSecond:bitrate(track.height),videoKeyFrameIntervalDuration:1000});
    x.rec.ondataavailable=e=>{
      if(!e.data.size) return;
      x.chunks.push(e.data);
      const rows=x.rows.slice(x.saved),caps=x.caps.slice(x.savedCaps);
      x.saved=x.rows.length;x.savedCaps=x.caps.length;
      x.writes.push(store.savePart({id:x.id,n:x.n++,blob:e.data,rows,caps,start:x.start,meta:x.meta,phases:x.phases.map(p=>({...p})),events:[...x.events],notes:[...x.notes],cycles:x.cycles})
        .catch(()=>{if(!x.unsafe){x.unsafe=true;emit('say',{text:L('אין מקום לגיבוי שוטף. ההקלטה ממשיכה, אבל לא תשוחזר אם הדף ייסגר.','No space for the running backup. Recording continues but cannot be recovered if the page closes.'),level:'bad'})}}));
    };
    x.rec.onstop=()=>finish(x);
    x.rec.onerror=()=>stop('encoder');
    camera.onframe=f=>x.caps.push(f);
    // Taken before start() so every sample and frame of the recording is kept.
    x.start=clock();
    x.phase='running';
    x.rec.start(1000);
    x.timer=setTimeout(()=>stop('limit'),Number(s.limit)*1000);
    x.pace=setInterval(()=>{const p=x.steps[x.step];if(p?.seconds && x.step<x.steps.length-1 && clock()-x.stepAt>=p.seconds*1000) nextStep()},50);
    nextStep();
    emit('state');
    x.lock=await navigator.wakeLock?.request('screen').catch(()=>null);
    if(x.phase!=='running') x.lock?.release();
  }catch(e){
    clearTimeout(x.timer);clearInterval(x.pace);
    camera.onframe=null;
    session=null;
    emit('state');
    throw Error(L('ההקלטה לא התחילה: ','The recording did not start: ')+e.message);
  }
}
export const elapsed=()=>session?.start?clock()-session.start:0;
export const stepElapsed=()=>session?clock()-session.stepAt:0;
export function nextStep(){
  const x=session;
  if(x?.phase!=='running' || x.step>=x.steps.length-1) return;
  const t=Math.round(elapsed());
  if(x.phases.length) x.phases.at(-1).end_ms=t;
  x.step++;
  x.stepAt=x.step?clock():x.start;
  const p=x.steps[x.step];
  x.phases.push({type:p.type,start_ms:x.step?t:0,end_ms:null});
  if(settings().sounds && x.step) beep(p.type==='walk'?880:600);
  emit('step',x.step);
}
export function addEvent(label=''){
  if(session?.phase!=='running') return 0;
  session.events.push({t_ms:Math.round(elapsed()),label});
  return session.events.length;
}
export const addNote=text=>{if(session?.phase==='running' && text.trim()) session.notes.push({t_ms:Math.round(elapsed()),text:text.trim()})};
export function stop(reason='',invalid=null){
  const x=session;
  if(x?.phase!=='running') return;
  x.phase='saving';
  x.reason=reason;x.invalid=invalid;
  x.phases.at(-1).end_ms=Math.round(elapsed());
  clearTimeout(x.timer);clearInterval(x.pace);
  camera.onframe=null;
  x.lock?.release().catch(()=>{});
  if(x.rec.state!=='inactive') x.rec.stop();
  emit('state');
}
let audio;
function beep(hz){
  try{
    audio??=new AudioContext();
    const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;
    o.frequency.value=hz;g.gain.setValueAtTime(.25,t);g.gain.exponentialRampToValueAtTime(.001,t+.35);
    o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.36);
  }catch{}
}
async function finish(x){
  if(x.phase==='running') stop('camera');
  await Promise.all(x.writes);
  const take=await buildTake(x);
  let kept=true;
  try{
    await store.addTake(take);
    await store.deleteParts(x.id);
  }catch{kept=false}
  session=null;
  emit('recorded',{take,kept,invalid:x.invalid});
  emit('state');
}
export async function buildTake({id,type,chunks,rows,caps=[],start,meta,reason,cycles=0,phases=[],events=[],notes=[],recovered=false}){
  const file=type.startsWith('video/mp4')?'mp4':'webm';
  const video=new Blob(chunks,{type:'video/'+file});
  const warnings=[reason && reason!=='limit'?reasonText(reason):''].filter(Boolean);
  rows=rows.filter(r=>r.arrival>=start).map(r=>({...r}));
  alignSensor(rows);
  for(const r of rows){r.t-=start;r.arrival-=start}
  let times=[],aligned={t:[],source:'none'};
  try{
    times=await videoTimes(video);
    aligned=alignFrames(times,caps,start);
  }catch{warnings.push(L('לא ניתן לקרוא את זמני הפריימים מהווידאו.','The frame times could not be read from the video.'))}
  const span=times.at(-1)||0,fps=span?(times.length-1)*1000/span:0,step=1000/meta.target_fps;
  const dropped=times.filter((t,i)=>i && t-times[i-1]>step*1.5).length;
  const gaps=rows.filter((r,i)=>i && r.t-rows[i-1].t>50).length;
  const hz=rows.length>1?(rows.length-1)*1000/(rows.at(-1).t-rows[0].t):0;
  if(span && fps<meta.target_fps*.95) warnings.push(L(`קצב הצילום בפועל ${fps.toFixed(1)}fps, מתחת ל־${meta.target_fps}.`,`Actual frame rate ${fps.toFixed(1)} fps, below ${meta.target_fps}.`));
  else if(dropped) warnings.push(L(`${dropped} פערים בין פריימים.`,`${dropped} gaps between frames.`));
  if(gaps) warnings.push(L(`${gaps} הפסקות בנתוני החיישן.`,`${gaps} breaks in the sensor data.`));
  if(!rows.length) warnings.push(L('אין נתוני חיישן.','No sensor data.'));
  if(!meta.calibration?.axis) warnings.push(L('ללא כיול, זווית השוק ריקה והזוויות הגולמיות נשמרו.','Not calibrated: the shank angle is empty, the raw angles are kept.'));
  const sensorEnd=rows.at(-1)?.t||0;
  if(recovered) phases=phases.map((p,i)=>p.end_ms===null?{...p,end_ms:Math.round(Math.max(sensorEnd,span))}:p);
  meta={...meta,id,duration_ms:Math.round(span),frames:times.length,actual_fps:+fps.toFixed(2),frame_gaps:dropped,
    sensor_samples:rows.length,sensor_hz:+hz.toFixed(1),sensor_gaps:gaps,approximate_cycles:cycles,
    phases,events,event_marks_ms:events.map(e=>e.t_ms),notes_timed:notes,
    ...(recovered?{recovery:{video_ms:Math.round(span),sensor_ms:Math.round(sensorEnd),video_missing_ms:Math.max(0,Math.round(sensorEnd-span)),note:'Anything recorded after the last saved second is lost.'}}:{}),
    sync:{zero:'t_ms = 0 is the press on record; both CSV files use it',video_clock:aligned.source,
      video_fit_residual_ms:aligned.residual===undefined?null:+aligned.residual.toFixed(2),
      sensor_clock:'controller clock fitted to the earliest Bluetooth arrivals',
      remaining:'a constant offset may remain (sensor and Bluetooth latency, up to about 2 frames); estimate it from the kicks'},
    warnings};
  const text=(body,type)=>new Blob([body],{type});
  return {id,meta,uploaded:[],files:[
    [`${id}.${file}`,video],
    [`${id}_imu.csv`,text(imuTable(rows),'text/csv')],
    [`${id}_frames.csv`,text(frameTable(times,aligned.t,rows),'text/csv')],
    [`${id}_info.json`,text(JSON.stringify(meta,null,2),'application/json')]]};
}
// A trial whose page closed mid-recording still has its one-second parts.
export async function recover(known){
  const found=[];
  for(const id of await store.partIds()){
    try{
      if(!known.has(id)){
        const parts=await store.partsOf(id),last=parts.at(-1),{meta,start}=parts[0];
        const take=await buildTake({id,type:meta.video_type,meta,start,chunks:parts.map(p=>p.blob),rows:parts.flatMap(p=>p.rows),caps:parts.flatMap(p=>p.caps||[]),
          phases:last.phases,events:last.events,notes:last.notes,cycles:last.cycles,reason:'recovered',recovered:true});
        await store.addTake(take);
        found.push(take);
      }
      await store.deleteParts(id);
    }catch(e){console.error('recover',id,e)}
  }
  return found;
}
if(globalThis.document){
  document.addEventListener('visibilitychange',()=>{if(document.hidden) stop('background')});
}
