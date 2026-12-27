import {h,icon,badge,button,card,empty,field,busy,toast,ask,table,tick} from '../ui.js';
import {L,bytes,day} from '../i18n.js';
import {data,trial,cloudState,cloudName,cloudLevel,rawFiles,cloudVerified,trialPath,pendingFiles} from '../data.js';
import {cloud,check,enqueue,uploadTemplates} from '../cloud.js';
import {driveLink,setDriveLink,validLink} from '../drive.js';
import {settings,change} from '../settings.js';
import {deleteLocal} from './history.js';
import {on} from '../bus.js';
import {go,render} from '../app.js';
export default async function(page){
  const link=h('input',{type:'password',dir:'ltr',value:driveLink(),autocomplete:'off',placeholder:'https://script.google.com/macros/s/…/exec#…','data-name':'link'}),state=h('div'),queue=h('div'),files=h('div');
  page.append(h('div.title',null,h('h1',null,L('אחסון בענן','Cloud storage')),h('span.push'),button(L('העלאת כל מה שאושר','Upload everything approved'),()=>{
      if(!driveLink()) return toast(L('קודם חבר את הדרייב.','Connect Drive first.'),'warn');
      const list=data.trials.filter(t=>t.take && !t.meta.synthetic && t.derived.review?.status==='approved' && cloudState(t)!=='done');enqueue(...list.map(t=>t.id));toast(L(`${list.length} ניסויים בתור.`,`${list.length} trials queued.`))},{icon:'cloud',kind:'primary',name:'upload-all'})),
    h('div.cols',null,card('Google Drive',state,field(L('שורת החיבור','Connection line'),link,L('שמורה רק בדפדפן הזה. מי שמחזיק אותה יכול להעלות קבצים, שמור עליה כמו סיסמה.','Kept only in this browser. Whoever holds it can upload files, so treat it like a password.')),
        h('div.row',{style:'margin-top:10px'},button(L('חיבור ובדיקה','Connect and test'),busy(async()=>{const v=link.value.trim();if(!validLink(v)) throw Error(L('השורה צריכה להתחיל ב־https://script.google.com ולהסתיים ב־/exec# ומפתח.','The line must start with https://script.google.com and end with /exec# and a key.'));setDriveLink(v);await check();if(cloud.problem) throw Error(cloud.problem);toast(L('הדרייב מחובר.','Drive is connected.'))}),{kind:'primary',name:'connect-drive'}),
          button(L('יצירת תבניות בתיקייה','Add templates to the folder'),busy(async()=>{await uploadTemplates();toast(L('התבניות נשמרו בתיקיית Templates.','Templates were saved in the Templates folder.'))}),{disabled:!driveLink()}),
          driveLink()&&button(L('ניתוק','Disconnect'),async()=>{if(await ask(L('לנתק את הדרייב מהמכשיר הזה?','Disconnect Drive on this device?'),L('הקבצים בדרייב לא משתנים.','Files in Drive do not change.'))){setDriveLink('');await check();render()}})),
        tick(settings().upload_on_approve,L('העלאה אוטומטית אחרי אישור ניסוי','Upload automatically after a trial is approved'),v=>change({upload_on_approve:v})),
        h('details',null,h('summary',null,L('איך מחברים','How to connect')),h('p',null,L('ב־script.google.com יוצרים פרויקט, מדביקים את drive/Code.gs, מוסיפים את Google Drive API, פורסים כ־Web app ומריצים את connectionLink. ההוראות המלאות בקובץ docs/DRIVE.md. לתיקיית צוות מדביקים את מזהה התיקייה בשורה FOLDER_ID.','Create a project at script.google.com, paste drive/Code.gs, add the Google Drive API, deploy it as a web app and run connectionLink. Full steps are in docs/DRIVE.md. For a team folder, paste its id in the FOLDER_ID line.')))),
      card(L('תור ההעלאה','Upload queue'),queue)),
    card(L('ניסויים וקבצים','Trials and files'),files));
  const paint=()=>{
    const i=cloud.info;
    state.replaceChildren(!driveLink()?h('p.notice',null,L('הדרייב עוד לא חובר. עד אז הכול נשמר בדפדפן הזה בלבד.','Drive is not connected yet. Until then everything is kept in this browser only.')):i?h('p',null,badge('pass',L('מחובר','Connected')),' ',h('a',{href:i.url,target:'_blank',rel:'noopener'},i.folder),i.shared_drive?' · Shared Drive':''):h('p.notice.warn',null,navigator.onLine?cloud.problem||L('בודק חיבור','Checking'):L('אין רשת. ההעלאות ימשיכו כשהרשת תחזור.','Offline. Uploads continue when the network returns.')));
    const n=cloud.now;
    queue.replaceChildren(n?h('div',null,h('b',null,n.id),h('div.row',null,h('small',null,n.file),h('small.push.num',null,Math.round(n.progress*100)+'%')),h('progress',{max:1,value:n.progress})):'',cloud.queue.length?h('p',null,`${L('ממתינים','Waiting')}: ${cloud.queue.join(', ')}`):n?'':h('p.soft',null,L('התור ריק.','The queue is empty.')));
  };
  const paintFiles=()=>files.replaceChildren(data.trials.length?h('div.list',null,data.trials.map(t=>{
    const s=cloudState(t),k=t.derived.cloud?.files||{},size=t.take?t.take.files.reduce((a,f)=>a+f[1].size,0):Object.values(k).reduce((a,f)=>a+f.size,0),names=[...new Set([...(t.take?rawFiles(t).map(f=>f[0]):[]),...Object.keys(k)])];
    return h('details',null,h('summary',null,h('span.row',{style:'display:inline-flex;vertical-align:middle'},h('b',null,t.id),badge(cloudLevel(s),cloudName(s)),h('small',null,bytes(size)),t.derived.cloud?.done_at&&h('small',null,day(t.derived.cloud.done_at)))),
      t.derived.cloud?.error&&h('p.notice.bad',null,t.derived.cloud.error),h('small',null,h('bdi',null,trialPath(t))),
      table([L('קובץ','File'),L('גודל','Size'),L('מצב','State'),''],names.map(n=>{const e=k[n],b=t.take&&rawFiles(t).find(f=>f[0]===n)?.[1];return [h('bdi',null,n),bytes(e?.size??b?.size??0),e?.verified?badge('pass',L('אומת SHA-256','SHA-256 verified')):e?badge('warn',L('עלה, לא אומת','Uploaded, not verified')):badge('na',L('במכשיר בלבד','On this device only')),e?.url?h('a',{href:e.url,target:'_blank',rel:'noopener'},L('פתיחה','Open')):'']})),
      h('div.row',{style:'padding:8px 0'},t.take&&button(s==='error'?L('ניסיון חוזר','Retry'):L('העלאה','Upload'),()=>{if(!driveLink()) return toast(L('קודם חבר את הדרייב.','Connect Drive first.'),'warn');if(t.meta.synthetic) return toast(L('נתונים סינתטיים לא מועלים לתיקיית המחקר.','Synthetic data is not uploaded to the research folder.'),'warn');enqueue(t.id)},{icon:'cloud'}),
        t.take&&button(L('הסרה מהמכשיר','Remove from device'),busy(async()=>{await deleteLocal(t);render()}),{icon:'trash',disabled:!cloudVerified(t)&&!settings().delete_without_cloud&&!t.meta.synthetic,title:cloudVerified(t)?'':L('אפשרי רק אחרי אימות בדרייב','Only after verification in Drive')})));
  })):empty(L('עוד אין ניסויים.','No trials yet.')));
  paint();paintFiles();
  let busyNow=cloud.now?.id;
  const off=[on('cloud',()=>{paint();if(busyNow!==cloud.now?.id){busyNow=cloud.now?.id;paintFiles()}})];
  return ()=>off.forEach(f=>f());
}
