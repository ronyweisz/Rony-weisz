// Upload queue. One trial at a time, survives being offline: whatever is not verified in Drive is still pending.
import {uploadFile,driveLink,testDrive} from './drive.js';
import {data,trial,trialFiles,trialPath,rawFiles,update,cloudState} from './data.js';
import {settings} from './settings.js';
import {session} from './recorder.js';
import {emit} from './bus.js';
import {L} from './i18n.js';
export const cloud={queue:[],now:null,info:null,problem:''};
const say=()=>emit('cloud');
export async function check(){
  if(!driveLink()){cloud.info=null;cloud.problem='';say();return}
  try{cloud.info=await testDrive();cloud.problem=''}catch(e){cloud.info=null;cloud.problem=e.message}
  say();
}
export const waiting=()=>data.trials.filter(t=>t.take && t.derived.review?.status==='approved' && !t.meta.synthetic && !['done','error'].includes(cloudState(t)));
export function enqueue(...ids){
  for(const id of ids) if(!cloud.queue.includes(id) && cloud.now?.id!==id) cloud.queue.push(id);
  say();work();
}
export function resume(){ // on start and when the network returns
  if(settings().upload_on_approve && driveLink() && navigator.onLine) enqueue(...waiting().map(t=>t.id));
}
let running=false;
async function work(){
  if(running) return;
  running=true;
  try{
    while(cloud.queue.length && driveLink() && navigator.onLine){
      if(session){await new Promise(r=>setTimeout(r,3000));continue} // a recording gets the whole phone
      const t=trial(cloud.queue.shift());
      if(!t?.take) continue;
      try{await send(t)}
      catch(e){
        console.error(e);
        if(!navigator.onLine){cloud.queue.unshift(t.id);break}
        await update(t,{cloud:{...t.derived.cloud,error:e.message}});
        emit('say',{text:L(`העלאת ${t.id} נכשלה: `,`Upload of ${t.id} failed: `)+e.message,level:'bad'});
      }
      cloud.now=null;say();
    }
  }finally{running=false;cloud.now=null;say()}
}
async function send(t){
  if(!cloud.info){await check();if(!cloud.info) throw Error(cloud.problem)}
  cloud.now={id:t.id,file:'',progress:0};say();
  const rev=t.derived.rev,files=await trialFiles(t),known=()=>t.derived.cloud?.files||{};
  // Raw files that Drive already verified are never sent again. Results are sent again only when they changed.
  const need=files.filter(([n,b,g,version])=>{const e=known()[n];return !(e?.verified && (g==='raw'?e.size===b.size:version?e.version===version:e.rev===rev))});
  const total=need.reduce((s,f)=>s+f[1].size,0)||1;
  let before=0;
  for(const [name,blob,group,version] of need){
    const cut=name.lastIndexOf('/'),part=()=>({path:trialPath(t)+(cut<0?'':'/'+name.slice(0,cut)),name:name.slice(cut+1),blob,replace:group!=='raw'});
    const progress=p=>{cloud.now={id:t.id,file:name,progress:(before+p*blob.size)/total};say()};
    let e;
    try{e=await uploadFile(part(),progress)}
    catch(x){
      if(x.code!=='CONFLICT' || Object.keys(known()).length) throw x;
      // Another phone already used this trial number: keep both.
      await update(t,{cloud:{...t.derived.cloud,files:{},path:trialPath(t)+'_'+t.id.split('_').pop()}});
      e=await uploadFile(part(),progress);
    }
    await update(t,{cloud:{...t.derived.cloud,error:undefined,path:trialPath(t),files:{...known(),[name]:{...e,rev,version}}}});
    before+=blob.size;
  }
  if(t.meta.protocol){
    const p=t.meta.protocol;
    await uploadFile({path:'Protocols',name:`${p.id}_v${p.version}.json`,blob:new Blob([JSON.stringify(p,null,2)],{type:'application/json'}),replace:true});
  }
  await update(t,{cloud:{...t.derived.cloud,error:undefined,rev,done_at:new Date().toISOString()}});
}
export const uploadSummary=(name,blob)=>uploadFile({path:'Research_Summary',name,blob,replace:true});
export async function uploadTemplates(){
  const {defaultProtocol}=await import('./protocol.js'),{POINTS}=await import('./posemodel.js');
  await uploadFile({path:'Templates',name:'Protocol_template.json',blob:new Blob([JSON.stringify(defaultProtocol(),null,2)],{type:'application/json'}),replace:true});
  await uploadFile({path:'Templates',name:'Pose_template.csv',blob:new Blob(['frame,'+['L','R'].flatMap(s=>POINTS.flatMap(p=>['x','y','conf'].map(c=>`${s}_${p}_${c}`))).join(',')+'\n'],{type:'text/csv'}),replace:true});
}
if(globalThis.window){addEventListener('online',()=>{check().then(resume)});addEventListener('offline',say)}
