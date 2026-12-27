import {videoTimes,alignFrames,alignSensor,meanGravity,tiltBetween,swingAxis,shankAngle,cycleCounter,imuTable,frameTable} from './timing.js';
import * as store from './store.js';
import * as drive from './drive.js';
import {legFigure} from './leg.js';

const VERSION='2026-12-27';
const el=id=>document.getElementById(id);
const uuid=n=>'980fc32'+n+'-99a6-45dd-a1ef-80531b125b50';
const clock=()=>performance.now();
const leg=legFigure(el('leg'));
const FIELDS=['person','side','heading','distance','quality','fps','limit'];

let device,samples,connecting=false,latest,recent=[];
let calibration=null;       // {still, axis}
let stream=null,opening=false,frames=[]; // frames: preview frames of the last seconds
let session=null,replay=null,takes=[],uploading=false;

function say(text,warn=false){
  el('message').textContent=text;
  el('message').classList.toggle('warn',warn);
}
const fresh=()=>!!samples && !!latest && clock()-latest.arrival<500;
const ltr=text=>'\u2066'+text+'\u2069';

// ---------- sensor ----------
// The app only listens to the angle characteristic. It never opens the command
// characteristic, so it cannot press TENS buttons or change intensity.
function accept(event){
  const v=event.target.value;
  if(v.byteLength!==20 || v.getUint8(0)!==1) return;
  const s={arrival:clock(),ms:v.getUint32(1,true),index:v.getUint8(5),
    yaw:v.getInt16(6,true)/100,pitch:v.getInt16(8,true)/100,roll:v.getInt16(10,true)/100,
    missing:v.getUint32(12,true),errors:v.getUint32(16,true)};
  if(Math.abs(s.pitch)>90 || Math.abs(s.yaw)>180 || Math.abs(s.roll)>180) return;
  s.shank=shankAngle(calibration,s.pitch,s.roll);
  latest=s;
  recent.push(s);
  while(recent[0].arrival<s.arrival-5000) recent.shift();
  if(session?.phase==='running'){
    session.rows.push(s);
    session.cycles=session.count(s.arrival,s.shank);
  }
}
async function subscribe(){
  const server=await device.gatt.connect();
  const service=await server.getPrimaryService(uuid(0));
  const c=await service.getCharacteristic(uuid(1));
  c.addEventListener('characteristicvaluechanged',accept);
  await c.startNotifications();
  samples=c;
}
async function dropped(){
  samples?.removeEventListener('characteristicvaluechanged',accept);
  samples=null;
  const lost=device;
  say('החיישן התנתק, מנסה להתחבר שוב.',true);
  for(let i=0;i<10 && device===lost;i++){
    try{
      await subscribe();
      say(session?'החיישן חזר. הפער יסומן בקובץ.':'החיישן חזר.');
      return;
    }catch{await new Promise(r=>setTimeout(r,700))}
  }
  if(device===lost) say('החיישן לא חזר. בדוק את הסוללה וחבר מחדש.',true);
}
function disconnect(){
  const d=device;
  device=null;
  d?.removeEventListener('gattserverdisconnected',dropped);
  samples?.removeEventListener('characteristicvaluechanged',accept);
  samples=latest=null;
  recent=[];
  if(d?.gatt.connected) d.gatt.disconnect();
}
el('sensor').onclick=async()=>{
  if(device){disconnect();return say('החיישן נותק.')}
  if(!navigator.bluetooth) return say('בדפדפן הזה אין Bluetooth. באנדרואיד ובמחשב פתח ב־Chrome, ובאייפון ב־Bluefy.',true);
  connecting=true;
  try{
    device=await navigator.bluetooth.requestDevice({filters:[{services:[uuid(0)]}]});
    device.addEventListener('gattserverdisconnected',dropped);
    await subscribe();
    calibration=null;
    say('החיישן מחובר. הפעל מצלמה וכייל בעמידה ישרה.');
  }catch(e){
    disconnect();
    if(e.name!=='NotFoundError') say('החיבור נכשל. ודא שהבקר דולק ושאינו מחובר למכשיר אחר.',true);
  }
  connecting=false;
};

// ---------- calibration ----------
function hold(){
  const part=recent.filter(s=>s.arrival>clock()-500);
  if(!fresh() || part.length<20) return null;
  const g=meanGravity(part);
  return part.every(s=>tiltBetween(g,meanGravity([s]))<2)?g:null;
}
el('still').onclick=()=>{
  const g=hold();
  if(!g) return say('החיישן זז. עמוד בלי תנועה ולחץ שוב.',true);
  calibration={still:g,at:new Date().toISOString()};
  recent=[];
  say('נקבע 0°. עכשיו כופפים את הברך לאחור, מחזיקים ולוחצים על הכפתור הבא.');
};
el('bent').onclick=()=>{
  const g=hold();
  if(!g) return say('החיישן זז. החזק את הרגל כפופה ולחץ שוב.',true);
  const tilt=tiltBetween(calibration.still,g);
  if(tilt<20 || tilt>150) return say('נדרשת כפיפה של 20° לפחות. כרגע '+tilt.toFixed(0)+'°.',true);
  calibration={...calibration,axis:swingAxis(calibration.still,g)};
  recent=[];
  say('הכיול הושלם. זווית חיובית פירושה שהקרסול מאחורי הברך.');
};

// ---------- camera ----------
function watchFrames(){
  const video=el('video'),mine=stream;
  if(!video.requestVideoFrameCallback) return;
  const next=(now,meta)=>{
    if(stream!==mine) return;
    const f={now,cap:meta.captureTime,n:meta.presentedFrames};
    frames.push(f);
    while(frames[0].now<now-1500) frames.shift();
    if(session?.phase==='running') session.caps.push({now,cap:f.cap});
    video.requestVideoFrameCallback(next);
  };
  video.requestVideoFrameCallback(next);
}
const previewFps=()=>{
  const a=frames[0],b=frames.at(-1);
  return stream && b && clock()-b.now<700 && b.now-a.now>700?(b.n-a.n)*1000/(b.now-a.now):NaN;
};
function closeCamera(){
  stream?.getTracks().forEach(t=>t.stop());
  stream=null;
  frames=[];
  el('video').srcObject=null;
}
async function openCamera(){
  closeReplay();
  closeCamera();
  if(!navigator.mediaDevices || !window.MediaRecorder) return say('הדפדפן לא מאפשר צילום. פתח את הדף בכתובת https או localhost.',true);
  opening=true;
  const fps=Number(el('fps').value),height=Number(el('quality').value),id=el('device').value;
  const want={width:{ideal:height*16/9},height:{ideal:height},...(id?{deviceId:{exact:id}}:{facingMode:{ideal:'environment'}})};
  try{
    try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{...want,frameRate:{exact:fps}}})}
    catch(e){
      if(e.name!=='OverconstrainedError') throw e;
      stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{...want,frameRate:{ideal:fps}}});
    }
    const track=stream.getVideoTracks()[0];
    track.onended=()=>{if(session) stop('המצלמה נותקה');closeCamera()};
    el('video').srcObject=stream;
    await el('video').play();
    watchFrames();
    const cameras=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
    el('device').replaceChildren(new Option('אחורית',''),...cameras.map((d,i)=>new Option(d.label||'מצלמה '+(i+1),d.deviceId)));
    el('device').value=id;
    say('הצב את הטלפון על חצובה, לרוחב, בניצב למסלול. ודא שכל הרגל בתמונה.');
  }catch(e){
    closeCamera();
    say({NotAllowedError:'אין הרשאה למצלמה. אשר אותה בהגדרות האתר.',NotReadableError:'המצלמה תפוסה באפליקציה אחרת.'}[e.name]||'המצלמה לא נפתחה: '+e.message,true);
  }
  opening=false;
}
el('camera').onclick=()=>stream?closeCamera():openCamera();
for(const id of ['device','quality','fps']) el(id).onchange=()=>{remember();if(stream) openCamera()};

// ---------- recording ----------
const clean=text=>text.trim().toUpperCase().replace(/[^A-Z0-9_-]/g,'');
function nextTrial(person){
  return 1+Math.max(0,...takes.filter(t=>t.meta.person===person).map(t=>t.meta.trial));
}
function videoType(){
  return ['video/mp4;codecs=avc1.640028','video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=h264','video/webm;codecs=vp8','video/webm']
    .find(t=>MediaRecorder.isTypeSupported(t));
}
async function start(){
  const person=clean(el('person').value);
  if(!person) return say('כתוב קוד נבדק באותיות לועזיות או ספרות, למשל P01.',true);
  el('person').value=person;
  remember();
  const type=videoType(),settings=stream.getVideoTracks()[0].getSettings(),now=new Date();
  const trial=nextTrial(person);
  const local=new Date(now-now.getTimezoneOffset()*6e4).toISOString();
  const s=session={phase:'starting',rows:[],caps:[],chunks:[],marks:[],n:0,saved:0,writes:[],cycles:0,count:cycleCounter(),type,
    id:`${person}_T${String(trial).padStart(2,'0')}_${local.slice(0,10).replaceAll('-','')}_${local.slice(11,19).replaceAll(':','')}`,
    meta:{app:VERSION,person,trial,started_at:now.toISOString(),leg:el('side').value,walking_direction_in_image:el('heading').value,
      camera_distance_m:Number(el('distance').value)||null,notes:el('notes').value.trim(),
      video_type:type,video_width:settings.width,video_height:settings.height,target_fps:Number(el('fps').value),
      preview_fps_before_start:Math.round(previewFps()*10)/10||null,calibration,user_agent:navigator.userAgent}};
  try{
    // A key frame every second lets Chrome hand over MP4 fragments often, so a crash loses about 2 seconds.
    s.rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:settings.height>720?20e6:12e6,videoKeyFrameIntervalDuration:1000});
    s.rec.ondataavailable=e=>{
      if(!e.data.size) return;
      s.chunks.push(e.data);
      const rows=s.rows.slice(s.saved);
      s.saved=s.rows.length;
      s.writes.push(store.savePart({id:s.id,n:s.n++,blob:e.data,rows,start:s.start,meta:s.meta})
        .catch(()=>{s.unsafe=true}));
    };
    s.rec.onstop=()=>finish(s);
    s.rec.onerror=()=>stop('שגיאה בקידוד הווידאו');
    // Taken before start() so every sample and frame of the recording is kept.
    s.start=clock();
    s.phase='running';
    s.rec.start(1000);
    s.timer=setTimeout(()=>stop(''),Number(el('limit').value)*1000);
    say('מקליט. עמידה, שלוש בעיטות, הליכה, ושלוש בעיטות בסוף.');
    s.lock=await navigator.wakeLock?.request('screen').catch(()=>null);
    if(s.phase!=='running') s.lock?.release();
  }catch(e){
    clearTimeout(s.timer);
    session=null;
    say('ההקלטה לא התחילה: '+e.message,true);
  }
}
function stop(reason){
  const s=session;
  if(s?.phase!=='running') return;
  s.phase='saving';
  s.reason=reason;
  clearTimeout(s.timer);
  s.lock?.release().catch(()=>{});
  if(s.rec.state!=='inactive') s.rec.stop();
}
el('record').onclick=()=>session?stop(''):start();
el('mark').onclick=()=>{
  if(session?.phase!=='running') return;
  session.marks.push(Math.round(clock()-session.start));
  say('סומן אירוע '+session.marks.length+'.');
};
document.addEventListener('visibilitychange',()=>{if(document.hidden) stop('האפליקציה עברה לרקע באמצע ההקלטה.')});
addEventListener('beforeunload',e=>{if(session||uploading) e.preventDefault()});

async function finish(s){
  if(s.phase==='running') stop('הצילום נעצר מעצמו');
  say('שומר את ההקלטה…');
  await Promise.all(s.writes);
  const take=await buildTake(s);
  try{
    await store.saveTake(take);
    await store.deleteParts(s.id);
    say('ההקלטה נשמרה בטלפון.');
  }catch{say('אין מקום לשמירה בטלפון. הורד את הקבצים עכשיו, לפני סגירת הדף.',true)}
  takes.push(take);
  session=null;
  list();
  if(drive.driveLink() && el('driveAuto').checked) upload(take);
}
async function buildTake({id,type,chunks,rows,caps=[],marks=[],start,meta,reason,cycles=0}){
  const file=type.startsWith('video/mp4')?'mp4':'webm';
  const video=new Blob(chunks,{type:'video/'+file});
  const warnings=[reason].filter(Boolean);
  rows=rows.filter(r=>r.arrival>=start);
  alignSensor(rows);
  for(const r of rows){r.t-=start;r.arrival-=start}
  let times=[],aligned={t:[],source:'none'};
  try{
    times=await videoTimes(video);
    aligned=alignFrames(times,caps,start);
  }catch{warnings.push('לא ניתן לקרוא את זמני הפריימים מהווידאו.')}
  const span=times.at(-1)||0,fps=span?(times.length-1)*1000/span:0;
  const step=1000/meta.target_fps;
  const dropped=times.filter((t,i)=>i && t-times[i-1]>step*1.5).length;
  const gaps=rows.filter((r,i)=>i && r.t-rows[i-1].t>50).length;
  const hz=rows.length>1?(rows.length-1)*1000/(rows.at(-1).t-rows[0].t):0;
  if(span && fps<meta.target_fps*.95) warnings.push(`קצב הצילום בפועל ${fps.toFixed(1)}fps, מתחת ל־${meta.target_fps}.`);
  else if(dropped) warnings.push(`${dropped} פערים בין פריימים.`);
  if(gaps) warnings.push(`${gaps} הפסקות בנתוני החיישן.`);
  if(!rows.length) warnings.push('אין נתוני חיישן.');
  if(!meta.calibration?.axis) warnings.push('ללא כיול, זווית השוק ריקה והזוויות הגולמיות נשמרו.');
  meta={...meta,id,duration_ms:Math.round(span),frames:times.length,actual_fps:+fps.toFixed(2),frame_gaps:dropped,
    sensor_samples:rows.length,sensor_hz:+hz.toFixed(1),sensor_gaps:gaps,approximate_cycles:cycles,event_marks_ms:marks,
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
// A take whose page closed mid-recording still has its one-second parts.
async function recover(){
  for(const id of await store.partIds()){
    try{
      if(!takes.some(t=>t.id===id)){
        const parts=await store.partsOf(id),{meta,start}=parts[0];
        const take=await buildTake({id,type:meta.video_type,meta,start,chunks:parts.map(p=>p.blob),rows:parts.flatMap(p=>p.rows),reason:'שוחזר אחרי שהדף נסגר באמצע ההקלטה.'});
        await store.saveTake(take);
        takes.push(take);
      }
      await store.deleteParts(id);
    }catch(e){console.error('recover',id,e)}
  }
}

// ---------- saved takes ----------
const button=(text,act,quiet)=>{
  const b=document.createElement('button');
  b.textContent=text;b.onclick=act;
  if(quiet) b.className='quiet';
  return b;
};
const urls=new Map();
function link(name,blob){
  if(!urls.has(name)) urls.set(name,URL.createObjectURL(blob));
  return urls.get(name);
}
function list(){
  const people=new Map();
  for(const {meta:m} of takes){
    const p=people.get(m.person)||{n:0,cycles:0};
    people.set(m.person,{n:p.n+1,cycles:p.cycles+m.approximate_cycles});
  }
  el('totals').textContent=people.size?[...people].map(([k,p])=>`${ltr(k)}: ${p.n} הקלטות, כ־${p.cycles} מחזורים`).join(' · '):'עדיין אין הקלטות.';
  el('takes').replaceChildren(...[...takes].sort((a,b)=>b.meta.started_at.localeCompare(a.meta.started_at)).map(take=>{
    const m=take.meta,box=document.createElement('article'),row=document.createElement('div');
    box.className='take';
    const line=(tag,text,cls)=>{const x=document.createElement(tag);x.textContent=text;if(cls)x.className=cls;box.append(x);return x};
    line('h3',`${ltr(m.person)}, הקלטה ${m.trial}`);
    line('p',`${new Date(m.started_at).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'})} · ${(m.duration_ms/1000).toFixed(1)} שניות · ${m.actual_fps.toFixed(1)}fps · חיישן ${m.sensor_hz.toFixed(0)}Hz · כ־${m.approximate_cycles} מחזורים`);
    if(m.warnings.length) line('p',m.warnings.join(' '),'warn');
    const state=line('p','');
    const sent=take.uploaded.length===take.files.length;
    state.textContent=take.error?'ההעלאה לדרייב נכשלה: '+take.error:sent?'שמור גם בדרייב.':take.progress!==undefined?'':'שמור בטלפון בלבד.';
    if(take.progress!==undefined){const p=document.createElement('progress');p.value=take.progress;state.append(p);take.bar=p}
    row.className='row';
    row.append(button('ניגון עם החיישן',()=>play(take)));
    if(drive.driveLink() && !sent && take.progress===undefined) row.append(button('העלאה לדרייב',()=>upload(take)));
    if(navigator.share) row.append(button('שיתוף',()=>share(take)));
    for(const [i,label] of ['וידאו','חיישן','פריימים','פרטים'].entries()){
      const a=document.createElement('a');
      a.href=link(...take.files[i]);a.download=take.files[i][0];a.textContent=label;
      row.append(a);
    }
    row.append(button('מחיקה',async()=>{
      if(!confirm(sent?'למחוק את ההקלטה מהטלפון? העותק בדרייב יישאר.':'ההקלטה לא הועלתה לדרייב. למחוק אותה לצמיתות?')) return;
      await store.deleteTake(take.id);
      for(const [name] of take.files){URL.revokeObjectURL(urls.get(name));urls.delete(name)}
      if(replay?.take===take) closeReplay();
      takes=takes.filter(t=>t!==take);
      list();
    },true));
    box.append(row);
    return box;
  }));
}
async function share(take){
  let files=take.files.map(([name,blob])=>name.endsWith('.json')?new File([blob],name+'.txt',{type:'text/plain'}):new File([blob],name,{type:blob.type}));
  if(!navigator.canShare?.({files})) return say('הדפדפן לא משתף קבצים כאלה. השתמש בהורדה.',true);
  try{await navigator.share({files})}catch(e){if(e.name!=='AbortError') say('השיתוף נכשל. השתמש בהורדה.',true)}
}
let queue=Promise.resolve();
function upload(take){
  if(take.progress!==undefined) return;
  take.progress=0;
  delete take.error;
  list();
  queue=queue.then(async()=>{
    uploading=true;
    try{
      await drive.uploadTake(take.meta.person,take.files,take.uploaded,p=>{take.progress=p;if(take.bar) take.bar.value=p});
    }catch(e){take.error=e.final?e.message:'אין קשר לשרת. נסה שוב כשיש רשת.'}
    uploading=false;
    delete take.progress;
    delete take.bar;
    const {error,...saved}=take;
    await store.saveTake(saved).catch(()=>{});
    list();
  });
}

// ---------- replay: the leg follows the saved table, frame by frame ----------
async function play(take){
  closeCamera();
  closeReplay();
  const lines=(await take.files[2][1].text()).split('\n').slice(1).map(l=>l.split(','));
  const video=el('video'),mine=replay={take,at:0,angle:NaN,
    times:lines.map(l=>+l[1]),t:lines.map(l=>+l[2]),angles:lines.map(l=>l[3]===''||!l[3]?NaN:+l[3])};
  leg.direction(take.meta.walking_direction_in_image==='left');
  video.controls=true;
  video.src=link(...take.files[0]);
  const show=time=>{
    let i=mine.times.findIndex(t=>t>time*1000+1);
    mine.i=i<0?mine.times.length-1:Math.max(0,i-1);
    mine.angle=mine.angles[mine.i];
  };
  if(video.requestVideoFrameCallback){
    const next=(_,m)=>{if(replay===mine){show(m.mediaTime);video.requestVideoFrameCallback(next)}};
    video.requestVideoFrameCallback(next);
  }else video.ontimeupdate=()=>show(video.currentTime);
  video.play().catch(()=>{});
  scrollTo({top:0});
}
function closeReplay(){
  if(!replay) return;
  replay=null;
  const video=el('video');
  video.pause();video.ontimeupdate=null;video.controls=false;
  video.removeAttribute('src');video.load();
  leg.direction(el('heading').value==='left');
}
el('closeReplay').onclick=closeReplay;

// ---------- drive ----------
function driveText(){
  const on=!!drive.driveLink();
  el('driveState').textContent=on?'מחובר. כל הקלטה עולה לתיקייה לפי קוד הנבדק.':'לא מחובר. ההקלטות נשמרות בטלפון. ההוראות לחיבור נמצאות ב־README.';
  el('driveOff').hidden=!on;
}
el('driveSave').onclick=async()=>{
  const value=el('driveLink').value.trim(),before=drive.driveLink();
  if(!drive.validLink(value)) return say('השורה צריכה להתחיל ב־https://script.google.com ולהכיל ‎/exec# ומפתח.',true);
  drive.setDriveLink(value);
  try{
    const {folder}=await drive.testDrive();
    el('driveLink').value='';
    say('הדרייב מחובר, לתיקייה "'+folder+'".');
  }catch(e){
    drive.setDriveLink(before);
    say('החיבור לדרייב נכשל: '+(e.final?e.message:'בדוק את הכתובת ושהגישה בפריסה היא Anyone.'),true);
  }
  driveText();
  list();
};
el('driveOff').onclick=()=>{drive.setDriveLink('');driveText();list()};

// ---------- screen ----------
function remember(){localStorage.setItem('gait-fields',JSON.stringify(Object.fromEntries(FIELDS.map(id=>[id,el(id).value]))))}
try{for(const [id,v] of Object.entries(JSON.parse(localStorage.getItem('gait-fields')||'{}'))) if(FIELDS.includes(id)) el(id).value=v}catch{}
for(const id of ['person','side','distance','limit']) el(id).onchange=remember;
el('heading').onchange=()=>{remember();leg.direction(el('heading').value==='left')};
el('plumbOn').onchange=()=>{el('plumb').hidden=!el('plumbOn').checked};

function step(id,done,off){el(id).classList.toggle('done',done);el(id).disabled=off}
function drawTrace(points,now,length){
  const c=el('trace'),k=devicePixelRatio||1,w=c.width=c.clientWidth*k,h=c.height=c.clientHeight*k,x=c.getContext('2d');
  const values=points.map(p=>p[1]).filter(Number.isFinite);
  const top=Math.max(20,...values)+5,bottom=Math.min(-20,...values)-5,y=v=>h*(top-v)/(top-bottom);
  x.strokeStyle='#48666c';x.lineWidth=k;
  x.beginPath();x.moveTo(0,y(0));x.lineTo(w,y(0));x.stroke();
  x.strokeStyle='#ffd166';x.lineWidth=2.5*k;x.lineJoin='round';
  x.beginPath();
  let last=null;
  for(const [t,v] of points){
    if(!Number.isFinite(v)){last=null;continue}
    const px=w*(1-(now-t)/length);
    last!==null && t-last<120?x.lineTo(px,y(v)):x.moveTo(px,y(v));
    last=t;
  }
  x.stroke();
}
let drawn=0;
function render(now){
  requestAnimationFrame(render);
  if(now-drawn<45) return;
  drawn=now;
  const busy=!!session,running=session?.phase==='running',live=fresh(),fps=previewFps(),calibrated=!!calibration?.axis;
  document.body.classList.toggle('busy',busy);
  step('sensor',!!samples,busy||connecting);
  el('sensor').lastElementChild.textContent=connecting?'מתחבר…':!samples?'חיבור ב־Bluetooth':live?'מחובר, לחיצה מנתקת':'מחובר, אין נתונים';
  step('camera',!!stream,busy||opening);
  el('camera').lastElementChild.textContent=opening?'נפתחת…':stream?'פועלת, לחיצה מכבה':'הפעלה וכיוון';
  step('still',!!calibration,busy||!live);
  step('bent',calibrated,busy||!live||!calibration);
  const r=el('record');
  r.disabled=!running && (busy||!live||!stream||opening);
  r.classList.toggle('on',running);
  r.textContent=running?'עצירה ושמירה':busy?'שומר…':live && stream && !calibrated?'הקלטה ללא כיול':'התחלת הקלטה';
  el('mark').hidden=!running;
  el('empty').hidden=!!stream||!!replay;
  el('closeReplay').hidden=!replay;
  el('clock').hidden=!running;
  if(running){const s=(clock()-session.start)/1000;el('clock').textContent=`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`}
  el('fpsTag').textContent=Number.isFinite(fps)?ltr(fps.toFixed(0)+' fps'):'';
  el('fpsTag').classList.toggle('bad',fps<Number(el('fps').value)*.93);
  el('hzTag').textContent=live && !replay?ltr(recent.filter(s=>s.arrival>latest.arrival-1000).length+' Hz'):'';
  const angle=replay?replay.angle:live?(calibrated?latest.shank:latest.pitch):NaN;
  leg.show(replay||calibrated?angle:NaN);
  el('angle').textContent=Number.isFinite(angle)?angle.toFixed(0)+'°':'—';
  el('angleName').textContent=replay?'זווית השוק בהקלטה':calibrated||!live?'זווית השוק':'Pitch גולמי, לפני כיול';
  const points=replay?replay.t.map((t,i)=>[t,replay.angles[i]]).filter(p=>Math.abs(p[0]-replay.t[replay.i||0])<2500)
    :recent.map(s=>[s.arrival,calibrated?s.shank:s.pitch]);
  drawTrace(points,replay?(replay.t[replay.i||0]||0)+2500:now,5000);
  const v=points.map(p=>p[1]).filter(Number.isFinite);
  el('span').textContent=v.length?`${Math.min(...v).toFixed(0)}° … ${Math.max(...v).toFixed(0)}°`:'—';
  el('cycles').textContent=replay?replay.take.meta.approximate_cycles:running?session.cycles:'—';
}

leg.direction(el('heading').value==='left');
driveText();
requestAnimationFrame(render);
try{
  takes=await store.allTakes();
  await recover();
  await navigator.storage?.persist?.();
}catch{say('אין אחסון מקומי בדפדפן. הורד כל הקלטה מיד בסיומה.',true)}
list();
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
