// The system simulation: how a movement of the shank becomes a stimulation on the thigh, and where the electrodes go.
// Everything here is computed on this page. It reads no sensor and sends nothing to the controller or to the TENS.
import {h,icon,button,badge,card,choose,failed} from '../ui.js';
import {L,language,num} from '../i18n.js';
import {chart} from '../charts.js';
import {Controller,scenario,held,rateOf,gap,RECOMMENDED,checkPads,STEP} from '../system-sim.js';
const CH={1:'#338ced',2:'#e76624'},ltr=t=>`\u2066${t}\u2069`,hz=v=>ltr(num(v,0)+' Hz'),deg=v=>ltr(num(Math.round(v)||0,0)+'°'),cm=v=>ltr(num(v,1)+' cm');
const SOURCES=[
  ['https://link.springer.com/10.1038/s41598-024-70990-7',()=>L('Scientific Reports 2024: אלקטרודות על קדמת הירך, התחתונות 10 ס״מ מעל הברך. נבדקים הבחינו בין 13, 27, 51 ו־100 Hz בהצלחה של כ־86%.','Scientific Reports 2024: electrodes on the front of the thigh, the lowest 10 cm above the knee. Subjects told 13, 27, 51 and 100 Hz apart in about 86% of the trials.')],
  ['https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10436512/',()=>L('PMC10436512: מרכז קדמת הירך. בהליכה סף התחושה עלה מ־2.00 ל־2.90 mA, והמרחק שמבחינים בו עלה מ־58 ל־70 מ״מ.','PMC10436512: middle of the front of the thigh. While walking the sensation threshold rose from 2.00 to 2.90 mA, and the distance that can be told apart from 58 to 70 mm.')]];
const PADS=()=>({'1a':L('ערוץ 1, עליונה','Channel 1, upper'),'1b':L('ערוץ 1, תחתונה','Channel 1, lower'),'2a':L('ערוץ 2, עליונה','Channel 2, upper'),'2b':L('ערוץ 2, תחתונה','Channel 2, lower')});
const PROBLEM={
  hollow:()=>L('קרוב מדי לשקע שמאחורי הברך. הרם ל־8 ס״מ לפחות.','Too close to the hollow behind the knee. Move it up to at least 8 cm.'),
  knee:()=>L('קרוב מדי לברך. העור נמתח שם והמדבקה תתנתק. הרם ל־8 ס״מ לפחות.','Too close to the knee, where the skin stretches and the pad peels off. Move it up to at least 8 cm.'),
  low:()=>L('נמוך מההמלצה. כיפוף הברך עלול לשנות את התחושה.','Lower than recommended. Bending the knee may change the feeling.'),
  high:()=>L('גבוה, קרוב לקפל הישבן או למפשעה. המדבקה תתקפל בהליכה.','High, close to the gluteal fold or the groin. The pad will fold while walking.'),
  aside:()=>L('רחוק מקו האמצע. ההבחנה בין קדימה לאחורה תהיה פחות ברורה.','Far from the middle line. Front and back will be harder to tell apart.'),
  device:()=>L('חופף למתקן של הכרטיס, ה־TENS או הסוללה.','Overlaps the holder of the board, the TENS or the battery.'),
  touch:()=>L('שתי המדבקות של אותו ערוץ כמעט נוגעות, והזרם יעבור ביניהן על פני העור.','The two pads of one channel almost touch, so the current would run over the skin between them.'),
  close:()=>L('המדבקות קרובות. הזרם יהיה שטחי ומרוכז בין הקצוות.','The pads are close. The current stays shallow and concentrated between their edges.'),
  far:()=>L('המדבקות רחוקות. הזרם מתפזר ומגיע עמוק יותר, אל השריר.','The pads are far apart. The current spreads and goes deeper, towards the muscle.'),
  channels:()=>L('הערוצים קרובים זה לזה, וקשה יותר להבחין ביניהם.','The channels are close to each other and harder to tell apart.')};
const STORIES=()=>({full:L('הדגמה מלאה','Full run'),walk:L('הליכה','Walking'),slow:L('כיפוף איטי','Slow bend'),zero:L('איפוס','Zeroing'),manual:L('זווית ידנית','Manual angle')});
const PHASE=()=>({zero:L('איפוס','Zeroing'),slow:L('כיפוף איטי','Slow bend'),walk:L('הליכה','Walking')});
const TOUR=()=>[
  {view:'whole',scene:'walk',title:L('המערכת כולה','The whole system'),text:L('חיישן תנועה על השוק, כרטיס הבקרה וה־TENS על הירך, וארבע אלקטרודות. התנועה של השוק קובעת את קצב הגירוי שמרגישים בירך.','A motion sensor on the shank, the control board and the TENS on the thigh, and four electrodes. The movement of the shank sets the rate that is felt on the thigh.')},
  {view:'imu',scene:'slow',title:L('1. החיישן מודד את השוק','1. The sensor measures the shank'),text:L('ה־IMU קשור בצד החיצוני של השוק ומודד את הזווית שלו 100 פעמים בשנייה. בעמידה הזווית היא 0°.','The IMU is strapped to the outside of the shank and measures its angle 100 times a second. When standing the angle is 0°.')},
  {view:'board',scene:'slow',title:L('2. הבקר מחשב תדר','2. The controller works out a rate'),text:L('הזווית מגיעה בכבל לכרטיס. 0° הם 80 Hz, קרסול שנע אחורה מעלה את התדר, וקרסול שנע קדימה מוריד אותו.','The angle reaches the board by cable. 0° is 80 Hz. An ankle that moves back raises the rate, and one that moves forward lowers it.')},
  {view:'tens',scene:'slow',title:L('3. הכרטיס לוחץ על הכפתורים','3. The board presses the buttons'),text:L('הכרטיס מחובר לכפתורי RATE של ה־TENS ולוחץ עליהם במקום היד. כל לחיצה משנה את התדר ב־5 Hz.','The board is wired to the RATE buttons of the TENS and presses them instead of a hand. Each press changes the rate by 5 Hz.')},
  {view:'front',scene:'slow',title:L('4. מרגישים את זה בקדמת הירך','4. It is felt on the front of the thigh'),text:L('ערוץ 1 מחובר לשתי אלקטרודות בקו האמצע של קדמת הירך. ככל שהשוק נוטה יותר, הדופק מהיר יותר.','Channel 1 goes to two electrodes on the middle line of the front of the thigh. The more the shank tilts, the faster the pulses.')},
  {view:'back',scene:'slow',title:L('5. ובחלק האחורי','5. And on the back'),text:L('ערוץ 2 מחובר לשתי אלקטרודות מאחור. התדר משותף לשני הערוצים, ולכן הם נבדלים רק בעוצמה.','Channel 2 goes to two electrodes on the back. Both channels share one rate, so they differ only in intensity.')},
  {view:'whole',scene:'walk',title:L('6. מה קורה בהליכה','6. What happens while walking'),text:null}];

export default async function(page,[tab='how']=[]){
  if(tab!=='electrodes') tab='how';
  const {systemScene,webgl}=await import('../system-scene.js');
  let alive=true,scene=null,story='walk',play=!matchMedia('(prefers-reduced-motion:reduce)').matches,speed=1,now=0,clock=0,pulse=0,view='whole',through=false,step=-1,manual=20,live=null,levels=[56,56];
  let pads=RECOMMENDED.map(p=>({...p})),drag=null;
  const cache={},run=()=>cache[story]??=scenario(story);
  const walking=scenario('walk'),steady=[walking.target,walking.hz].map(v=>{const s=v.slice(3e3/STEP,12e3/STEP);return [Math.min(...s),Math.max(...s)]}),walkGap=gap(walking);
  const LIMIT=()=>L(`בהליכה רגילה התדר הרצוי נע בין ${hz(steady[0][0])} ל־${hz(steady[0][1])}, אבל ה־TENS מגיע רק לטווח ${hz(steady[1][0])} עד ${hz(steady[1][1])}. הבקר מספיק 5 לחיצות בשנייה, וצעד שלם נמשך כ־1.1 שניות. בתנועה איטית התדר עוקב כמעט בלי פער.`,
    `In a normal step the wanted rate moves between ${hz(steady[0][0])} and ${hz(steady[0][1])}, but the TENS only gets from ${hz(steady[1][0])} to ${hz(steady[1][1])}. The controller can press 5 times a second, and a whole step takes about 1.1 seconds. In a slow movement the rate follows with almost no gap.`);

  // ---------- the picture ----------
  const labels=h('div.sys-labels',{'aria-hidden':'true'}),stage=h('div.sys-stage',{role:'img','aria-label':L('הדמיה תלת־ממדית של רגל עם חיישן על השוק, כרטיס ו־TENS על הירך וארבע אלקטרודות','3D simulation of a leg with a sensor on the shank, a board and a TENS on the thigh and four electrodes')},labels);
  const wait=h('p.sys-wait',null,L('טוען את המודל…','Loading the model…'));stage.append(wait);
  const views=h('div.sys-views'),notice=h('span.sys-flag',null,L('הדמיה, אין גירוי אמיתי','Simulation, no real stimulation'));
  const caption=h('div.sys-caption',{hidden:true,'aria-live':'polite'});
  const zoomer=h('div.sys-zoom',null,button('',()=>scene?.zoom(.8),{icon:'plus',title:L('התקרבות','Zoom in'),name:'zoom-in'}),button('',()=>scene?.zoom(1.25),{icon:'dash',title:L('התרחקות','Zoom out'),name:'zoom-out'}));
  const VIEWS=()=>[['whole',L('הכול','All')],['devices',L('הירך','Thigh')],['board',L('הכרטיס','Board')],['imu','IMU'],['front',L('מלפנים','Front')],['back',L('מאחור','Back')]];
  const look=v=>{view=v;scene?.look(v);drawViews()};
  const drawViews=()=>views.replaceChildren(...VIEWS().map(([k,t])=>h('button',{type:'button','aria-pressed':String(view===k),'data-name':'view-'+k,onclick:()=>look(k)},t)),
    h('button',{type:'button','aria-pressed':String(through),'data-name':'inside',onclick:()=>{through=!through;scene?.inside(through);drawViews()}},icon('bone'),L('מבט פנימה','See inside')));
  const NAMES=()=>({imu:L('IMU על השוק','IMU on the shank'),board:L('כרטיס הבקרה','Control board'),tens:'TENS',cell:L('סוללה 9V','9V battery'),'1a':L('ערוץ 1','Channel 1'),'2a':L('ערוץ 2','Channel 2'),nerveFront:L('עצבי עור','Skin nerves'),nerveBack:L('עצב עור','Skin nerve')});
  const tags=new Map(Object.entries({...NAMES(),...(tab==='electrodes'?PADS():{})}).map(([k,t])=>[k,h('span',{'data-spot':k,style:CH[k[0]]?`--c:${CH[k[0]]}`:null},h('i'),h('b',{dir:language()==='he'?'rtl':'ltr'},t))]));
  labels.append(...tags.values());
  const wanted=()=>tab==='electrodes'?['1a','1b','2a','2b',...(through?['nerveFront','nerveBack']:[])]:[...{whole:['imu','board','tens','1a','2a'],devices:['board','tens','cell','1a','2a'],board:['board'],tens:['tens'],imu:['imu'],front:['1a','tens'],back:['2a','cell'],knee:['imu']}[view],...(through?['nerveFront','nerveBack']:[])];
  function drawLabels(){
    const on=wanted(),taken=[];
    for(const [k,e] of tags){
      const s=on.includes(k)&&scene.spot(k),show=s && s.shown && s.facing>-.12;
      e.hidden=!show;
      if(!show) continue;
      const left=['board','tens','cell','2a','2b','nerveBack'].includes(k)!==(s.x<70);
      let y=s.y;for(const t of taken) if(t.left===left && Math.abs(t.y-y)<26) y=t.y+(y<t.y?-26:26);
      taken.push({left,y});
      e.className=left?'left':'';e.style.transform=`translate(${s.x}px,${y}px)`;
    }
  }

  // ---------- the chain of the signal ----------
  const cell=(n,title,value,note,to)=>{const v=h('b.num',null,value),s=h('small',null,note),e=h('button.sys-link',{type:'button','data-name':'chain-'+n,onclick:()=>look(to)},h('i',null,String(n)),h('span',null,h('span',null,title),s),v);return {e,v,s}};
  const chain=[cell(1,L('זווית השוק','Shank angle'),'0°',L('100 מדידות בשנייה מה־IMU','100 readings a second from the IMU'),'imu'),
    cell(2,L('התדר הרצוי','Wanted rate'),'80 Hz',L('הבקר מחשב לפי הזווית','Worked out by the controller'),'board'),
    cell(3,L('לחיצה על RATE','RATE button'),'–',L('הכרטיס לוחץ במקום היד','Pressed by the board'),'tens'),
    cell(4,L('התדר בפועל','Actual rate'),'80 Hz',L('מה שה־TENS מוציא','What the TENS puts out'),'tens')];
  const slider=(n)=>{const out=h('b.num',null,String(levels[n-1])),i=h('input',{type:'range',min:0,max:128,value:levels[n-1],'data-name':'level-'+n,oninput:e=>{levels[n-1]=+e.target.value;out.textContent=e.target.value;drawPulses(true)}});
    return h('label.sys-level',{style:`--c:${CH[n]}`},h('i'),h('span',null,L(`עוצמה, ערוץ ${n}`,`Intensity, channel ${n}`)),out,i)};
  const pulses=h('canvas',{role:'img','aria-label':L('פולסים של שני הערוצים במשך 100 מילישניות','Pulses of both channels during 100 milliseconds')});
  const side=h('div.sys-side');
  let shownPulse='';
  function drawPulses(force){
    const rate=state.hz,mark=[rate,state.quiet?0:levels.join(),document.documentElement.dataset.theme,pulses.clientWidth].join('|');
    if(!pulses.clientWidth || !force && mark===shownPulse) return;shownPulse=mark;
    const k=devicePixelRatio||1,w=pulses.clientWidth,g=pulses.clientHeight,style=getComputedStyle(document.documentElement);pulses.width=w*k;pulses.height=g*k;
    const x=pulses.getContext('2d');x.scale(k,k);x.lineWidth=2;x.lineJoin='round';
    for(const c of [0,1]){
      const y=g*(c?.8:.36),a=(state.quiet?0:levels[c]/128)*g*.29,every=1000/rate/100*w;
      x.strokeStyle=style.getPropertyValue('--line');x.beginPath();x.moveTo(0,y);x.lineTo(w,y);x.stroke();
      x.strokeStyle=CH[c+1];x.beginPath();x.moveTo(0,y);
      for(let p=6;p<w;p+=every){x.lineTo(p,y);if(a){x.lineTo(p,y-a);x.lineTo(p+4,y-a);x.lineTo(p+4,y+a*.32);x.quadraticCurveTo(p+7,y+2,p+Math.min(12,every*.8),y)}}
      x.lineTo(w,y);x.stroke();
    }
  }

  // ---------- the player ----------
  const state={hz:80,quiet:false},playing=button('',()=>{play=!play;if(play && story!=='manual' && now>=run().duration) now=0;drawPlay()},{title:L('ניגון או עצירה','Play or pause'),name:'play'});
  const drawPlay=()=>playing.replaceChildren(icon(play?'pause':'play'));
  const seek=h('input',{type:'range',min:0,max:1000,value:0,'data-name':'seek','aria-label':L('מיקום בהדגמה','Position in the run'),oninput:e=>{play=false;drawPlay();now=e.target.value/1000*run().duration}}),time=h('small.num');
  const angle=h('input',{type:'range',min:-60,max:90,value:manual,'data-name':'manual','aria-label':L('זווית השוק','Shank angle'),oninput:e=>{manual=+e.target.value}});
  const slow=button('¼×',()=>{speed=speed===1?.25:1;slow.setAttribute('aria-pressed',String(speed!==1))},{title:L('הילוך איטי','Slow motion'),name:'slow'});slow.setAttribute('aria-pressed','false');
  const pick=h('div.sys-pick'),bar=h('div.sys-bar',null,playing,seek,angle,time,slow);
  function setStory(k,{start=true}={}){
    story=k;now=0;if(start && !play && k!=='manual'){play=true}
    if(k==='manual'){live={c:new Controller(),t:[],angle:[],target:[],hz:[],left:0,at:0};play=true}
    seek.hidden=k==='manual';angle.hidden=k!=='manual';slow.hidden=k==='manual';
    drawPlay();
    pick.replaceChildren(...Object.entries(STORIES()).map(([id,t])=>h('button.chip',{type:'button','aria-pressed':String(id===k),'data-name':'story-'+id,onclick:()=>setStory(id)},t)));
    drawCharts();
  }

  // ---------- charts ----------
  const charts=h('div.sys-charts'),finding=h('p.notice');
  let plots=[];
  const specs=s=>{
    const bands=s.phases?.length>1?s.phases.map((p,i)=>({from:p.start_ms,to:p.end_ms,name:PHASE()[p.type],color:i%2?'band':'bg'})):[],x={kind:'line',seconds:true,xName:L('זמן, שניות','Time, seconds'),bands};
    return [{...x,title:L('זווית השוק, הדמיה','Shank angle, simulation'),unit:'°',yName:L('מעלות','Degrees'),y:story==='manual'?[-60,90]:[-25,68],series:[{name:L('זווית','Angle'),t:s.t,v:s.angle,color:'imu'}]},
      {...x,title:L('תדר הגירוי, הדמיה','Stimulation rate, simulation'),unit:' Hz',yName:'Hz',y:story==='manual'?[45,165]:undefined,series:[{name:L('רצוי','Wanted'),t:s.t,v:s.target,color:'alt',dash:[5,4]},{name:L('בפועל','Actual'),t:s.t,v:s.hz,color:'mark',width:2.5}]}];
  };
  function drawCharts(){
    if(tab!=='how') return;
    if(story==='manual' && !live.t.length) for(const k of ['t','angle','target','hz']) live[k]=k==='t'?[0,1]:[0,0].fill(k==='angle'?manual:80);
    plots=specs(story==='manual'?live:run()).map((s,i)=>chart(s,{height:190,name:i?'simulated-rate':'simulated-angle',onSeek:story==='manual'?undefined:t=>{play=false;drawPlay();now=Math.max(0,Math.min(run().duration,t))}}));
    charts.replaceChildren(...plots);
    finding.textContent=LIMIT();
  }

  // ---------- electrodes ----------
  const board=h('div.stack');
  const problems=()=>checkPads(pads.map(p=>({...p,touches:scene?.touches(p)})),(a,b)=>scene?scene.distance(a,b):Math.abs(a.up-b.up));
  const same=()=>pads.every((p,i)=>p.up===RECOMMENDED[i].up && p.side===RECOMMENDED[i].side);
  let result,places;
  function drawPads(){
    const list=problems(),names=PADS(),gapOf=c=>{const [a,b]=pads.filter(p=>p.channel===c);return scene?scene.distance(a,b):0};
    result.replaceChildren(h('div.facts',null,[1,2].map(c=>h('div',null,h('small',null,h('i.dot',{style:`--c:${CH[c]}`}),L(`ערוץ ${c}, ממרכז למרכז`,`Channel ${c}, centre to centre`)),h('b.num',null,cm(gapOf(c)))))),
      list.length?h('div.sys-problems',null,list.map(p=>h('div',null,badge(p.level==='bad'?'bad':'warn',p.pads.map(id=>names[id]).join(' + ')),h('span',null,PROBLEM[p.why]())))):h('div.sys-problems',null,h('div',null,badge('pass',same()?L('המיקום המומלץ','Recommended placement'):L('מיקום סביר','Reasonable placement')),h('span',null,L('אין התנגשות עם הציוד, והמרחקים בטווח.','Clear of the equipment, and the distances are in range.')))));
    for(const p of pads){const e=places.get(p.id);e.up.value=p.up;e.side.value=p.side;e.text.textContent=`${cm(p.up)}, ${Math.abs(p.side)<.05?L('על קו האמצע','on the middle line'):L(`${cm(Math.abs(p.side))} ${p.side>0?'החוצה':'פנימה'}`,`${cm(Math.abs(p.side))} ${p.side>0?'outwards':'inwards'}`)}`}
  }
  const move=()=>{scene?.setPads(pads);drawPads()};
  function electrodePanel(){
    result=h('div.stack',{'aria-live':'polite'});
    places=new Map(pads.map(p=>{
      const text=h('span'),up=h('input',{type:'range',min:3,max:27,step:.5,'data-name':'up-'+p.id,'aria-label':L('גובה מעל פיקת הברך','Height above the kneecap'),oninput:e=>{pads.find(q=>q.id===p.id).up=+e.target.value;move()}}),
        across=h('input',{type:'range',min:-6,max:6,step:.5,'data-name':'side-'+p.id,'aria-label':L('מרחק מקו האמצע, חיובי החוצה','Distance from the middle line, positive outwards'),oninput:e=>{pads.find(q=>q.id===p.id).side=+e.target.value;move()}});
      return [p.id,{text,up,side:across,node:h('div.sys-place',{style:`--c:${CH[p.channel]}`},h('b',null,h('i.dot'),PADS()[p.id]),text,h('label',null,h('small',null,L('גובה','Height')),up),h('label',null,h('small',null,L('לצד','Side')),across))}];
    }));
    return h('div.stack',null,
      h('div',null,h('h2',null,L('ההמלצה','Recommendation')),h('p',null,L('שתי אלקטרודות על קו האמצע של קדמת הירך, ושתיים על קו האמצע מאחור. בכל צד מרכז התחתונה 10 ס״מ מעל הקצה העליון של פיקת הברך, ומרכז העליונה 9 ס״מ מעליו.','Two electrodes on the middle line of the front of the thigh and two on the middle line of the back. On each side the centre of the lower one is 10 cm above the upper edge of the kneecap, and the upper one is 9 cm above it.'))),
      result,h('p.soft',null,L('אפשר לגרור כל אלקטרודה על הרגל, או להזיז כאן:','Drag any electrode on the leg, or move it here:')),
      h('div.sys-places',null,[...places.values()].map(p=>p.node)),
      h('div.row',null,button(L('חזרה להמלצה','Back to the recommendation'),()=>{pads=RECOMMENDED.map(p=>({...p}));move()},{icon:'repeat',name:'recommended'})));
  }
  const why=()=>h('div.cols.sys-why',null,
    card(L('למה דווקא שם','Why there'),h('ul.bare',null,
      h('li',null,L('המטרה היא תחושה ברורה, לא כיווץ שריר. מתחת לעור של קדמת הירך ושל החלק האחורי עוברים עצבי עור נפרדים, ולכן אמור להיות קל להבחין בין קדימה לאחורה.','The aim is a clear feeling, not a muscle contraction. Separate skin nerves run under the front and the back of the thigh, so front and back should be easy to tell apart.')),
      h('li',null,L('הירך רחוקה מהחיישן שעל השוק, ושטוחה מספיק למדבקה של 4×4 ס״מ.','The thigh is away from the sensor on the shank and flat enough for a 4×4 cm pad.')),
      h('li',null,L('10 ס״מ מעל הברך הוא הגובה שנבדק במחקר, והעור שם נמתח פחות מאשר ליד הברך.','10 cm above the knee is the height used in the study, and the skin there stretches less than near the knee.')),
      h('li',null,L('9 ס״מ בין המרכזים משאירים רווח של 5 ס״מ בין השוליים, גדול מספיק כדי שהזרם לא יעבור על פני העור.','9 cm between the centres leaves 5 cm between the edges, enough to keep the current from running over the skin.')))),
    card(L('איך מניחים','How to place them'),h('ol.bare',null,
      h('li',null,L('ה־TENS כבוי, העוצמה בשני הערוצים 0, וה־USB מנותק.','TENS off, both intensities at 0, USB disconnected.')),
      h('li',null,L('עור נקי, יבש ושלם, בלי קרם.','Clean, dry, healthy skin without cream.')),
      h('li',null,L('מודדים בעמידה 10 ו־19 ס״מ מהקצה העליון של פיקת הברך ומסמנים, מלפנים ובאותו גובה מאחור.','When standing, measure 10 and 19 cm from the upper edge of the kneecap and mark them, on the front and at the same height on the back.')),
      h('li',null,L('בירך קצרה מקרבים את העליונה עד 8 ס״מ מהתחתונה, כדי להתרחק מקפל הישבן.','On a short thigh bring the upper one down to 8 cm from the lower, away from the gluteal fold.')),
      h('li',null,L('מכוונים את העוצמה של כל ערוץ לחוד, ובודקים שוב תוך כדי הליכה: אז סף התחושה גבוה יותר.','Set the intensity of each channel separately and check it again while walking, when the sensation threshold is higher.')))),
    card(L('מה עוד לא ידוע','What is not known yet'),h('ul.bare',null,
      h('li',null,L('שני המחקרים בדקו רק את קדמת הירך. המיקום מאחור והמרחק של 9 ס״מ הם שיקול הנדסי, ויש לאמת אותם בניסוי.','Both studies tested only the front of the thigh. The place on the back and the 9 cm are engineering judgement and must be confirmed in an experiment.')),
      h('li',null,L('גודל המדבקה, 4×4 ס״מ, הוסק מקוד האביזר של ה־TENS. כדאי למדוד את המדבקות שברשותכם.','The 4×4 cm pad size was inferred from the accessory code of the TENS. Measure the pads you have.')),
      h('li',null,L('התדר משותף לשני הערוצים. קדימה ואחורה יכולים להיבדל רק בעוצמה.','Both channels share one rate. Front and back can differ only in intensity.')),
      h('li',null,L('הדגם הוא של אדם אחד בגובה 1.75 מ׳. העצבים והזרם במבט פנימה הם סכמה.','The model is one person, 1.75 m tall. The nerves and the current in the inside view are a sketch.')))),
    card(L('לפני שמחברים אדם','Before connecting a person'),h('p',null,L('בניסוי הראשון ה־TENS כבוי ומנותק מהגוף. חיבור אלקטרודות לאדם דורש סקירת בטיחות, אישור מתאים ובדיקה של איש מקצוע. ההמלצה כאן אינה ייעוץ רפואי.','In the first experiment the TENS is off and disconnected from the body. Connecting electrodes to a person needs a safety review, the right approval and a professional’s check. This recommendation is not medical advice.')),
      h('p',null,L('לא מחברים אדם עם קוצב לב או שתל חשמלי אחר, ולא מניחים על עור פגוע או חסר תחושה.','Never connect a person with a pacemaker or another electrical implant, and never place pads on injured or numb skin.')),
      h('h3',null,L('מקורות','Sources')),h('ul.bare',null,SOURCES.map(([u,t])=>h('li',null,h('a',{href:u,target:'_blank',rel:'noopener'},t()))))));

  // ---------- presentation ----------
  const root=h('section.card.sys');
  function show(n){
    const steps=TOUR();
    if(n<0 || n>=steps.length){
      step=-1;root.classList.remove('show');scene?.raise(0);caption.hidden=true;document.body.style.overflow='';
      if(document.fullscreenElement) document.exitFullscreen().catch(()=>{});
      return;
    }
    const first=step<0;step=n;const s=steps[n];
    if(first){root.classList.add('show');scene?.raise(.24);document.body.style.overflow='hidden';root.requestFullscreen?.().catch(()=>{})}
    if(story!==s.scene) setStory(s.scene);else if(!play){play=true;drawPlay()}
    look(s.view);
    caption.hidden=false;
    caption.replaceChildren(h('div',null,h('h2',null,s.title),h('p',null,s.text||LIMIT())),h('div.row',null,button('',()=>show(step-1),{icon:language()==='he'?'right':'left',title:L('הקודם','Back'),disabled:n===0,name:'tour-back'}),h('small.num',null,ltr(`${n+1} / ${steps.length}`)),
      button(n===steps.length-1?L('סיום','Finish'):L('הבא','Next'),()=>show(step+1),{kind:'primary',name:'tour-next'}),button('',()=>show(-1),{icon:'x',title:L('סגירת ההצגה','Close the presentation'),name:'tour-close'})));
  }
  const onKey=e=>{
    if(step<0) return;
    const forward=language()==='he'?'ArrowLeft':'ArrowRight',back=language()==='he'?'ArrowRight':'ArrowLeft';
    if(e.key==='Escape') show(-1);
    else if(e.target.type==='range') return;
    else if([forward,'PageDown'].includes(e.key)){e.preventDefault();if(step<TOUR().length-1) show(step+1)}
    else if([back,'PageUp'].includes(e.key)){e.preventDefault();if(step>0) show(step-1)}
  };
  const onFull=()=>{if(step>=0 && !document.fullscreenElement && root.dataset.full) show(-1);root.dataset.full=document.fullscreenElement?'1':''};
  addEventListener('keydown',onKey);document.addEventListener('fullscreenchange',onFull);

  // ---------- the page ----------
  const tabs=[['how',L('איך זה עובד','How it works')],['electrodes',L('איפה שמים אלקטרודות','Where the electrodes go')]];
  const {go}=await import('../app.js');
  page.append(h('div.title',null,h('h1',null,L('הדמיית המערכת','System Simulation')),tab==='how' && button(L('מצב הצגה','Present'),()=>show(0),{icon:'expand',kind:'primary',name:'present'})),
    h('div.tabs',{role:'tablist'},tabs.map(([k,t])=>h('button',{type:'button',role:'tab','aria-selected':String(k===tab),'data-name':'tab-'+k,onclick:()=>go('system/'+k)},t))),
    h('p.notice',null,L('הדמיה בלבד. ההליכה והגירוי מחושבים כאן, ושום דבר לא נשלח לבקר או ל־TENS. בניסוי הראשון ה־TENS כבוי ומנותק מהגוף.','Simulation only. The walk and the stimulation are computed here, and nothing is sent to the controller or to the TENS. In the first experiment the TENS is off and disconnected from the body.')));
  stage.append(views,notice,zoomer,caption);
  if(tab==='how') side.append(h('div.sys-chain',null,chain.map(c=>c.e)),h('div.sys-out',null,h('span.sys-out-title',null,h('i',null,'5'),L('האלקטרודות','Electrodes')),slider(1),slider(2),pulses,h('small',null,L('100 מילישניות. רוחב הפולס מוגדל. העוצמה היא רמה מ־0 עד 128, לא mA.','100 milliseconds. The pulse width is enlarged. Intensity is a level from 0 to 128, not mA.'))));
  else side.append(electrodePanel());
  root.append(h('div.sys-main',null,stage,tab==='how' && h('div.sys-play',null,pick,bar)),side);
  page.append(h('div.stack',null,root,tab==='how'?h('section.card',null,charts,finding):why()));
  if(tab==='how') setStory('walk',{start:false});else{story='zero';play=false;view='front'}
  drawViews();drawPlay();
  if(tab==='electrodes') drawPads();

  const stop=()=>{alive=false;if(step>=0) show(-1);removeEventListener('keydown',onKey);document.removeEventListener('fullscreenchange',onFull);scene?.stop();scene=null};
  if(!webgl()){wait.textContent=L('הדפדפן הזה לא תומך בתלת־ממד (WebGL 2). הגרפים וההמלצות עובדים כרגיל.','This browser has no 3D support (WebGL 2). The charts and the recommendations still work.')}
  else systemScene(stage).then(s=>{
    if(!alive){s.stop();return}
    scene=s;wait.remove();scene.look(view,true);
    s.controls.addEventListener('start',()=>{s.controls.enableZoom=true});stage.addEventListener('pointerleave',()=>{s.controls.enableZoom=false});
    if(tab==='electrodes'){
      move();
      const at=e=>{const b=stage.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]};
      const near=(x,y)=>pads.map(p=>[p,s.spot(p.id)]).filter(([,q])=>q.shown && q.facing>.05).map(([p,q])=>[p,Math.hypot(q.x-x,q.y-y)]).filter(([,d])=>d<34).sort((a,b)=>a[1]-b[1])[0]?.[0];
      stage.addEventListener('pointerdown',e=>{if(e.target!==s.canvas) return;const p=near(...at(e));if(!p) return;drag=p.id;s.controls.enabled=false;s.canvas.style.touchAction='none';s.canvas.setPointerCapture(e.pointerId);e.preventDefault();e.stopPropagation()},true);
      s.canvas.addEventListener('pointermove',e=>{
        if(!drag){s.canvas.style.cursor=near(...at(e))?'grab':'';return}
        const u=s.under(...at(e)),p=pads.find(q=>q.id===drag);
        if(u && u.face===p.face){p.up=Math.round(Math.max(3,Math.min(27,u.up))*10)/10;p.side=Math.round(Math.max(-6,Math.min(6,u.side))*10)/10;move()}
      });
      const drop=()=>{if(!drag) return;drag=null;s.controls.enabled=true;s.canvas.style.touchAction='pan-y'};
      s.canvas.addEventListener('pointerup',drop);s.canvas.addEventListener('pointercancel',drop);
      s.canvas.addEventListener('touchstart',e=>{const t=e.touches[0];if(near(...at(t))) e.preventDefault()},{passive:false});
    }
  }).catch(e=>{wait.textContent=L('המודל לא נטען.','The model could not be loaded.');failed(e)});

  let before=performance.now(),drawn='',lastPlot=0;
  function frame(t){
    if(!alive) return;
    requestAnimationFrame(frame);
    const real=Math.min(100,t-before);before=t;
    if(document.hidden) return;
    advance(real);
  }
  function advance(real){
    const ms=play?real*speed:0,s=story==='manual'?live:run();
    let pose,a,target,actual,press,quiet=false,walk=0;
    if(story==='manual'){
      s.left+=ms;while(s.left>=STEP){s.left-=STEP;s.at+=STEP;const dir=s.c.step(STEP,manual);s.dir=dir;s.t.push(s.at);s.angle.push(manual);s.target.push(rateOf(s.c.target));s.hz.push(rateOf(s.c.index))}
      while(s.t.length>1200) for(const k of ['t','angle','target','hz']) s[k].splice(0,s[k].length-1200);
      pose=held(manual);a=manual;target=s.target.at(-1);actual=s.hz.at(-1);press=s.dir||0;
      if(tab==='how' && t0(400) && !plots.some(p=>p.matches(':hover'))) specs(s).forEach((q,i)=>plots[i].update(q));
    }else{
      now+=ms;if(now>=s.duration){now=tab==='how'?0:s.duration}
      const k=Math.min(s.t.length-1,Math.round(now/STEP)),phase=s.phases.find(p=>now<p.end_ms)||s.phases.at(-1);
      pose=s.pose(Math.min(now,s.duration-1));a=s.angle[k];target=s.target[k];actual=s.hz[k];press=s.press[k];quiet=phase.type==='zero' && tab==='how';
      if(phase.type==='walk'){const u=now-phase.start_ms;walk=Math.max(0,Math.min(1,u/900,(phase.end_ms-now)/900))}
    }
    clock+=ms;pulse+=ms*actual*.00003;state.hz=actual;state.quiet=quiet;
    if(tab==='how'){
      const line=[Math.round(a),target,actual,press,quiet].join();
      if(line!==drawn){
        drawn=line;chain[0].v.textContent=deg(a);chain[1].v.textContent=hz(target);chain[3].v.textContent=hz(actual);
        chain[2].v.textContent=press>0?'▲':press<0?'▼':'–';chain[2].e.classList.toggle('on',!!press);
        chain[2].s.textContent=quiet?L('47 לחיצות ▼ ואז 31 לחיצות ▲, עד 80 Hz','47 presses ▼, then 31 presses ▲, up to 80 Hz'):press?L(`${hz(5)} בכל לחיצה`,`${hz(5)} with every press`):L('אין צורך בלחיצה','No press needed');
        chain[3].e.classList.toggle('far',!quiet && Math.abs(target-actual)>=15);
        chain[3].s.textContent=quiet?L('בזמן האיפוס העוצמה כאן 0','Intensity is 0 here while zeroing'):Math.abs(target-actual)>=15?L('עוד לא הדביק את הרצוי','Has not caught up yet'):L('מה שה־TENS מוציא','What the TENS puts out');
      }
      drawPulses();
      if(story!=='manual'){if(document.activeElement!==seek||play) seek.value=now/s.duration*1000;time.textContent=ltr(`${num(now/1000,1)} / ${num(s.duration/1000,0)} s`);for(const p of plots) p.cursor(now)}
      else time.textContent=deg(manual);
    }
    if(!scene) return;
    scene.setPose(pose);if(walk) scene.roll(ms*walk);
    scene.setState({angle:a,hz:actual,press,levels:quiet?[0,0]:levels,on:true,zeroing:quiet,t:clock,pulse:tab==='electrodes'?.02+(pulse+=real*.0009,pulse):pulse});
    scene.render(real);drawLabels();
  }
  const t0=every=>{const t=performance.now();if(t-lastPlot<every) return false;lastPlot=t;return true};
  requestAnimationFrame(t=>{before=t;frame(t)});
  return stop;
}
