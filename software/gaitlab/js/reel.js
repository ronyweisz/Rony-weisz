// The walk on the home screen: the recorded video with the anatomy on the leg, and both angle signals under it.
import {h,icon,button} from './ui.js';
import {L,num} from './i18n.js';
import {analysis,video as videoOf} from './data.js';
import {track,drawLimb,loadLimb,lightOf} from './limb.js';
import {mapOptions} from './mapped.js';
import {interpolator} from './signal.js';
import {camera} from './camera.js';
import {DARK} from './charts.js';
export async function reel(t,alive){
  const [x]=await Promise.all([analysis(t),loadLimb().catch(()=>{})]);
  if(!alive()) return null;
  const {a,raw}=x,times=raw.frames.video,stamps=raw.frames.t,from=a.windows[0]?.[0]??stamps[0],to=a.windows.at(-1)?.[1]??stamps.at(-1);
  const legAt=t.derived.pose?track(x,t.derived.pose):null,imuAt=interpolator(a.imu.tc,a.imu.v,50),videoAt=a.video?interpolator(a.video.t,a.video.v,60):()=>NaN;
  const url=URL.createObjectURL(videoOf(t)),v=h('video',{src:url,playsInline:true,preload:'auto','aria-label':L('סרטון ההליכה','Video of the walk')}),over=h('canvas'),trace=h('canvas.reel-trace'),imu=h('b.num'),vid=h('b.num');
  v.muted=true;
  const play=button('',()=>v.paused?v.play():v.pause(),{icon:'play',title:L('ניגון או עצירה','Play or pause'),name:'reel-play'});
  v.onplay=v.onpause=()=>play.replaceChildren(icon(v.paused?'play':'pause'));
  const seek=h('input',{type:'range',min:0,max:1000,value:0,'data-name':'reel-seek','aria-label':L('מיקום בהליכה','Position in the walk')});
  const at=ms=>{let lo=0,hi=stamps.length-1;while(hi-lo>1){const k=(lo+hi)>>1;stamps[k]<=ms?lo=k:hi=k}return lo};
  const toTime=ms=>{const k=at(ms);v.currentTime=first+(times[k]+3)/1000};
  let first=0,now=from,light,on=true,paths=null;
  const signals=[[DARK.imu,a.imu.tc,a.imu.v],...(a.video?[[DARK.video,a.video.t,a.video.v]]:[])];
  function lines(w,g){ // drawn once for each size, the cursor moves over it
    const c=h('canvas');c.width=trace.width;c.height=trace.height;
    const q=c.getContext('2d');q.scale(devicePixelRatio||1,devicePixelRatio||1);
    const seen=signals.flatMap(([,ts,vs])=>vs.filter((n,i)=>Number.isFinite(n)&&ts[i]>=from&&ts[i]<=to)),low=seen.reduce((m,n)=>Math.min(m,n),0),high=seen.reduce((m,n)=>Math.max(m,n),1),y=n=>g-7-(n-low)/(high-low)*(g-14);
    q.strokeStyle='#ffffff40';q.setLineDash([3,5]);q.beginPath();q.moveTo(0,y(0));q.lineTo(w,y(0));q.stroke();q.setLineDash([]);
    q.lineJoin='round';
    for(const [color,ts,vs] of [...signals].reverse()){ // the video wide and faint below, the sensor thin above
      const under=color===DARK.video;q.lineWidth=under?5:1.8;q.globalAlpha=under?.6:1;q.strokeStyle=color;q.beginPath();let pen=false,last=0;
      ts.forEach((s,i)=>{if(s<from||s>to) return;if(!Number.isFinite(vs[i])||s-last>150) pen=false;if(Number.isFinite(vs[i])){q[pen?'lineTo':'moveTo']((s-from)/(to-from)*w,y(vs[i]));pen=true}last=s});
      q.stroke();
    }
    return c;
  }
  const fit=c=>{const k=devicePixelRatio||1,w=Math.round(c.clientWidth*k),g=Math.round(c.clientHeight*k);if(c.width===w&&c.height===g) return false;c.width=w;c.height=g;return true};
  function show(){
    if(!on || !over.clientWidth) return;
    const k=devicePixelRatio||1,w=over.clientWidth,g=over.clientHeight,ratio=(v.videoWidth||16)/(v.videoHeight||9),W=Math.min(w,g*ratio),H=W/ratio,area={x:(w-W)/2,y:(g-H)/2,w:W,h:H};
    fit(over);
    const c=over.getContext('2d');c.setTransform(k,0,0,k,0,0);c.clearRect(0,0,w,g);
    const leg=legAt?.(now);
    if(leg?.ok){light=lightOf(v,v.videoWidth,v.videoHeight,leg,light);drawLimb(c,leg,area,{...mapOptions(),numbers:false,arc:false,light},area)}
    const tw=trace.clientWidth,tg=trace.clientHeight;
    if(fit(trace)||!paths) paths=lines(tw,tg);
    const q=trace.getContext('2d'),px=Math.max(0,Math.min(1,(now-from)/(to-from)))*tw;
    q.setTransform(1,0,0,1,0,0);q.clearRect(0,0,trace.width,trace.height);q.drawImage(paths,0,0);q.setTransform(k,0,0,k,0,0);
    q.fillStyle='#ffffff1c';q.fillRect(0,0,px,tg);q.fillStyle='#fff';q.fillRect(px-1,0,2,tg);
    const say=(e,n)=>{e.textContent=Number.isFinite(n)?num(Math.round(n)||0,0)+'°':'–'};
    say(imu,imuAt(now));say(vid,videoAt(now));
    if(document.activeElement!==seek||!v.paused) seek.value=(now-from)/(to-from)*1000;
  }
  const near=ms=>{let lo=0,hi=times.length-1;while(hi-lo>1){const k=(lo+hi)>>1;times[k]<=ms?lo=k:hi=k}return ms-times[lo]<times[hi]-ms?lo:hi};
  const frame=(_,m)=>{
    if(!on) return;
    now=stamps[near((m.mediaTime-first)*1000)]??now;show();
    if(now>=to-20 && !v.paused) toTime(from); // the walk again, without the standing and the kicks
    v.requestVideoFrameCallback(frame);
  };
  const calm=matchMedia('(prefers-reduced-motion:reduce)').matches||!!camera.stream; // never competes with a camera that is on
  v.addEventListener('loadeddata',()=>{
    if(v.requestVideoFrameCallback){v.requestVideoFrameCallback((_,m)=>{first=m.mediaTime;v.requestVideoFrameCallback(frame);toTime(from+(calm?(to-from)*.3:0));if(!calm) v.play().catch(()=>{})});v.currentTime=.0001}
    else{v.ontimeupdate=()=>{now=stamps[near(v.currentTime*1000)]??now;show()};toTime(from)}
  },{once:true});
  seek.oninput=()=>{v.pause();toTime(from+seek.value/1000*(to-from))};
  trace.onpointerdown=e=>{const go=z=>{const b=trace.getBoundingClientRect();toTime(from+Math.max(0,Math.min(1,(z.clientX-b.left)/b.width))*(to-from))};v.pause();go(e);trace.setPointerCapture(e.pointerId);trace.onpointermove=go;trace.onpointerup=trace.onpointercancel=()=>{trace.onpointermove=null}};
  const hidden=()=>document.hidden&&v.pause();document.addEventListener('visibilitychange',hidden);
  const size=new ResizeObserver(()=>show());size.observe(over);size.observe(trace);
  const key=(color,name,value)=>h('span',null,h('i',{style:'background:'+color}),name,value);
  return {node:h('div.reel-body',null,h('div.reel-video',{style:`aspect-ratio:${raw.meta.video_width||16}/${raw.meta.video_height||9}`},v,over),trace,
      h('div.reel-bar',null,play,seek,h('div.reel-keys',{dir:'auto'},key(DARK.imu,L('חיישן','Sensor'),imu),a.video?key(DARK.video,L('וידאו','Video'),vid):h('span',null,L('הווידאו עוד לא נותח','Video not analysed yet'))))),
    stop(){on=false;v.pause();size.disconnect();document.removeEventListener('visibilitychange',hidden);v.removeAttribute('src');v.load();URL.revokeObjectURL(url)}};
}
