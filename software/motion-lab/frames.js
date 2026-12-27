// Read actual encoded timestamps from a video-only MediaRecorder WebM.
// Keep only a small window in memory, skipping compressed frame bodies.
export async function videoTimes(blob) {
  let cursor=0, start=0, bytes=new Uint8Array(), base=0, scale=1;
  const times=[];
  async function refill() {
    start=cursor;
    bytes=new Uint8Array(await blob.slice(start,start+262144).arrayBuffer());
  }
  function vint(id=false) {
    const first=bytes[cursor++-start];
    if(!first) throw Error('Invalid EBML');
    const width=Math.clz32(first)-23;
    let value=id?first:first & (255>>width);
    let unknown=!id && value===(255>>width);
    for(let i=1;i<width;i++){
      const b=bytes[cursor++-start];
      unknown=unknown && b===255;
      value=value*256+b;
    }
    return unknown?Infinity:value;
  }
  while(cursor<blob.size){
    if(cursor+40>start+bytes.length) await refill();
    const tag=vint(true), length=vint(), end=cursor+length;
    // Segment, Info, Cluster, BlockGroup
    if([0x18538067,0x1549a966,0x1f43b675,0xa0].includes(tag)) continue;
    if(end>blob.size) throw Error('Incomplete WebM');
    if(tag===0x2ad7b1 || tag===0xe7){
      let value=0;
      if(length>8) throw Error('Invalid time');
      while(cursor<end) value=value*256+bytes[cursor++-start];
      if(tag===0xe7) base=value;
      else scale=value/1000000;
    }else if(tag===0xa3 || tag===0xa1){
      vint();
      if(cursor+3>end || (bytes[cursor-start+2]&6)) throw Error('Unexpected block');
      const delta=new DataView(bytes.buffer).getInt16(cursor-start);
      times.push((base+delta)*scale);
    }
    cursor=end;
  }
  if(!times.length) throw Error('Missing frames');
  return times;
}

export function frameTable(times,rows){
  let j=0;
  const lines=['frame_0,video_pts_ms,nearest_sample_0,arrival_minus_pts_ms,pitch_relative_deg'];
  for(const [i,t] of times.entries()){
    while(j+1<rows.length && Math.abs(rows[j+1][0]-t)<Math.abs(rows[j][0]-t)) j++;
    const sample=rows[j];
    const match=sample && Math.abs(sample[0]-t)<=50;
    lines.push([i,t,match?j:'',match?(sample[0]-t).toFixed(3):'',match?sample[6]:''].join(','));
  }
  return lines.join('\n');
}
