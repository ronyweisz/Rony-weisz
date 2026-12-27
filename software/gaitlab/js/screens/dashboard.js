// The experiment centre. Its cards are linked: a day, a stage or a subject narrows the list of trials.
import {h,icon,badge,button,empty,busy,toast,dialog,field,choose,tick,input} from '../ui.js';
import {L,day,bytes,num,qty,language} from '../i18n.js';
import {data,trial,cloudState,cloudName,cloudLevel,levelName,reviewName,reviewLevel,sessionOf,analysis,video} from '../data.js';
import {words} from '../protocol.js';
import {cloud} from '../cloud.js';
import {driveLink} from '../drive.js';
import {hasDraft,newDraft,setDraft,draft,measureSpace,demoDevices,checks} from '../experiment.js';
import {planner,keep,LIST,today,dayOf,status,active,stages,STAGES,month,planned,progress} from '../center.js';
import {shortName} from '../report.js';
import {reel} from '../reel.js';
import {on} from '../bus.js';
import {go,render} from '../app.js';

export const trialItem=t=>h('a.item',{href:'#/review/'+encodeURIComponent(t.id)},h('div.grow',null,h('b',null,`${t.meta.person} · ${L('ניסוי','Trial')} ${t.meta.trial}`),h('small',null,`${day(t.meta.started_at)} · ${L('מפגש','Session')} ${sessionOf(t)}`)),
  t.meta.synthetic&&badge('warn',L('סינתטי','Synthetic')),badge(t.derived.summary?.level||'na',levelName(t.derived.summary?.level)),badge(reviewLevel(t),reviewName(t)),badge(cloudLevel(cloudState(t)),cloudName(cloudState(t))));
const uploaded=t=>['done','changed','removed'].includes(cloudState(t));
const count=(n,one,many)=>n===1?one:`${n} ${many}`;
const CARDS={ready:()=>L('מוכנות להקלטה','Ready to record'),stages:()=>L('איפה הניסויים עומדים','Where the trials stand'),goal:()=>L('יעד המחקר','Study goal'),calendar:()=>L('לוח הניסויים','Experiment calendar'),
  subjects:()=>L('נבדקים','Subjects'),today:()=>L('רשימת היום','Today\'s list'),trials:()=>L('ניסויים','Trials'),agreement:()=>L('חיישן מול וידאו','Sensor against video')};
let demo=null,shown=null; // kept while the app is open
const ring=(share,text,under)=>{const d=h('div.ring');d.innerHTML=`<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43"/><circle class="v" cx="50" cy="50" r="43" pathLength="100" stroke-dasharray="${Math.max(0,Math.min(1,share))*100} 200"${share>0?'':' opacity="0"'}/></svg>`;d.append(h('div',null,h('b.num',null,text),h('small',null,under)));return d};

export default async function(page){
  let alive=true,playing=null,running=0;
  const synthetic=data.trials.some(t=>t.meta.synthetic),real=data.trials.some(t=>!t.meta.synthetic);
  if(demo===null || demo && !synthetic) demo=synthetic && !real;
  if(!demo && !real && synthetic) demo=true;
  const all=()=>data.trials.filter(t=>!!t.meta.synthetic===demo),filter={day:'',stage:'',subject:''};
  const subjects=()=>data.subjects.filter(s=>!!s.synthetic===demo && (!demo || all().some(t=>t.meta.person===s.id)));
  const last=all()[0]?new Date(dayOf(all()[0])+'T12:00'):new Date();
  let year=last.getFullYear(),index=last.getMonth(),measure='bias',space=await measureSpace();
  if(!alive) return;

  // ---------- frame ----------
  const box=Object.fromEntries(Object.keys(CARDS).map(id=>[id,h('div.c-body')])),tools=Object.fromEntries(Object.keys(CARDS).map(id=>[id,h('div.row')]));
  const headline=h('h1'),facts=h('p.hero-facts'),acts=h('div.row'),stage=h('div.reel'),tag=h('div.row.reel-title');
  const hidden=()=>planner().hidden;
  const grid=h('div.center-grid',null,...Object.entries(CARDS).filter(([id])=>!hidden().includes(id)).map(([id,name],i)=>h('section.card.c-'+id,{style:'--i:'+i,'data-card':id},h('header',null,h('h2',null,name()),tools[id]),box[id])));
  page.append(h('section.hero',null,h('div.hero-text',null,h('div.row',null,h('small',null,new Date().toLocaleDateString(language()==='he'?'he-IL':'en-GB',{weekday:'long',day:'numeric',month:'long'})),
      real&&synthetic?h('div.switch',{role:'group','aria-label':L('אילו נתונים להציג','Which data to show')},[[false,L('ניסויים אמיתיים','Real trials')],[true,L('הדגמה','Demo')]].map(([k,n])=>h('button',{type:'button','aria-pressed':String(demo===k),onclick:()=>{demo=k;shown=null;render()}},n))):demo?badge('warn',L('נתונים סינתטיים','Synthetic data')):''),headline,facts,acts),stage),
    ...data.recovered.map(id=>{const t=data.trials.find(x=>x.id===id),r=t?.meta.recovery;return t&&h('div.notice.warn',null,h('b',null,L('שוחזרה הקלטה שנקטעה: ','Recovered an interrupted recording: ')+id),
      h('p',null,L(`נשמרו ${(r.video_ms/1000).toFixed(1)} שניות וידאו ו־${(r.sensor_ms/1000).toFixed(1)} שניות חיישן. מה שהוקלט אחרי השנייה האחרונה שנשמרה חסר.`,`${(r.video_ms/1000).toFixed(1)} s of video and ${(r.sensor_ms/1000).toFixed(1)} s of sensor data were kept. Anything after the last saved second is missing.`),' ',
        t.meta.phases?.some(p=>p.type==='sync'&&p!==t.meta.phases.find(q=>q.type==='sync'))?'':L('בעיטות הסיום לא הוקלטו, ולכן לא ניתן למדוד סחיפת שעון. מומלץ לחזור על הניסוי.','The final kicks were not recorded, so clock drift cannot be measured. Repeating the trial is recommended.')),
      h('a',{href:'#/review/'+encodeURIComponent(id)},L('בדיקה והחלטה','Review and decide')))}).filter(Boolean),
    grid,h('div.row',null,button(L('התאמת המרכז','Customise'),customise,{icon:'gear',kind:'text',name:'customise'})));

  // ---------- top ----------
  function top(){
    const list=all(),wait=list.filter(t=>status(t)==='pending'),due=planned(planner().plan,data.trials).filter(p=>p.date===today()&&!p.done),away=active(list).filter(t=>!uploaded(t)&&!t.meta.synthetic);
    headline.textContent=due.length?L(count(due.length,'ניסוי אחד מתוכנן להיום','ניסויים מתוכננים להיום'),count(due.length,'One trial is planned for today','trials are planned for today')):
      wait.length?L(count(wait.length,'ניסוי אחד מחכה לבדיקה שלך','ניסויים מחכים לבדיקה שלך'),count(wait.length,'One trial is waiting for your review','trials are waiting for your review')):
      away.length?L(count(away.length,'ניסוי אחד עוד לא בדרייב','ניסויים עוד לא בדרייב'),count(away.length,'One trial is not in Drive yet','trials are not in Drive yet')):
      list.length?L('כל הניסויים נבדקו','Every trial is reviewed'):L('אפשר להתחיל בניסוי הראשון','Ready for the first trial');
    const word=(n,one,many)=>[n,n===1?one:many],of=s=>list.filter(t=>status(t)===s).length,pairs=[word(subjects().length,L('נבדק','subject'),L('נבדקים','subjects')),word(list.length,L('ניסוי','trial'),L('ניסויים','trials')),word(of('approved'),L('אושר','approved'),L('אושרו','approved')),word(of('rejected'),L('נפסל','rejected'),L('נפסלו','rejected')),[space?bytes(space.free):'–',L('פנויים במכשיר','free on this device')]];
    facts.replaceChildren(...pairs.map(([n,name])=>h('span',null,h('b.num',null,n),' '+name)));
    acts.replaceChildren(...[button(L('ניסוי חדש','New experiment'),()=>{newDraft();go('setup')},{icon:'plus',kind:'primary',name:'new'}),
      hasDraft()&&button(L('המשך ניסוי שמור','Continue saved experiment')+`: ${draft.subject}`,()=>go('setup'),{icon:'play',name:'continue'}),
      wait.length&&button(L('לבדיקת הניסויים','Review them'),()=>go('review/'+encodeURIComponent(wait.at(-1).id)),{icon:'review',name:'next-review'})].filter(Boolean));
  }
  // ---------- the walk ----------
  const films=()=>all().filter(t=>t.take && video(t));
  async function film(t){
    const mine=++running;
    playing?.stop();playing=null;
    if(!t){stage.replaceChildren(h('div.reel-none',null,h('img',{src:'assets/shank.webp',alt:''}),h('p',null,L('כאן תופיע ההליכה האחרונה שהוקלטה.','The latest recorded walk will appear here.'))));return}
    shown=t.id;
    const list=films(),k=list.indexOf(t),step=(to,name,i)=>button('',()=>film(list[to]),{icon:i,title:name,disabled:!list[to],name:'film-'+i}),he=language()==='he';
    tag.replaceChildren(h('a',{href:'#/review/'+encodeURIComponent(t.id)},h('b',null,`${t.meta.person} · ${L('ניסוי','Trial')} ${t.meta.trial}`)),badge(reviewLevel(t),reviewName(t)),h('span.push'),step(k+1,L('הניסוי הקודם','Earlier trial'),he?'right':'left'),step(k-1,L('הניסוי הבא','Later trial'),he?'left':'right'));
    const old=stage.querySelector('.reel-body');
    old?stage.replaceChildren(tag,old):stage.replaceChildren(tag,h('div.reel-body.wait'));
    try{
      const r=await reel(t,()=>alive&&mine===running);
      if(!r) return;
      if(!alive||mine!==running) return r.stop();
      playing=r;stage.replaceChildren(tag,r.node);
    }catch(e){console.warn(e);if(alive&&mine===running) stage.replaceChildren(tag,h('p.reel-none',null,L('אי אפשר להציג את הניסוי הזה: ','This trial cannot be shown: ')+e.message))}
  }
  // ---------- cards ----------
  const paint={
    ready(){
      const list=checks(),good=list.filter(c=>c.level==='pass').length,left=list.filter(c=>c.level!=='pass').sort((a,b)=>(a.level==='bad'?0:1)-(b.level==='bad'?0:1));
      const drive=!driveLink()?['na',L('לא הוגדר','Not set up')]:cloud.info?['pass',cloud.info.folder]:['warn',navigator.onLine?cloud.problem||L('בודק','Checking'):L('אין רשת','Offline')];
      return [h('div.split',null,ring(good/list.length,`${good}/${list.length}`,L('בדיקות','checks')),h('div.list',null,left.length?left.slice(0,4).map(c=>h('a.item.line',{href:'#/'+c.go},icon(c.level==='bad'?'x':'warn'),h('div.grow',null,h('b',null,c.name),h('small',null,c.note)))):h('p',null,L('הכול מוכן. אפשר להקליט.','Everything is ready. You can record.')),left.length>4&&h('small',null,L(`ועוד ${left.length-4}`,`and ${left.length-4} more`)))),
        h('div.row.foot',null,h('a',{href:'#/cloud',style:'text-decoration:none'},badge(drive[0],'Google Drive: '+drive[1])),button(L('מצב הדגמה','Demo mode'),busy(async()=>{await demoDevices();toast(L('חיישן ומצלמה סינתטיים פעילים.','Synthetic sensor and camera are on.'));go('calibrate')}),{icon:'play',kind:'text',name:'demo',title:L('חזרה על כל התהליך בלי חומרה, עם נתונים מסומנים.','Practise the whole flow without hardware, with marked data.')}))];
    },
    stages(){
      const list=stages(all(),uploaded).filter(s=>!demo||s.id!=='saved'),off=all().length-active(all()).length;
      if(!list[0].total) return h('p.soft',null,L('כאן תראו כמה ניסויים עברו כל שלב, מהניתוח ועד הדרייב.','Shows how many trials passed each stage, from analysis to Drive.'));
      return [h('div.stages',null,list.map((s,i)=>h('button',{type:'button','data-key':'stage-'+s.id,'aria-pressed':String(filter.stage===s.id),disabled:!s.rest.length,title:s.rest.length?s.left():'',onclick:()=>pick('stage',s.id)},h('span',null,s.name()),h('b.num',null,`${s.count}/${s.total}`),h('span.track',null,h('i',{style:`width:${s.count/s.total*100}%;--i:${i}`})),h('small',null,s.rest.length?`${s.left()}: ${s.rest.length}`:L('הושלם','Complete'))))),
        off?h('small',null,L(`ניסויים שנפסלו אינם נספרים כאן: ${off}`,`Rejected trials, not counted here: ${off}`)):''];
    },
    goal(){
      const g=planner().goal,p=progress(g,all());
      tools.goal.replaceChildren(g?button('',editGoal,{icon:'edit',kind:'text',title:L('עריכת היעד','Edit goal'),name:'goal'}):'');
      if(!g) return h('div.empty',null,h('p',null,L('כמה נבדקים וכמה ניסויים מאושרים צריך, ועד מתי? המרכז יעקוב אחרי ההתקדמות.','How many subjects and approved trials do you need, and by when? The centre will follow the progress.')),button(L('הגדרת יעד','Set a goal'),editGoal,{icon:'flag',name:'goal'}));
      return h('div.split',null,ring(p.have/p.need,`${p.have}/${p.need}`,L('ניסויים מאושרים','approved trials')),h('div.facts',null,
        h('div',null,h('b.num',null,`${p.complete}/${g.subjects}`),h('small',null,L('נבדקים שהשלימו','subjects complete'))),
        p.days!==null&&h('div',null,h('b.num',null,Math.abs(p.days)),h('small',null,p.days<0?L('ימים אחרי היעד','days past the date'):L('ימים נשארו','days left'),` · ${day(g.date+'T12:00',false)}`)),
        h('small',null,L(`${g.trials} ניסויים מאושרים לכל נבדק`,`${g.trials} approved trials for each subject`))));
    },
    calendar(){
      const he=language()==='he',plan=planned(planner().plan,data.trials),by=new Map(),now=today();
      for(const t of all()) by.set(dayOf(t),[...(by.get(dayOf(t))||[]),t]);
      const move=k=>{const d=new Date(year,index+k,1);year=d.getFullYear();index=d.getMonth();draw('calendar')};
      tools.calendar.replaceChildren(button('',()=>move(-1),{icon:he?'right':'left',kind:'text',title:L('החודש הקודם','Previous month'),name:'month-prev'}),h('b.month',null,new Date(year,index,1).toLocaleDateString(he?'he-IL':'en-GB',{month:'long',year:'numeric'})),button('',()=>move(1),{icon:he?'left':'right',kind:'text',title:L('החודש הבא','Next month'),name:'month-next'}));
      const names=[...Array(7).keys()].map(i=>new Date(2026,1,1+i).toLocaleDateString(he?'he-IL':'en-GB',{weekday:'narrow'}));
      const next=plan.filter(p=>!p.done && (filter.day?p.date===filter.day:p.date>=now)).slice(0,3);
      return [h('div.month-grid',null,names.map(n=>h('small',{'aria-hidden':'true'},n)),month(year,index).map(d=>{
          if(!d) return h('span');
          const ts=by.get(d)||[],ps=plan.filter(p=>p.date===d&&!p.done),marks=[...ts.map(t=>status(t)),...ps.map(()=>'planned')];
          return h('button',{type:'button','data-key':'day-'+d,class:d===now?'now':'','aria-pressed':String(filter.day===d),'aria-label':`${day(d+'T12:00',false)}${ts.length?`, ${ts.length} ${L('ניסויים','trials')}`:''}${ps.length?`, ${ps.length} ${L('מתוכננים','planned')}`:''}`,onclick:()=>pick('day',d)},h('span.num',null,+d.slice(8)),h('span.marks',null,marks.slice(0,4).map(m=>h('i.'+m)),marks.length>4&&h('small',null,'+')))})),
        h('div.legend',null,[['approved',L('אושר','Approved')],['pending',L('ממתין','Waiting')],['rejected',L('נפסל','Rejected')],['planned',L('מתוכנן','Planned')]].map(([k,n])=>h('span',null,h('i.'+k),n))),
        next.length?h('div.list',null,next.map(p=>h('div.item.line',null,h('div.grow',null,h('b',null,`${day(p.date+'T12:00',false)}${p.time?' '+p.time:''} · ${p.subject||L('נבדק ייבחר בהמשך','subject to be chosen')}`),p.note&&h('small',null,p.note)),
          button(L('התחלה','Start'),()=>{setDraft({subject:p.subject||'',protocol:data.protocols.some(x=>x.id===p.protocol)?p.protocol:'validation-walk',side:data.subjects.find(s=>s.id===p.subject)?.leg||'R',rep:1,tensOff:false});go('setup')},{icon:'play',kind:'text'}),button('',()=>editPlan(p),{icon:'edit',kind:'text',title:L('עריכה','Edit')})))):'',
        h('div.row.foot',null,button(filter.day?L('תכנון ניסוי ליום הזה','Plan a trial on this day'):L('תכנון ניסוי','Plan a trial'),()=>editPlan({date:filter.day||now}),{icon:'plus',name:'plan'}))];
    },
    subjects(){
      const list=subjects(),g=planner().goal;
      tools.subjects.replaceChildren(h('a',{href:'#/subjects'},L('כל הנבדקים','All subjects')));
      if(!list.length) return empty(L('עוד אין נבדקים.','No subjects yet.'),button(L('נבדק חדש','New subject'),async()=>{const {editSubject}=await import('./subjects.js');if(await editSubject()) render()},{icon:'plus'}));
      return h('div.people',null,list.map(s=>{const ts=all().filter(t=>t.meta.person===s.id).reverse(),ok=ts.filter(t=>status(t)==='approved').length;return h('div.person',null,
        h('button',{type:'button','data-key':'subject-'+s.id,'aria-pressed':String(filter.subject===s.id),onclick:()=>pick('subject',s.id)},h('b',null,s.id),h('small',null,!s.synthetic&&!s.consent?.video?L('אין הסכמה לצילום','No video consent'):s.leg==='L'?L('רגל שמאל','Left leg'):L('רגל ימין','Right leg'))),
        h('div.marks',null,ts.map(t=>h('a',{href:'#/review/'+encodeURIComponent(t.id),title:`${shortName(t)}: ${reviewName(t)}`,'aria-label':`${shortName(t)}: ${reviewName(t)}`},h('i.'+status(t)))),g?Array.from({length:Math.max(0,g.trials-ok-ts.filter(t=>status(t)==='pending').length)},()=>h('i.slot')):''),
        button('',()=>{setDraft({subject:s.id,side:s.leg||'R',rep:1,tensOff:false});go('setup')},{icon:'plus',kind:'text',title:`${L('ניסוי חדש','New trial')}, ${s.id}`}))}));
    },
    today(){
      const p=planner(),items=p.list||LIST(),done=p.ticked.day===today()?p.ticked.items:[];
      tools.today.replaceChildren(h('b.num.soft',null,`${items.filter((_,i)=>done.includes(i)).length}/${items.length}`),button('',editList,{icon:'edit',kind:'text',title:L('עריכת הרשימה','Edit the list'),name:'list'}));
      return [h('div.ticks',null,items.map((x,i)=>tick(done.includes(i),words(x),v=>{keep({ticked:{day:today(),items:v?[...done,i]:done.filter(k=>k!==i)}});draw('today')},{'data-key':'tick-'+i}))),h('small',null,L('מתאפסת בכל יום. אינה מחליפה את הבדיקות שלפני הקלטה.','Starts over every day. It does not replace the checks before recording.'))];
    },
    trials(){
      const s=STAGES.find(x=>x.id===filter.stage),list=all().filter(t=>(!filter.day||dayOf(t)===filter.day)&&(!filter.subject||t.meta.person===filter.subject)&&(!s||status(t)!=='rejected'&&!s.done(t,uploaded)));
      const chip=(k,text)=>h('button.chip',{type:'button','aria-pressed':'true','aria-label':L('הסרת הסינון: ','Remove filter: ')+text,onclick:()=>pick(k,filter[k])},text,icon('x'));
      tools.trials.replaceChildren(...[filter.day&&chip('day',day(filter.day+'T12:00',false)),filter.subject&&chip('subject',filter.subject),s&&chip('stage',s.left()),h('a',{href:'#/history'},L('כל ההיסטוריה','Full history'))].filter(Boolean));
      if(!all().length) return empty(L('עוד אין ניסויים. אפשר להתחיל ניסוי, לייבא קבצים קיימים, או לטעון נתוני הדגמה.','No trials yet. Start one, import existing files, or load demo data.'),
        button(L('טעינת נתוני הדגמה','Load demo data'),busy(async()=>{await (await import('../demo.js')).addDemoTrials();demo=null;render()}),{name:'demo-data'}),button(L('ייבוא קבצים','Import files'),()=>go('history')));
      return list.length?h('div.list',null,list.slice(0,8).map(t=>h('div.film-row',null,button('',()=>{film(t);stage.scrollIntoView({block:'nearest',behavior:'smooth'})},{icon:'play',kind:'text',disabled:!t.take,title:`${L('הצגת ההליכה למעלה','Show the walk above')}, ${shortName(t)}`}),trialItem(t))),list.length>8&&h('small',null,L(`מוצגים 8 מתוך ${list.length}`,`Showing 8 of ${list.length}`))):empty(L('אין ניסויים שמתאימים לסינון.','No trial matches the filter.'));
    },
    agreement(){
      const list=active(all()).filter(t=>t.derived.summary?.sync&&t.derived.summary.n>2&&Number.isFinite(t.derived.summary[measure])&&(!filter.subject||t.meta.person===filter.subject)).slice(0,14).reverse();
      tools.agreement.replaceChildren(h('div.switch',{role:'group','aria-label':L('מדד','Measure')},[['bias','Bias'],['rmse','RMSE']].map(([k,n])=>h('button',{type:'button','aria-pressed':String(measure===k),onclick:()=>{measure=k;draw('agreement')}},n))));
      if(!list.length) return h('p.soft',null,L('כאן יופיע ההפרש בין החיישן לווידאו בכל ניסוי, אחרי ניתוח וידאו וסנכרון מאומת.','The difference between sensor and video appears here for every trial with a video analysis and a verified sync.'));
      const vs=list.map(t=>t.derived.summary[measure]),top=Math.max(0,...vs),low=Math.min(0,...vs),span=top-low||1,y=v=>(top-v)/span*100;
      return [h('div.sticks',{dir:'ltr'},h('span.zero',{style:`top:${y(0)}%`}),list.map((t,i)=>h('a',{href:'#/analysis/'+encodeURIComponent(t.id),'aria-label':`${shortName(t)}: ${measure} ${qty(vs[i],'°',2)}`},h('i',{style:`top:${Math.min(y(vs[i]),y(0))}%;height:${Math.abs(vs[i])/span*100}%`}),h('u',{style:`top:${y(vs[i])}%`}),h('span.num',{style:`top:${y(vs[i])}%`,class:vs[i]<0?'under':''},num(vs[i],1)+'°')))),
        h('div.stick-names',{dir:'ltr','aria-hidden':'true'},list.map(t=>h('small',null,shortName(t)))),
        h('small',null,measure==='bias'?L('הפרש ממוצע, חיישן פחות וידאו. קרוב לאפס פירושו שאין הטיה קבועה.','Mean difference, sensor minus video. Near zero means no constant bias.'):L('גודל השגיאה הטיפוסי מול הווידאו, במעלות.','Typical size of the error against the video, in degrees.')),
        h('div.row.foot',null,button(L('ניתוח משותף','Combined analysis'),()=>go('analysis/'+list.filter(t=>t.take).map(t=>encodeURIComponent(t.id)).join(',')),{icon:'chart',disabled:list.filter(t=>t.take).length<2,name:'combine'}))];
    }
  };
  function draw(...ids){
    const key=document.activeElement?.dataset?.key;
    for(const id of ids) if(!hidden().includes(id)) box[id].replaceChildren(...[paint[id]()].flat().filter(Boolean));
    if(key && document.activeElement===document.body) grid.querySelector(`[data-key="${key}"]`)?.focus({preventScroll:true});
  }
  function pick(k,value){filter[k]=filter[k]===value?'':value;draw('stages','calendar','subjects','trials','agreement')}
  const everything=()=>{top();draw(...Object.keys(CARDS))};

  // ---------- dialogs ----------
  async function editGoal(){
    const g={subjects:10,trials:3,date:'',...planner().goal},n=k=>input(g[k],v=>g[k]=Math.round(Number(v)),{type:'number',min:1,max:500,'data-name':'goal-'+k}),had=!!planner().goal;let clear=false;
    if(await dialog({title:CARDS.goal(),yes:L('שמירה','Save'),body:h('div.stack',null,h('div.grid',null,field(L('מספר נבדקים','Subjects'),n('subjects')),field(L('ניסויים מאושרים לכל נבדק','Approved trials for each'),n('trials')),field(L('תאריך יעד (רשות)','Target date (optional)'),input(g.date,v=>g.date=v,{type:'date'}))),had?tick(false,L('הסרת היעד','Remove the goal'),v=>clear=v):''),
      ok:()=>clear||g.subjects>=1&&g.trials>=1&&g.subjects<=500&&g.trials<=500||'!'+L('כתוב מספרים בין 1 ל־500.','Enter numbers from 1 to 500.')})){keep({goal:clear?null:g});draw('goal','subjects')}
  }
  async function editPlan(old){
    const p={id:'',date:today(),time:'',subject:filter.subject,protocol:'validation-walk',note:'',...old};delete p.done;let drop=false;
    const people=data.subjects.filter(s=>!s.synthetic);
    if(!await dialog({title:p.id?L('עריכת ניסוי מתוכנן','Edit planned trial'):L('תכנון ניסוי','Plan a trial'),yes:L('שמירה','Save'),body:h('div.stack',null,h('div.grid',null,field(L('תאריך','Date'),input(p.date,v=>p.date=v,{type:'date','data-name':'plan-date'})),field(L('שעה','Time'),input(p.time,v=>p.time=v,{type:'time'})),
        field(L('נבדק','Subject'),choose(people.some(s=>s.id===p.subject)?p.subject:(p.subject=''),[['',L('ייבחר בהמשך','To be chosen')],...people.map(s=>[s.id,s.id])],v=>p.subject=v,{'data-name':'plan-subject'})),field(L('פרוטוקול','Protocol'),choose(p.protocol,data.protocols.map(x=>[x.id,words(x.name)]),v=>p.protocol=v))),
      field(L('הערה','Note'),input(p.note,v=>p.note=v,{maxLength:120}),L('בלי פרטים מזהים','No identifying details')),p.id?tick(false,L('מחיקה מהלוח','Remove from the calendar'),v=>drop=v):''),ok:()=>!!p.date||'!'+L('בחר תאריך.','Choose a date.')})) return;
    keep({plan:[...planner().plan.filter(x=>x.id!==p.id),...(drop?[]:[{...p,id:p.id||crypto.randomUUID()}])]});
    if(!drop) [year,index]=[+p.date.slice(0,4),+p.date.slice(5,7)-1];
    top();draw('calendar');
  }
  async function editList(){
    let text=(planner().list||LIST()).map(words).join('\n');
    if(await dialog({title:CARDS.today(),yes:L('שמירה','Save'),body:field(L('שורה לכל פריט, עד 10','One item per line, up to 10'),h('textarea',{value:text,style:'min-height:190px',oninput:e=>text=e.target.value}))})){const list=text.split('\n').map(s=>s.trim()).filter(Boolean).slice(0,10);keep({list:list.length?list:null,ticked:{day:'',items:[]}});draw('today')}
  }
  async function customise(){
    const off=new Set(hidden());
    if(await dialog({title:L('אילו כרטיסים להציג','Which cards to show'),yes:L('שמירה','Save'),body:h('div',null,Object.entries(CARDS).map(([id,name])=>tick(!off.has(id),name(),v=>{v?off.delete(id):off.add(id)},{'data-show':id})))})){keep({hidden:[...off]});render()}
  }

  everything();
  film(films().find(t=>t.id===shown)||(demo?films().reverse():films()).find(t=>t.derived.pose)||films()[0]);
  const live=()=>{if(alive) draw('ready')},off=[on('state',live),on('cloud',live),on('trial',()=>{if(alive){top();draw('stages','goal','calendar','subjects','trials','agreement')}})];
  // Trials that were analysed but never opened have no summary yet. One at a time, so the screen stays quick.
  (async()=>{
    for(const t of all().filter(t=>t.take&&t.derived.pose&&!t.derived.summary).slice(0,20)){
      await new Promise(r=>setTimeout(r,60));
      if(!alive) return;
      try{await analysis(t)}catch(e){console.warn(e);continue}
      if(alive) draw('stages','trials','agreement');
    }
  })();
  return ()=>{alive=false;playing?.stop();off.forEach(f=>f())};
}
