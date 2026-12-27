// Shell: navigation, status, language, routing.
import {h,icon,toast,failed} from './ui.js';
import {L,setLanguage,language,num} from './i18n.js';
import {settings,change} from './settings.js';
import {on,emit} from './bus.js';
import {data,refresh,trial} from './data.js';
import {sensor,fresh,rate} from './sensor.js';
import {camera,previewFps} from './camera.js';
import {session,recover} from './recorder.js';
import {cloud,check,resume} from './cloud.js';
import {driveLink} from './drive.js';
import {setDraft,draft} from './experiment.js';

const screens={
  home:[()=>L('מרכז הניסויים','Experiment Centre'),'home',()=>import('./screens/dashboard.js')],
  subjects:[()=>L('נבדקים','Subjects'),'people',()=>import('./screens/subjects.js')],
  setup:[()=>L('הכנת ניסוי','Experiment Setup'),'setup',()=>import('./screens/setup.js')],
  calibrate:[()=>L('כיול חיישן','Sensor Calibration'),'target',()=>import('./screens/calibrate.js')],
  live:[()=>L('הקלטה','Live Recording'),'record',()=>import('./screens/live.js')],
  review:[()=>L('בדיקת ניסוי','Experiment Review'),'review',()=>import('./screens/review.js')],
  analysis:[()=>L('ניתוח נתונים','Data Analysis'),'chart',()=>import('./screens/analysis.js')],
  history:[()=>L('היסטוריית ניסויים','Experiment History'),'list',()=>import('./screens/history.js')],
  anatomy:[()=>L('אנטומיה ועצבים','Anatomy & Nerves'),'bone',()=>import('./screens/anatomy.js')],
  system:[()=>L('הדמיית המערכת','System Simulation'),'system',()=>import('./screens/system.js')],
  cloud:[()=>L('אחסון בענן','Cloud Storage'),'cloud',()=>import('./screens/cloud.js')],
  settings:[()=>L('הגדרות','Settings'),'gear',()=>import('./screens/settings.js')]
};
const root=document.querySelector('#app');
let leave=null,now='',turn=0;
const applyLook=()=>{const s=settings();setLanguage(s.language);document.documentElement.dataset.theme=s.theme};
export const go=to=>{location.hash='#/'+to};

const logo=()=>{const d=h('span');d.innerHTML='<svg viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="9" fill="#139aa8"/><path d="M19 5l1 11-7 11m-1 0l7 3" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 22h5l2-5 2 9 2-6" fill="none" stroke="#bff3f7" stroke-width="1.6" stroke-linejoin="round"/></svg>';return d.firstChild};
const link=(id,name,extra)=>h('a',{href:'#/'+id,'aria-current':now===id?'page':null,...extra},icon(screens[id][1]),h('span',null,name||screens[id][0]()));
function pills(){
  const pill=(level,text,to,name)=>h('a.pill.'+level,{href:'#/'+to,style:'text-decoration:none','data-pill':name},h('i'),text);
  const fps=previewFps();
  return [pill(!sensor.linked?'na':fresh()?'pass':'bad',L('חיישן','Sensor')+(fresh()?` \u2066${rate()} Hz\u2069`:''),'calibrate','sensor'),
    pill(!camera.stream?'na':fps<Number(settings().fps)*.95?'warn':'pass',L('מצלמה','Camera')+(Number.isFinite(fps)?` \u2066${num(fps,0)} fps\u2069`:''),'live','camera'),
    pill(!driveLink()?'na':cloud.info?'pass':'warn',cloud.now?L('מעלה לדרייב','Uploading')+` ${Math.round(cloud.now.progress*100)}%`:navigator.onLine?L('דרייב','Drive'):L('אין רשת','Offline'),'cloud','drive')];
}
let status,demoBar;
const drawPills=()=>{if(!status || session) return;status.replaceChildren(...pills());demoBar.hidden=!(sensor.demo||camera.demo)};
function shell(){
  status=h('div.row',{style:'flex-wrap:nowrap'});
  demoBar=h('div.demo-bar',{hidden:true},L('מצב הדגמה: חיישן ומצלמה סינתטיים. הנתונים לא נמדדו על אדם.','Demo mode: synthetic sensor and camera. No data is measured on a person.'));
  const other=language()==='he'?'English':'עברית';
  const page=h('main.page',{id:'page',tabIndex:-1});
  root.replaceChildren(
    h('nav.side',{'aria-label':L('ניווט ראשי','Main navigation')},h('div.brand',null,logo(),h('div',null,h('b',null,'GaitLab'),h('small',null,'Biomedical Gait Research Platform'))),
      ...Object.keys(screens).map(id=>link(id))),
    h('div.main',null,h('header.top',null,status,h('button.text.push',{type:'button',lang:language()==='he'?'en':'he','data-name':'language',onclick:()=>{change({language:language()==='he'?'en':'he'});applyLook();render()}},other)),demoBar,page),
    h('nav.bottom',{'aria-label':L('ניווט','Navigation')},link('home',L('בית','Home')),link('history',L('ניסויים','Trials')),link('setup',L('ניסוי חדש','New'),{class:'new'}),link('subjects'),
      h('button',{type:'button',onclick:more},icon('more'),h('span',null,L('עוד','More')))));
  drawPills();
  return page;
}
function more(){
  const d=h('dialog',null,h('div.list',null,['calibrate','live','review','analysis','anatomy','system','cloud','settings'].map(id=>h('a.item',{href:'#/'+id,onclick:()=>d.close()},icon(screens[id][1]),h('b',null,screens[id][0]())))),h('div.row.end',null,h('button',{type:'button',onclick:()=>d.close()},L('סגירה','Close'))));
  d.onclose=()=>d.remove();
  document.body.append(d);d.showModal();
}
export async function render(){
  const mine=++turn,[,id,...rest]=location.hash.split('/'),name=screens[id]?id:'home';
  leave?.();leave=null;
  now=name;
  document.title=screens[name][0]()+' · GaitLab';
  const page=shell();
  try{
    const m=await screens[name][2]();
    if(mine!==turn) return;
    leave=await m.default(page,rest.map(decodeURIComponent))||null;
    if(mine!==turn){leave?.();leave=null}
  }catch(e){failed(e);page.append(h('p.notice.bad',null,e.message))}
}
let back=location.hash;
addEventListener('hashchange',()=>{
  if(session){if(location.hash!==back){history.replaceState(null,'',back);toast(L('ההקלטה פעילה. עצור אותה לפני מעבר מסך.','A recording is running. Stop it before leaving.'),'warn')}return}
  back=location.hash;scrollTo(0,0);render();
});
addEventListener('beforeunload',e=>{if(session){e.preventDefault();e.returnValue=''}});
on('state',()=>{document.body.classList.toggle('recording',session?.phase==='running'||session?.phase==='starting');drawPills()});
on('say',({text,level})=>toast(text,level));
on('cloud',drawPills);
on('recorded',async({take,kept,invalid})=>{
  document.body.classList.remove('recording');
  if(!kept){ // storage refused it: hand the files over now, the one-second parts also remain
    const {zip,save}=await import('./files.js');
    save(await zip(take.files),take.id+'.zip');
    toast(L('אין מקום לשמור בדפדפן. ההקלטה הורדה כקובץ ZIP, שמור עליו.','The browser had no space. The recording was downloaded as a ZIP, keep it safe.'),'bad');
    return;
  }
  await refresh();
  const t=trial(take.id);
  if(invalid){const {update}=await import('./data.js');await update(t,{review:{status:'rejected',reason:invalid,at:new Date().toISOString()}},{what:'review',after:'rejected: '+invalid})}
  setDraft({rep:draft.rep+1});
  emit('saved',t);
});
setInterval(()=>{if(!document.hidden) drawPills()},1000);

applyLook();
(async()=>{
  try{
    navigator.storage?.persist?.();
    await refresh();
    const found=await recover(new Set(data.trials.map(t=>t.id)));
    if(found.length){await refresh();data.recovered=found.map(t=>t.id)}
    await render();
    for(const t of found) toast(L('הקלטה שנקטעה שוחזרה: ','An interrupted recording was recovered: ')+t.id,'warn');
    check().then(resume);
  }catch(e){failed(e);root.replaceChildren(h('div.page',null,h('p.notice.bad',null,e.message)))}
  if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
})();

