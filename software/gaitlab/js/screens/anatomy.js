// Reference screen: a specimen picture of the leg and a nerve map. Reads the sensor only to tilt the picture.
import {h,button,badge,card,table,tick} from '../ui.js';
import {L,language,num} from '../i18n.js';
import {NERVES,MUSCLES,SPECIMEN,SOURCES,phaseAt,activeAt,nervesOf,branches} from '../anatomy.js';
import {nerveMap,NUMBER,shown} from '../nerve-map.js';
import {RAISE,FRAME,COLUMNS} from '../heel-raise.js';
import {TISSUES} from '../limb.js';
import {sensor,fresh} from '../sensor.js';
import {go} from '../app.js';
const say=t=>t[language()]||t.en;
const pick=(item)=>item.muscle?MUSCLES[item.muscle].name:item.nerve?NERVES[item.nerve].name:item.name;
const pressable=(host,act)=>{
  const find=e=>e.target.closest('[data-id]')?.dataset.id;
  host.addEventListener('click',e=>{const id=find(e);if(id) act(id)});
  host.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){const id=find(e);if(id){e.preventDefault();act(id,true)}}});
};
const fact=(k,v)=>v?h('div',null,h('small',null,k),h('div',null,v)):null;
export default async function(page,[tab='section']=[]){
  const tabs=[['section',L('חתך של השוק','Section of the leg')],['nerves',L('מפת עצבים','Nerve map')],['heel',L('הרמת עקב','Heel raise')]];
  if(!tabs.some(([k])=>k===tab)) tab='section';
  page.append(h('div.title',null,h('h1',null,L('אנטומיה ועצבים','Anatomy and nerves'))),
    h('div.tabs',{role:'tablist'},tabs.map(([k,t])=>h('button',{type:'button',role:'tab','aria-selected':String(k===tab),'data-name':'tab-'+k,onclick:()=>go('anatomy/'+k)},t))));
  return {nerves,heel,section}[tab](page);
}
const swatch=k=>h('i.swatch',{style:'--c:'+NERVES[k].color},String(NUMBER[k]));
const nerveLink=(k,act)=>h('button.chip',{type:'button',onclick:()=>act(k)},swatch(k),say(NERVES[k].name));
const muscleFacts=(k,toNerve)=>{const m=MUSCLES[k];return [fact(L('תפקיד','Action'),say(m.action)),
  fact(L('פעילות אופיינית במחזור ההליכה','Typical activity in the gait cycle'),m.active?m.active.map(([a,b])=>`\u2066${a}–${b}%\u2069`).join(', '):L('אין לנו מקור מאומת לטווח','We have no verified source for a range')),
  h('div',null,h('small',null,L('עצב מפעיל','Supplied by')),h('div.row',null,nerveLink(m.nerve,toNerve)))]};

function section(page){
  let chosen='tibial',tilt=false;
  const stage=h('div.specimen'),info=h('section.card.inspector',{'aria-live':'polite'}),list=h('div.chips');
  const angle=h('p.tilt-angle',{hidden:true});
  stage.innerHTML=`<svg role="group" aria-label="${L('חתך אורך של השוק וכף הרגל','Lengthwise section of the leg and foot')}"><g class="tilting"><image href="assets/shank.webp" x="170" y="0" width="1220" height="1790"/><clipPath id="tissueHalf"><rect x="100" y="-100" width="0" height="2000"/></clipPath><image href="assets/shank-tissue.webp" x="170" y="0" width="1220" height="1790" clip-path="url(#tissueHalf)"/>${SPECIMEN.map(s=>`<g class="part" data-id="${s.id}" role="button" tabindex="0" aria-label="${say(pick(s))}">${s.line?`<path class="hit" d="${s.line}"/><path class="wire" d="${s.line}" style="--c:${s.color||'#ffd23f'}"/>`:`<path class="area" d="${s.d}"/>`}</g>`).join('')}${SPECIMEN.map(s=>`<circle class="dot" data-id="${s.id}" cx="${s.at[0]}" cy="${s.at[1]}" r="17"/>`).join('')}</g></svg>`;
  stage.append(angle);
  const svg=stage.firstChild,group=svg.firstChild;
  const select=id=>{
    chosen=id;const s=SPECIMEN.find(x=>x.id===id),n=s.nerve&&NERVES[s.nerve];
    for(const g of svg.querySelectorAll('[data-id]')){const on=g.dataset.id===id;g.classList.toggle('on',on);if(g.matches('.part')) g.setAttribute('aria-pressed',on)}
    for(const b of list.children) b.setAttribute('aria-pressed',b.dataset.id===id);
    const toMap=k=>{picked={kind:'nerve',id:k};go('anatomy/nerves')};
    info.replaceChildren(h('h2',null,say(pick(s))),...[s.text&&h('p',null,say(s.text)),n&&h('p',null,say(n.course)),
      ...(s.muscle?muscleFacts(s.muscle,toMap):[]),
      n&&fact(L('שרירים','Muscles'),n.muscles.map(m=>say(MUSCLES[m].name)).join(', ')),n&&fact(L('תחושה','Sensation'),say(n.skin)),
      n&&h('div.row',{style:'margin-top:12px'},button(L('הצגה במפת העצבים','Show on the nerve map'),()=>toMap(s.nerve),{name:'to-map'}))].filter(Boolean));
  };
  list.append(...SPECIMEN.map(s=>h('button.chip',{type:'button','data-id':s.id,onclick:()=>select(s.id)},say(pick(s)))));
  pressable(stage,select);
  const frame=()=>{
    svg.setAttribute('viewBox',tilt?'-1250 -360 2650 2300':'150 0 1260 1800');stage.classList.toggle('wide',tilt);
    const x=tilt && fresh()?sensor.latest.shank:NaN;
    group.setAttribute('transform',Number.isFinite(x)?`rotate(${x.toFixed(1)} 610 40)`:'');
    angle.hidden=!tilt;
    angle.textContent=Number.isFinite(x)?`\u2066${num(x,0)}°\u2069`:sensor.linked?L('אין זווית. נדרש כיול.','No angle. Calibration is needed.'):L('החיישן לא מחובר','Sensor not connected');
  };
  const follow=tick(false,L('הטיית התמונה לפי זווית השוק מהחיישן','Tilt the picture by the shank angle from the sensor'),v=>{tilt=v;frame()},{'data-name':'tilt'});
  // Slides the tissue map over the picture.
  const split=h('input',{type:'range',min:0,max:100,value:0,'data-name':'tissue','aria-label':L('מפת רקמות','Tissue map'),oninput:e=>{svg.querySelector('#tissueHalf rect').setAttribute('width',e.target.value*13.2);tissues.hidden=+e.target.value===0}});
  const tissues=h('div.key-tissue',{hidden:true},TISSUES.map(([c,n])=>h('span',null,h('i',{style:'--c:'+c}),n())));
  page.append(h('div.anatomy',null,h('div',null,stage,h('div',{style:'margin-top:8px'},h('label.field',{dir:'ltr'},h('span',{dir:'auto'},L('מפת רקמות: הזז כדי לחשוף','Tissue map: slide to reveal')),split),tissues,follow,h('small',null,L('כל התמונה נוטה יחד. תנועת הקרסול לא נמדדת.','The whole picture tilts together. Ankle movement is not measured.')))),
    h('div.stack',null,info,card(L('מבנים בתמונה','Structures in the picture'),list),
      h('p.notice',null,L('התמונה נוצרה בבינה מלאכותית ולקוחה ממאגר anatomy (רישיון MIT). היא להמחשה בלבד: סימון המבנים נעשה ידנית ובקירוב, ואין להסתמך עליה לזיהוי אנטומי.','The picture is AI-generated and comes from the anatomy repository (MIT licence). It is for illustration only: the structures were outlined by hand, approximately, and it must not be relied on for anatomical identification.'),' ',h('a',{href:'assets/LICENSE-anatomy.txt',target:'_blank'},L('רישיון','Licence'))))));
  select(chosen);frame();
  const t=setInterval(()=>{if(tilt) frame()},100);
  return ()=>clearInterval(t);
}

// The heel-raise film of the anatomy repository as a model to move by hand.
function heel(page){
  const canvas=h('canvas',{width:FRAME[0]*2,height:FRAME[1]*2,role:'img','aria-label':L('חתך של השוק וכף הרגל בזמן הרמת עקב','Section of the leg and foot during a heel raise')}),c=canvas.getContext('2d'),sheet=new Image();
  const POINTS=[['calf',L('שרירי השוק','Calf muscles'),5,L('התאומים והסוליה מתקצרים ומרימים את העקב. מפעיל אותם העצב הטיביאלי.','Gastrocnemius and soleus shorten and lift the heel. The tibial nerve drives them.')],['achilles',L('גיד אכילס','Achilles tendon'),6,L('מעביר את המשיכה של שני השרירים אל עצם העקב.','Carries the pull of both muscles to the heel bone.')],['ankle',L('ציר הקרסול','Ankle axis'),7,L('כף הרגל מסתובבת סביב הנקודה הזו. חיישן אחד על השוק לא מודד את הזווית הזו.','The foot turns about this point. A single sensor on the shank does not measure this angle.')],['ball',L('כרית כף הרגל','Ball of the foot'),8,L('כאן כף הרגל נשענת על הקרקע. המרחק מהקרסול קובע כמה חזק הגיד צריך למשוך.','The foot rests on the ground here. Its distance from the ankle sets how hard the tendon must pull.')]].map(([id,name,at,text])=>({id,name,at:at-1,text}));
  let at=0,chosen='calf',playing=false,timer=0,start=0;
  const values=h('div.grid'),info=h('section.card.inspector',{'aria-live':'polite'}),chips=h('div.chips');
  const draw=()=>{
    const i=Math.min(RAISE.length-2,Math.floor(at)),k=at-i,between=j=>RAISE[i][j]+(RAISE[i+1][j]-RAISE[i][j])*k,point=j=>[0,1].map(q=>(RAISE[i][j][q]+(RAISE[i+1][j][q]-RAISE[i][j][q])*k)*2);
    if(sheet.complete && sheet.naturalWidth) for(const [f,o] of [[i,1],[i+1,k]]){c.globalAlpha=o;c.drawImage(sheet,f%COLUMNS*FRAME[0],Math.floor(f/COLUMNS)*FRAME[1],...FRAME,0,0,canvas.width,canvas.height)}
    c.globalAlpha=1;
    const calf=point(4),tendon=point(5),ankle=point(6),ball=point(7);
    c.lineCap='round';c.setLineDash([4,14]);c.strokeStyle='#8be9f1';c.lineWidth=5;c.beginPath();c.moveTo(...calf);c.lineTo(...tendon);c.stroke();c.strokeStyle='#ffd23f';c.beginPath();c.moveTo(...ankle);c.lineTo(...ball);c.stroke();c.setLineDash([]);
    for(const [n,q] of [['calf',calf],['achilles',tendon],['ankle',ankle],['ball',ball]]){const on=n===chosen;c.beginPath();c.arc(...q,on?17:12,0,7);c.fillStyle=on?'#19b7c6':'#ffffffd9';c.fill();c.lineWidth=5;c.strokeStyle=on?'#fff':'#0b1622';c.stroke()}
    values.replaceChildren(...[[L('כיפוף הקרסול מטה','Ankle, pointing down'),`${num(between(0),0)}°`],[L('גובה העקב','Heel height'),`${num(between(1),0)} mm`],[L('התקצרות השריר והגיד','Muscle and tendon shortening'),`${num(between(2),0)} mm`],[L('משיכת הגיד, בעמידה על רגל אחת','Tendon pull, standing on one foot'),`${num(between(3),1)}× ${L('משקל הגוף','body weight')}`]].map(([n,v])=>h('div',null,h('small',null,n),h('b.num',{style:'display:block;font-size:20px'},v))));
  };
  const slider=h('input',{type:'range',min:0,max:RAISE.length-1,step:.05,value:0,'data-name':'heel','aria-label':L('גובה העקב','Heel height'),oninput:e=>{stop();at=+e.target.value;draw()}});
  const stop=()=>{playing=false;cancelAnimationFrame(timer);play.lastChild.textContent=L('ניגון','Play')};
  const run=t=>{if(!playing) return;start||=t;at=(1-Math.cos((t-start)/900))/2*(RAISE.length-1);slider.value=at;draw();timer=requestAnimationFrame(run)};
  const play=button(L('ניגון','Play'),()=>{if(playing) return stop();playing=true;start=0;play.lastChild.textContent=L('עצירה','Pause');timer=requestAnimationFrame(run)},{icon:'play',name:'heel-play'});
  const select=id=>{chosen=id;const q=POINTS.find(v=>v.id===id);info.replaceChildren(h('h2',null,q.name),h('p',null,q.text),id==='calf'||id==='achilles'?h('div.row',null,button(L('העצב הטיביאלי במפה','Tibial nerve on the map'),()=>{picked={kind:'nerve',id:'tibial'};go('anatomy/nerves')})):'');chips.replaceChildren(...POINTS.map(v=>h('button.chip',{type:'button','data-id':v.id,'aria-pressed':String(v.id===id),onclick:()=>select(v.id)},v.name)));draw()};
  canvas.onclick=e=>{const b=canvas.getBoundingClientRect(),q=[(e.clientX-b.left)/b.width*FRAME[0],(e.clientY-b.top)/b.height*FRAME[1]],row=RAISE[Math.round(at)];const near=POINTS.map(v=>[Math.hypot(row[v.at][0]-q[0],row[v.at][1]-q[1]),v.id]).sort((a,z)=>a[0]-z[0])[0];if(near[0]<60) select(near[1])};
  page.append(h('div.anatomy',null,h('div',null,h('div.specimen.heel',null,canvas),h('div.row',{dir:'ltr',style:'margin-top:10px;flex-wrap:nowrap'},play,slider)),
    h('div.stack',null,card(L('מה קורה ברגע הזה','What happens at this moment'),values),info,card(L('נקודות בתמונה','Points in the picture'),chips),
      h('p.notice',null,L('הסרט נוצר בבינה מלאכותית ולקוח ממאגר anatomy (רישיון MIT). המספרים נקראו מהסרט במעקב אחרי העצמות, בהנחה שאורך כף הרגל 26 ס״מ. הם מסבירים את העיקרון, ולא נמדדו על אדם.','The film is AI-generated and comes from the anatomy repository (MIT licence). The numbers were read off the film by tracking the bones, assuming a 26 cm foot. They explain the principle and were not measured on a person.')))));
  sheet.onload=draw;sheet.src='assets/heel-raise.webp';select(chosen);
  return ()=>stop();
}

let picked={kind:'nerve',id:'commonFibular'},view='side',percent=70;
const layers={bones:true,muscles:true,nerves:true};
function nerves(page){
  const map=h('div.nerve-map'),info=h('section.card.inspector',{'aria-live':'polite'}),list=h('div.chips'),views=h('div.row'),phase=h('div'),bars=h('div.gait-bars',{dir:'ltr'});
  const lit=()=>{
    const {kind,id}=picked;
    if(kind==='nerve'){const under=[id,...branches(id),...branches(id).flatMap(branches)];return {nerves:new Set([id]),muscles:new Set(under.flatMap(k=>NERVES[k].muscles))}}
    if(kind==='muscle') return {nerves:new Set([MUSCLES[id].nerve]),muscles:new Set([id])};
    const m=activeAt(percent);return {nerves:new Set(nervesOf(m)),muscles:new Set(m)};
  };
  const act=(id,keyboard)=>{
    picked={kind:NERVES[id]?'nerve':'muscle',id};
    const has=shown(view);if(![...has.nerves,...has.muscles].includes(id)) view=view==='side'?'back':'side';
    paint();if(keyboard) map.querySelector(`[data-id="${id}"]`)?.focus();
  };
  pressable(map,act);
  const slider=h('input',{type:'range',min:0,max:100,value:percent,'data-name':'gait-percent','aria-label':L('אחוז ממחזור ההליכה','Percent of the gait cycle'),oninput:e=>{percent=+e.target.value;picked={kind:'gait'};paint()}});
  function details(){
    const {kind,id}=picked;
    if(kind==='gait'){const m=activeAt(percent);return [h('h2',null,`${say(phaseAt(percent)[2])} · \u2066${percent}%\u2069`),h('p',null,L('שרירים שפעילים בדרך כלל בשלב הזה:','Muscles usually active in this phase:')),h('div.chips',null,m.map(k=>h('button.chip',{type:'button',onclick:()=>act(k)},say(MUSCLES[k].name)))),h('p',{style:'margin-top:12px'},L('העצבים שמפעילים אותם:','The nerves that drive them:')),h('div.chips',null,nervesOf(m).map(k=>nerveLink(k,act)))]}
    if(kind==='muscle') return [h('h2',null,say(MUSCLES[id].name)),...muscleFacts(id,act)];
    const n=NERVES[id],kids=branches(id);
    return [h('h2',null,swatch(id),' ',say(n.name)),h('p',null,say(n.course)),n.note&&h(n.caution?'p.notice.warn':'p.notice',null,say(n.note)),
      fact(L('שורשים','Roots'),n.roots?`\u2066${n.roots}\u2069`:null),
      fact(L('תחושה','Sensation'),say(n.skin)),
      n.muscles.length>0&&h('div',null,h('small',null,L('שרירים','Muscles')),h('div.chips',null,n.muscles.map(k=>h('button.chip',{type:'button',onclick:()=>act(k)},say(MUSCLES[k].name))))),
      n.parent&&h('div',null,h('small',null,L('ענף של','Branch of')),h('div.chips',null,nerveLink(n.parent,act))),
      kids.length>0&&h('div',null,h('small',null,L('ענפים','Branches')),h('div.chips',null,kids.map(k=>nerveLink(k,act))))].filter(Boolean);
  }
  function paint(){
    const on=lit(),name=k=>say((NERVES[k]||MUSCLES[k]).name);
    map.innerHTML=nerveMap(view,{layers,lit:on,names:name,english:language()==='en',label:L('תרשים של רגל ימין','Diagram of the right leg')});
    views.replaceChildren(...[['side',L('מבט מהצד','Side view')],['back',L('מבט מאחור','Back view')]].map(([k,t])=>h('button',{type:'button',class:view===k?'on':'','aria-pressed':String(view===k),'data-name':'view-'+k,onclick:()=>{view=k;paint()}},t)));
    list.replaceChildren(...Object.keys(NERVES).map(k=>h('button.chip',{type:'button','data-id':k,'aria-pressed':String(on.nerves.has(k)),onclick:()=>act(k)},swatch(k),name(k))));
    info.replaceChildren(...details());
    phase.replaceChildren(h('b',null,say(phaseAt(percent)[2])),` · \u2066${percent}%\u2069`);
    const now=activeAt(percent);
    bars.replaceChildren(...Object.entries(MUSCLES).filter(([,m])=>m.active).map(([k,m])=>h('button.bar-row',{type:'button',class:on.muscles.has(k)?'on':'',onclick:()=>act(k),title:say(m.action)},h('span',{dir:'auto'},say(m.name)),h('span.track',null,m.active.map(([a,b])=>h('i',{class:now.includes(k)?'now':'',style:`left:${a}%;width:${b-a}%`})),h('u',{style:`left:${percent}%`})))),
      h('div.bar-row.axis',null,h('span'),h('span.track',null,h('small',{style:'left:0'},'0%'),h('small',{style:'left:62%'},'62%'),h('small',{style:'right:0'},'100%'))));
  }
  const roots=k=>NERVES[k].roots||(NERVES[k].parent?L('דרך ','via ')+say(NERVES[NERVES[k].parent].name):'–');
  page.append(h('div.anatomy',null,h('section.card',null,views,map,h('div.row',null,[['bones',L('עצמות','Bones')],['muscles',L('שרירים','Muscles')],['nerves',L('עצבים','Nerves')]].map(([k,t])=>tick(layers[k],t,v=>{layers[k]=v;paint()},{'data-name':'layer-'+k}))),
      h('small',null,L('קו מקווקו: עובר בעומק או בצד הפנימי.','Dashed line: runs deep or on the inner side.'))),
    h('div.stack',null,info,card(L('עצבים','Nerves'),list),card(L('מי פעיל בכל שלב של ההליכה','What is active in each phase of walking'),h('p',{style:'margin-bottom:6px'},phase),h('div.gait-slide',{dir:'ltr'},slider),bars,
      h('small',null,L('0% הוא מגע העקב, וההנפה מתחילה בערך ב־62%. ערכים מקורבים מספרי לימוד, שמשתנים בין אנשים ומהירויות. הם לא נמדדו אצל הנבדקים.','0% is heel contact, and swing starts at about 62%. Approximate textbook values that vary between people and speeds. They were not measured on the participants.'))))),
    card(L('טבלת העצבים','Nerve table'),h('div.nerve-table',null,table([L('עצב','Nerve'),L('שורשים','Roots'),L('שרירים','Muscles'),L('תחושה','Sensation')],Object.entries(NERVES).map(([k,n])=>[say(n.name),h('span',{dir:'auto'},roots(k)),n.muscles.map(m=>say(MUSCLES[m].name)).join(', ')||(branches(k).some(b=>NERVES[b].muscles.length)?L('דרך ענפיו','Through its branches'):L('אין, תחושתי בלבד','None, sensory only')),say(n.skin)])))),
    h('div.notice',{style:'margin-top:16px'},h('p',null,L('תרשים סכמטי, לא בקנה מידה, שצויר עבור האפליקציה. הוא לא מציין היכן להניח אלקטרודות ולא שולח דבר למכשיר ה־TENS. לפני שימוש בו בתכנון גירוי נדרש אישור של המנחים או של איש מקצוע.','A schematic, not to scale, drawn for this app. It does not show where to place electrodes and sends nothing to the TENS device. Have it approved by the supervisors or a clinician before using it to plan stimulation.')),
      h('details',null,h('summary',null,L('מקורות','Sources')),h('ul',{dir:'ltr'},SOURCES.map(([t,u])=>h('li',null,h('a',{href:u,target:'_blank',rel:'noopener'},t)))))));
  paint();
}
