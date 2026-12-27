import {h,icon,badge,button,card,empty,choose,input,busy,ask,toast,dialog,row,field} from '../ui.js';
import {L,day} from '../i18n.js';
import {data,trial,cloudState,cloudName,cloudLevel,levelName,reviewName,reviewLevel,protocolName,sessionOf,importFiles,cloudVerified,removeLocal,intact,rawFiles,cloudEntry} from '../data.js';
import {settings} from '../settings.js';
import {exportTrials,KINDS} from '../export.js';
import {enqueue,cloud} from '../cloud.js';
import {driveLink,stillThere} from '../drive.js';
import {runPose} from './review.js';
import {go,render} from '../app.js';
const filter={q:'',from:'',to:'',protocol:'',leg:'',rep:'',quality:'',analysed:'',cloud:'',review:''},picked=new Set();
export async function deleteLocal(t){
  if(t.meta.synthetic){if(!await ask(L('למחוק ניסוי סינתטי?','Delete a synthetic trial?'),t.id,{danger:true,yes:L('מחיקה','Delete')})) return;return removeLocal(t,false)}
  if(cloudVerified(t)){
    for(const [n] of rawFiles(t)) if(!await stillThere(cloudEntry(t,n))) throw Error(L('הקובץ לא נמצא כעת בדרייב: ','The file is not in Drive now: ')+n);
    if(!await intact(t)) throw Error(L('העותק המקומי שונה ממה שהועלה. לא נמחק.','The local copy differs from the upload. Not deleted.'));
    if(await ask(L('להסיר את העותק מהמכשיר?','Remove the copy from this device?'),L(`${t.id}: כל קובצי הגלם אומתו עכשיו בדרייב. הניסוי יישאר בהיסטוריה, וניתוח חוזר ידרוש ייבוא מהדרייב.`,`${t.id}: all raw files were verified in Drive just now. The trial stays in the history; analysing again needs an import from Drive.`),{danger:true,yes:L('הסרה מהמכשיר','Remove from device')})) await removeLocal(t,true);
    return;
  }
  if(!settings().delete_without_cloud) throw Error(L('אי אפשר למחוק: קובצי הגלם עוד לא אומתו בדרייב.','Cannot delete: the raw files are not verified in Drive yet.'));
  let typed='';
  if(await dialog({title:L('מחיקה לצמיתות','Delete permanently'),danger:true,yes:L('מחיקה לצמיתות','Delete permanently'),body:h('div.stack',null,h('p.notice.bad',null,L('אין עותק מאומת בדרייב. אחרי המחיקה אי אפשר לשחזר.','There is no verified copy in Drive. This cannot be undone.')),field(L('הקלד את מזהה הניסוי','Type the trial ID')+': '+t.id,h('input',{dir:'ltr',oninput:e=>typed=e.target.value}))),ok:()=>typed.trim()===t.id||'!'+L('המזהה לא תואם.','The ID does not match.')})) await removeLocal(t,false);
}
export default async function(page){
  for(const id of picked) if(!trial(id)) picked.delete(id);
  const list=h('div'),actions=h('div.row'),progress=h('div'),any=()=>['',L('הכול','All')];
  const f=(k,name,options)=>field(name,choose(filter[k],[any(),...options],v=>{filter[k]=v;paint()},{'data-filter':k}));
  const upload=h('input',{type:'file',multiple:true,accept:'.zip,.csv,.json,.mp4,.webm,.mov',hidden:true,'data-name':'import',onchange:async e=>{try{const r=await importFiles([...e.target.files]);r.done.length||r.skipped.length?toast(L(`יובאו ${r.done.length} ניסויים.`,`${r.done.length} trials imported.`)+(r.skipped.length?' '+r.skipped.join('; '):''),r.done.length?'good':'warn'):toast(L('לא נמצא ניסוי. נדרשים קובץ info.json, הווידאו ושני קובצי CSV.','No trial found. Needed: info.json, the video and both CSV files.'),'warn');render()}catch(x){toast(x.message,'bad')}}});
  page.append(h('div.title',null,h('h1',null,L('היסטוריית ניסויים','Experiment history')),h('span.push'),h('label.button',{style:'cursor:pointer',title:L('ZIP, או קובצי הניסוי יחד','A ZIP, or the trial files together')},icon('up'),L('ייבוא קבצים','Import files'),upload)),
    h('section.card',null,h('div.grid',null,field(L('חיפוש','Search'),h('input',{type:'search',value:filter.q,oninput:e=>{filter.q=e.target.value;paint()},'data-filter':'q',placeholder:L('נבדק, מזהה, הערה','Subject, ID, note')})),
      field(L('מתאריך','From'),input(filter.from,v=>{filter.from=v;paint()},{type:'date'})),field(L('עד תאריך','To'),input(filter.to,v=>{filter.to=v;paint()},{type:'date'})),
      f('protocol',L('פרוטוקול','Protocol'),[...new Set(data.trials.map(t=>protocolName(t.meta)))].map(x=>[x,x])),f('leg',L('רגל','Leg'),[['R',L('ימין','Right')],['L',L('שמאל','Left')]]),f('rep',L('חזרה','Repetition'),[...new Set(data.trials.map(t=>t.meta.repetition).filter(Boolean))].sort((a,b)=>a-b).map(x=>[String(x),String(x)])),
      f('quality',L('איכות','Quality'),['pass','warn','fail','na'].map(l=>[l,levelName(l)])),f('review',L('החלטה','Decision'),[['pending',L('ממתין לבדיקה','Awaiting review')],['approved',L('מאושר','Approved')],['rejected',L('נפסל','Rejected')]]),f('analysed',L('מצב ניתוח','Analysis'),[['yes',L('הווידאו נותח','Video analysed')],['no',L('לא נותח','Not analysed')]]),f('cloud',L('העלאה','Upload'),['done','changed','part','none','error','removed'].map(s=>[s,cloudName(s)])))),
    h('section.card',null,actions,progress,list));
  const match=t=>{const m=t.meta,day_=(m.local_date||m.started_at).slice(0,10),q=filter.q.trim().toLowerCase();return (!q||[t.id,m.person,m.notes,m.condition,...(m.notes_timed||[]).map(n=>n.text)].join(' ').toLowerCase().includes(q))&&(!filter.from||day_>=filter.from)&&(!filter.to||day_<=filter.to)&&(!filter.protocol||protocolName(m)===filter.protocol)&&(!filter.leg||m.leg===filter.leg)&&(!filter.rep||String(m.repetition)===filter.rep)
    &&(!filter.quality||(t.derived.summary?.level||'na')===filter.quality)&&(!filter.review||(t.derived.review?.status||'pending')===filter.review)&&(!filter.analysed||(!!t.derived.pose===(filter.analysed==='yes')))&&(!filter.cloud||cloudState(t)===filter.cloud)};
  function paint(){
    const shown=data.trials.filter(match),sel=()=>data.trials.filter(t=>picked.has(t.id)),here=()=>sel().filter(t=>t.take),n=picked.size;
    const every=h('input',{type:'checkbox',checked:shown.length>0&&shown.every(t=>picked.has(t.id)),'aria-label':L('בחירת הכול','Select all'),onchange:e=>{shown.forEach(t=>e.target.checked?picked.add(t.id):picked.delete(t.id));paint()}});
    const folder=n===1&&(sel()[0].derived.cloud?.files?.['Raw/Video.mp4']||sel()[0].derived.cloud?.files?.['Raw/Video.webm'])?.url;
    actions.replaceChildren(h('b',null,n?L(`נבחרו ${n}`,`${n} selected`):`${shown.length} ${L('ניסויים','trials')}`),...(n?[
      button(n>1?L('השוואה וניתוח משותף','Compare and combine'):L('ניתוח','Analyse'),()=>go('analysis/'+here().map(t=>encodeURIComponent(t.id)).join(',')),{icon:'chart',kind:'primary',disabled:!here().length,name:'compare'}),
      button(L('ניתוח וידאו','Analyse video'),busy(async()=>{
        const todo=here().filter(t=>!t.derived.pose);let k=0;
        const bar=h('progress',{max:1}),text=h('small');progress.replaceChildren(text,bar);
        for(const t of todo){k++;await runPose(t,{progress:(p,stage)=>{bar.value=p;text.textContent=`${k}/${todo.length} ${t.id} · ${stage==='map'?L('סרטון ממופה','mapped video'):L('ניתוח','analysis')} ${Math.round(p*100)}%`}})}
        progress.replaceChildren();toast(todo.length?L('הניתוח הסתיים.','Analysis finished.'):L('כל הנבחרים כבר נותחו.','All selected are already analysed.'));paint();
      }),{icon:'body'}),
      choose('',[['',L('ייצוא','Export')],...KINDS()],async(k,el)=>{el.value='';if(k) await busy(()=>exportTrials(here(),k))()},{style:'width:auto','data-name':'export','aria-label':L('ייצוא','Export')}),
      button(L('העלאה לדרייב','Upload'),()=>{if(!driveLink()) return go('cloud');enqueue(...here().filter(t=>!t.meta.synthetic).map(t=>t.id));toast(L('נוסף לתור ההעלאה.','Added to the upload queue.'))},{icon:'cloud'}),
      folder&&h('a.button',{href:folder,target:'_blank',rel:'noopener'},icon('folder'),L('פתיחה בדרייב','Open in Drive')),
      button(L('הסרה מהמכשיר','Remove from device'),busy(async()=>{for(const t of here()) await deleteLocal(t);render()}),{icon:'trash',name:'delete'})].filter(Boolean):[]));
    list.replaceChildren(shown.length?h('div.scroll',null,h('table',null,h('thead',null,h('tr',null,[every,L('נבדק','Subject'),L('ניסוי','Trial'),L('תאריך','Date'),L('פרוטוקול','Protocol'),L('רגל','Leg'),L('חזרה','Rep'),L('איכות','Quality'),L('החלטה','Decision'),L('ניתוח','Analysis'),L('העלאה','Upload')].map(c=>h('th',null,c)))),
      h('tbody',null,shown.map(t=>h('tr',null,[h('input',{type:'checkbox',checked:picked.has(t.id),'aria-label':t.id,'data-pick':t.id,onchange:e=>{e.target.checked?picked.add(t.id):picked.delete(t.id);paint()}}),h('b',null,t.meta.person,t.meta.synthetic?' ':'',t.meta.synthetic?badge('warn',L('סינתטי','Synthetic')):''),
        h('a',{href:'#/review/'+encodeURIComponent(t.id)},`${L('מפגש','S')} ${sessionOf(t)} · ${L('ניסוי','T')} ${t.meta.trial}`),day(t.meta.started_at),protocolName(t.meta),t.meta.leg==='L'?L('שמאל','Left'):L('ימין','Right'),t.meta.repetition??'–',badge(t.derived.summary?.level||'na',levelName(t.derived.summary?.level)),badge(reviewLevel(t),reviewName(t)),t.derived.pose?L('נותח','Analysed'):L('לא נותח','Not analysed'),badge(cloudLevel(cloudState(t)),cloudName(cloudState(t)))].map(c=>h('td',null,c))))))):empty(data.trials.length?L('אין ניסוי שמתאים לסינון.','No trial matches the filters.'):L('עוד אין ניסויים.','No trials yet.')));
  }
  paint();
}
