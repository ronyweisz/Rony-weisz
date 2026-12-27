// Pose estimation in the browser with MediaPipe Pose Landmarker. The video never leaves the device.
import {MEDIAPIPE,STEP} from './posemodel.js';
import {L} from './i18n.js';
export const MODEL='MediaPipe Pose Landmarker full (float16, v1), tasks-vision 0.10.21';
const base=new URL('../vendor/mediapipe/',import.meta.url).href;
export const POSE_FILES=['vision_bundle.js','vision_wasm_internal.js','vision_wasm_internal.wasm','pose_landmarker_full.task'].map(f=>base+f);

async function detector(delegate){
  const {PoseLandmarker}=await import(base+'vision_bundle.js');
  const make=d=>PoseLandmarker.createFromOptions({wasmLoaderPath:base+'vision_wasm_internal.js',wasmBinaryPath:base+'vision_wasm_internal.wasm'},
    {baseOptions:{modelAssetPath:base+'pose_landmarker_full.task',delegate:d},runningMode:'VIDEO',numPoses:1});
  if(delegate!=='CPU') try{return [await make('GPU'),'GPU']}catch(e){if(delegate==='GPU') throw e}
  return [await make('CPU'),'CPU'];
}
const wait=(target,name,ms=8000)=>new Promise((ok,fail)=>{
  const done=()=>{clearTimeout(t);ok()},t=setTimeout(()=>{target.removeEventListener(name,done);fail(Error(name+' timeout'))},ms);
  target.addEventListener(name,done,{once:true});
});
// Shows chosen frames of a recording one by one. times = video_ms of every frame, relative to the first.
export async function frameReader(blob,times){
  const url=URL.createObjectURL(blob),v=document.createElement('video'),close=()=>{v.removeAttribute('src');v.load();URL.revokeObjectURL(url)};
  try{
    v.muted=true;v.preload='auto';v.src=url;
    await wait(v,'loadeddata',20000);
    // Frame shown after the last seek, from the browser itself, so a frame is never given the wrong number.
    let shown=null;
    const watch=(_,meta)=>{shown=meta.mediaTime;if(v.src) v.requestVideoFrameCallback(watch)};
    v.requestVideoFrameCallback?.(watch);
    const seek=async s=>{
      shown=null;
      const p=wait(v,'seeked');
      v.currentTime=s;
      await p;
      for(let i=0;i<12 && shown===null && v.requestVideoFrameCallback;i++) await new Promise(r=>setTimeout(r,4));
      return shown;
    };
    const first=(await seek(.0001))??0;
    return {video:v,close,at:async k=>{ // goes to frame k; answers with the frame that is really shown
      const gap=(times[k+1]??times[k]+16)-times[k],at=await seek(first+(times[k]+Math.min(gap*.4,8))/1000);
      if(at===null) return {frame:k,sure:false};
      const ms=(at-first)*1000;
      while(k>0 && Math.abs(times[k-1]-ms)<Math.abs(times[k]-ms)) k--;
      while(k<times.length-1 && Math.abs(times[k+1]-ms)<Math.abs(times[k]-ms)) k++;
      return {frame:k,sure:true};
    }};
  }catch(e){close();throw e}
}
// Goes through the video frame by frame.
export async function analyseVideo(blob,times,{stride=1,delegate='auto',signal,progress}={}){
  let model,reader;
  try{
    reader=await frameReader(blob,times);
    const v=reader.video,[m,used]=await detector(delegate);
    model=m;
    const scale=Math.min(1,960/Math.max(v.videoWidth,v.videoHeight)),c=document.createElement('canvas');
    c.width=Math.round(v.videoWidth*scale);c.height=Math.round(v.videoHeight*scale);
    const x=c.getContext('2d',{alpha:false,willReadFrequently:used==='CPU'});
    const list=[];
    for(let k=0;k<times.length;k+=stride) list.push(k);
    const rows=[],points=[];
    let unsure=0;
    for(let n=0;n<list.length;n++){
      if(signal?.aborted) throw new DOMException('stopped','AbortError');
      const {frame:k,sure}=await reader.at(list[n]);
      if(!sure) unsure++;
      if(rows.length && k<=rows.at(-1)) continue;
      x.drawImage(v,0,0,c.width,c.height);
      const r=model.detectForVideo(c,Math.round(times[k]*1000)/1000+1),body=r.landmarks[0],row=new Float32Array(STEP);
      if(body) ['L','R'].forEach((s,a)=>MEDIAPIPE[s].forEach((id,b)=>{
        const p=body[id];
        row[a*15+b*3]=p.x;row[a*15+b*3+1]=p.y;
        row[a*15+b*3+2]=p.x<0||p.x>1||p.y<0||p.y>1?0:p.visibility;
      }));
      r.close?.();
      rows.push(k);points.push(row);
      if(n%5===0){progress?.((n+1)/list.length);await new Promise(r=>setTimeout(r))}
    }
    const p=new Float32Array(rows.length*STEP);
    points.forEach((r,i)=>p.set(r,i*STEP));
    return {i:Int32Array.from(rows),p,edited:{},model:MODEL,delegate:used,stride,input_width:c.width,input_height:c.height,frame_checked:rows.length-unsure,made_at:new Date().toISOString()};
  }catch(e){
    if(e.name==='AbortError') throw e;
    throw Error(L('ניתוח הווידאו נכשל: ','The video analysis failed: ')+e.message);
  }finally{model?.close();reader?.close()}
}
