// Canvas charts. One drawing function serves the screen, the PNG export and the PDF report.
import {num,L,language} from './i18n.js';
import {extent} from './signal.js';

export const LIGHT={bg:'#ffffff',ink:'#13263a',soft:'#5b6b7c',grid:'#e3eaf0',axis:'#aebbc7',imu:'#1c62c4',video:'#b8378f',error:'#465a6e',band:'#e6f1f5',bad:'#fbe3e1',mark:'#0f7f8c',cursor:'#13263a',alt:'#8aa0b4'};
export const DARK={bg:'#12202e',ink:'#e8f0f6',soft:'#a3b4c3',grid:'#23364a',axis:'#4a6076',imu:'#5b9cf0',video:'#d967b4',error:'#b6c6d4',band:'#1a3443',bad:'#4a2429',mark:'#3fb8c4',cursor:'#ffffff',alt:'#6d859b'};
export const theme=()=>document.documentElement.dataset.theme==='dark'?DARK:LIGHT;
const FONT='Inter,"Segoe UI",Assistant,Rubik,Roboto,Arial,sans-serif';

function ticks(a,b,n){
  const raw=(b-a)/n,mag=10**Math.floor(Math.log10(raw)),step=[1,2,2.5,5,10].map(x=>x*mag).find(x=>x>=raw)||10*mag,out=[];
  for(let v=Math.ceil(a/step-1e-9)*step;v<=b+step*1e-6;v+=step) out.push(Math.abs(v)<step*1e-6?0:v);
  return {out,digits:Math.max(0,-Math.floor(Math.log10(step)+1e-9)+(step/mag===2.5?1:0))};
}
// spec: {kind, title, xName, yName, ...}. Returns the scales, used for the tooltip and the cursor.
export function draw(x,w,h,spec,c=theme(),view={}){
  x.save();
  x.fillStyle=c.bg;x.fillRect(0,0,w,h);
  x.direction='ltr';
  const rtl=language()==='he',text=(s,px,py,{align='left',color=c.soft,size=12,weight=400,rotate}={})=>{
    x.save();x.fillStyle=color;x.font=`${weight} ${size}px ${FONT}`;x.textAlign=align;x.direction=/[\u0590-\u05ff]/.test(s)?'rtl':'ltr';
    if(rotate){x.translate(px,py);x.rotate(-Math.PI/2);x.fillText(s,0,0)}else x.fillText(s,px,py);
    x.restore()};
  const legend=(spec.series||[]).filter(s=>s.name && s.v.some(Number.isFinite)),top=(spec.drawTitle?26:8)+(legend.length>1?20:0);
  const pad={l:52,r:14,t:top+4,b:spec.xName?40:24};
  if(spec.drawTitle) text(spec.title,rtl?w-pad.r:pad.l,18,{align:rtl?'right':'left',color:c.ink,size:14,weight:700});
  if(legend.length>1){
    let p=pad.l;
    x.font=`400 12px ${FONT}`;
    for(const s of legend){x.strokeStyle=c[s.color]||s.color;x.lineWidth=2.5;x.beginPath();x.moveTo(p,top-7);x.lineTo(p+18,top-7);x.stroke();text(s.name,p+24,top-3,{color:c.ink});p+=x.measureText(s.name).width+44}
  }
  const box={x:pad.l,y:pad.t,w:Math.max(10,w-pad.l-pad.r),h:Math.max(10,h-pad.t-pad.b)};
  let xr=view.x||spec.x,yr=spec.y;
  const kind=spec.kind;
  if(kind==='line'){
    if(!xr){const e=spec.series.map(s=>extent(s.t));xr=[Math.min(...e.map(q=>q[0])),Math.max(...e.map(q=>q[1]))]}
    if(!yr){
      let a=Infinity,b=-Infinity;
      for(const s of spec.series) for(let i=0;i<s.t.length;i++) if(s.t[i]>=xr[0] && s.t[i]<=xr[1] && Number.isFinite(s.v[i])){if(s.v[i]<a)a=s.v[i];if(s.v[i]>b)b=s.v[i]}
      yr=[a,b];
    }
  }else if(kind==='scatter'){
    const ex=extent(spec.points.map(p=>p[0])),ey=extent([...spec.points.map(p=>p[1]),...(spec.lines||[]).map(l=>l.y)]);
    xr??=ex;yr??=ey;
    if(spec.identity) xr=yr=[Math.min(ex[0],ey[0]),Math.max(ex[1],ey[1])];
  }else if(kind==='hist'){xr=[spec.bins[0]?.from??0,spec.bins.at(-1)?.to??1];yr=[0,Math.max(1,...spec.bins.map(b=>b.n))]}
  else{ // box, columns
    const all=spec.groups.flatMap(g=>kind==='box'?[g.box.low,g.box.high]:[0,g.value,g.low,g.high]).filter(Number.isFinite);
    xr=[0,spec.groups.length];yr=extent(kind==='box'?[...all,0]:all);
  }
  if(!Number.isFinite(xr[0]) || !Number.isFinite(yr[0])){xr=[0,1];yr=[0,1];text(spec.empty||L('אין נתונים להצגה','No data to show'),w/2,h/2,{align:'center',size:14});x.restore();return null}
  if(yr[0]===yr[1]) yr=[yr[0]-1,yr[1]+1];
  if(xr[0]===xr[1]) xr=[xr[0]-1,xr[1]+1];
  const room=(yr[1]-yr[0])*.07;
  yr=kind==='hist'||kind==='columns'&&yr[0]===0?[0,yr[1]+room]:[yr[0]-room,yr[1]+room];
  if(spec.identity) xr=yr;
  const X=v=>box.x+(v-xr[0])/(xr[1]-xr[0])*box.w,Y=v=>box.y+box.h-(v-yr[0])/(yr[1]-yr[0])*box.h;
  for(const b of spec.bands||[]){const a=Math.max(box.x,X(b.from)),e=Math.min(box.x+box.w,X(b.to));if(e>a){x.fillStyle=c[b.color||'band'];x.fillRect(a,box.y,e-a,box.h);if(b.name && e-a>46) text(b.name,(a+e)/2,box.y+13,{align:'center',size:11})}}
  const ty=ticks(yr[0],yr[1],Math.max(3,box.h/42));
  x.lineWidth=1;
  for(const v of ty.out){x.strokeStyle=v===0?c.axis:c.grid;x.beginPath();x.moveTo(box.x,Math.round(Y(v))+.5);x.lineTo(box.x+box.w,Math.round(Y(v))+.5);x.stroke();text(num(v,ty.digits),box.x-7,Y(v)+4,{align:'right'})}
  if(kind!=='box' && kind!=='columns'){
    const scale=spec.seconds?1000:1,tx=ticks(xr[0]/scale,xr[1]/scale,Math.max(3,box.w/80));
    for(const v of tx.out) text(num(v,tx.digits),X(v*scale),box.y+box.h+16,{align:'center'});
  }else{
    const cell=box.w/spec.groups.length,every=Math.ceil(40/cell);
    spec.groups.forEach((g,i)=>{if(i%every===0) text(g.name,box.x+cell*(i+.5),box.y+box.h+16,{align:'center',size:cell<70?10:12})});
  }
  if(spec.xName) text(spec.xName,box.x+box.w/2,h-6,{align:'center'});
  if(spec.yName) text(spec.yName,13,box.y+box.h/2,{align:'center',rotate:true});
  x.save();x.beginPath();x.rect(box.x,box.y-2,box.w,box.h+4);x.clip();
  if(kind==='line') for(const s of spec.series){
    x.strokeStyle=c[s.color]||s.color;x.lineWidth=s.width||2;x.lineJoin='round';x.globalAlpha=s.alpha||1;
    x.setLineDash(s.dash||[]);
    x.beginPath();
    // Many samples share one pixel column: keep the first, lowest, highest and last of each.
    let last=null,col=null,lo,hi,end;
    const flush=()=>{if(col!==null){x.lineTo(col,lo);x.lineTo(col,hi);x.lineTo(col,end)}};
    for(let i=0;i<s.t.length;i++){
      const t=s.t[i],v=s.v[i];
      if(t<xr[0]-200 || t>xr[1]+200) continue;
      if(!Number.isFinite(v)) continue;
      const px=Math.round(X(t)*2)/2,py=Y(v);
      if(last===null || t-last>(s.gap||120)){flush();x.moveTo(px,py);col=px;lo=hi=end=py}
      else if(px===col){lo=Math.min(lo,py);hi=Math.max(hi,py);end=py}
      else{flush();x.lineTo(px,py);col=px;lo=hi=end=py}
      last=t;
    }
    flush();x.stroke();x.setLineDash([]);x.globalAlpha=1;
  }
  if(kind==='scatter'){
    const n=spec.points.length;
    if(spec.identity){x.strokeStyle=c.axis;x.setLineDash([6,4]);x.beginPath();x.moveTo(X(xr[0]),Y(xr[0]));x.lineTo(X(xr[1]),Y(xr[1]));x.stroke();x.setLineDash([])}
    x.fillStyle=c[spec.color||'imu'];x.globalAlpha=n>3000?.18:n>600?.32:.7;
    const r=n>600?2:4;
    for(const [a,b] of spec.points){x.beginPath();x.arc(X(a),Y(b),r,0,7);x.fill()}
    x.globalAlpha=1;
    for(const l of spec.lines||[]){
      x.strokeStyle=c.ink;x.lineWidth=l.dash?1.5:2;x.setLineDash(l.dash?[7,5]:[]);x.beginPath();x.moveTo(box.x,Y(l.y));x.lineTo(box.x+box.w,Y(l.y));x.stroke();x.setLineDash([]);
      x.font=`600 12px ${FONT}`;const wide=x.measureText(l.name).width;
      x.fillStyle=c.bg;x.globalAlpha=.85;x.fillRect(box.x+box.w-wide-10,Y(l.y)-19,wide+8,16);x.globalAlpha=1;
      text(l.name,box.x+box.w-6,Y(l.y)-6,{align:'right',color:c.ink,weight:600});
    }
  }
  if(kind==='hist') for(const b of spec.bins){x.fillStyle=c.imu;x.fillRect(X(b.from)+1,Y(b.n),Math.max(1,X(b.to)-X(b.from)-2),Y(0)-Y(b.n))}
  if(kind==='box'||kind==='columns') spec.groups.forEach((g,i)=>{
    const cell=box.w/spec.groups.length,m=box.x+cell*(i+.5),q=Math.min(26,cell*.32);
    x.strokeStyle=x.fillStyle=c[g.color||'imu'];x.lineWidth=2;
    if(kind==='columns'){
      const a=Y(Math.max(0,g.value)),b=Y(Math.min(0,g.value));
      x.fillRect(m-q*.7,a,q*1.4,Math.max(1,b-a));
      if(cell>34) text(num(g.value,spec.digits??1),m,(g.value<0?b+14:a-5),{align:'center',color:c.ink});
      return;
    }
    const b=g.box;
    x.beginPath();x.moveTo(m,Y(b.low));x.lineTo(m,Y(b.q1));x.moveTo(m,Y(b.q3));x.lineTo(m,Y(b.high));x.moveTo(m-q/2,Y(b.low));x.lineTo(m+q/2,Y(b.low));x.moveTo(m-q/2,Y(b.high));x.lineTo(m+q/2,Y(b.high));x.stroke();
    x.globalAlpha=.22;x.fillRect(m-q,Y(b.q3),q*2,Y(b.q1)-Y(b.q3));x.globalAlpha=1;x.strokeRect(m-q,Y(b.q3),q*2,Y(b.q1)-Y(b.q3));
    x.strokeStyle=c.ink;x.lineWidth=2.5;x.beginPath();x.moveTo(m-q,Y(b.q2));x.lineTo(m+q,Y(b.q2));x.stroke();
  });
  for(const m of spec.markers||[]){const p=X(m.t);x.strokeStyle=c.mark;x.lineWidth=1.5;x.setLineDash([2,3]);x.beginPath();x.moveTo(p,box.y);x.lineTo(p,box.y+box.h);x.stroke();x.setLineDash([]);if(m.name) text(m.name,p+4,box.y+box.h-5,{size:11,color:c.mark,weight:600})}
  if(view.select){const [a,b]=view.select;x.strokeStyle=c.mark;x.lineWidth=2;x.fillStyle=c.mark;x.globalAlpha=.13;x.fillRect(X(a),box.y,X(b)-X(a),box.h);x.globalAlpha=1;for(const v of [a,b]){x.beginPath();x.moveTo(X(v),box.y);x.lineTo(X(v),box.y+box.h);x.stroke()}}
  if(Number.isFinite(view.cursor) && view.cursor>=xr[0] && view.cursor<=xr[1]){x.strokeStyle=c.cursor;x.lineWidth=1.5;x.beginPath();x.moveTo(X(view.cursor),box.y);x.lineTo(X(view.cursor),box.y+box.h);x.stroke()}
  x.restore();x.restore();
  return {box,X,Y,xr,yr,back:px=>xr[0]+(px-box.x)/box.w*(xr[1]-xr[0]),backY:py=>yr[0]+(box.y+box.h-py)/box.h*(yr[1]-yr[0])};
}
export function image(spec,w=1200,h=560,scale=2,c=LIGHT){
  const k=document.createElement('canvas');
  k.width=w*scale;k.height=h*scale;
  const x=k.getContext('2d');
  x.scale(scale,scale);
  draw(x,w,h,{...spec,drawTitle:true},c);
  return k;
}
const nearest=(s,t)=>{let lo=0,hi=s.t.length-1;while(hi-lo>1){const m=(lo+hi)>>1;s.t[m]<=t?lo=m:hi=m}const i=t-s.t[lo]<s.t[hi]-t?lo:hi;return Math.abs(s.t[i]-t)<60?s.v[i]:NaN};
// A chart on the page: hover readout, click or drag to move the shared cursor, drag to select a range.
export function chart(spec,{height=240,onSeek,onSelect,name}={}){
  const host=document.createElement('figure'),head=document.createElement('figcaption'),title=document.createElement('b'),png=document.createElement('button'),wrap=document.createElement('div'),canvas=document.createElement('canvas'),tip=document.createElement('div');
  host.className='chart';wrap.className='plot';tip.className='tip';tip.hidden=true;title.textContent=spec.title;
  png.type='button';png.className='text';png.textContent='PNG';png.title=L('שמירת הגרף כתמונה','Save the chart as an image');
  png.onclick=()=>image(spec).toBlob(async b=>(await import('./files.js')).save(b,(name||spec.title)+'.png'),'image/png');
  head.append(title,png);wrap.append(canvas,tip);host.append(head,wrap);
  wrap.style.height=height+'px';
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label',spec.title);
  const view={};
  let scale,queued=false,from=null;
  const paint=()=>{
    queued=false;
    const k=devicePixelRatio||1,w=wrap.clientWidth,h=wrap.clientHeight;
    if(!w) return;
    if(canvas.width!==Math.round(w*k) || canvas.height!==Math.round(h*k)){canvas.width=Math.round(w*k);canvas.height=Math.round(h*k)}
    const x=canvas.getContext('2d');
    x.setTransform(k,0,0,k,0,0);
    scale=draw(x,w,h,spec,theme(),view);
  };
  const redraw=()=>{if(!queued){queued=true;requestAnimationFrame(paint)}};
  new ResizeObserver(redraw).observe(wrap);
  const at=e=>e.clientX-canvas.getBoundingClientRect().left;
  canvas.onpointermove=e=>{
    if(!scale) return;
    const px=at(e),v=scale.back(px);
    if(from!==null){if(onSelect){view.select=[Math.min(from,v),Math.max(from,v)];redraw()}else onSeek?.(v)}
    const lines=[];
    if(spec.kind==='line'){lines.push(num(v/(spec.seconds?1000:1),2)+(spec.seconds?' s':''));for(const s of spec.series){const y=nearest(s,v);if(Number.isFinite(y)) lines.push(`${s.name}: ${num(y,1)}${spec.unit||''}`)}}
    else if(spec.kind==='scatter'){
      const py=e.clientY-canvas.getBoundingClientRect().top;let best=null,d=14;
      for(const p of spec.points){const q=Math.hypot(scale.X(p[0])-px,scale.Y(p[1])-py);if(q<d){d=q;best=p}}
      if(best) lines.push(`${num(best[0],1)} , ${num(best[1],1)} ${spec.unit||''}`);
    }else if(spec.kind==='hist'){const b=spec.bins.find(b=>v>=b.from && v<b.to);if(b) lines.push(`${num(b.from,1)} … ${num(b.to,1)}${spec.unit||''}`,`n = ${b.n}`)}
    else{const g=spec.groups[Math.floor(v)];if(g) lines.push(g.name,...(g.box?[`${L('חציון','Median')} ${num(g.box.q2,1)}`,`Q1–Q3 ${num(g.box.q1,1)} … ${num(g.box.q3,1)}`,`n = ${g.box.n}`]:[num(g.value,spec.digits??2)]))}
    tip.hidden=!lines.length;
    tip.replaceChildren(...lines.map(l=>Object.assign(document.createElement('div'),{textContent:l})));
    tip.style.left=Math.min(px+12,wrap.clientWidth-tip.offsetWidth-4)+'px';
  };
  canvas.onpointerleave=()=>{tip.hidden=true};
  if(onSeek||onSelect){
    canvas.style.touchAction='pan-y';canvas.style.cursor='crosshair';
    canvas.onpointerdown=e=>{if(!scale) return;canvas.setPointerCapture(e.pointerId);from=scale.back(at(e));if(!onSelect) onSeek(from)};
    canvas.onpointerup=e=>{
      if(from===null) return;
      const a=from,b=scale.back(at(e));from=null;
      if(onSelect && Math.abs(scale.X(a)-scale.X(b))>6) onSelect([Math.min(a,b),Math.max(a,b)]);
      else{view.select=host.selection||null;onSeek?.(b)}
      redraw();
    };
  }
  Object.assign(host,{selection:null,
    cursor(t){view.cursor=t;redraw()},
    select(r){host.selection=view.select=r;redraw()},
    zoom(r){view.x=r;redraw()},
    update(next){spec=next;title.textContent=spec.title;redraw()},redraw});
  redraw();
  return host;
}
