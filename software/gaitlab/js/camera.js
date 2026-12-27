// Camera acquisition. frames keeps the preview frames of the last 1.5 s, on the performance.now clock.
import {settings} from './settings.js';
import {emit} from './bus.js';
import {L} from './i18n.js';
import {demoPose} from './sensor.js';
import {drawWalker} from './draw-walker.js';
import {PLAN} from './demo-model.js';

export const camera={stream:null,opening:false,demo:false,frames:[],onframe:null,devices:[]};
const clock=()=>performance.now();
export const video=Object.assign(document.createElement('video'),{muted:true,playsInline:true});
video.setAttribute('playsinline','');
let stopDemo=null;

function watch(){
  const mine=camera.stream;
  if(!video.requestVideoFrameCallback) return;
  const next=(now,meta)=>{
    if(camera.stream!==mine) return;
    camera.frames.push({now,cap:meta.captureTime,n:meta.presentedFrames});
    while(camera.frames[0].now<now-1500) camera.frames.shift();
    camera.onframe?.({now,cap:meta.captureTime});
    video.requestVideoFrameCallback(next);
  };
  video.requestVideoFrameCallback(next);
}
export function previewFps(){
  const a=camera.frames[0],b=camera.frames.at(-1);
  return camera.stream && b && clock()-b.now<700 && b.now-a.now>700?(b.n-a.n)*1000/(b.now-a.now):NaN;
}
export function closeCamera(){
  stopDemo?.();
  stopDemo=null;
  camera.stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});
  Object.assign(camera,{stream:null,frames:[],demo:false});
  video.srcObject=null;
  emit('state');
}
export async function openCamera({demo=false}={}){
  closeCamera();
  if(!window.MediaRecorder || !navigator.mediaDevices) throw Error(L('הדפדפן לא מאפשר צילום. פתח את הדף בכתובת https או 127.0.0.1.','This browser cannot record here. Open the page from https or 127.0.0.1.'));
  camera.opening=true;
  emit('state');
  const s=settings(),fps=Number(s.fps),height=Number(s.quality),id=s.device;
  try{
    if(demo){
      camera.stream=demoStream();
      camera.demo=true;
    }else{
      const want={width:{ideal:height*16/9},height:{ideal:height},...(id?{deviceId:{exact:id}}:{facingMode:{ideal:'environment'}})};
      try{camera.stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{...want,frameRate:{exact:fps}}})}
      catch(e){
        if(e.name!=='OverconstrainedError') throw e;
        delete want.deviceId;
        camera.stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{...want,frameRate:{ideal:fps}}});
      }
      camera.devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
    }
    camera.stream.getVideoTracks()[0].onended=()=>{emit('camera-lost');closeCamera()};
    video.srcObject=camera.stream;
    await video.play();
    watch();
  }catch(e){
    closeCamera();
    throw Error({NotAllowedError:L('אין הרשאה למצלמה. אשר אותה בהגדרות האתר.','No camera permission. Allow it in the site settings.'),
      NotReadableError:L('המצלמה תפוסה באפליקציה אחרת.','The camera is in use by another app.')}[e.name]||L('המצלמה לא נפתחה: ','The camera did not open: ')+e.message);
  }finally{camera.opening=false;emit('state')}
}
function demoStream(){
  const c=document.createElement('canvas');
  c.width=1280;c.height=720;
  const x=c.getContext('2d',{alpha:false});
  let alive=true;
  const draw=()=>{
    if(!alive) return;
    const t=clock();
    drawWalker(x,1280,720,demoPose.mode==='run'?Math.min(t-demoPose.start,PLAN.at(-1).end_ms):0);
    requestAnimationFrame(draw);
  };
  draw();
  stopDemo=()=>{alive=false};
  return c.captureStream(60);
}
