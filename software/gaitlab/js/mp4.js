// Writes an MP4 with one video track from encoded chunks. No library.
const cat=(...parts)=>{const list=parts.flat(9).map(p=>typeof p==='string'?new TextEncoder().encode(p):p instanceof Uint8Array?p:Uint8Array.of(p)),out=new Uint8Array(list.reduce((s,p)=>s+p.length,0));let o=0;for(const p of list){out.set(p,o);o+=p.length}return out};
const u32=(...v)=>{const b=new DataView(new ArrayBuffer(v.length*4));v.forEach((x,i)=>b.setUint32(i*4,x));return new Uint8Array(b.buffer)};
const u16=(...v)=>{const b=new DataView(new ArrayBuffer(v.length*2));v.forEach((x,i)=>b.setUint16(i*2,x));return new Uint8Array(b.buffer)};
const box=(type,...body)=>{const b=cat(...body);return cat(u32(b.length+8),type,b)};
const full=(type,flags,...body)=>box(type,u32(flags),...body);
const MATRIX=u32(0x10000,0,0,0,0x10000,0,0,0,0x40000000),SCALE=90000;
// samples: [{data: Uint8Array, key, us}] in time order. end: time in µs at which the last frame ends.
export function mp4({samples,width,height,codec,description,end}){
  if(!samples.length) throw Error('no frames');
  const at=samples.map(s=>Math.round((s.us-samples[0].us)*SCALE/1e6)),total=Math.max(at.at(-1)+1,Math.round((end-samples[0].us)*SCALE/1e6)),steps=at.map((t,i)=>(at[i+1]??total)-t);
  const runs=[];for(const d of steps) runs.at(-1)?.[1]===d?runs.at(-1)[0]++:runs.push([1,d]);
  const avc=codec.startsWith('avc1'),[,profile,level]=codec.split('.').map(Number);
  const config=avc?box('avcC',new Uint8Array(description)):full('vpcC',0x1000000,profile,level,8<<4|1<<1,1,1,1,u16(0));
  const entry=box(avc?'avc1':'vp09',new Uint8Array(6),u16(1),new Uint8Array(16),u16(width,height),u32(0x480000,0x480000,0),u16(1),new Uint8Array(32),u16(24,0xffff),config);
  const keys=samples.flatMap((s,i)=>s.key?[i+1]:[]);
  const moov=offset=>box('moov',full('mvhd',0,u32(0,0,SCALE,total,0x10000),u16(0x100,0),u32(0,0),MATRIX,new Uint8Array(24),u32(2)),
    box('trak',full('tkhd',3,u32(0,0,1,0,total,0,0),u16(0,0,0,0),MATRIX,u32(width*65536,height*65536)),
      box('mdia',full('mdhd',0,u32(0,0,SCALE,total),u16(0x55c4,0)),full('hdlr',0,u32(0),'vide',new Uint8Array(12),'GaitLab',0),
        box('minf',full('vmhd',1,new Uint8Array(8)),box('dinf',full('dref',0,u32(1),full('url ',1))),
          box('stbl',full('stsd',0,u32(1),entry),full('stts',0,u32(runs.length,...runs.flat())),full('stss',0,u32(keys.length,...keys)),
            full('stsc',0,u32(1,1,samples.length,1)),full('stsz',0,u32(0,samples.length,...samples.map(s=>s.data.length))),full('stco',0,u32(1,offset)))))));
  const head=box('ftyp','isom',u32(512),'isom','iso2',avc?'avc1':'vp09','mp41'),size=samples.reduce((s,x)=>s+x.data.length,0);
  if(size>0xfffffff0) throw Error('video over 4 GB');
  const index=moov(head.length+moov(0).length+8);
  return new Blob([head,index,u32(size+8),'mdat',...samples.map(s=>s.data)],{type:'video/mp4'});
}
