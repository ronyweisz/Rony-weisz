// זמני פריימים מתוך קובץ הווידאו, התאמת שעונים וטבלאות CSV.

const u32=(d,p)=>d.getUint32(p);
const u64=(d,p)=>d.getUint32(p)*2**32+d.getUint32(p+4);

// Frame times in ms, relative to the first frame, in display order.
export async function videoTimes(blob){
  const head=new Uint8Array(await blob.slice(0,8).arrayBuffer());
  const mp4=String.fromCharCode(...head.slice(4,8))==='ftyp';
  const times=(await (mp4?mp4Times(blob):webmTimes(blob))).sort((a,b)=>a-b);
  if(!times.length) throw Error('Missing frames');
  return times.map(t=>t-times[0]);
}

async function mp4Times(blob){
  const times=[],defaults={};
  let track=0,scale=0;
  const type=(d,p)=>String.fromCharCode(...[4,5,6,7].map(i=>d.getUint8(p+i)));
  function* boxes(d,from,to){
    while(from+8<=to){
      let size=u32(d,from),head=8;
      if(size===1){size=u64(d,from+8);head=16}
      if(size===0) size=to-from;
      if(size<head || from+size>to) return;
      yield {type:type(d,from),at:from+head,end:from+size};
      from+=size;
    }
  }
  const child=(d,box,name)=>[...boxes(d,box.at,box.end)].find(b=>b.type===name);
  function moov(d,box){
    for(const b of boxes(d,box.at,box.end)){
      if(b.type==='mvex') for(const x of boxes(d,b.at,b.end))
        if(x.type==='trex') defaults[u32(d,x.at+4)]=u32(d,x.at+12);
      if(b.type!=='trak') continue;
      const mdia=child(d,b,'mdia'),hdlr=child(d,mdia,'hdlr');
      if(type(d,hdlr.at+4)!=='vide') continue;
      const tkhd=child(d,b,'tkhd'),mdhd=child(d,mdia,'mdhd');
      track=u32(d,tkhd.at+(d.getUint8(tkhd.at)?20:12));
      scale=u32(d,mdhd.at+(d.getUint8(mdhd.at)?20:12));
      const stbl=child(d,child(d,mdia,'minf'),'stbl'),stts=child(d,stbl,'stts'),ctts=child(d,stbl,'ctts');
      const shifts=[];
      if(ctts) for(let i=0,p=ctts.at+8;i<u32(d,ctts.at+4);i++,p+=8)
        for(let n=u32(d,p);n--;) shifts.push(d.getInt32(p+4));
      let time=0;
      if(stts) for(let i=0,p=stts.at+8;i<u32(d,stts.at+4);i++,p+=8)
        for(let n=u32(d,p);n--;time+=u32(d,p+4)) times.push((time+(shifts[times.length]||0))*1000/scale);
    }
  }
  let next=0;
  function moof(d,box){
    for(const traf of boxes(d,box.at,box.end)){
      if(traf.type!=='traf') continue;
      const tfhd=child(d,traf,'tfhd'),flags=u32(d,tfhd.at)&0xffffff;
      if(u32(d,tfhd.at+4)!==track) continue;
      const durationAt=tfhd.at+8+(flags&1?8:0)+(flags&2?4:0);
      const standard=flags&8?u32(d,durationAt):defaults[track]||0;
      const tfdt=child(d,traf,'tfdt');
      if(tfdt) next=d.getUint8(tfdt.at)?u64(d,tfdt.at+4):u32(d,tfdt.at+4);
      for(const run of boxes(d,traf.at,traf.end)){
        if(run.type!=='trun') continue;
        const f=u32(d,run.at)&0xffffff;
        let p=run.at+8+(f&1?4:0)+(f&4?4:0);
        for(let n=u32(d,run.at+4);n--;){
          let duration=standard,shift=0;
          if(f&0x100){duration=u32(d,p);p+=4}
          if(f&0x200) p+=4;
          if(f&0x400) p+=4;
          if(f&0x800){shift=d.getInt32(p);p+=4}
          times.push((next+shift)*1000/scale);
          next+=duration;
        }
      }
    }
  }
  for(let p=0;p+8<=blob.size;){
    const d=new DataView(await blob.slice(p,p+16).arrayBuffer());
    let size=u32(d,0);
    if(size===1) size=u64(d,8);
    if(size===0) size=blob.size-p;
    if(size<8) break;
    const name=type(d,0);
    if((name==='moov' || name==='moof') && p+size<=blob.size){
      const body=new DataView(await blob.slice(p,p+size).arrayBuffer()),box={at:8,end:size};
      name==='moov'?moov(body,box):moof(body,box);
    }
    p+=size;
  }
  return times;
}

// WebM from MediaRecorder, one video track. A cut-off tail is ignored.
async function webmTimes(blob){
  let cursor=0,start=0,bytes=new Uint8Array(),base=0,scale=1;
  const times=[];
  function vint(id=false){
    const first=bytes[cursor++-start];
    if(!first) throw Error('Invalid EBML');
    const width=Math.clz32(first)-23;
    let value=id?first:first&(255>>width),unknown=!id && value===(255>>width);
    for(let i=1;i<width;i++){
      const b=bytes[cursor++-start];
      unknown=unknown && b===255;
      value=value*256+b;
    }
    return unknown?Infinity:value;
  }
  while(cursor+4<blob.size){
    if(cursor+40>start+bytes.length){
      start=cursor;
      bytes=new Uint8Array(await blob.slice(start,start+262144).arrayBuffer());
    }
    const tag=vint(true),length=vint(),end=cursor+length;
    if([0x18538067,0x1549a966,0x1f43b675,0xa0].includes(tag)) continue;
    if(!(end<=blob.size)) break;
    if(tag===0x2ad7b1 || tag===0xe7){
      let value=0;
      while(cursor<end) value=value*256+bytes[cursor++-start];
      if(tag===0xe7) base=value;else scale=value/1e6;
    }else if(tag===0xa3 || tag===0xa1){
      vint();
      times.push((base+new DataView(bytes.buffer).getInt16(cursor-start))*scale);
    }
    cursor=end;
  }
  return times;
}

const median=list=>{const s=[...list].sort((a,b)=>a-b);return s[s.length>>1]};

// caps: [{cap, now}] for each preview frame, on the performance.now clock.
// Returns session time (ms since start) for every encoded frame.
export function alignFrames(times,caps,start){
  const known=caps.filter(c=>Number.isFinite(c.cap));
  if(known.length<5) return {t:times.slice(),source:'recorder-start'};
  const list=known.map(c=>c.cap).sort((a,b)=>a-b);
  const residuals=offset=>{
    const out=[];
    let j=0;
    for(const time of times){
      const want=time+offset;
      while(j+1<list.length && Math.abs(list[j+1]-want)<=Math.abs(list[j]-want)) j++;
      out.push(list[j]-want);
    }
    return out;
  };
  const first=Math.max(0,known.findIndex(c=>c.now>=start));
  let best=null;
  for(const step of [0,-1,1,-2,2]){
    const c=known[first+step];
    if(!c) continue;
    const offset=c.cap-times[0],r=residuals(offset),score=median(r.map(Math.abs));
    if(!best || score<best.score-2) best={offset:offset+median(r),score};
  }
  return {t:times.map(t=>t+best.offset-start),source:'camera-capture-time',residual:best.score};
}

// Rows carry arrival (phone clock) and ms (controller clock). Bluetooth can only
// delay a packet, so the earliest arrivals in each window define the clock line.
export function alignSensor(rows){
  let from=0;
  while(from<rows.length){
    let to=from+1;
    while(to<rows.length && rows[to].ms>=rows[to-1].ms) to++;
    const part=rows.slice(from,to),points=new Map();
    for(const r of part){
      const key=Math.floor((r.ms-part[0].ms)/5000),delay=r.arrival-r.ms,p=points.get(key);
      if(!p || delay<p.delay) points.set(key,{ms:r.ms,delay});
    }
    const p=[...points.values()];
    let slope=0,at=0,delay=Math.min(...p.map(x=>x.delay));
    if(p.length>=4){
      at=p.reduce((s,x)=>s+x.ms,0)/p.length;
      const mean=p.reduce((s,x)=>s+x.delay,0)/p.length;
      const fit=p.reduce((s,x)=>s+(x.ms-at)*(x.delay-mean),0)/p.reduce((s,x)=>s+(x.ms-at)**2,0);
      if(Math.abs(fit)<0.0005){slope=fit;delay=mean} // crystals differ by tens of ppm, never 500
    }
    for(const r of part) r.t=r.ms+delay+slope*(r.ms-at);
    from=to;
  }
}

const rad=Math.PI/180;
export const gravity=(pitch,roll)=>[-Math.sin(pitch*rad),Math.sin(roll*rad)*Math.cos(pitch*rad),Math.cos(roll*rad)*Math.cos(pitch*rad)];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const n=Math.hypot(...a);return a.map(x=>x/n)};
export const meanGravity=samples=>unit(samples.reduce((s,r)=>{const g=gravity(r.pitch,r.roll);return s.map((x,i)=>x+g[i])},[0,0,0]));
export const tiltBetween=(a,b)=>Math.acos(Math.max(-1,Math.min(1,dot(a,b))))/rad;
export const swingAxis=(still,bent)=>unit(cross(still,bent));
// Shank angle in the walking plane, 0 when standing, positive when the foot is behind the knee.
export function shankAngle(calibration,pitch,roll){
  if(!calibration?.axis) return NaN;
  const g=gravity(pitch,roll);
  return Math.atan2(dot(calibration.axis,cross(calibration.still,g)),dot(calibration.still,g))/rad;
}

// One count per swing: the angle must pass 12° above and 12° below the running middle.
export function cycleCounter(){
  let low=0,high=0,up=false,last=-Infinity,count=0;
  return (t,angle)=>{
    if(!Number.isFinite(angle)) return count;
    low+=(angle-low)*(angle<low?.3:.0008);
    high+=(angle-high)*(angle>high?.3:.0008);
    const mid=(low+high)/2,band=Math.max(6,(high-low)*.2);
    if(!up && angle>mid+band && high-low>20 && t-last>500){up=true;last=t;count++}
    else if(up && angle<mid-band) up=false;
    return count;
  };
}

const n=(x,digits=2)=>Number.isFinite(x)?x.toFixed(digits):'';
export function imuTable(rows){
  return ['t_ms,arrival_ms,device_ms,packet_index,shank_deg,yaw_deg,pitch_deg,roll_deg,missing_total,uart_errors_total',
    ...rows.map(r=>[n(r.t,3),n(r.arrival,3),r.ms,r.index,n(r.shank),n(r.yaw),n(r.pitch),n(r.roll),r.missing,r.errors].join(','))].join('\n');
}
// Sensor values interpolated at each frame; blank when samples around it are over 50 ms apart.
export function frameTable(times,t,rows){
  const turn=(a,b,f)=>{const d=((b-a+540)%360)-180;return ((a+d*f+540)%360)-180};
  let j=0;
  return ['frame,video_ms,t_ms,shank_deg,pitch_deg,roll_deg,sensor_gap_ms',...times.map((time,i)=>{
    while(j+2<rows.length && rows[j+1].t<t[i]) j++;
    const a=rows[j],b=rows[j+1],base=[i,n(time,3),n(t[i],3)];
    if(!b || t[i]<a.t || t[i]>b.t || b.t-a.t>50) return [...base,'','','',''].join(',');
    const f=(t[i]-a.t)/(b.t-a.t||1);
    return [...base,n(turn(a.shank,b.shank,f)),n(a.pitch+(b.pitch-a.pitch)*f),n(turn(a.roll,b.roll,f)),n(b.t-a.t,1)].join(',');
  })].join('\n');
}
