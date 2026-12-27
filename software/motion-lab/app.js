import {videoTimes,frameTable} from './frames.js';
const el=id=>document.getElementById(id);
const uuid=n=>'980fc32'+n+'-99a6-45dd-a1ef-80531b125b50';
const clock=()=>performance.now();
let device,link,command,result,latest,zero=0,session,pending,connecting=false;
let history=[],renderAt=0;
const fresh=()=>link && latest && clock()-latest.time<500;
const validDuration=()=>el('seconds').value!=='' && el('seconds').checkValidity();
function say(text,warn=false){
  el('message').textContent=text;
  el('message').classList.toggle('warn',warn);
}
function controls(){
  const busy=!!session || !!pending || connecting;
  el('ble').disabled=busy;
  el('ble').classList.toggle('on',!!link);
  el('connectLabel').textContent=connecting?'מתחבר…':link?'ניתוק Bluetooth':'חיבור Bluetooth';
  el('seconds').disabled=el('fps').disabled=busy;
  el('zero').disabled=busy || !fresh();
  el('reset').disabled=busy || !fresh() || !command || !result;
  const running=session?.phase==='running';
  el('record').disabled=!running && (busy || !fresh() || !validDuration());
  el('record').classList.toggle('stop',running);
  el('record').textContent=running?'עצירה ושמירה':session?.phase==='saving'?'שומר…':session?'מפעיל מצלמה…':'התחלת הקלטה';
  document.body.classList.toggle('busy',!!session);
}
function accept(event){
  if(event.target!==link) return;
  const v=event.target.value;
  if(v.byteLength!==20 || v.getUint8(0)!==1) return;
  const time=clock(), yaw=v.getInt16(6,true)/100,pitch=v.getInt16(8,true)/100,roll=v.getInt16(10,true)/100;
  if(Math.abs(pitch)>90 || Math.abs(yaw)>180 || Math.abs(roll)>180) return;
  const sample={time,pitch,ms:v.getUint32(1,true)};
  if(latest && sample.ms<latest.ms && latest.ms-sample.ms<0x80000000){
    stop('הבקר אותחל');
    clearZero();
  }
  if(!latest) say('החיישן מחובר. בתחילת ההקלטה תאושר גישה למצלמה.');
  latest=sample;
  history.push(sample);
  while(history.length && history[0].time<time-5000) history.shift();
  if(session?.phase==='running'){
    session.rows.push([+(time-session.start).toFixed(3),sample.ms,v.getUint8(5),yaw,pitch,roll,
      +(pitch-session.zero).toFixed(2),session.zero,v.getUint32(12,true),v.getUint32(16,true)]);
  }
}
function clearZero(){
  zero=0;
  history=[];
  el('angleLabel').textContent='זווית החיישן · Pitch';
}
function setZero(value){
  zero=value;
  history=[];
  el('angleLabel').textContent='זווית ביחס לאפס';
}
function disconnect(){
  device?.removeEventListener('gattserverdisconnected',disconnect);
  link?.removeEventListener('characteristicvaluechanged',accept);
  result?.removeEventListener('characteristicvaluechanged',ack);
  if(device?.gatt.connected) device.gatt.disconnect();
  device=link=command=result=latest=null;
  clearZero();
  if(pending) clearTimeout(pending.timer);
  const interrupted=!!pending;
  pending=null;
  stop('Bluetooth נותק');
  say(interrupted?'החיבור נותק באמצע האיפוס. מצב התדר אינו ידוע.':'החיבור נותק. אפשר להתחבר שוב.',true);
  controls();
}
el('ble').onclick=async()=>{
  if(link) return disconnect();
  if(!navigator.bluetooth) return say('פתח את הקישור ישירות ב־Chrome בטלפון Android עם Bluetooth מופעל.',true);
  connecting=true;
  controls();
  try{
    device=await navigator.bluetooth.requestDevice({filters:[{services:[uuid(0)]}]});
    device.addEventListener('gattserverdisconnected',disconnect);
    const server=await device.gatt.connect();
    const service=await server.getPrimaryService(uuid(0));
    link=await service.getCharacteristic(uuid(1));
    link.addEventListener('characteristicvaluechanged',accept);
    say('מחובר לבקר, ממתין לזוויות מהחיישן…');
    await link.startNotifications();
    try{
      command=await service.getCharacteristic(uuid(2));
      result=await service.getCharacteristic(uuid(3));
      result.addEventListener('characteristicvaluechanged',ack);
      await result.startNotifications();
    }catch{
      command=null;
      say('ערוץ האיפוס המשולב אינו זמין. אפשר להקליט ולאפס מקומית.',true);
    }
  }catch(e){
    disconnect();
    say('החיבור לא הושלם. נתק את הבקר מהמחשב, הפעל Bluetooth ובחר LILYGO-IMU. '+e.name,true);
  }finally{connecting=false;controls()}
};
el('zero').onclick=()=>{
  if(!fresh() || session || pending) return;
  setZero(latest.pitch);
  say('נקודת האפס נשמרה בטלפון עד לניתוק.');
};
function resetFailed(){
  if(!pending) return;
  clearTimeout(pending.timer);
  pending=null;
  say('חסר אישור מהבקר. מצב התדר אינו ידוע. בדוק את המכשיר לפני ניסיון נוסף.',true);
  controls();
}
function ack(event){
  const v=event.target.value;
  if(!pending || v.byteLength!==4 || !pending.bytes.every((b,i)=>b===v.getUint8(i))) return;
  clearTimeout(pending.timer);
  setZero(pending.pitch);
  pending=null;
  say('הבקר אישר את סיום רצף האיפוס. 80 Hz הוא ערך משוער. התדר בפועל אינו נמדד.');
  controls();
}
el('reset').onclick=async()=>{
  if(session || pending || !fresh() || !command || !result) return;
  if(!confirm('הפקודה תפעיל לחיצות תדר במשך כ־16 שניות ולאחר מכן מעקב אוטומטי לפי הזווית. יש לבצע עם אלקטרודות מנותקות מאדם. להמשיך?')) return;
  const currentLink=link;
  const confirmed=clock();
  await new Promise(resolve=>setTimeout(resolve,150));
  if(link!==currentLink || !fresh() || latest.time<=confirmed || session || pending || !command)
    return say('נדרשת דגימה עדכנית לפני האיפוס. נסה שוב.',true);
  const bytes=crypto.getRandomValues(new Uint8Array(4));
  bytes[0]=90;
  pending={bytes,pitch:latest.pitch,timer:setTimeout(resetFailed,26000)};
  controls();
  say('איפוס הבקר מתבצע. החזק את החיישן במנוחה עד לסיום.');
  try{await command.writeValueWithResponse(bytes)}catch{if(pending?.bytes===bytes) resetFailed()}
};
function render(now){
  requestAnimationFrame(render);
  if(now-renderAt<100) return;
  renderAt=now;
  controls();
  const active=fresh();
  el('angle').textContent=active?(latest.pitch-zero).toFixed(2)+'°':'—°';
  el('signal').textContent=!link?'החיישן מנותק':active?'מתקבלות זוויות':'ממתין לדגימות';
  el('rate').textContent=active?history.filter(s=>now-s.time<1000).length+' Hz':'— Hz';
  const running=session?.phase==='running';
  const seconds=running?Math.max(0,Math.ceil((session.end-now)/1000)):validDuration()?Number(el('seconds').value):0;
  el('timer').textContent=[Math.floor(seconds/60),seconds%60].map(v=>String(v).padStart(2,'0')).join(':');
  el('timeLabel').textContent=running?'נותרו':'משך צילום';
  const canvas=el('trace'), w=canvas.width=canvas.clientWidth*2,h=canvas.height=canvas.clientHeight*2;
  const ctx=canvas.getContext('2d');
  ctx.strokeStyle='#345156';
  ctx.beginPath();
  for(let i=0;i<=10;i++){ctx.moveTo(w*i/10,0);ctx.lineTo(w*i/10,h)}
  for(let i=0;i<=4;i++){ctx.moveTo(0,h*i/4);ctx.lineTo(w,h*i/4)}
  ctx.stroke();
  ctx.beginPath();
  let last=-Infinity;
  const range=Math.max(15,...history.map(s=>Math.abs(s.pitch-zero)*1.1));
  for(const s of history){
    const x=w*(1-(now-s.time)/5000),y=h*(1-(s.pitch-zero)/range)/2;
    if(s.time-last>100) ctx.moveTo(x,y);else ctx.lineTo(x,y);
    last=s.time;
  }
  ctx.lineWidth=4;ctx.strokeStyle='#79f3cc';ctx.stroke();
}
requestAnimationFrame(render);
async function record(){
  if(session || pending || !fresh() || !validDuration()) return;
  const fps=Number(el('fps').value);
  const duration=Number(el('seconds').value);
  const s=session={phase:'opening',fps,duration,zero,rows:[],chunks:[],reason:''};
  controls();
  say('פותח את המצלמה האחורית…');
  try{
    if(!window.MediaRecorder || !navigator.mediaDevices) throw Error('נדרש Chrome עדכני עם גישה למצלמה.');
    const type=['video/webm;codecs=vp8','video/webm;codecs=vp9','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    if(!type) throw Error('הקלטת WebM אינה זמינה בדפדפן הזה.');
    s.stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{
      facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720},frameRate:{exact:fps}
    }});
    if(s.reason || document.hidden) throw Error(s.reason || 'חזור לאפליקציה ונסה שוב.');
    const track=s.stream.getVideoTracks()[0];
    const settings=track.getSettings();
    if(settings.frameRate && Math.abs(settings.frameRate-fps)>1) throw Error('המצלמה מציעה '+settings.frameRate+' FPS. בחר קצב נתמך.');
    el('camera').hidden=false;
    el('preview').srcObject=s.stream;
    el('cameraRate').textContent=fps+' FPS · יעד';
    await el('preview').play();
    if(!fresh() || s.reason || document.hidden) throw Error('ההקלטה בוטלה. ודא שיש קליטה מהחיישן והחלון פעיל.');
    s.rec=new MediaRecorder(s.stream,{mimeType:type,videoBitsPerSecond:8000000});
    s.rec.ondataavailable=e=>{if(e.data.size) s.chunks.push(e.data)};
    s.rec.onerror=()=>stop('שגיאת קידוד וידאו');
    s.rec.onstop=()=>finish(s);
    track.onended=()=>stop('המצלמה נותקה');
    s.id='IMU-'+new Date().toISOString().replace(/[:.]/g,'-');
    s.start=clock();
    s.end=s.start+duration*1000;
    s.rec.start(1000);
    s.phase='running';
    s.timer=setTimeout(()=>stop(''),duration*1000);
    s.check=setInterval(()=>{if(!fresh()) stop('אבדו דגימות החיישן')},150);
    controls();
    say('מקליט וידאו וזוויות. השאר את האפליקציה בחזית.');
    if(navigator.wakeLock){
      try{
        const lock=await navigator.wakeLock.request('screen');
        if(s.phase==='running') s.lock=lock;else lock.release();
      }catch{}
    }
  }catch(e){
    release(s);
    session=null;
    controls();
    const errors={
      OverconstrainedError:'המצלמה לא מאפשרת '+fps+' FPS בדפדפן.'+(fps===60?' אפשר לבחור 30 FPS ולהתחיל שוב.':''),
      NotAllowedError:'אפשר גישה למצלמה בהגדרות האתר ב־Chrome ונסה שוב.',
      NotReadableError:'המצלמה אינה זמינה. סגור אפליקציות אחרות שמשתמשות בה ונסה שוב.'
    };
    say(errors[e.name] || e.message,true);
  }
}
function release(s){
  clearTimeout(s.timer);
  clearInterval(s.check);
  s.lock?.release().catch(()=>{});
  s.stream?.getTracks().forEach(t=>t.stop());
  el('preview').srcObject=null;
  el('camera').hidden=true;
}
function stop(reason){
  const s=session;
  if(!s || s.phase==='saving') return;
  s.reason=reason;
  if(s.phase==='opening') return;
  s.phase='saving';
  controls();
  if(s.rec.state!=='inactive') s.rec.stop();
  release(s);
}
el('record').onclick=()=>session?stop('נעצר ידנית'):record();
document.addEventListener('visibilitychange',()=>{if(document.hidden) stop('האפליקציה עברה לרקע')});
window.addEventListener('beforeunload',e=>{if(session){e.preventDefault();e.returnValue=true}});
const csv=text=>new Blob([text],{type:'text/csv;charset=utf-8'});
async function finish(s){
  if(s.phase!=='saving'){s.reason='הצילום הופסק';s.phase='saving';release(s)}
  say('מחשב קצב פריימים ושומר בטלפון…');
  const video=new Blob(s.chunks,{type:'video/webm'});
  s.chunks=[];
  const head='arrival_ms,device_ms,packet_index,yaw_deg,pitch_deg,roll_deg,pitch_relative_deg,zero_deg,missing_total,i2c_errors_total';
  const data=csv([head,...s.rows.map(row=>row.join(','))].join('\n'));
  const item={id:s.id,video,data,reason:s.reason,target:s.fps,count:s.rows.length};
  try{
    const times=await videoTimes(video);
    item.frames=csv(frameTable(times,s.rows));
    item.n=times.length;
    item.span=times.at(-1)-times[0];
    item.fps=item.span>0?(item.n-1)*1000/item.span:0;
    item.gaps=times.filter((t,i)=>i>0 && t-times[i-1]>1500/s.fps).length;
  }catch{item.reason+=' לא ניתן לקרוא את זמני הפריימים.'}
  show(item);
  try{
    await dbAction('put',item);
    say('ההקלטה נשמרה בטלפון. קישורי ההורדה מופיעים למטה.');
  }catch{say('השמירה בדפדפן נכשלה. הורד את הקבצים לפני סגירת העמוד.',true)}
  session=null;
  controls();
}
function dbAction(method,item){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('motion-lab-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('takes',{keyPath:'id'});
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction('takes',method==='getAll'?'readonly':'readwrite');
      const store=tx.objectStore('takes');
      const op=method==='getAll'?store.getAll():store[method](item);
      tx.oncomplete=()=>{db.close();resolve(op.result)};
      tx.onabort=()=>{db.close();reject(tx.error)};
    };
  });
}
function show(item){
  if(document.getElementById(item.id)) return;
  const box=document.createElement('section');
  box.className='panel result';
  box.id=item.id;
  const title=document.createElement('h2');
  title.textContent='הקלטה · '+new Date(item.id.slice(4,17)+':'+item.id.slice(18,20)+':'+item.id.slice(21,23)+'Z').toLocaleString('he-IL');
  box.append(title);
  const desc=document.createElement('p');
  desc.textContent=item.count+' דגימות IMU'+(item.n?' · '+item.n+' פריימים · '+item.fps.toFixed(2)+' FPS בפועל':'');
  box.append(desc);
  const warning=document.createElement('p');
  warning.className='warn';
  warning.textContent=[item.reason,!item.video.size?'לא התקבל וידאו.':'',item.fps<item.target-1?'קצב הצילום נמוך מהיעד.':'',item.gaps?'פערים בין פריימים: '+item.gaps:''].filter(Boolean).join(' ');
  if(warning.textContent) box.append(warning);
  const links=document.createElement('div');
  links.className='links';
  const urls=[];
  for(const [blob,suffix,label] of [[item.video,'.webm','וידאו'],[item.data,'-imu.csv','זוויות CSV'],[item.frames,'-frames.csv','פריימים CSV']]){
    if(!blob?.size) continue;
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    urls.push(a.href);
    a.download=item.id+suffix;
    a.textContent=label;
    links.append(a);
  }
  box.append(links);
  const remove=document.createElement('button');
  remove.style.cssText='margin-top:10px;font-size:.86rem;background:transparent;color:#ffb3ac';
  remove.textContent='מחיקה מהמכשיר';
  remove.onclick=async()=>{
    if(!confirm('למחוק לצמיתות את ההקלטה ואת הטבלאות השמורות באתר?')) return;
    try{await dbAction('delete',item.id); urls.forEach(u=>URL.revokeObjectURL(u));box.remove()}
    catch{say('לא ניתן למחוק כרגע.',true)}
  };
  box.append(remove);
  el('results').prepend(box);
}
dbAction('getAll').then(items=>items.forEach(show)).catch(()=>say('אחסון מקומי אינו זמין. הורד את הקבצים מיד אחרי הצילום.',true));
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
