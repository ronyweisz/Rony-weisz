import {h,badge,button,card,empty,field,input,choose,tick,dialog,table,busy,ask,row,toast} from '../ui.js';
import {L,day,num} from '../i18n.js';
import {data,saveSubject,removeSubject,trialsOf,cleanId,analysis} from '../data.js';
import {setDraft} from '../experiment.js';
import {exportTrials} from '../export.js';
import {trialItem} from './dashboard.js';
import {TRIAL_HEAD,trialRow,specs,shortName} from '../report.js';
import {chart} from '../charts.js';
import {go,render} from '../app.js';
const legs=()=>[['',L('לא צוין','Not set')],['R',L('ימין','Right')],['L',L('שמאל','Left')]];
export async function editSubject(old){
  const s=structuredClone(old||{id:'',leg:'R',dominant:'',notes:'',consent:{}}),number=k=>v=>{s[k]=v===''?null:Number(v)};
  s.consent??={};
  const n=(k,min,max,step=1)=>input(s[k],number(k),{type:'number',min,max,step,inputMode:'decimal'});
  const id=input(s.id,v=>{s.id=cleanId(v)},{disabled:!!old,maxLength:16,autocomplete:'off',autocapitalize:'characters',placeholder:'P01','data-name':'subject-id'});
  return dialog({title:old?`${L('עריכת נבדק','Edit subject')} ${old.id}`:L('נבדק חדש','New subject'),yes:L('שמירה','Save'),body:h('div.stack',null,
    h('p.notice',null,L('השתמש בקוד בלבד, בלי שם או פרט מזהה. כל השדות מלבד הקוד הם רשות.','Use a code only, no name or identifying detail. Everything except the code is optional.')),
    h('div.grid',null,field(L('קוד נבדק','Subject code'),id),field(L('הרגל הנבדקת','Tested leg'),choose(s.leg,legs(),v=>s.leg=v)),field(L('רגל דומיננטית','Dominant leg'),choose(s.dominant,legs(),v=>s.dominant=v)),
      field(L('גיל','Age'),n('age',1,120)),field(L('גובה (ס״מ)','Height (cm)'),n('height_cm',50,230,.5)),field(L('משקל (ק״ג)','Weight (kg)'),n('weight_kg',10,250,.5)),field(L('אורך שוק (ס״מ)','Shank length (cm)'),n('shank_cm',10,70,.5))),
    h('div',null,h('b',null,L('הסכמות','Consent')),tick(s.consent.study,L('הנבדק חתם על הסכמה להשתתפות','The subject signed consent to participate'),v=>s.consent.study=v?new Date().toISOString():null),
      tick(s.consent.video,L('הנבדק הסכים לצילום וידאו','The subject agreed to video recording'),v=>s.consent.video=v?new Date().toISOString():null),h('small',null,L('נשמר כאן רק שההסכמה ניתנה ומתי. את הטופס החתום שומרים בנפרד.','Only the fact and date are stored here. Keep the signed form separately.'))),
    field(L('הערות','Notes'),h('textarea',{value:s.notes||'',onchange:e=>s.notes=e.target.value}),L('בלי פרטים מזהים','No identifying details'))),
    ok:async()=>{for(const [k,a,b] of [['age',1,120],['height_cm',50,230],['weight_kg',10,250],['shank_cm',10,70]]) if(s[k]!=null && !(s[k]>=a && s[k]<=b)) return '!'+L('אחד המספרים מחוץ לטווח הסביר.','One of the numbers is out of range.');
      try{s.id=cleanId(id.value);await saveSubject(s,old);return s.id}catch(e){return '!'+e.message}}});
}
export default async function(page,[id]){
  if(id) return one(page,id);
  page.append(h('div.title',null,h('h1',null,L('נבדקים','Subjects')),h('span.push'),button(L('נבדק חדש','New subject'),async()=>{if(await editSubject()) render()},{icon:'plus',kind:'primary',name:'new-subject'})),
    card('',data.subjects.length?table([L('קוד','Code'),L('רגל נבדקת','Tested leg'),L('ניסויים','Trials'),L('הסכמה לצילום','Video consent'),L('נוצר','Created'),L('ניסוי אחרון','Last trial'),''],data.subjects.map(s=>{const t=trialsOf(s.id);return [
      h('a',{href:'#/subjects/'+s.id},h('b',null,s.id)),s.leg?legs().find(l=>l[0]===s.leg)[1]:'–',t.length,s.synthetic?badge('warn',L('סינתטי','Synthetic')):s.consent?.video?badge('pass',L('תועדה','Recorded')):badge('na',L('לא תועדה','Not recorded')),day(s.created_at,false),day(t[0]?.meta.started_at),
      button(L('ניסוי','Trial'),()=>{setDraft({subject:s.id,side:s.leg||'R',rep:1,tensOff:false});go('setup')},{icon:'plus',kind:'text'})]})):empty(L('עוד אין נבדקים. צור נבדק עם קוד אנונימי, למשל P01.','No subjects yet. Create one with an anonymous code, such as P01.'))));
}
async function one(page,id){
  const s=data.subjects.find(x=>x.id===id);
  if(!s) return void page.append(empty(L('הנבדק לא נמצא.','Subject not found.')));
  const list=trialsOf(id),fact=(k,v)=>h('div',null,h('small',null,k),h('b',{style:'display:block'},v||'–')),compare=h('div.stack');
  page.append(h('div.title',null,h('h1.num',null,id),s.synthetic&&badge('warn',L('סינתטי','Synthetic')),h('span.push'),
      button(L('עריכה','Edit'),async()=>{if(await editSubject(s)) render()},{icon:'edit'}),
      list.some(t=>t.take)&&button(L('ייצוא הנבדק','Export subject'),busy(()=>exportTrials(list.filter(t=>t.take),'zip',id)),{icon:'down'}),
      !list.length&&button(L('מחיקה','Delete'),async()=>{if(await ask(L('למחוק את הנבדק?','Delete the subject?'),id,{danger:true})){await removeSubject(id);go('subjects')}},{icon:'trash'}),
      button(L('ניסוי חדש','New trial'),()=>{setDraft({subject:id,side:s.leg||'R',rep:1,tensOff:false});go('setup')},{icon:'plus',kind:'primary'})),
    card(L('פרטים','Details'),h('div.grid',null,fact(L('רגל נבדקת','Tested leg'),legs().find(l=>l[0]===(s.leg||''))[1]),fact(L('רגל דומיננטית','Dominant leg'),legs().find(l=>l[0]===(s.dominant||''))[1]),fact(L('גיל','Age'),s.age),fact(L('גובה','Height'),s.height_cm&&s.height_cm+L(' ס״מ',' cm')),fact(L('משקל','Weight'),s.weight_kg&&s.weight_kg+L(' ק״ג',' kg')),fact(L('אורך שוק','Shank length'),s.shank_cm&&s.shank_cm+L(' ס״מ',' cm')),
      fact(L('הסכמה להשתתפות','Consent to participate'),s.consent?.study&&day(s.consent.study,false)),fact(L('הסכמה לצילום','Consent to filming'),s.consent?.video&&day(s.consent.video,false)),fact(L('נוצר','Created'),day(s.created_at)),fact(L('עודכן','Updated'),day(s.updated_at)),fact(L('ניסויים','Trials'),String(list.length))),s.notes&&h('p',{style:'margin-top:12px'},s.notes)),
    card(L('ניסויים','Trials'),list.length?h('div.list',null,list.map(trialItem)):empty(L('עוד אין ניסויים לנבדק הזה.','This subject has no trials yet.')),
      list.filter(t=>t.take).length>1&&h('div.row',{style:'margin-top:12px'},button(L('השוואת החזרות','Compare repeats'),busy(async()=>{
        const xs=[];for(const t of list.filter(t=>t.take).reverse()) xs.push({t,x:await analysis(t)});
        const g=(k)=>xs.map(({t,x})=>({name:'T'+t.meta.trial,value:x.a.gait.items.find(i=>i.key===k)?.value})).filter(v=>Number.isFinite(v.value));
        compare.replaceChildren(table(TRIAL_HEAD(),xs.map(trialRow)),h('div.cols',null,chart(specs.columns(L('טווח ממוצע למחזור','Mean range per stride'),'°',g('stride_range')),{height:210}),chart(specs.columns(L('משך מחזור הליכה','Stride time'),'s',g('stride_time'),2),{height:210}),chart(specs.columns('RMSE','°',xs.filter(({x})=>x.a.stats.n>2).map(({t,x})=>({name:'T'+t.meta.trial,value:x.a.stats.rmse})),2),{height:210})));
      }),{icon:'chart'}))),compare);
}
