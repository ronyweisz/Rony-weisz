import {h,badge,button,card,empty,choose,table,tick,busy,row,toast} from '../ui.js';
import {L,num,qty} from '../i18n.js';
import {data,trial,levelName,reviewName,GAIT_NAMES,kindName,simulation} from '../data.js';
import {specs,STAT_ROWS,statText,R_NOTE,aggregate,shortName,TRIAL_HEAD,trialRow,blandAll,METHOD_NOTE,summaryReport,summarySheets} from '../report.js';
import {xlsx} from '../files.js';
import {uploadSummary} from '../cloud.js';
import {driveLink} from '../drive.js';
import {localIso} from '../recorder.js';
import {chart} from '../charts.js';
import {symmetry} from '../gait.js';
import {agreement} from '../stats.js';
import {exportTrials,KINDS,load} from '../export.js';
import {trialItem} from './dashboard.js';
import {go} from '../app.js';
const exporter=list=>choose('',[['',L('ייצוא','Export')],...KINDS()],async(k,el)=>{el.value='';if(k) await busy(()=>exportTrials(list,k))()},{style:'width:auto','data-name':'export','aria-label':L('ייצוא','Export')});
export default async function(page,[ids]){
  const list=(ids||'').split(',').map(trial).filter(t=>t?.take);
  if(!list.length) return choice(page);
  const wait=h('p.notice',null,L('מחשב','Calculating'));page.append(wait);
  const xs=(await load(list)).sort((p,q)=>p.t.meta.person.localeCompare(q.t.meta.person)||p.t.meta.trial-q.t.meta.trial);
  wait.remove();
  list.length===1?single(page,xs[0]):several(page,xs);
}
function choice(page){
  const ready=data.trials.filter(t=>t.take && t.derived.review?.status!=='rejected'),picked=new Set();
  const open=button(L('ניתוח הנבחרים','Analyse selected'),()=>go('analysis/'+[...picked].map(encodeURIComponent).join(',')),{kind:'primary',icon:'chart',disabled:true,name:'open'});
  page.append(h('div.title',null,h('h1',null,L('ניתוח נתונים','Data analysis')),h('span.push'),open,h('p',null,L('ניסוי אחד פותח ניתוח מפורט. כמה ניסויים פותחים ניתוח משותף. ניסויים שנפסלו אינם מוצגים כאן.','One trial opens a detailed analysis. Several open a combined one. Rejected trials are not listed.'))),
    card('',ready.length?h('div.list',null,ready.map(t=>h('div.row',null,tick(false,'',v=>{v?picked.add(t.id):picked.delete(t.id);open.disabled=!picked.size},{'aria-label':t.id,'data-pick':t.id}),h('div',{style:'flex:1;min-width:0'},trialItem(t))))):empty(L('אין ניסויים לניתוח.','No trials to analyse.'))));
}
function single(page,{t,x}){
  const a=x.a,pick=h('div'),charts=[specs.overlay(t,a),...(a.sync?.ok?[specs.overlay(t,a,false)]:[]),specs.imu(t,a),...(a.video?[specs.video(t,a)]:[]),specs.velocity(t,a)];
  const live=[];const seek=ms=>live.forEach(c=>c.cursor(ms)),make=(s,hgt=230)=>{const c=chart(s,{height:hgt,onSeek:s.kind==='line'?seek:undefined,name:t.id+'_'+s.title});if(s.kind==='line') live.push(c);return c};
  const sim=simulation(x);
  page.append(h('div.title',null,h('h1',null,shortName(t)),t.meta.synthetic&&badge('warn',L('נתונים סינתטיים','Synthetic data')),badge(a.quality.level,levelName(a.quality.level)),badge(t.derived.review?.status==='approved'?'pass':'na',reviewName(t)),h('span.push'),button(L('חזרה לבדיקה','Back to review'),()=>go('review/'+encodeURIComponent(t.id)),{icon:'review'}),exporter([t]),
      h('p',null,L('ניתוח של ניסוי בודד. התוצאות מתארות את הניסוי הזה בלבד.','Analysis of a single trial. The results describe this trial only.'))),
    a.pairs.length>2?h('div.stats',null,...[['Bias',a.stats.bias,'°'],['RMSE',a.stats.rmse,'°'],['MAE',a.stats.mae,'°'],[L('גבולות הסכמה 95%','95% limits of agreement'),null],[L('זוגות','Pairs'),a.stats.n]].map(([n,v,u])=>h('div.stat',null,h('b.num',{style:v===null?'font-size:19px;padding:4px 0':''},v===null?`\u2066${num(a.stats.loa_low)}° … ${num(a.stats.loa_high)}°\u2069`:u?qty(v,u,2):v),h('span',null,n)))):h('p.notice.warn',null,!t.derived.pose?L('הווידאו לא נותח, ולכן אין השוואה. פתח את מסך הבדיקה ונתח.','The video is not analysed, so there is no comparison. Open the review screen and analyse it.'):L('אין סנכרון מאומת, ולכן לא מוצגים מדדי שגיאה.','No verified sync, so no error values are shown.')),
    card(L('אותות','Signals'),h('div.stack',null,charts.map(s=>make(s)))),
    a.pairs.length>2?card(L('הסכמה: שגיאה = IMU − וידאו','Agreement: error = IMU − video'),h('div.stack',null,make(specs.error(t,a),200),h('div.cols',null,make(specs.bland(a.pairs,a.stats),330),make(specs.scatter(a.pairs),330)),h('div.cols',null,make(specs.histogram(a.pairs),230),
      h('div',null,table([L('מדד','Measure'),L('אחרי סנכרון','After sync'),L('לפני','Before')],STAT_ROWS().map(([k,n,u])=>[n,statText(a.stats,k,u),statText(a.before,k,u)])),h('small',null,`${qty(a.excluded,'%')} ${L('מהפריימים לא נכללו.','of the frames were excluded.')} ${R_NOTE()}`))))):'',
    card(L('מדדי הליכה מה־IMU','Gait measures from the IMU'),a.gait.strides<3?h('p.notice.warn',null,L(`זוהו רק ${a.gait.strides} מחזורים. מדדי הזמן והשונות אינם יציבים.`,`Only ${a.gait.strides} strides were found. Time and variability values are unstable.`)):'',table([L('מדד','Measure'),L('ערך','Value'),L('מקור','Source')],a.gait.items.map(i=>[GAIT_NAMES[i.key](),qty(i.value,i.unit,i.unit==='s'?3:1),badge(i.kind==='inferred'?'warn':'na',kindName(i.kind))])),
      h('small',null,L('אורך צעד, כוחות קרקע ועומסים במפרק אינם מחושבים: אי אפשר למדוד אותם מחיישן אחד.','Step length, ground forces and joint loads are not calculated: a single sensor cannot measure them.'))),
    a.video?card(L('זוויות נוספות מהווידאו','Other angles from the video'),make(specs.knee(t,a),210),h('small',null,L('זווית הברך מחושבת מהירך, הברך והקרסול בתמונה. היא נפרדת מזווית השוק ואין לה מדידת ייחוס מה־IMU.','The knee angle comes from the hip, knee and ankle in the picture. It is separate from the shank angle and has no IMU reference.'))):'',
    h('details',{class:'card'},h('summary',null,L('סימולציה של בקר משוב (ללא פלט למכשיר)','Feedback controller simulation (no output to any device)')),h('p.notice',null,L('חישוב תאורטי מתוך הנתונים שהוקלטו. המערכת לא שולחת פקודות ל־TENS, ואין בה פעולה שמאפשרת זאת.','A theoretical calculation from the recorded data. The system sends no commands to the TENS, and has no function that could.')),
      h('p',null,L(`${sim.log.length} שינויי תדר מדומים, ${sim.blocked.length} נחסמו על ידי בדיקות הבטיחות.`,`${sim.log.length} simulated frequency changes, ${sim.blocked.length} blocked by the safety checks.`)),
      chart({kind:'line',title:L('תדר מדומה לפי זווית השוק','Simulated frequency from the shank angle'),seconds:true,unit:' Hz',xName:L('זמן (שניות)','Time (s)'),yName:'Hz',series:[{name:'Hz',color:'mark',t:sim.log.map(l=>l.t_ms),v:sim.log.map(l=>l.frequency_hz),gap:1e9}]},{height:180})));
}
function several(page,all){
  const state={approved:false,by:'trial',metric:'rmse'},body=h('div.stack'),conditions=()=>[...new Set(all.map(({t})=>t.meta.condition||L('ללא תנאי','No condition')))];
  const fake=all.some(({t})=>t.meta.synthetic),mixed=fake && all.some(({t})=>!t.meta.synthetic),items=all[0].x.a.gait.items;
  page.append(h('div.title',null,h('h1',null,L('ניתוח משותף','Combined analysis')),fake&&badge('warn',L('נתונים סינתטיים','Synthetic data')),h('span.push'),!fake&&button(L('שמירת הסיכום בדרייב','Save summary to Drive'),busy(async()=>{
      if(!driveLink()) throw Error(L('קודם חבר את הדרייב.','Connect Drive first.'));
      const name='Summary_'+localIso().slice(0,16).replace(/[-:]/g,'').replace('T','_');
      await uploadSummary(name+'.pdf',await summaryReport(all));await uploadSummary(name+'.xlsx',await xlsx(summarySheets(all)));
      toast(L('הסיכום נשמר בתיקיית Research_Summary.','The summary was saved in Research_Summary.'));
    }),{icon:'cloud',name:'save-summary'}),exporter(all.map(e=>e.t)),h('p',null,`${all.length} ${L('ניסויים','trials')}, ${new Set(all.map(({t})=>t.meta.person)).size} ${L('נבדקים','subjects')}`)),
    mixed?h('p.notice.bad',null,L('נבחרו יחד נתונים אמיתיים וסינתטיים. אין להסיק מהתוצאה המשולבת.','Real and synthetic data are mixed. Do not draw conclusions from the combined result.')):'',
    h('section.card',null,h('div.row',null,tick(false,L('רק ניסויים שאושרו','Approved trials only'),v=>{state.approved=v;paint()}),choose('trial',[['trial',L('קיבוץ לפי ניסוי','Group by trial')],['subject',L('לפי נבדק','By subject')],['condition',L('לפי תנאי','By condition')]],v=>{state.by=v;paint()},{style:'width:auto','aria-label':L('קיבוץ','Grouping'),'data-name':'group'}),
      choose('rmse',[['rmse','RMSE'],['bias','Bias'],['mae','MAE'],...items.map(i=>[i.key,GAIT_NAMES[i.key]()])],v=>{state.metric=v;paint()},{style:'width:auto','aria-label':L('מדד','Measure')}))),body);
  function paint(){
    const xs=state.approved?all.filter(({t})=>t.derived.review?.status==='approved'):all;
    if(!xs.length) return body.replaceChildren(empty(L('אף ניסוי בבחירה לא אושר.','None of the selected trials is approved.')));
    const g=aggregate(xs),key=t=>state.by==='trial'?shortName(t):state.by==='subject'?t.meta.person:t.meta.condition||L('ללא תנאי','No condition'),groups=new Map();
    for(const e of g.used) groups.set(key(e.t),(groups.get(key(e.t))||[]).concat(e.x.a.pairs));
    const value=({x})=>x.a.stats[state.metric]??(state.metric in x.a.stats?NaN:x.a.gait.items.find(i=>i.key===state.metric)?.value),name=['rmse','bias','mae'].includes(state.metric)?state.metric.toUpperCase():GAIT_NAMES[state.metric](),unit=items.find(i=>i.key===state.metric)?.unit||'°';
    const legs=new Map();
    for(const e of xs){const k=e.t.meta.person;const l=legs.get(k)||{};(l[e.x.a.side]??=[]).push(e);legs.set(k,l)}
    const both=[...legs].filter(([,l])=>l.R&&l.L),avg=(list,k)=>list.reduce((s,e)=>s+e.x.a.gait.items.find(i=>i.key===k).value,0)/list.length;
    body.replaceChildren(...[
      g.left.length?h('p.notice.warn',null,L(`${g.left.length} ניסויים ללא השוואה לווידאו לא נכללו בהסכמה: `,`${g.left.length} trials without a video comparison are not in the agreement: `)+g.left.map(({t})=>shortName(t)).join(', ')):'',
      g.pairs.length?h('div.stats',null,...[['Bias',qty(g.repeated.bias??g.pooled.bias,'°',2)],[L('גבולות הסכמה 95%','95% limits of agreement'),`\u2066${num(g.repeated.loa_low??g.pooled.loa_low)}° … ${num(g.repeated.loa_high??g.pooled.loa_high)}°\u2069`],['RMSE',qty(g.pooled.rmse,'°',2)],[L('SD בתוך נבדק','SD within subject'),qty(g.repeated.sd_within,'°',2)],[L('SD בין נבדקים','SD between subjects'),qty(g.repeated.sd_between,'°',2)],[L('פריימים שלא נכללו','Frames excluded'),qty((1-g.pairs.length/g.considered)*100,'%')]].map(([n,v])=>h('div.stat',null,h('b.num',{style:'font-size:20px;padding:3px 0'},v),h('span',null,n)))):'',
      g.pairs.length?card('',h('div.cols',null,chart(blandAll(g),{height:360}),chart(specs.scatter(g.pairs),{height:360})),h('p.soft',null,METHOD_NOTE(g)+' '+R_NOTE())):'',
      h('div.cols',null,g.pairs.length?card('',chart(specs.box([...groups].map(([name,p])=>({name,errors:p.map(q=>q.e)}))),{height:270})):'',card('',chart(specs.columns(name,unit,xs.map(e=>({name:shortName(e.t),value:value(e)})).filter(v=>Number.isFinite(v.value)),unit==='s'?2:1),{height:270}))),
      groups.size>1&&state.by!=='trial'?card(L('לפי קבוצה','By group'),table([L('קבוצה','Group'),'n','Bias (°)','SD (°)','RMSE (°)','LoA (°)'],[...groups].map(([n,p])=>{const s=agreement(p);return [n,s.n,qty(s.bias,'',2),qty(s.sd,'',2),qty(s.rmse,'',2),`\u2066${num(s.loa_low)} … ${num(s.loa_high)}\u2069`]}))):'',
      card(L('ניסויים','Trials'),table(TRIAL_HEAD(),xs.map(trialRow))),
      card(L('סימטריה בין הרגליים','Symmetry between the legs'),both.length?table([L('נבדק','Subject'),L('מדד','Measure'),L('ימין','Right'),L('שמאל','Left'),L('אי־סימטריה','Asymmetry')],both.flatMap(([p,l])=>['stride_range','stride_time'].map(k=>{const r=avg(l.R,k),q=avg(l.L,k),i=items.find(z=>z.key===k);return [p,GAIT_NAMES[k](),qty(r,i.unit,2),qty(q,i.unit,2),qty(symmetry(r,q),'%')]}))):h('p.soft',null,L('נדרשים ניסויים של שתי הרגליים אצל אותו נבדק. הרגליים נמדדות בניסויים נפרדים, ולכן ההשוואה היא בין הליכות ולא באותו רגע.','Needs trials of both legs of the same subject. The legs are measured in separate trials, so this compares walks, not the same moment.')))
    ].filter(Boolean));
  }
  paint();
}
