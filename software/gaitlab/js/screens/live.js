import {h,icon,button,busy,dialog,ask,toast,field,badge} from '../ui.js';
import {L,num,language} from '../i18n.js';
import {sensor,rate,fresh,demoPose} from '../sensor.js';
import {camera,video,openCamera,closeCamera,previewFps} from '../camera.js';
import {session,stop,nextStep,addEvent,addNote,elapsed,stepElapsed} from '../recorder.js';
import {draft,setDraft,begin,ready,checks,protocol} from '../experiment.js';
import {settings} from '../settings.js';
import {update,data} from '../data.js';
import {words,phaseName} from '../protocol.js';
import {legFigure} from '../leg.js';
import {stepsBar,checklist} from './setup.js';
import {on} from '../bus.js';
import {go,render} from '../app.js';
const mmss=ms=>{const s=Math.max(0,ms)/1000;return `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}.${Math.floor(s*10%10)}`};
export default async function(page){
  const dir=language()==='he'?'rtl':'ltr',fig=h('div.leg'),leg=legFigure(fig),big=h('div.big-angle'),clock=h('div.clock'),now=h('div.now',{dir}),under=h('div',{dir}),facts=h('div.facts'),trace=h('canvas.trace'),holder=h('div',{style:'display:contents'}),acts=h('div.acts',{dir}),box=h('div.live',null,holder);
  page.classList.add('live-page');
  leg.direction(draft.heading==='left');
  const issues=h('div'),rest=h('div'),live=h('div.hud',null,h('div.topline',null,h('div.glass.see',null,clock,under),h('div.glass.see',{style:'text-align:center'},now),h('div.glass.see',null,facts)),
    h('div.mid.see',null,h('div.glass',null,fig,big),h('span')),h('div.foot',null,trace,acts));
  box.append(live);
  page.append(h('div.title',null,h('h1',null,L('הקלטה','Live recording')),h('span.push'),
      h('span.row',null,button(L('מסך מלא','Full screen'),()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen().then(()=>screen.orientation?.lock?.('landscape').catch(()=>{})).catch(()=>{})),
      button('',busy(async()=>{if(camera.stream) closeCamera();else await openCamera({demo:sensor.demo})}),{icon:'camera',name:'camera'}))),stepsBar('live'),rest,box,
    h('section.card.hide-live',null,h('h2',null,L('מה חסר לפני ההתחלה','What is missing before the start')),issues));
  const camButton=page.querySelector('[data-name=camera]');
  const paintVideo=()=>{
    camButton.replaceChildren(icon('camera'),camera.opening?L('פותח','Opening'):camera.stream?L('כיבוי מצלמה','Stop camera'):L('הפעלת מצלמה','Start camera'));
    if(camera.stream){if(video.parentNode!==holder) holder.replaceChildren(video);video.play().catch(()=>{})}
    else holder.replaceChildren(h('div.placeholder',{dir},icon('camera'),h('p',null,L('טלפון על חצובה, לרוחב, כ־3 מ׳ מהמסלול ובניצב אליו.','Phone on a tripod, landscape, about 3 m from the path and square to it.'))));
  };
  const finish=(reason,invalid)=>stop(reason||'',invalid);
  const why=async title=>{ // the recording goes on while the reason is chosen
    let r='';const list=[L('תנועה לא תקינה','Wrong movement'),L('הנבדק יצא מהתמונה','Subject left the picture'),L('החיישן זז','The sensor moved'),L('תקלה טכנית','Technical fault')];
    const i=h('input',{placeholder:L('סיבה אחרת','Another reason'),oninput:e=>r=e.target.value});
    return dialog({title,yes:L('עצירה וסימון','Stop and mark'),danger:true,body:h('div.stack',null,h('div.row',null,list.map(t=>button(t,()=>{r=t;i.value=t}))),i),ok:()=>r.trim()||'!'+L('בחר או כתוב סיבה.','Choose or write a reason.')});
  };
  function paintActs(){
    const running=session?.phase==='running',p=protocol();
    live.hidden=!camera.stream && !session;
    if(session && !running) return void acts.replaceChildren(h('div.glass',null,L('שומר','Saving')));
    acts.replaceChildren(...(running?[
      button(L('שלב הבא','Next step'),nextStep,{icon:'next',disabled:session.step>=session.steps.length-1,name:'next'}),
      button(L('אירוע','Event'),()=>{const n=addEvent();toast(L('אירוע ','Event ')+n)},{icon:'flag',name:'event'}),
      button(L('הערה','Note'),async()=>{const at=h('textarea');if(await dialog({title:L('הערה','Note'),body:at,yes:L('שמירה','Save')})) addNote(at.value)},{icon:'note',name:'note'}),
      button(L('פסילה','Invalid'),async()=>{const r=await why(L('לעצור ולפסול את הניסוי? הקובץ נשמר.','Stop and mark invalid? The file is kept.'));if(r) finish('',r)},{icon:'x',name:'invalid'}),
      button(L('מהתחלה','Repeat'),async()=>{if(await ask(L('לעצור ולחזור על הניסוי?','Stop and repeat the trial?'),L('ההקלטה הנוכחית נשמרת ומסומנת כפסולה, והחזרה מוקלטת באותו מספר.','This recording is kept and marked invalid; the repeat uses the same repetition number.'),{yes:L('עצירה וחזרה','Stop and repeat')})){again=true;finish('',L('הוקלט מחדש','Recorded again'))}},{icon:'repeat',name:'repeat'}),
      button(L('עצירה','Stop'),()=>finish(),{icon:'stop',kind:'rec',name:'stop'})
    ]:[button(L('התחלה','Start'),busy(begin),{icon:'record',kind:'rec',name:'start',disabled:!ready()})]));
  }
  let again=false,frame=0,last=0,lastText=0,readyBefore;
  const c=trace.getContext('2d');
  function tick(t){
    frame=requestAnimationFrame(tick);
    if(t-last<95) return; // 10 pictures a second and texts at 4, so the drawing leaves the processor to the encoder
    last=t;
    if(document.hidden || !camera.stream && !session) return;
    const x=fresh()?sensor.latest.shank:NaN,run=session?.phase==='running',p=run?session.meta.protocol:protocol(),step=run?session.steps[session.step]:p?.steps[0],hz=rate(),fps=previewFps(),want=Number(settings().fps);
    leg.show(x);big.textContent=Number.isFinite(x)?num(x,0)+'°':'–';
    clock.replaceChildren(run?h('span.dotrec'):'',mmss(run?elapsed():0));
    under.textContent=`${draft.subject||'–'} · ${L('חזרה','Rep')} ${draft.rep}/${p?.reps||1}`;
    const texts=t-lastText>240;
    if(texts) lastText=t;
    if(step && texts){
      const left=run && step.seconds?Math.max(0,step.seconds-stepElapsed()/1000):null;
      now.replaceChildren(phaseName(step.type)+(left!==null?` ${Math.ceil(left)}`:''),h('div',{style:'font-size:.5em;font-weight:500'},words(step.note)));
    }
    const fact=(name,v,k)=>h('span',{class:k},name,' ',h('b',null,v));
    if(texts) facts.replaceChildren(fact('IMU',Number.isFinite(hz)?hz+' Hz':L('אין','none'),!fresh()?'none':hz<95?'low':''),fact('fps',Number.isFinite(fps)?num(fps,0):'–',fps<want*.95?'low':''),fact(L('דגימות','Samples'),run?session.rows.length:'0'),
      fact(L('חסרות','Missing'),sensor.lost,sensor.lost?'low':''),fact('BT',sensor.demo?'DEMO':sensor.linked?L('מחובר','on'):L('מנותק','off'),sensor.linked?'':'none'),fact(L('אירועים','Events'),run?session.events.length:0));
    const k=devicePixelRatio||1,w=trace.clientWidth,g=trace.clientHeight;
    if(trace.width!==Math.round(w*k)){trace.width=Math.round(w*k);trace.height=Math.round(g*k)}
    c.setTransform(k,0,0,k,0,0);c.clearRect(0,0,w,g);
    const list=sensor.recent,end=performance.now(),X=a=>w-(end-a)/8000*w,Y=v=>g*(1-(Math.max(-60,Math.min(80,v))+60)/140);
    c.strokeStyle='#4c6579';c.lineWidth=1;c.beginPath();c.moveTo(0,Y(0));c.lineTo(w,Y(0));c.stroke();
    c.strokeStyle='#6db1ff';c.lineWidth=2.5;c.beginPath();
    let pen=false,prev=0;
    for(let i=0;i<list.length;i+=2){const s=list[i];if(!Number.isFinite(s.shank)){pen=false;continue}c[pen && s.arrival-prev<150?'lineTo':'moveTo'](X(s.arrival),Y(s.shank));pen=true;prev=s.arrival}
    c.stroke();
    if(!run && ready()!==readyBefore){readyBefore=ready();paintActs()}
  }
  paintVideo();paintActs();frame=requestAnimationFrame(tick);
  if(matchMedia('(pointer:coarse)').matches && innerHeight>innerWidth) rest.append(h('p.notice.hide-live',null,L('סובב את הטלפון לרוחב לפני ההקלטה.','Turn the phone to landscape before recording.')));
  const stopList=checklist(issues,true),off=[on('state',()=>{paintVideo();paintActs()}),on('step',paintActs),on('saved',t=>{
    if(sensor.demo) demoPose.mode='still';
    const mode=t.derived.review?.status;
    if(again){again=false;setDraft({rep:draft.rep-1});paintActs();toast(L('ההקלטה נשמרה כפסולה. אפשר להתחיל שוב.','Saved as invalid. You can start again.'));return}
    if(mode==='rejected') toast(L('נשמר וסומן כפסול.','Saved and marked invalid.'));
    const p=protocol(),more=draft.rep<=(p?.reps||1),until=Date.now()+(p?.rest_s||0)*1000;
    const wait=h('b.num');
    rest.replaceChildren(h('div.notice',null,h('b',null,L('נשמר: ','Saved: ')+t.id),(t.meta.warnings||[]).length?h('p',null,t.meta.warnings.join(' ')):'',
      h('div.row',{style:'margin-top:8px'},button(L('בדיקת הניסוי','Review trial'),()=>go('review/'+encodeURIComponent(t.id)),{kind:'primary',icon:'review',name:'review'}),more?h('span',null,L(`חזרה ${draft.rep} מתוך ${p.reps}. מנוחה: `,`Repetition ${draft.rep} of ${p.reps}. Rest: `),wait):L('כל החזרות הושלמו.','All repetitions are done.'))));
    clearInterval(timer);timer=setInterval(()=>{wait.textContent=mmss(until-Date.now()).slice(0,-2)},250);
    paintActs();rest.scrollIntoView({block:'nearest'});
  })];
  let timer=0;
  return ()=>{cancelAnimationFrame(frame);clearInterval(timer);stopList();off.forEach(f=>f())};
}
