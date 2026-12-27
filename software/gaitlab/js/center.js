// What the experiment centre shows: where every trial stands, the month, and the team's own plan, goal and day list.
// The plan, goal and list are kept in this browser only. They hold subject codes, never names.
import {L,localIso} from './i18n.js';
const KEY='gaitlab-center';
export const LIST=()=>[
  {he:'הבקר טעון ודולק',en:'Controller charged and on'},
  {he:'החיישן קשור היטב לשוק',en:'Sensor strapped firmly to the shank'},
  {he:'המצלמה על חצובה, מהצד, כ־3 מ׳',en:'Camera on a tripod, from the side, about 3 m'},
  {he:'ה־TENS כבוי ומנותק מהגוף',en:'TENS off and disconnected from the body'},
  {he:'הנבדק חתם על הסכמה',en:'Subject signed the consent'}];
let kept;
export function planner(){
  if(!kept){
    let saved={};
    try{saved=JSON.parse(localStorage.getItem(KEY)||'{}')}catch{}
    kept={goal:null,plan:[],list:null,ticked:{day:'',items:[]},hidden:[],...saved};
  }
  return kept;
}
export function keep(patch){kept={...planner(),...patch};localStorage.setItem(KEY,JSON.stringify(kept));return kept}

export const today=()=>localIso().slice(0,10);
export const dayOf=t=>t.meta.local_date||localIso(new Date(t.meta.started_at)).slice(0,10);
export const status=t=>t.derived.review?.status||'pending';
export const active=list=>list.filter(t=>status(t)!=='rejected');
// Each stage names the trials that passed it. The rest are the work that is left. Rejected trials need no more work.
export const STAGES=[
  {id:'analysed',name:()=>L('הווידאו נותח','Video analysed'),left:()=>L('בלי ניתוח וידאו','No video analysis'),done:t=>!!t.derived.pose},
  {id:'synced',name:()=>L('סנכרון מאומת','Sync verified'),left:()=>L('בלי סנכרון מאומת','No verified sync'),done:t=>!!t.derived.summary?.sync},
  {id:'approved',name:()=>L('נבדק ואושר','Reviewed and approved'),left:()=>L('ממתינים לבדיקה','Awaiting review'),done:t=>status(t)==='approved'},
  {id:'saved',name:()=>L('קובצי הגלם בדרייב','Raw files in Drive'),left:()=>L('לא עלו לדרייב','Not in Drive'),done:(t,uploaded)=>uploaded(t)}];
export const stages=(list,uploaded)=>{const all=active(list);return STAGES.map(s=>{const rest=all.filter(t=>!s.done(t,uploaded));return {...s,total:all.length,count:all.length-rest.length,rest}})};

// Weeks of a month from Sunday, as local dates. Days of the neighbouring months are null.
export function month(year,index){
  const first=new Date(year,index,1).getDay(),days=new Date(year,index+1,0).getDate(),two=n=>String(n).padStart(2,'0');
  const cells=[...Array(first).fill(null),...Array.from({length:days},(_,i)=>`${year}-${two(index+1)}-${two(i+1)}`)];
  while(cells.length%7) cells.push(null);
  return cells;
}
// A planned trial counts as done once a trial of that subject was recorded on that day.
export const planned=(plan,trials)=>plan.map(p=>({...p,done:!!p.subject && trials.some(t=>t.meta.person===p.subject && dayOf(t)===p.date)})).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
// goal: {subjects, trials (approved, for each subject), date}
export function progress(goal,list){
  if(!goal) return null;
  const by=new Map();
  for(const t of list) if(status(t)==='approved') by.set(t.meta.person,(by.get(t.meta.person)||0)+1);
  const best=[...by.values()].sort((a,b)=>b-a).slice(0,goal.subjects); // extra repeats of one subject never stand in for another
  const need=goal.subjects*goal.trials,have=best.reduce((s,n)=>s+Math.min(n,goal.trials),0);
  return {need,have,complete:best.filter(n=>n>=goal.trials).length,days:goal.date?Math.round((new Date(goal.date+'T12:00')-new Date(today()+'T12:00'))/864e5):null};
}
