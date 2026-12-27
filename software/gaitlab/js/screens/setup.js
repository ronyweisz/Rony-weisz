import {h,icon,button,card,field,input,choose,tick,dialog,busy,ask,badge,toast} from '../ui.js';
import {L,language} from '../i18n.js';
import {data,saveProtocol,removeProtocol,trialsOf} from '../data.js';
import {draft,setDraft,checks,ready,measureSpace,protocol} from '../experiment.js';
import {words,phaseName,PHASES,plannedSeconds,checkProtocol,syncSteps} from '../protocol.js';
import {editSubject} from './subjects.js';
import {go,render} from '../app.js';
export const stepsBar=now=>h('nav.steps',{'aria-label':L('שלבי הניסוי','Experiment steps')},[['setup',L('הכנה','Setup')],['calibrate',L('כיול','Calibration')],['live',L('הקלטה','Recording')]].map(([id,name],i)=>h('a',{href:'#/'+id,'aria-current':now===id?'step':null},h('b',null,i+1),name)));
export function checklist(host,only){
  const paint=()=>host.replaceChildren(...checks().filter(c=>!only||c.level!=='pass').map(c=>h('div.check.'+c.level,{'data-check':c.key},h('span.dot',null,icon({pass:'check',warn:'warn',bad:'x'}[c.level])),h('div',null,h('b',null,c.name),h('small',null,c.note)),
    c.level!=='pass' && c.key!=='tens' && !location.hash.startsWith('#/'+c.go)?h('a',{href:'#/'+c.go},L('לתיקון','Fix')):'')));
  paint();const t=setInterval(paint,700);
  return ()=>clearInterval(t);
}
async function buildProtocol(old){
  const p=structuredClone(old||{id:'',version:1,name:'',steps:[{type:'stand',seconds:2,note:''},{type:'sync',seconds:5,note:''},{type:'walk',seconds:0,note:''},{type:'sync',seconds:5,note:''}],reps:3,rest_s:60,condition:'',speed:'',sensor_position:'',camera_position:'',notes:''});
  delete p.builtin;p.name=words(p.name);p.notes=words(p.notes);p.steps.forEach(s=>s.note=words(s.note));
  const list=h('div.list'),types=Object.keys(PHASES).map(k=>[k,phaseName(k)]);
  const paint=()=>list.replaceChildren(...p.steps.map((s,i)=>h('div.item',null,h('b.num',null,i+1),h('div',{style:'flex:1 1 120px'},choose(s.type,types,v=>{s.type=v},{'aria-label':L('סוג השלב','Step type')})),
    h('div',{style:'flex:0 1 105px'},input(s.seconds,v=>s.seconds=Number(v)||0,{type:'number',min:0,max:600,'aria-label':L('משך בשניות, 0 = מעבר ידני','Seconds, 0 = manual')})),h('div',{style:'flex:3 1 170px'},input(s.note,v=>s.note=v,{placeholder:L('הנחיה לנבדק','Instruction')})),
    button('',()=>{if(i){[p.steps[i-1],p.steps[i]]=[p.steps[i],p.steps[i-1]];paint()}},{icon:'up',kind:'text',title:L('הזז למעלה','Move up')}),button('',()=>{p.steps.splice(i,1);paint()},{icon:'trash',kind:'text',title:L('הסר שלב','Remove step')}))));
  paint();
  const f=(name,k,props)=>field(name,input(p[k],v=>p[k]=props?.type==='number'?Number(v):v,props));
  return dialog({title:old?L('עריכת פרוטוקול','Edit protocol'):L('פרוטוקול חדש','New protocol'),wide:true,yes:L('שמירה','Save'),body:h('div.stack',null,
    h('div.grid',null,f(L('שם','Name'),'name',{'data-name':'protocol-name'}),f(L('חזרות','Repetitions'),'reps',{type:'number',min:1,max:50}),f(L('מנוחה בין חזרות (שניות)','Rest between repetitions (s)'),'rest_s',{type:'number',min:0,max:3600}),f(L('תנאי הליכה','Walking condition'),'condition'),f(L('מהירות','Speed'),'speed'),f(L('מיקום החיישן','Sensor position'),'sensor_position'),f(L('מיקום המצלמה','Camera position'),'camera_position')),
    h('div',null,h('b',null,L('שלבים','Steps')),h('p.soft',null,L('משך 0 אומר שעוברים לשלב הבא בלחיצה. לסנכרון ולמדידת סחיפה נדרשות בעיטות בתחילה ובסוף.','0 seconds means you move on with a tap. Kicks at the start and at the end are needed for sync and clock drift.')),list,button(L('הוספת שלב','Add step'),()=>{p.steps.push({type:'walk',seconds:0,note:''});paint()},{icon:'plus'})),
    field(L('הערות','Notes'),h('textarea',{value:p.notes,onchange:e=>p.notes=e.target.value}))),
    ok:async()=>{
      const bad=checkProtocol(p);if(bad.length) return '!'+bad[0];
      const isNew=!old||old.builtin;
      if(isNew){p.id='protocol-'+Date.now().toString(36);p.version=1;p.created_at=new Date().toISOString()}else p.version=old.version+1;
      await saveProtocol(p);return p.id;
    }});
}
export default async function(page){
  await measureSpace();
  const p=protocol()||data.protocols[0],list=h('div'),next=button(L('המשך לכיול','Continue to calibration'),()=>go('calibrate'),{kind:'primary',icon:'target',name:'to-calibrate'});
  if(!protocol()) draft.protocol=p.id;
  const f=(name,k,props)=>field(name,input(draft[k],v=>setDraft({[k]:v}),props));
  const seconds=plannedSeconds(p),note=words(p.notes);
  page.append(h('div.title',null,h('h1',null,L('הכנת ניסוי','Experiment setup'))),stepsBar('setup'),h('div.cols',null,
    h('div.stack',null,
      card(L('נבדק','Subject'),h('div.row',null,h('div',{style:'flex:1 1 200px'},choose(draft.subject,[['',L('בחר נבדק','Choose a subject')],...data.subjects.map(s=>[s.id,s.id+(s.synthetic?' (DEMO)':'')])],v=>{const s=data.subjects.find(x=>x.id===v);setDraft({subject:v,side:s?.leg||draft.side,rep:1});render()},{'aria-label':L('נבדק','Subject'),'data-name':'subject'})),
        button(L('נבדק חדש','New subject'),async()=>{const id=await editSubject();if(id){const s=data.subjects.find(x=>x.id===id);setDraft({subject:id,side:s.leg||draft.side,rep:1});render()}},{icon:'plus',name:'new-subject'})),
        draft.subject&&h('small',null,L(`${trialsOf(draft.subject).length} ניסויים קודמים`,`${trialsOf(draft.subject).length} previous trials`))),
      card(L('פרוטוקול','Protocol'),h('div.row',null,h('div',{style:'flex:1 1 200px'},choose(p.id,data.protocols.map(x=>[x.id,`${words(x.name)} · v${x.version}`]),v=>{const q=data.protocols.find(x=>x.id===v);setDraft({protocol:v,condition:q.condition||'',speed:q.speed||'',rep:1});render()},{'aria-label':L('פרוטוקול','Protocol'),'data-name':'protocol'})),
          button(p.builtin?L('העתקה ועריכה','Copy and edit'):L('עריכה','Edit'),async()=>{const id=await buildProtocol(p);if(id){setDraft({protocol:id});render()}},{icon:'edit'}),button(L('חדש','New'),async()=>{const id=await buildProtocol();if(id){setDraft({protocol:id});render()}},{icon:'plus',name:'new-protocol'}),
          !p.builtin&&button('',async()=>{if(await ask(L('למחוק את הפרוטוקול?','Delete the protocol?'),L('העותקים השמורים בתוך ניסויים קיימים לא ישתנו.','Copies stored inside existing trials do not change.'),{danger:true})){await removeProtocol(p.id);setDraft({protocol:'validation-walk'});render()}},{icon:'trash',title:L('מחיקה','Delete')})),
        note&&h('p',{style:'margin-top:10px'},note),
        h('div.list',null,p.steps.map((s,i)=>h('div.item',null,h('b.num',null,i+1),h('div.grow',null,h('b',null,phaseName(s.type)),h('small',null,words(s.note))),h('span.soft',null,s.seconds?`${s.seconds} ${L('שנ׳','s')}`:L('עד לחיצה','until tapped'))))),
        h('small',null,`${L('חזרות','Repetitions')}: ${p.reps} · ${L('מנוחה','Rest')}: ${p.rest_s} ${L('שנ׳','s')}`),
        syncSteps(p)<2&&h('p.notice.warn',{style:'margin-top:10px'},L('בפרוטוקול הזה אין בעיטות בתחילה ובסוף, ולכן לא ניתן למדוד סחיפת שעון.','This protocol has no kicks at both ends, so clock drift cannot be measured.')))),
    h('div.stack',null,
      card(L('תנאי הניסוי','Trial conditions'),h('div.grid',null,field(L('הרגל עם החיישן','Leg with the sensor'),choose(draft.side,[['R',L('ימין','Right')],['L',L('שמאל','Left')]],v=>setDraft({side:v}))),field(L('כיוון ההליכה בתמונה','Walking direction in the picture'),choose(draft.heading,[['right',L('ימינה','Right')],['left',L('שמאלה','Left')]],v=>setDraft({heading:v}))),
        f(L('מרחק מצלמה (מ׳)','Camera distance (m)'),'distance',{type:'number',min:.5,max:20,step:.1,inputMode:'decimal'}),f(L('תנאי','Condition'),'condition',{placeholder:L('למשל: רגילה, יחפה','e.g. normal, barefoot')}),f(L('מהירות','Speed'),'speed',{placeholder:L('למשל: נוחה','e.g. comfortable')}),field(L('מספר חזרה','Repetition'),input(draft.rep,v=>setDraft({rep:Math.max(1,Number(v)||1)}),{type:'number',min:1,max:50}))),
        h('div',{style:'margin-top:12px'},field(L('הערות','Notes'),h('textarea',{value:draft.notes,onchange:e=>setDraft({notes:e.target.value})})))),
      card(L('בדיקות לפני הניסוי','Pre-experiment checklist'),h('div.notice.warn',null,tick(draft.tensOff,h('b',null,L('אני מאשר שמכשיר ה־TENS כבוי ומנותק מהגוף','I confirm the TENS device is off and disconnected from the body')),v=>setDraft({tensOff:v}),{'data-name':'tens'})),list),
      h('div.row',null,next))));
  return checklist(list);
}
