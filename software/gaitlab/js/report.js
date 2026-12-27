// Chart definitions used on screen and in files, and the PDF reports.
import {image,draw,LIGHT} from './charts.js';
import {pdf} from './files.js';
import {box,histogram,agreement,repeatedAgreement} from './stats.js';
import {interpolator} from './signal.js';
import {IMU_GAP} from './sync.js';
import {words,phaseName,PHASES} from './protocol.js';
import {APP_VERSION} from './settings.js';
import {QUALITY_NAMES,GAIT_NAMES,kindName,levelName,reviewName,protocolName,sessionOf,metadata} from './data.js';
import {L,num,qty,day,language} from './i18n.js';

const sec=()=>L('זמן (שניות)','Time (s)'),deg=()=>L('זווית השוק (°)','Shank angle (°)');
const phases=m=>(m.phases||[]).map(p=>({from:p.start_ms,to:p.end_ms,name:phaseName(p.type),color:PHASES[p.type]?.analysed?'band':'bg'}));
const imuSeries=(a,corrected=true)=>({name:'IMU',color:'imu',t:corrected?a.imu.tc:a.imu.t,v:a.imu.v,gap:IMU_GAP});
const whole=a=>[0,Math.max(a.imu.t.at(-1)||0,a.video?.t.at(-1)||0)||1000]; // one time axis for all signal charts
const videoSeries=a=>({name:L('וידאו','Video'),color:'video',t:a.video.t,v:a.video.v,gap:100});
export const specs={
  overlay:(t,a,corrected=true)=>({kind:'line',title:corrected&&a.sync?.ok?L('IMU ווידאו אחרי סנכרון','IMU and video after sync'):L('IMU ווידאו לפני סנכרון','IMU and video before sync'),seconds:true,x:whole(a),unit:'°',xName:sec(),yName:deg(),
    bands:[...phases(t.meta),...a.imu.gaps.map(([x,y])=>({from:x,to:y,color:'bad'}))],markers:(t.meta.events||[]).map((e,i)=>({t:e.t_ms,name:e.label||String(i+1)})),series:[imuSeries(a,corrected),...(a.video?[videoSeries(a)]:[])]}),
  imu:(t,a)=>({...specs.overlay(t,a),title:L('זווית השוק מה־IMU','Shank angle from the IMU'),series:[imuSeries(a)]}),
  video:(t,a)=>({...specs.overlay(t,a),title:L('זווית השוק מהווידאו','Shank angle from the video'),series:a.video?[videoSeries(a)]:[]}),
  velocity:(t,a)=>({kind:'line',title:L('מהירות זוויתית של השוק, IMU','Shank angular velocity, IMU'),seconds:true,x:whole(a),unit:'°/s',xName:sec(),yName:'°/s',bands:phases(t.meta),series:[{name:'IMU',color:'imu',t:a.imu.tc,v:a.imu.w}]}),
  knee:(t,a)=>({kind:'line',title:L('כפיפת ברך מהווידאו בלבד. לא חלק מהולידציה','Knee flexion from video only. Not part of the validation'),seconds:true,x:whole(a),unit:'°',xName:sec(),yName:'°',bands:phases(t.meta),series:a.video?[{name:L('ברך, וידאו','Knee, video'),color:'mark',t:a.video.t,v:a.video.knee}]:[]}),
  error:(t,a)=>({kind:'line',title:L('שגיאה לאורך זמן (IMU − וידאו)','Error over time (IMU − video)'),seconds:true,unit:'°',xName:sec(),yName:L('שגיאה (°)','Error (°)'),series:[{name:L('שגיאה','Error'),color:'error',t:a.pairs.map(p=>p.t),v:a.pairs.map(p=>p.e),gap:100}]}),
  scatter:pairs=>({kind:'scatter',title:L('IMU מול וידאו, עם קו y=x','IMU against video, with the y=x line'),identity:true,unit:'°',xName:L('וידאו (°)','Video (°)'),yName:'IMU (°)',points:pairs.map(p=>[p.video,p.imu])}),
  bland:(pairs,s)=>({kind:'scatter',title:'Bland–Altman',color:'error',unit:'°',xName:L('ממוצע שתי השיטות (°)','Mean of the two methods (°)'),yName:L('IMU − וידאו (°)','IMU − Video (°)'),points:pairs.map(p=>[(p.imu+p.video)/2,p.e]),
    lines:pairs.length>2?[{y:s.bias,name:`Bias ${num(s.bias,2)}°`},{y:s.loa_low,name:`${num(s.loa_low,2)}°`,dash:true},{y:s.loa_high,name:`95% LoA ${num(s.loa_high,2)}°`,dash:true}]:[]}),
  histogram:pairs=>({kind:'hist',title:L('התפלגות השגיאה','Error distribution'),unit:'°',xName:L('שגיאה (°)','Error (°)'),yName:L('מספר זוגות','Pairs'),bins:histogram(pairs.map(p=>p.e))}),
  box:groups=>({kind:'box',title:L('שגיאה לפי קבוצה','Error by group'),yName:L('שגיאה (°)','Error (°)'),groups:groups.filter(g=>g.errors.length).map(g=>({name:g.name,box:box(g.errors)}))}),
  columns:(title,unit,groups,digits=1)=>({kind:'columns',title:title+(unit?` (${unit})`:''),yName:unit,digits,groups})
};
export const STAT_ROWS=()=>[
  ['bias',L('שגיאה ממוצעת (Bias)','Mean error (bias)'),'°'],['sd',L('סטיית תקן של השגיאה','SD of the error'),'°'],['rmse','RMSE','°'],['mae','MAE','°'],['medae',L('שגיאה מוחלטת חציונית','Median absolute error'),'°'],['maxae',L('שגיאה מוחלטת מרבית','Maximum absolute error'),'°'],
  ['loa_low',L('גבול הסכמה תחתון 95%','Lower 95% limit of agreement'),'°'],['loa_high',L('גבול הסכמה עליון 95%','Upper 95% limit of agreement'),'°'],['r',L('מתאם Pearson (r)','Pearson correlation (r)'),''],['r2',L('R² מול הקו y=x','R² against y=x'),''],['n',L('מספר זוגות','Number of pairs'),'']];
export const statText=(s,k,u)=>k==='n'?String(s.n||0):qty(s[k],u,u?2:3);
export const R_NOTE=()=>L('מתאם גבוה לבדו אינו מוכיח הסכמה: גם שני אותות עם היסט קבוע יתאימו זה לזה. ההסכמה נבחנת לפי Bias וגבולות ההסכמה.','A high correlation alone does not show agreement: two signals with a constant offset also correlate. Judge agreement by the bias and the limits of agreement.');
export const plots=async(t,x)=>{
  const a=x.a,list=[['IMU.png',specs.imu(t,a)]];
  if(a.video) list.push(['Video.png',specs.video(t,a)],['IMU_Video.png',specs.overlay(t,a)]);
  if(a.pairs.length) list.push(['Error.png',specs.error(t,a)],['Scatter.png',specs.scatter(a.pairs)],['Bland_Altman.png',specs.bland(a.pairs,a.stats)],['Histogram.png',specs.histogram(a.pairs)]);
  const out=[];
  for(const [name,s] of list) out.push([name,await new Promise(r=>image(s,1000,480,1.5).toBlob(r,'image/png'))]);
  return out;
};

// ---------- pages drawn on canvas: 794 x 1123 CSS pixels at double resolution ----------
const W=794,H=1123,M=46,FONT='Inter,"Segoe UI",Assistant,Rubik,Roboto,Arial,sans-serif';
class Pages{
  constructor(title,mark){this.title=title;this.mark=mark;this.list=[];this.rtl=language()==='he';this.page()}
  page(){
    const c=document.createElement('canvas');
    c.width=W*2;c.height=H*2;
    this.x=c.getContext('2d');this.x.scale(2,2);this.x.fillStyle='#fff';this.x.fillRect(0,0,W,H);
    this.list.push(c);
    this.x.fillStyle='#0d3b66';this.x.fillRect(0,0,W,8);this.x.fillStyle='#139aa8';this.x.fillRect(this.rtl?W-150:0,0,150,8);
    this.y=36;
    if(this.mark){this.x.save();this.x.translate(W/2,H/2);this.x.rotate(-.9);this.x.fillStyle='rgba(192,57,43,.09)';this.x.font=`800 84px ${FONT}`;this.x.textAlign='center';this.x.direction='ltr';this.x.fillText(this.mark,0,0);this.x.restore()}
  }
  room(h){if(this.y+h>H-52) this.page()}
  put(s,x,y,{size=12,weight=400,color='#13263a',align='start',max}={}){
    const c=this.x;c.font=`${weight} ${size}px ${FONT}`;c.fillStyle=color;c.direction=this.rtl?'rtl':'ltr';c.textAlign=align;c.fillText(s,x,y,max);
  }
  get start(){return this.rtl?W-M:M}
  text(s,{size=12,weight=400,color='#13263a',gap=5}={}){
    this.x.font=`${weight} ${size}px ${FONT}`;
    const lines=[];
    for(const para of String(s).split('\n')){let line='';for(const w of para.split(' ')){const next=line?line+' '+w:w;if(this.x.measureText(next).width>W-2*M && line){lines.push(line);line=w}else line=next}lines.push(line)}
    for(const l of lines){this.room(size+gap);this.y+=size;this.put(l,this.start,this.y,{size,weight,color});this.y+=gap}
  }
  head(s){this.room(80);this.y+=14;this.text(s,{size:15,weight:700,color:'#0d3b66',gap:7})}
  pairs(list){ // two label/value columns
    const half=(W-2*M)/2;
    list=list.filter(Boolean);
    for(let i=0;i<list.length;i+=2){
      this.room(20);this.y+=15;
      for(const k of [0,1]) if(list[i+k]){
        const x=this.rtl?W-M-k*half:M+k*half,v=x+(this.rtl?-1:1)*half*.44;
        this.put(list[i+k][0],x,this.y,{color:'#5b6b7c',size:11.5,max:half*.42});this.put(String(list[i+k][1]),v,this.y,{weight:600,size:11.5,max:half*.54});
      }
      this.y+=4;
    }
  }
  table(head,rows,widths){
    const total=widths.reduce((a,b)=>a+b),w=widths.map(x=>x/total*(W-2*M));
    const line=(cells,bold,shade)=>{
      this.room(21);
      if(shade){this.x.fillStyle=shade;this.x.fillRect(M,this.y,W-2*M,20)}
      let x=this.start;
      cells.forEach((c,i)=>{this.put(String(c),x+(this.rtl?-6:6),this.y+14,{size:11,weight:bold?700:400,max:w[i]-10});x+=(this.rtl?-1:1)*w[i]});
      this.y+=20;
    };
    line(head,true,'#e6f1f5');
    rows.forEach((r,i)=>line(r,false,i%2?'#f7fafb':null));
    this.y+=6;
  }
  chart(spec,h=230,half=null){ // half: 0 or 1 places two charts side by side
    const w=half===null?W-2*M:(W-2*M-12)/2;
    if(!half) this.room(h+8);
    this.x.save();this.x.translate(M+(half?w+12:0),this.y);this.x.beginPath();this.x.rect(0,0,w,h);this.x.clip();
    draw(this.x,w,h,{...spec,drawTitle:true},LIGHT);
    this.x.restore();
    if(half!==0) this.y+=h+8;
  }
  finish(){
    this.list.forEach((c,i)=>{this.x=c.getContext('2d');this.put(`GaitLab ${APP_VERSION} · ${day(new Date().toISOString())} · ${L('עמוד','Page')} ${i+1}/${this.list.length}`,W/2,H-22,{size:10,color:'#5b6b7c',align:'center'})});
    return pdf(this.list,this.title);
  }
}
const side=s=>s==='L'?L('שמאל','Left'):L('ימין','Right');
const DISCLAIMER=()=>L('דוח מחקרי של פרויקט סטודנטים. אינו מכשיר רפואי ואינו מיועד לאבחון או להחלטה קלינית. ספי האיכות הם ספים הנדסיים שהוגדרו באפליקציה ולא ספים קליניים.','Research report of a student project. Not a medical device and not for diagnosis or clinical decisions. The quality limits are engineering limits set in the app, not clinical limits.');
export async function trialReport(t,x){
  const {meta:m,derived:d}=t,a=x.a,p=new Pages('GaitLab '+t.id,m.synthetic?'SYNTHETIC DEMO':''),pose=d.pose;
  p.text(L('דוח ניסוי הליכה','Gait trial report'),{size:23,weight:800,color:'#0d3b66',gap:8});
  p.text(`${m.person} · ${L('מפגש','Session')} ${sessionOf(t)} · ${L('ניסוי','Trial')} ${m.trial}`,{size:14,weight:600});
  if(m.synthetic) p.text(L('נתונים סינתטיים להדגמה. לא נמדדו על אדם.','Synthetic demo data. Not measured on a person.'),{color:'#a52a1f',weight:700});
  p.text(`${L('בדיקת איכות','Quality check')}: ${levelName(a.quality.level)} · ${L('החלטת חוקר','Researcher decision')}: ${reviewName(t)}${d.review?.reason?` (${d.review.reason})`:''}`,{weight:600,color:'#465a6e'});
  p.head(L('פרטי הניסוי','Trial details'));
  p.pairs([[L('מזהה הקלטה','Recording ID'),t.id],[L('תאריך','Date'),day(m.started_at)],[L('פרוטוקול','Protocol'),protocolName(m)+(m.protocol?` v${m.protocol.version}`:'')],[L('חזרה','Repetition'),m.repetition??'–'],
    [L('רגל','Leg'),side(a.side)],[L('כיוון בתמונה','Direction in picture'),m.walking_direction_in_image==='left'?L('שמאלה','Left'):L('ימינה','Right')],[L('תנאי','Condition'),m.condition||'–'],[L('מהירות','Speed'),m.walking_speed||'–'],
    [L('משך','Duration'),qty(m.duration_ms/1000,'s')],[L('מחזורי הליכה','Strides'),a.gait.strides]]);
  p.head(L('חומרה, צילום וכיול','Hardware, camera and calibration'));
  const c=m.calibration;
  p.pairs([[L('חיישן','Sensor'),(m.sensor?.name||'LILYGO-IMU')+', imu_bridge'],[L('קושחה','Firmware'),L('גרסה אינה מדווחת','version not reported')],[L('תדר IMU','IMU rate'),qty(a.imu.hz,'Hz')],[L('מצלמה','Camera'),`\u2066${m.video_width||'?'}×${m.video_height||'?'}, ${num(a.fps)} fps\u2069`],
    [L('מרחק מצלמה','Camera distance'),m.camera_distance_m?qty(m.camera_distance_m,'m'):'–'],[L('מועד כיול','Calibrated at'),c?day(c.at):L('ללא כיול','Not calibrated')],[L('כפיפה בכיול','Bend at calibration'),qty(c?.bend_deg,'°')],[L('IMU בעמידה','IMU when standing'),qty(a.standImu,'°')],
    [L('מודל Pose','Pose model'),pose?.model||L('לא נותח','Not analysed')],[L('פריימים שתוקנו ידנית','Frames corrected by hand'),Object.keys(pose?.edited||{}).length]]);
  p.head(L('איכות הנתונים','Data quality'));
  p.table([L('מדד','Measure'),L('ערך','Value'),L('סף אזהרה','Warning limit'),L('סף כישלון','Failure limit'),L('תוצאה','Result')],
    a.quality.items.map(i=>[QUALITY_NAMES[i.key](),qty(i.value,i.limit.unit,i.key==='pairs'?0:1),`\u2066${i.limit.side==='min'?'<':'>'} ${i.limit.warn}\u2069`,`\u2066${i.limit.side==='min'?'<':'>'} ${i.limit.fail}\u2069`,levelName(i.level)]),[4,2,2,2,2]);
  if(m.warnings?.length) p.text(m.warnings.join(' '),{size:11,color:'#8a4b00'});
  p.page();
  p.chart(specs.overlay(t,a),250);
  if(a.pairs.length){
    p.chart(specs.error(t,a),190);
    p.chart(specs.bland(a.pairs,a.stats),290,0);p.chart(specs.scatter(a.pairs),290,1);
    p.chart(specs.histogram(a.pairs),190);
  }else p.text(L('אין השוואה לווידאו: חסר ניתוח Pose או סנכרון מאומת.','No comparison with video: pose analysis or a verified sync is missing.'),{weight:600});
  p.page();
  if(a.pairs.length){
    p.head(L('הסכמה בין IMU לווידאו. שגיאה = IMU − וידאו','Agreement of IMU and video. Error = IMU − video'));
    p.table([L('מדד','Measure'),L('אחרי סנכרון','After sync'),L('לפני סנכרון','Before sync')],STAT_ROWS().map(([k,n,u])=>[n,statText(a.stats,k,u),statText(a.before,k,u)]),[4,2,2]);
    p.text(L(`${num(a.excluded)}% מהפריימים בקטע הניתוח לא נכללו. `,`${num(a.excluded)}% of the frames in the analysed part were excluded. `)+R_NOTE(),{size:11,color:'#465a6e'});
    p.text(L('דגימות עוקבות באותו ניסוי תלויות זו בזו, ולכן גבולות ההסכמה מתארים את הניסוי הזה ולא את האוכלוסייה.','Consecutive samples of one trial are not independent, so these limits describe this trial and not the population.'),{size:11,color:'#465a6e'});
  }
  if(a.sync){
    p.head(L('סנכרון','Synchronisation'));
    p.pairs([[L('שיטה','Method'),a.sync.method==='manual'?L('ידני','Manual'):L('אוטומטי, לפי הבעיטות','Automatic, from the kicks')],[L('היסט','Offset'),qty(a.sync.ok?a.sync.offset_ms:NaN,'ms')],[L('סחיפה','Drift'),a.sync.drift_known?qty(a.sync.drift_ms_per_min,'ms/min'):L('לא ידועה','Unknown')],[L('התאמה (r) בתחילה ובסוף','Match (r) start and end'),a.sync.events.map(e=>num(e.r,3)).join(' / ')]]);
  }
  p.head(L('מדדי הליכה מה־IMU','Gait measures from the IMU'));
  p.table([L('מדד','Measure'),L('ערך','Value'),L('מקור','Source')],a.gait.items.map(i=>[GAIT_NAMES[i.key](),qty(i.value,i.unit,i.unit==='s'?3:1),kindName(i.kind)]),[4,2,3]);
  const notes=[m.notes,...(m.notes_timed||[]).map(n=>`${num(n.t_ms/1000)} s: ${n.text}`),d.review?.notes].filter(Boolean);
  if(notes.length){p.head(L('הערות','Notes'));p.text(notes.join('\n'))}
  p.y+=10;p.text(DISCLAIMER(),{size:10,color:'#5b6b7c'});
  return p.finish();
}
// ---------- several trials ----------
export function aggregate(list){ // [{t, x}]
  const used=list.filter(({x})=>x.a.pairs.length>2),pairs=used.flatMap(({x})=>x.a.pairs),bySubject=new Map();
  for(const {t,x} of used) bySubject.set(t.meta.person,(bySubject.get(t.meta.person)||[]).concat(x.a.pairs.map(p=>p.e)));
  return {used,left:list.filter(l=>!used.includes(l)),pairs,pooled:agreement(pairs),repeated:repeatedAgreement(bySubject),bySubject,
    considered:used.reduce((s,{x})=>s+x.a.considered,0)};
}
export const shortName=t=>`${t.meta.person} T${t.meta.trial}`;
export const TRIAL_HEAD=()=>[L('ניסוי','Trial'),L('רגל','Leg'),L('תנאי','Condition'),L('איכות','Quality'),L('החלטה','Decision'),'n','Bias (°)','SD (°)','RMSE (°)','MAE (°)','r'];
export const trialRow=({t,x})=>[shortName(t),x.a.side,t.meta.condition||'–',levelName(x.a.quality.level),reviewName(t),x.a.stats.n||0,...['bias','sd','rmse','mae'].map(k=>qty(x.a.stats[k],'',2)),qty(x.a.stats.r,'',3)];
export const blandAll=g=>({...specs.bland(g.pairs,g.pooled),title:L('Bland–Altman, כל הניסויים','Bland–Altman, all trials'),
  lines:g.repeated.subjects>1?[{y:g.repeated.bias,name:`Bias ${num(g.repeated.bias,2)}°`},{y:g.repeated.loa_low,name:`${num(g.repeated.loa_low,2)}°`,dash:true},{y:g.repeated.loa_high,name:`95% LoA ${num(g.repeated.loa_high,2)}°`,dash:true}]:specs.bland(g.pairs,g.pooled).lines});
export const METHOD_NOTE=g=>g.repeated.subjects>1
  ?L(`גבולות ההסכמה חושבו עם מדידות חוזרות (Bland ו־Altman 2007), ${g.repeated.subjects} נבדקים. עם מעט נבדקים האומדן אינו יציב.`,`Limits of agreement use repeated measurements (Bland and Altman 2007), ${g.repeated.subjects} subjects. With few subjects the estimate is unstable.`)
  :L('נבדק אחד בלבד: הגבולות מתארים אותו ואינם ניתנים להכללה.','A single subject: the limits describe this subject only and cannot be generalised.');
export async function summaryReport(list){
  const g=aggregate(list),fake=list.some(({t})=>t.meta.synthetic),p=new Pages('GaitLab summary',fake?'SYNTHETIC DEMO':'');
  p.text(L('דוח מסכם','Summary report'),{size:23,weight:800,color:'#0d3b66',gap:8});
  p.text(L(`${list.length} ניסויים, ${new Set(list.map(l=>l.t.meta.person)).size} נבדקים. ${g.used.length} נכללו בהשוואה.`,`${list.length} trials, ${new Set(list.map(l=>l.t.meta.person)).size} subjects. ${g.used.length} entered the comparison.`),{size:13});
  if(fake) p.text(L('כולל נתונים סינתטיים להדגמה.','Includes synthetic demo data.'),{color:'#a52a1f',weight:700});
  p.table(TRIAL_HEAD(),list.map(trialRow),[2.2,.9,2,1.7,1.9,1.2,1.4,1.3,1.5,1.4,1.3]);
  if(g.pairs.length){
    p.head(L('הסכמה כוללת','Overall agreement'));
    p.pairs([['Bias',qty(g.repeated.bias??g.pooled.bias,'°',2)],['95% LoA',`\u2066${num(g.repeated.loa_low??g.pooled.loa_low,2)}° … ${num(g.repeated.loa_high??g.pooled.loa_high,2)}°\u2069`],['RMSE',qty(g.pooled.rmse,'°',2)],['MAE',qty(g.pooled.mae,'°',2)],['r',num(g.pooled.r,3)],['n',g.pairs.length],
      g.repeated.subjects>1&&[L('SD בתוך נבדק','SD within subject'),qty(g.repeated.sd_within,'°',2)],g.repeated.subjects>1&&[L('SD בין נבדקים','SD between subjects'),qty(g.repeated.sd_between,'°',2)]]);
    p.text(METHOD_NOTE(g)+' '+R_NOTE(),{size:11,color:'#465a6e'});
    p.chart(blandAll(g),300);
    p.chart({...specs.box(g.used.map(({t,x})=>({name:shortName(t),errors:x.a.pairs.map(q=>q.e)}))),title:L('שגיאה לפי ניסוי','Error by trial')},240);
    p.chart({...specs.box([...g.bySubject].map(([name,errors])=>({name,errors}))),title:L('שגיאה לפי נבדק','Error by subject')},220);
  }
  p.y+=8;p.text(DISCLAIMER(),{size:10,color:'#5b6b7c'});
  return p.finish();
}
// ---------- Excel ----------
export function trialSheets(t,x){
  const a=x.a,rtl=language()==='he',f=interpolator(a.imu.t,a.imu.v,IMU_GAP);
  return [
    {name:L('סיכום','Summary'),rtl,rows:[[L('מדד','Measure'),L('ערך','Value'),L('יחידה','Unit')],[L('מזהה','ID'),t.id],[L('נבדק','Subject'),t.meta.person],[L('סינתטי','Synthetic'),t.meta.synthetic?L('כן','Yes'):L('לא','No')],[L('איכות','Quality'),levelName(a.quality.level)],[L('החלטה','Decision'),reviewName(t)],
      ...STAT_ROWS().map(([k,n,u])=>[n,a.stats[k],u]),...a.quality.items.map(i=>[QUALITY_NAMES[i.key](),i.value,i.limit.unit]),...a.gait.items.map(i=>[GAIT_NAMES[i.key](),i.value,i.unit])]},
    {name:'Validation',rows:[['frame','t_ms','imu_deg','video_deg','error_deg','imu_before_sync_deg'],...a.pairs.map(p=>[p.frame,p.t,p.imu,p.video,p.e,f(p.t)])]},
    {name:'IMU',rows:[['t_ms','t_corrected_ms','shank_deg','angular_velocity_deg_s'],...a.imu.t.map((v,i)=>[v,a.imu.tc[i],a.imu.v[i],a.imu.w[i]])]}];
}
export function summarySheets(list){
  const g=aggregate(list),gait=list[0]?.x.a.gait.items.map(i=>i)||[],r=g.repeated;
  return [{name:'Trials',rows:[['recording','subject','session','trial','leg','condition','speed','repetition','date','synthetic','quality','decision','n_pairs','excluded_percent','bias_deg','sd_deg','rmse_deg','mae_deg','median_ae_deg','max_ae_deg','loa_low_deg','loa_high_deg','pearson_r','r2_identity','sync_offset_ms','sync_drift_ms',...gait.map(i=>`${i.key} (${i.unit}, ${i.kind})`)],
    ...list.map(({t,x})=>[t.id,t.meta.person,sessionOf(t),t.meta.trial,x.a.side,t.meta.condition||'',t.meta.walking_speed||'',t.meta.repetition??'',t.meta.started_at,t.meta.synthetic?1:0,x.a.quality.level,t.derived.review?.status,x.a.stats.n,x.a.excluded,...['bias','sd','rmse','mae','medae','maxae','loa_low','loa_high','r','r2'].map(k=>x.a.stats[k]),x.a.sync?.ok?x.a.sync.offset_ms:null,x.a.sync?.drift_ms,...x.a.gait.items.map(i=>i.value)])]},
    {name:'Agreement',rows:[['measure','value','unit'],['subjects',r.subjects],['pairs',g.pairs.length],['bias',r.bias??g.pooled.bias,'deg'],['loa_low',r.loa_low??g.pooled.loa_low,'deg'],['loa_high',r.loa_high??g.pooled.loa_high,'deg'],['sd_within',r.sd_within,'deg'],['sd_between',r.sd_between,'deg'],['rmse',g.pooled.rmse,'deg'],['mae',g.pooled.mae,'deg'],['pearson_r',g.pooled.r],['method',r.subjects>1?'Bland-Altman 2007, repeated measurements':'pooled samples of one subject']]}];
}
export const toCsv=rows=>'\ufeff'+rows.map(r=>r.map(c=>{const s=c===null||c===undefined||Number.isNaN(c)?'':String(c);return /[",\n]/.test(s) || /^[=+@]/.test(s)?'"'+s.replaceAll('"','""')+'"':s}).join(',')).join('\n');
export const summaryJson=list=>JSON.stringify({schema:'gaitlab-summary/1',app_version:APP_VERSION,made_at:new Date().toISOString(),agreement:(({pooled,repeated})=>({pooled,repeated}))(aggregate(list)),trials:list.map(({t,x})=>metadata(t,x))},null,2);
