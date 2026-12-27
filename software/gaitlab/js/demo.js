// Demo trials: synthetic data through the same files and the same analysis as real trials. Always marked synthetic.
import {truth,body,PLAN} from './demo-model.js';
import {mounted,demoCalibration} from './sensor.js';
import {shankAngle,imuTable,frameTable,videoTimes} from './timing.js';
import {STEP,POINTS} from './posemodel.js';
import {defaultProtocol} from './protocol.js';
import {APP_VERSION} from './settings.js';
import * as store from './store.js';
import {data,refresh} from './data.js';
// Same numbers every time.
const random=seed=>()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296};
const CASES=[ // offset: how late the IMU time stamps are; bias: sensor against video, in degrees
  {person:'DEMO-01',trial:1,offset:38,drift:.0002,bias:1.2,noise:1.1,leg:'R'},
  {person:'DEMO-01',trial:2,offset:41,drift:.0001,bias:1.6,noise:1.2,leg:'R'},
  {person:'DEMO-02',trial:1,offset:35,drift:-.0003,bias:-.8,noise:1.4,leg:'R'},
  {person:'DEMO-02',trial:2,offset:44,drift:.0002,bias:-1.3,noise:1.3,leg:'R',gap:[12000,12600]},
  {person:'DEMO-03',trial:1,offset:39,drift:.0001,bias:2.4,noise:1.7,leg:'R',lost:[10500,12800]}];
export async function addDemoTrials(){
  const movie=await (await fetch(new URL('../demo.mp4',import.meta.url))).blob(),times=await videoTimes(movie),calibration=demoCalibration();
  for(const [n,c] of CASES.entries()){
    const at=new Date(Date.UTC(2026,0,5+n,9,30)),id=`${c.person}_T0${c.trial}_SYNTHETIC`;
    if(data.trials.some(t=>t.id===id)) continue;
    const r=random(n+7),g=()=>(r()+r()+r()+r()-2)*1.7,rows=[],end=PLAN.at(-1).end_ms;
    for(let t=0,k=0;t<=end;t+=10,k++){
      if(c.gap && t>c.gap[0] && t<c.gap[1]) continue;
      const {pitch,roll}=mounted(truth(t+c.offset+c.drift*t)+c.bias*(t>2500?1:.2)+g()*.25);
      rows.push({t,arrival:t+4+r()*18,ms:t+61000,index:k&255,yaw:0,pitch,roll,shank:shankAngle(calibration,pitch,roll),missing:0,errors:0});
    }
    const p=new Float32Array(times.length*STEP),aspect=16/9;
    times.forEach((t,i)=>{
      const b=body(t,aspect);
      [b.far,b.near].forEach((leg,s)=>POINTS.forEach((q,j)=>{
        const o=i*STEP+s*15+j*3,bad=c.lost && s===1 && t>c.lost[0] && t<c.lost[1] && q==='ankle';
        p[o]=(leg[q][0]+g()*.0022*c.noise)/aspect+(bad?.03*g():0);p[o+1]=leg[q][1]+g()*.0022*c.noise;p[o+2]=bad?.2+.2*r():s?.93+.05*r():.7;
      }));
    });
    const span=times.at(-1),meta={app:APP_VERSION,format:2,synthetic:true,id,person:c.person,trial:c.trial,session:1,started_at:at.toISOString(),local_date:at.toISOString().slice(0,10),
      leg:c.leg,walking_direction_in_image:'right',camera_distance_m:3,notes:'',condition:c.trial===1?'רגילה / normal':'חזרה / repeat',walking_speed:'',repetition:c.trial,protocol:defaultProtocol(),subject:{id:c.person},
      video_type:'video/mp4',video_width:1280,video_height:720,target_fps:60,calibration:{...calibration,at:at.toISOString()},calibration_doubts:[],sensor:{name:'SYNTHETIC'},duration_ms:Math.round(span),frames:times.length,actual_fps:+((times.length-1)*1000/span).toFixed(2),
      frame_gaps:0,sensor_samples:rows.length,sensor_hz:100,sensor_gaps:c.gap?1:0,approximate_cycles:11,phases:PLAN,events:c.gap?[{t_ms:12000,label:'gap'}]:[],event_marks_ms:[],notes_timed:[],sync:{zero:'synthetic'},warnings:[]};
    const text=(b,type)=>new Blob([b],{type});
    await store.addTake({id,meta,uploaded:[],files:[[id+'.mp4',movie],[id+'_imu.csv',text(imuTable(rows),'text/csv')],[id+'_frames.csv',text(frameTable(times,times,rows),'text/csv')],[id+'_info.json',text(JSON.stringify(meta,null,2),'application/json')]]});
    await store.put('derived',{id,review:{status:'pending'},cloud:{files:{}},log:[],rev:1,pose:{i:Int32Array.from(times.keys()),p,edited:{},model:'synthetic points, not a detector',stride:1,delegate:'none',made_at:at.toISOString()}});
  }
  await refresh();
}
export async function removeDemoTrials(){
  for(const t of data.trials.filter(t=>t.meta.synthetic)){await store.remove('takes',t.id);await store.remove('derived',t.id);await store.remove('mapped',t.id)}
  for(const s of data.subjects.filter(s=>s.synthetic && !s.implicit)) await store.remove('subjects',s.id);
  await refresh();
}
