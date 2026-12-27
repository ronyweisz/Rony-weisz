import test from 'node:test';
import assert from 'node:assert/strict';
import {bend,track} from '../js/limb.js';
import {mp4} from '../js/mp4.js';
import {STEP,POINTS} from '../js/posemodel.js';
const close=(a,b,e,m)=>assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<e,`${m}: ${a} is not ${b}`);

test('the drawn leg bends exactly at the knee and the ankle, in both directions',()=>{
  for(const facing of [1,-1]) for(const deg of [-20,0,65]){
    const r=deg*Math.PI/180,knee=[300,200],ankle=[300-150*Math.sin(r)*facing,200+150*Math.cos(r)],hip=[290,60],heel=[ankle[0]-15*facing,ankle[1]+20],toe=[ankle[0]+60*facing,ankle[1]+22];
    const map=bend({p:{hip,knee,ankle,heel,toe},facing},150/284);
    close(map([164,256]),knee,.01,'knee');close(map([159,540]),ankle,.01,'ankle');close(map([153,-30]),hip,.01,'hip');
    const front=map([262,583]);assert.ok((front[0]-ankle[0])*facing>30,'toes point the walking way');
  }
});
// One second of a standing-still knee and a shank at 10° in the video, 14° in the sensor, zero 2°.
const trial=(sync,valid=true)=>{
  const n=61,t=Array.from({length:n},(_,i)=>i*1000/60),p=new Float32Array(n*STEP),aspect=16/9,r=10*Math.PI/180;
  const at={hip:[.5,.4],knee:[.5,.6],ankle:[.5-.2*Math.sin(r)/aspect,.6+.2*Math.cos(r)],heel:[.45,.83],toe:[.52,.83]};
  for(let i=0;i<n;i++) POINTS.forEach((q,j)=>{const o=i*STEP+15+j*3;p[o]=at[q][0];p[o+1]=at[q][1];p[o+2]=1});
  return [{raw:{meta:{video_width:1920,video_height:1080}},a:{side:'R',sync,imu:{tc:t,v:t.map(()=>14)},video:{t,zero:2,valid:t.map((_,i)=>valid||i<10||i>40)}}},{i:Int32Array.from(t.keys()),p}];
};
const tilt=l=>Math.atan2(-(l.p.ankle[0]-l.p.knee[0])*l.facing,l.p.ankle[1]-l.p.knee[1])*180/Math.PI;
test('the shank follows the sensor when synchronised, and the video otherwise',()=>{
  const a=track(...trial({ok:true}))(500),b=track(...trial(null))(500);
  assert.equal(a.source,'imu');assert.ok(Math.abs(tilt(a)-16)<.01); // 14° from standing plus the 2° seen while standing
  assert.equal(a.shank,14);
  assert.equal(b.source,'video');assert.ok(Math.abs(tilt(b)-10)<.01);assert.ok(Math.abs(b.shank-8)<.01);
});
test('nothing is drawn where the leg was not found',()=>{
  const f=track(...trial({ok:true},false));
  assert.equal(f(400).ok,false);assert.equal(f(100).ok,true);
});
test('the MP4 has correct box sizes, frame count and offset',async()=>{
  const samples=[0,1,2,3].map(i=>({data:new Uint8Array(10+i).fill(i),key:i===0,us:i*33333})),blob=mp4({samples,width:640,height:360,codec:'avc1.640028',description:new Uint8Array([1,2,3]).buffer,end:133333});
  const b=new DataView(await blob.arrayBuffer()),name=o=>String.fromCharCode(...[0,1,2,3].map(i=>b.getUint8(o+4+i))),top=[];
  for(let o=0;o<b.byteLength;o+=b.getUint32(o)) top.push([name(o),o]);
  assert.deepEqual(top.map(x=>x[0]),['ftyp','moov','mdat']);
  const text=new TextDecoder('latin1').decode(b.buffer),co=text.indexOf('stco'),sz=text.indexOf('stsz');
  assert.equal(b.getUint32(co+12),top[2][1]+8);assert.equal(b.getUint32(sz+12),4);
});
