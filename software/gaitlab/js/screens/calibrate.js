import {h,button,card,badge,busy,toast,failed} from '../ui.js';
import {L,num,qty,day} from '../i18n.js';
import {sensor,connect,disconnect,connectDemo,demoPose,fresh,rate,steadiness,setStill,setBent,bendNow,calibrationDoubts,doubtText} from '../sensor.js';
import {legFigure} from '../leg.js';
import {stepsBar} from './setup.js';
import {draft,setDraft,subject} from '../experiment.js';
import {on} from '../bus.js';
import {go} from '../app.js';
const LIMB=(bent)=>`<svg viewBox="0 0 200 230" role="img"><path d="M20 218H180" stroke="currentColor" opacity=".35" stroke-width="2"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">
<path d="M100 12V${bent?112:112}" stroke="#e0a78d" stroke-width="40"/><path d="M100 14V108" stroke="#f7eed6" stroke-width="13"/>
<g transform="rotate(${bent?62:0} 100 116)"><path d="M100 118V196" stroke="#e0a78d" stroke-width="31"/><path d="M101 122V194" stroke="#f7eed6" stroke-width="10"/><path d="M92 126V190" stroke="#efe2c0" stroke-width="4"/><path d="M98 205H134" stroke="#e0a78d" stroke-width="18"/><path d="M84 160H117" stroke="#10262b" stroke-width="13" stroke-linecap="butt"/><rect x="108" y="150" width="13" height="21" rx="3" fill="#ffc845" stroke="#10262b" stroke-width="2"/></g>
<circle cx="103" cy="114" r="9" fill="#f7eed6" stroke="#d5c39a" stroke-width="2"/></g>${bent?'<path d="M100 188A74 74 0 0 1 38 150" fill="none" stroke="#139aa8" stroke-width="4" stroke-dasharray="2 7" stroke-linecap="round"/>':''}</svg>`;
export default async function(page){
  const picture=b=>{const d=h('div');d.innerHTML=LIMB(b);return d};
  const angle=h('div.angle'),facts=h('div.row'),fig=h('div.leg',{style:'height:300px'}),leg=legFigure(fig),bar=h('i'),meter=h('div.meter',null,bar),steady=h('p.soft'),values=h('div.grid'),warn=h('div');
  leg.direction(draft.heading==='left');
  const link=button('',busy(async()=>{if(sensor.linked) disconnect();else if(await connect()) toast(L('החיישן מחובר.','Sensor connected.'))}),{icon:'sensor',kind:'primary',name:'connect'});
  const still=button(L('שמירת עמידה','Save standing'),()=>{if(!setStill()) toast(L('השוק זזה. עמוד בלי תנועה חצי שנייה ונסה שוב.','The shank is moving. Stand still for half a second and try again.'),'warn');else if(sensor.demo) demoPose.mode='bent'},{kind:'primary',icon:'check',name:'still'});
  const bent=button(L('שמירת כפיפה','Save bent'),()=>{
    const r=setBent();
    if(r.ok){toast(L(`הכיול נשמר. כפיפה ${num(r.tilt,0)}°.`,`Calibration saved. Bend ${num(r.tilt,0)}°.`));if(sensor.demo) demoPose.mode='still'}
    else toast(r.reason==='moving'?L('השוק זזה. החזק את הרגל במקום.','The shank is moving. Hold the leg still.'):L(`הכפיפה היא ${num(r.tilt,0)}°. נדרשת כפיפה ברורה, 20° עד 150°.`,`The bend is ${num(r.tilt,0)}°. A clear bend of 20° to 150° is needed.`),'warn');
  },{kind:'primary',icon:'check',name:'bent'});
  const a=h('section.card.pose',null,h('h2',null,'1. '+L('עמידה ישרה','Stand straight')),picture(false),h('p',{style:'margin:8px auto'},L('עמידה זקופה, משקל על שתי הרגליים, השוק אנכית. בלי תנועה.','Upright, weight on both legs, shank vertical. No movement.')),still),
    b=h('section.card.pose',null,h('h2',null,'2. '+L('כפיפת ברך לאחור','Bend the knee backward')),picture(true),h('p',{style:'margin:8px auto'},L('הרם את כף הרגל לאחור והחזק. כך נלמד מישור התנועה, ואין חשיבות לזווית שבה הודבק החיישן.','Lift the foot backward and hold. This teaches the plane of motion, so the mounting angle of the sensor does not matter.')),bent);
  page.append(h('div.title',null,h('h1',null,L('כיול חיישן','Sensor calibration')),h('span.push'),link),stepsBar('calibrate'),warn,
    h('div.cols',null,a,b,card(L('זווית השוק עכשיו','Shank angle now'),h('div',{style:'display:grid;grid-template-columns:130px 1fr;gap:14px;align-items:center'},fig,h('div.stack',null,angle,h('small',null,L('0° בעמידה, חיובי כשהקרסול מאחורי הברך. זו זווית השוק ולא זווית הברך.','0° when standing, positive with the ankle behind the knee. This is the shank angle, not the knee angle.')),h('div',null,meter,steady),facts)))),
    card(L('ערכי הייחוס','Reference values'),values),
    h('div.row',null,button(L('כיול מחדש','Recalibrate'),()=>{sensor.calibration=null;sensor.doubts=[];if(sensor.demo) demoPose.mode='still';paint()},{icon:'repeat',name:'recalibrate'}),h('span.push'),button(L('המשך להקלטה','Continue to recording'),()=>go('live'),{kind:'primary',icon:'record',name:'to-live'})));
  const fact=(k,v)=>h('div',null,h('small',null,k),h('b',{style:'display:block'},v));
  function paint(){
    const c=sensor.calibration,s=steadiness(),live=fresh(),x=live?sensor.latest.shank:NaN,doubts=calibrationDoubts();
    link.lastChild.textContent=sensor.connecting?L('מתחבר','Connecting'):sensor.linked?L('ניתוק החיישן','Disconnect sensor'):L('חיבור חיישן','Connect sensor');
    link.className=sensor.linked?'':'primary';
    angle.textContent=Number.isFinite(x)?num(x,0)+'°':'–';
    leg.show(x);
    bar.style.width=(live && Number.isFinite(s.spread)?Math.max(4,Math.min(100,100-s.spread*25)):0)+'%';
    meter.classList.toggle('ok',s.ok);
    steady.textContent=!live?L('אין דגימות מהחיישן','No samples from the sensor'):s.ok?L('יציב, אפשר לשמור','Steady, ready to save'):L('יש תנועה, המתן','Moving, wait');
    still.disabled=!s.ok;bent.disabled=!s.ok||!c?.still;
    a.classList.toggle('done',!!c?.still);b.classList.toggle('done',!!c?.axis);b.classList.toggle('off',!c?.still);
    facts.replaceChildren(badge(live?rate()>=95?'pass':'warn':'na',live?qty(rate(),'Hz',0):L('לא מחובר','Not connected')),c?.still && !c.axis?badge('na',L('כפיפה: ','Bend: ')+qty(bendNow(),'°',0)):'');
    const v=u=>u?.map(n=>num(n,3)).join(', ');
    values.replaceChildren(...(c?[fact(L('מועד הכיול','Calibrated at'),day(c.at)),fact(L('כיוון הכובד בעמידה','Gravity direction, standing'),'\u2066'+v(c.still)+'\u2069'),fact(L('תנודה בעמידה','Spread while standing'),qty(c.still_spread_deg,'°')),fact(L('ציר התנועה','Swing axis'),c.axis?'\u2066'+v(c.axis)+'\u2069':'–'),fact(L('זווית הכפיפה','Bend angle'),qty(c.bend_deg,'°')),fact(L('תוקף','Validity'),c.axis?doubts.length?L('חשוד','Suspect'):L('תקף','Valid'):L('חסר שלב 2','Step 2 missing'))]:[h('p.soft',null,L('עוד אין כיול. הערכים יישמרו בתוך כל ניסוי.','Not calibrated yet. The values are stored in every trial.'))]));
    warn.replaceChildren(...doubts.map(d=>h('p.notice.warn',null,doubtText(d)+' '+L('מומלץ לכייל מחדש.','Recalibrating is recommended.'))),
      ...(!c?.axis && !doubts.length && !sensor.linked?[h('p.notice',null,L('נתק את הבקר מהמחשב, הדלק אותו, וחבר כאן את LILYGO-IMU. החיישן רק נקרא: האפליקציה לא שולחת פקודות.','Unplug the controller from the computer, switch it on, and connect LILYGO-IMU here. The sensor is only read: the app sends no commands.'))]:[]));
  }
  paint();
  const t=setInterval(paint,120);
  return ()=>clearInterval(t);
}
