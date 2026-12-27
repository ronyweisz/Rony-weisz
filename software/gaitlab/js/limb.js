// Draws the anatomy and the nerves over the leg in a video frame.
// The leg model is the schematic of nerve-map.js, bent at the knee and the ankle. Where the leg is comes from the
// video analysis; the tilt of the shank comes from the sensor when the two are synchronised, otherwise from the video.
// It is an illustration placed on the leg: nerves and muscles are not detected in the participant.
import {VIEWS,NUMBER} from './nerve-map.js';
import {warper} from './warp.js';
import {NERVES,branches} from './anatomy.js';
import {POINTS,pointAt} from './posemodel.js';
import {interpolator,smooth,median} from './signal.js';
import {L,language,num} from './i18n.js';
const HIP=[153,-30],KNEE=[164,256],ANKLE=[159,540],HEEL=[122,578],TOE=[262,583];
const PICTURE=[70,-40,296,606]; // the part of the model that assets/leg.webp shows
const FILES={real:'../assets/leg.webp',tissue:'../assets/leg-tissue.webp'};
const MAX_GAP=120; // ms without a valid pose before the drawing disappears

// ---------- where the leg is ----------
// Positions of the joints over time, in units of the picture height. NaN where the video analysis has nothing valid.
export function track(x,pose){
  const {a,raw}=x,video=a.video,aspect=(raw.meta.video_width||16)/(raw.meta.video_height||9);
  if(!video) return null;
  const at={},limit=.3;
  for(const name of POINTS){
    const need=name==='knee'||name==='ankle',px=[],py=[];
    for(let r=0;r<pose.i.length;r++){
      const p=pointAt(pose,r,a.side,name),ok=need?video.valid[r]:p.c>=limit;
      px.push(ok?p.x*aspect:NaN);py.push(ok?p.y:NaN);
    }
    const f=[px,py].map(v=>interpolator(video.t,smooth(video.t,v,60),MAX_GAP));
    at[name]=t=>f.map(g=>g(t));
  }
  const recorded=raw.meta.walking_direction_in_image==='left'?-1:1;
  const sides=pose.i.length?[...pose.i.keys()].map(r=>{const h=pointAt(pose,r,a.side,'heel'),t=pointAt(pose,r,a.side,'toe');return h.c>=limit && t.c>=limit?Math.sign(t.x-h.x):NaN}):[];
  const way=interpolator(video.t,smooth(video.t,sides,600),1000);
  const size=median(video.t.map(t=>Math.hypot(...minus(at.ankle(t),at.knee(t)))).filter(Number.isFinite));
  const middle=median(video.t.map(t=>at.knee(t)[0]).filter(Number.isFinite))/aspect; // one side for the names in the whole video
  // Where a close-up looks: the knee and ankle over half a second, held where the leg is not found.
  const joints=video.t.map(t=>[t,...at.knee(t),...at.ankle(t)]).filter(v=>v.every(Number.isFinite)),times=joints.map(v=>v[0]);
  const centre=[v=>v[1]*.6+v[3]*.4,v=>v[2]*.6+v[4]*.4].map(f=>interpolator(times,smooth(times,joints.map(f),500),Infinity));
  const look=t=>times.length?centre.map(f=>f(Math.max(times[0],Math.min(times.at(-1),t)))):null;
  const imu=interpolator(a.imu.tc,a.imu.v,50),synced=!!a.sync?.ok;
  return t=>{
    const p=Object.fromEntries(POINTS.map(n=>[n,at[n](t)])),shank=synced?imu(t):NaN;
    if(![...p.knee,...p.ankle].every(Number.isFinite)) return {ok:false,shank:synced?imu(t):NaN,source:'imu',middle,size,look:look(t)};
    const facing=Math.sign(way(t)||0)||recorded,v=minus(p.ankle,p.knee),seen=Math.atan2(-v[0]*facing,v[1])*180/Math.PI-video.zero;
    const angle=Number.isFinite(shank)?shank:seen;
    if(Number.isFinite(shank)){
      const r=(shank+video.zero)*Math.PI/180,l=Math.hypot(...v),to=[p.knee[0]-l*Math.sin(r)*facing,p.knee[1]+l*Math.cos(r)],d=minus(to,p.ankle);
      p.ankle=to;p.heel=plus(p.heel,d);p.toe=plus(p.toe,d);
    }
    return {ok:true,p,facing,size,shank:angle,source:Number.isFinite(shank)?'imu':'video',middle,look:look(t)};
  };
}
const minus=(a,b)=>[a[0]-b[0],a[1]-b[1]],plus=(a,b)=>[a[0]+b[0],a[1]+b[1]];
const turn=(v,a)=>[v[0]*Math.cos(a)-v[1]*Math.sin(a),v[0]*Math.sin(a)+v[1]*Math.cos(a)];
const near=a=>Math.atan2(Math.sin(a),Math.cos(a));
const step=(x,a,b)=>{const k=Math.max(0,Math.min(1,(x-a)/(b-a)));return k*k*(3-2*k)};

// ---------- the bending model ----------
// Returns a function from model coordinates to picture pixels. leg: joints in pixels.
export function bend({p,facing},width){
  const seg=(from,to,a,b)=>{ // scaled along the bone to its length in the picture, across it by the common width
    const w=(to[0]-from[0])*width*facing,l=Math.hypot(...minus(b,a)),long=Math.sqrt(Math.max(1,l*l-w*w))/Math.abs(to[1]-from[1]);
    const v=minus(b,a);
    return {long,turn:near(Math.atan2(v[1],v[0])-Math.atan2((to[1]-from[1])*long,w))};
  };
  const shank=seg(KNEE,ANKLE,p.knee,p.ankle),hip=[...p.hip].every(Number.isFinite),sole=[...p.heel,...p.toe].every(Number.isFinite);
  const thigh=hip?seg(KNEE,HIP,p.knee,p.hip):shank;
  const s=minus(p.toe,p.heel),foot={long:width,turn:sole?near(Math.atan2(s[1],s[0])-Math.atan2(TOE[1]-HEEL[1],(TOE[0]-HEEL[0])*facing)):shank.turn};
  const mix=(a,b,k)=>({long:a.long+(b.long-a.long)*k,turn:a.turn+near(b.turn-a.turn)*k});
  const map=([x,y])=>{
    if(y<ANKLE[1]-60){const m=mix(thigh,shank,step(y,KNEE[1]-32,KNEE[1]+32));return plus(p.knee,turn([(x-KNEE[0])*width*facing,(y-KNEE[1])*m.long],m.turn))}
    const m=mix(shank,foot,step(y,ANKLE[1]-22,ANKLE[1]+18));
    return plus(p.ankle,turn([(x-ANKLE[0])*width*facing,(y-ANKLE[1])*m.long],m.turn));
  };
  return Object.assign(map,{thigh:hip,shank,foot});
}
let shapes;
function outline(d){ // an SVG path as lists of points
  return d.split(/(?=M)/).map(part=>{
    const e=document.createElementNS('http://www.w3.org/2000/svg','path');e.setAttribute('d',part);
    const n=Math.max(2,Math.ceil(e.getTotalLength()/5)),out=[];
    for(let i=0;i<=n;i++){const q=e.getPointAtLength(e.getTotalLength()*i/n);out.push([q.x,q.y])}
    return out;
  });
}
function model(){
  if(shapes) return shapes;
  const v=VIEWS.side;
  return shapes={skin:outline(v.skin),bones:v.bones.map(outline),muscles:Object.entries(v.muscles).map(([k,d])=>[k,outline(d)]),nerves:Object.entries(v.nerves).map(([k,[d,tag,deep]])=>[k,outline(d),tag,deep])};
}
let warps;
export async function loadLimb(){
  model();
  warps??=Promise.all(Object.entries(FILES).map(async([name,file])=>{
    const i=new Image();i.src=new URL(file,import.meta.url).href;await i.decode();
    try{return [name,warper(i,PICTURE)]}catch(e){console.warn(e);return [name,null]} // then the plain drawing is used
  })).then(list=>{warps.ready=Object.fromEntries(list)});
  await warps;
}
// The picture takes on the light of the recording around the leg. Changes slowly, so it never flickers.
const probe=()=>{const c=document.createElement('canvas');c.width=c.height=8;return c.getContext('2d',{willReadFrequently:true})};
let eye;
export function lightOf(source,width,height,leg,before){
  if(!leg?.ok) return before;
  eye??=probe();
  const k=height,x=(leg.p.knee[0]+leg.p.ankle[0])/2*k,y=(leg.p.knee[1]+leg.p.ankle[1])/2*k,r=leg.size*k*.75;
  eye.fillStyle='#777';eye.fillRect(0,0,8,8);
  try{eye.drawImage(source,x-r,y-r,r*2,r*2,0,0,8,8)}catch{return before}
  const d=eye.getImageData(0,0,8,8).data,m=[0,1,2].map(c=>{let s=0;for(let i=c;i<256;i+=4) s+=d[i];return s/64/255}),l=(m[0]*.3+m[1]*.59+m[2]*.11)||.01,level=Math.max(.62,Math.min(1.08,.55+.75*l));
  const now=m.map(v=>level*(1+.35*(Math.max(.7,Math.min(1.3,v/l))-1))); // a third of the colour cast
  return before?before.map((v,i)=>v+(now[i]-v)*.12):now;
}
// The frame enlarged around the leg. Returns the area for the whole frame, partly outside the visible one.
export function closeUp(leg,area){
  if(!leg?.look) return area;
  const z=Math.max(1,Math.min(4,1/(2.7*leg.size))),w=area.w*z,h=area.h*z,hold=(v,min)=>Math.max(min,Math.min(0,v));
  return {x:area.x+hold(area.w/2-leg.look[0]*h,area.w-w),y:area.y+hold(area.h*.52-leg.look[1]*h,area.h-h),w,h};
}
const related=id=>{const list=[id,...branches(id),...branches(id).flatMap(branches)];return {nerves:new Set([id]),muscles:new Set(list.flatMap(k=>NERVES[k].muscles))}};

// leg: from track(). area: where the frame is on the canvas, in canvas units. Options are the display settings.
export function drawLimb(c,leg,area,{style='real',nerve='',strength=.95,cords='key',numbers=false,arc=false,light}={},frame=area){
  if(!leg?.ok) return;
  const k=area.h,px=q=>[area.x+q[0]*k,area.y+q[1]*k],p=Object.fromEntries(Object.entries(leg.p).map(([n,q])=>[n,px(q)]));
  const width=leg.size*k/(ANKLE[1]-KNEE[1]),map=bend({p,facing:leg.facing},width),m=model(),lit=nerve?related(nerve):null;
  const trace=points=>{c.beginPath();points.forEach((q,i)=>c[i?'lineTo':'moveTo'](...map(q)))};
  c.save();
  c.beginPath();c.rect(frame.x,frame.y,frame.w,frame.h);c.clip();
  if(!map.thigh){const d=turn([1,0],map.shank.turn),n=turn([0,1],map.shank.turn),f=9999,a=p.knee;c.beginPath();c.moveTo(a[0]-d[0]*f,a[1]-d[1]*f);c.lineTo(a[0]+d[0]*f,a[1]+d[1]*f);c.lineTo(a[0]+(d[0]+n[0])*f,a[1]+(d[1]+n[1])*f);c.lineTo(a[0]+(n[0]-d[0])*f,a[1]+(n[1]-d[1])*f);c.clip()}
  c.lineJoin=c.lineCap='round';
  c.globalAlpha=strength;
  const fill=(list,color,edge,w=1)=>{for(const q of list){trace(q);c.closePath();c.fillStyle=color;c.fill();if(edge){c.strokeStyle=edge;c.lineWidth=w*width;c.stroke()}}};
  const warp=warps?.ready?.[style],lifelike=warp && !warp.lost;
  if(lifelike){
    const unit=c.getTransform().a,W=c.canvas.width,H=c.canvas.height,tone=style==='real'?light||[1,1,1]:[1,1,1];
    c.globalAlpha=1;c.drawImage(warp.draw(W,H,unit,map,tone,strength),0,0,W/unit,H/unit);
    if(lit){ // the muscles of the chosen nerve glow, the rest steps back
      for(const [id,d] of m.muscles){const on=lit.muscles.has(id);c.globalCompositeOperation=on?'soft-light':'multiply';c.globalAlpha=on?.75:.28;for(const q of d){trace(q);c.closePath();c.fillStyle=on?'#ffd0a0':'#503038';c.fill()}}
      c.globalCompositeOperation='source-over';
    }
  }else{
    fill(m.skin,'#5a231c','#f0c4a8',3);
    for(const [id,d] of m.muscles) fill(d,lit?lit.muscles.has(id)?'#e23c30':'#8a3f38':'#b8443b','#6d211c',1.2);
    for(const d of m.bones) fill(d,'#f3e8cd','#b39f78',1.2);
  }
  c.globalAlpha=1;
  const order=[...m.nerves].sort((a,b)=>(lit?.nerves.has(a[0])||0)-(lit?.nerves.has(b[0])||0));
  // Nerves as round cords: a shadow, the body, and a line of light on the side of the lamp.
  for(const [id,lines,,deep] of order){
    const on=!lit||lit.nerves.has(id),w=Math.max(1.3,(lit&&on?5:3.3)*width),color=cords==='natural'?'#ead07c':NERVES[id].color,soft=(on?1:.3)*(deep && !(lit&&on)?.75:1);
    for(const q of lines){
      const cord=(style_,size,alpha,shift=0)=>{c.save();c.translate(shift,shift);trace(q);c.globalAlpha=alpha*soft;c.strokeStyle=style_;c.lineWidth=size;c.stroke();c.restore()};
      if(lit&&on) cord('#fff6c8',w*2.6,.35);
      cord('#14060a',w*1.7,.5,w*.28);cord(color,w,1);cord('#fff',w*.3,.6,-w*.2);
    }
  }
  c.globalAlpha=1;
  if(numbers) for(const [id,,tag] of order){
    if(lit && !lit.nerves.has(id)) continue;
    const [x,y]=map(tag),r=Math.max(8*width,frame.h*.011);
    c.beginPath();c.arc(x,y,r,0,7);c.fillStyle=NERVES[id].color;c.fill();c.strokeStyle='#fff';c.lineWidth=r*.16;c.stroke();
    c.fillStyle='#fff';c.font=`700 ${r*1.3}px Arial,sans-serif`;c.textAlign='center';c.textBaseline='middle';c.fillText(NUMBER[id],x,y+r*.06);
  }
  if(arc){ // the tilt of the shank against the vertical
    const [x,y]=p.knee,l=Math.hypot(...minus(p.ankle,p.knee)),to=Math.atan2(p.ankle[1]-y,p.ankle[0]-x),r=l*.62,f=Math.max(12,frame.h*.03);
    c.strokeStyle='#fff';c.lineWidth=Math.max(1.5,l*.012);c.globalAlpha=.9;c.setLineDash([l*.03,l*.03]);c.beginPath();c.moveTo(x,y);c.lineTo(x,y+l*1.02);c.stroke();c.setLineDash([]);
    c.strokeStyle='#ffd23f';c.lineWidth*=1.8;c.beginPath();c.arc(x,y,r,Math.min(to,Math.PI/2),Math.max(to,Math.PI/2));c.stroke();c.globalAlpha=1;
    const mid=(to+Math.PI/2)/2,text=degrees(leg),tx=x+Math.cos(mid)*(r+f*1.5),ty=y+Math.sin(mid)*(r+f*1.1);
    c.font=`700 ${f}px Arial,sans-serif`;c.textAlign='center';c.textBaseline='middle';c.direction='ltr';c.lineWidth=f*.22;c.strokeStyle='#06121d';c.strokeText(text,tx,ty);c.fillStyle='#ffd23f';c.fillText(text,tx,ty);
  }
  c.restore();
}
const degrees=leg=>Number.isFinite(leg?.shank)?num(Math.round(leg.shank)||0,0)+'°':'–';
export const sourceText=leg=>!leg?.ok?L('הרגל לא זוהתה בפריים הזה','The leg was not found in this frame'):leg.source==='imu'?L('לפי החיישן, מסונכרן','From the sensor, synchronised'):L('לפי הווידאו, אין סנכרון','From the video, not synchronised');
export const angleText=degrees;
export const NOTE=()=>L('המחשה על גבי הווידאו. העצבים והשרירים לא זוהו אצל הנבדק.','Illustration over the video. Nerves and muscles were not detected in the participant.');
export const shownNerves=()=>Object.keys(VIEWS.side.nerves).sort((a,b)=>NUMBER[a]-NUMBER[b]);
export const TISSUES=[['#c4343c',()=>L('שריר','Muscle')],['#f0e2ba',()=>L('עצם','Bone')],['#fac83c',()=>L('שומן','Fat')],['#cdd6de',()=>L('גיד ורקמת חיבור','Tendon and connective tissue')],['#78c8f0',()=>L('סחוס','Cartilage')],['#d6967a',()=>L('עור','Skin')]];
// Room for the key in the saved video, beside a wide picture and under a tall one. The picture itself stays clear.
export function layout(w,h){
  const wide=w>=h,side=wide?Math.round(Math.max(w*.25,h*.4)):0,under=wide?0:Math.round(w*.52),scale=Math.min(1,1920/(w+side),1920/(h+under)),even=v=>Math.round(v*scale/2)*2;
  const W=even(w+side),H=even(h+under),vw=wide?even(w):W,vh=wide?H:even(h),left=language()==='he';
  return {W,H,video:{x:wide&&left?W-vw:0,y:0,w:vw,h:vh},key:wide?{x:left?0:vw,y:0,w:W-vw,h:H}:{x:0,y:vh,w:W,h:H-vh}};
}
export function drawKey(c,leg,box,{nerve='',style='real',cords='key'}={},title=''){
  const he=language()==='he',tall=box.h>box.w,f=tall?Math.min(box.w*.058,box.h*.03):Math.min(box.w*.03,box.h*.066),pad=f*1.3,say=t=>t[language()]||t.en;
  const from=he?box.x+box.w-pad:box.x+pad,s=he?-1:1,font=(size,bold)=>{c.font=`${bold?700:500} ${f*size}px "Segoe UI",Arial,sans-serif`};
  c.save();c.beginPath();c.rect(box.x,box.y,box.w,box.h);c.clip();
  c.fillStyle='#0b1a27';c.fillRect(box.x,box.y,box.w,box.h);
  c.textBaseline='middle';c.direction=he?'rtl':'ltr';c.textAlign=he?'right':'left';
  const wrap=(text,x,y,width,line)=>{let row='';for(const word of text.split(' ')){if(row && c.measureText(row+' '+word).width>width){c.fillText(row,x,y);y+=line;row=word}else row=row?row+' '+word:word}c.fillText(row,x,y);return y+line};
  let y=box.y+pad*1.2;
  if(title){font(.9);c.fillStyle='#8fa6b8';c.fillText(title,from,y);y+=f*1.9}
  font(1);c.fillStyle='#c4d3df';c.fillText(L('זווית השוק','Shank angle'),from,y);y+=f*2.3;
  font(2.9,true);c.fillStyle='#fff';c.fillText(degrees(leg),from,y);y+=f*2.4;
  font(.9);c.fillStyle=leg?.ok?'#7fd6c2':'#f0b45c';y=wrap(sourceText(leg),from,y,(tall?box.w:box.w*.4)-pad*2,f*1.3)+f*.9;
  const list=[...(nerve?[nerve]:shownNerves()).map(i=>[cords==='natural'?'#ead07c':NERVES[i].color,say(NERVES[i].name)]),...(style==='tissue'?TISSUES.map(([k,n])=>[k,n()]):[])];
  let x=from,top=tall?y:box.y+pad*1.2,line=Math.min(f*1.95,(box.y+box.h-top-f*(tall?6:3.2))/list.length);
  if(!tall) x=from+s*box.w*.42;
  for(const [color,name] of list){c.strokeStyle=color;c.lineCap='round';c.lineWidth=f*.42;c.beginPath();c.moveTo(x+s*f*.2,top);c.lineTo(x+s*f*1.3,top);c.stroke();font(Math.min(1,line/f/1.35));c.fillStyle='#fff';c.fillText(name,x+s*f*1.9,top,(tall?box.w:box.w*.58)-pad*2-f*1.9);top+=line}
  font(.82);c.fillStyle='#a9bccb';
  if(tall) wrap(NOTE(),from,box.y+box.h-f*4.2,box.w-pad*2,f*1.2);else{c.textAlign='center';c.fillText(NOTE(),box.x+box.w/2,box.y+box.h-f*1.2,box.w-pad*2)}
  c.restore();
}
