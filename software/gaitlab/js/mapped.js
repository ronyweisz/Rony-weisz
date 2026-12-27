// The second video of a trial: the recording with the anatomy and nerve map on the leg. Made on this device from the
// original, frame by frame, and stored apart from it. The original file is only read.
import {frameReader} from './pose.js';
import {track,drawLimb,drawKey,loadLimb,layout,closeUp,lightOf} from './limb.js';
import {mp4} from './mp4.js';
import {video as videoOf,analysis,update} from './data.js';
import {settings} from './settings.js';
import * as store from './store.js';
import {L} from './i18n.js';
export const canMap=()=>'VideoEncoder' in globalThis;
export const mapOptions=(s=settings())=>({style:s.map_style,nerve:s.map_nerve,strength:Number(s.map_strength),cords:s.map_cords,numbers:s.map_numbers,arc:s.map_arc,zoom:s.map_zoom});
// Up to date: made from the analysis that is on screen now.
export const mapState=(t,x)=>!t.derived.mapped?'none':t.derived.mapped.key===x.key?'ready':'old';
export const mappedVideo=async t=>(await store.get('mapped',t.id))?.blob;

async function encoderFor(width,height,fps){
  const common={width,height,framerate:fps,bitrate:Math.round(Math.max(2e6,width*height*fps*.13)),latencyMode:'quality'};
  for(const codec of ['avc1.640028','avc1.64002a','avc1.4d0028','avc1.42002a','vp09.00.40.08']){
    const c={...common,codec,...(codec.startsWith('avc')?{avc:{format:'avc'}}:{})};
    try{if((await VideoEncoder.isConfigSupported(c)).supported) return c}catch{}
  }
  throw Error(L('הדפדפן הזה לא יודע לשמור וידאו. נסה Chrome במחשב.','This browser cannot save video. Try Chrome on a computer.'));
}
export async function makeMapped(t,{signal,progress}={}){
  if(!canMap()) throw Error(L('הדפדפן הזה לא יודע לשמור וידאו. נסה Chrome במחשב.','This browser cannot save video. Try Chrome on a computer.'));
  const x=await analysis(t),pose=t.derived.pose,opt=mapOptions(),leg=pose && track(x,pose);
  if(!leg) throw Error(L('קודם צריך לנתח את הווידאו.','Analyse the video first.'));
  await loadLimb();
  const {t:stamps,video:times}=x.raw.frames,reader=await frameReader(videoOf(t),times);
  let encoder,problem;
  try{
    const v=reader.video,long=Math.max(v.videoWidth,v.videoHeight),scale=Math.min(1920,Math.max(1280,long))/long,plan=layout(v.videoWidth*scale,v.videoHeight*scale),c=document.createElement('canvas');
    c.width=plan.W;c.height=plan.H;
    // Half the frames of a 60 fps recording: this copy is for viewing, the measurements stay on the original.
    const rate=(times.length-1)*1000/(times.at(-1)-times[0]),stride=Math.max(1,Math.round(rate/Number(settings().map_fps))),fps=rate/stride;
    const config=await encoderFor(c.width,c.height,fps),samples=[],g=c.getContext('2d',{alpha:false}),view=plan.video,title=`${t.meta.person} · ${L('ניסוי','Trial')} ${t.meta.trial}${t.meta.synthetic?' · '+L('נתונים סינתטיים','Synthetic data'):''}`;
    let light;
    let description,lastKey=-1e9,drawn=0,by=0;
    encoder=new VideoEncoder({error:e=>problem=e,output:(k,meta)=>{
      if(meta?.decoderConfig?.description) description=meta.decoderConfig.description.slice(0);
      const data=new Uint8Array(k.byteLength);k.copyTo(data);samples.push({data,key:k.type==='key',us:k.timestamp});
    }});
    encoder.configure(config);
    let last=-1;
    const total=Math.ceil(times.length/stride);
    for(let n=0;n<total;n++){
      if(signal?.aborted) throw new DOMException('stopped','AbortError');
      if(problem) throw problem;
      const {frame:k}=await reader.at(n*stride);
      if(k<=last) continue;
      last=k;
      const now=leg(stamps[k]),area=opt.zoom?closeUp(now,view):view;
      light=lightOf(v,v.videoWidth,v.videoHeight,now,light);
      g.save();g.beginPath();g.rect(view.x,view.y,view.w,view.h);g.clip();g.drawImage(v,area.x,area.y,area.w,area.h);g.restore();
      drawLimb(g,now,area,{...opt,light},view);drawKey(g,now,plan.key,opt,title);
      if(now.ok){drawn++;if(now.source==='imu') by++}
      const us=Math.round((times[k]-times[0])*1000),frame=new VideoFrame(c,{timestamp:us});
      encoder.encode(frame,{keyFrame:us-lastKey>=1e6});frame.close();
      if(us-lastKey>=1e6) lastKey=us;
      while(encoder.encodeQueueSize>8) await new Promise(r=>setTimeout(r,2));
      if(n%5===0) progress?.((n+1)/total);
    }
    await encoder.flush();
    if(problem) throw problem;
    const gap=1e6/rate,blob=mp4({samples,width:c.width,height:c.height,codec:config.codec,description,end:(times.at(-1)-times[0])*1000+gap});
    await store.put('mapped',{id:t.id,blob});
    const info={at:new Date().toISOString(),key:x.key,...opt,codec:config.codec,width:c.width,height:c.height,frames:samples.length,fps:+fps.toFixed(2),frames_with_leg:drawn,frames_by_sensor:by,size:blob.size};
    await update(t,{mapped:info},{what:'anatomy-video',after:`${samples.length} frames, ${by} by sensor`});
    return blob;
  }finally{if(encoder && encoder.state!=='closed') encoder.close();reader.close()}
}
