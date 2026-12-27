import {h,icon,badge,button,card,empty,choose,field,input,table,dialog,ask,busy,toast,row,tick} from '../ui.js';
import {L,num,qty,day,language} from '../i18n.js';
import {data,trial,video as videoOf,analysis,update,levelName,reviewName,reviewLevel,cloudState,cloudName,cloudLevel,protocolName,sessionOf,QUALITY_NAMES,GAIT_NAMES,kindName} from '../data.js';
import {specs,STAT_ROWS,statText,R_NOTE} from '../report.js';
import {chart} from '../charts.js';
import {analyseVideo} from '../pose.js';
import {POINTS,pointAt,readPose} from '../posemodel.js';
import {settings,change} from '../settings.js';
import {NERVES} from '../anatomy.js';
import {track,drawLimb,loadLimb,closeUp,lightOf,sourceText,angleText,shownNerves,TISSUES,NOTE} from '../limb.js';
import {NUMBER} from '../nerve-map.js';
import {makeMapped,mapState,mapOptions,mappedVideo,canMap} from '../mapped.js';
import {save} from '../files.js';
import {legFigure} from '../leg.js';
import {interpolator} from '../signal.js';
import {exportTrials,KINDS} from '../export.js';
import {enqueue} from '../cloud.js';
import {driveLink} from '../drive.js';
import {phaseName} from '../protocol.js';
import {setDraft} from '../experiment.js';
import {trialItem} from './dashboard.js';
import {go} from '../app.js';
export const SYNC_REASONS=()=>({'no-kicks':L('לא זוהו בעיטות','no kicks found'),video:L('חסר ניתוח וידאו בקטע','video analysis missing there'),flat:L('אין תנועה מספקת','not enough movement'),edge:L('ההיסט מחוץ לטווח החיפוש','offset beyond the search range'),weak:L('ההתאמה חלשה','weak match'),'not-marked':L('לא סומן','not marked')});
export async function runPose(t,{signal,progress}={}){
  const x=await analysis(t),s=settings();
  const pose=await analyseVideo(videoOf(t),x.raw.frames.video,{stride:Number(s.pose_stride),delegate:s.pose_delegate==='auto'?(t.meta.synthetic?'CPU':undefined):s.pose_delegate,signal,progress:p=>progress?.(p,'pose')});
  await update(t,{pose},{what:'pose',before:t.derived.pose?.model||null,after:`${pose.model}, ${pose.i.length} frames, ${pose.delegate}`});
  // The analysis is saved by now, so trouble with the second video never costs it.
  if(s.map_auto && canMap()) try{await makeMapped(t,{signal,progress:p=>progress?.(p,'map')})}
  catch(e){if(e.name==='AbortError') throw e;console.error(e);toast(L('הניתוח נשמר, אבל הסרטון הממופה לא נוצר: ','The analysis was saved, but the mapped video was not made: ')+e.message,'warn')}
}
export default async function(page,[id]){
  if(!id){
    const waiting=data.trials.filter(t=>t.derived.review?.status==='pending'),rest=data.trials.filter(t=>!waiting.includes(t)).slice(0,20);
    page.append(h('div.title',null,h('h1',null,L('בדיקת ניסוי','Experiment review'))),card(L('ממתינים לבדיקה','Awaiting review'),waiting.length?h('div.list',null,waiting.map(trialItem)):empty(L('אין ניסויים שממתינים לבדיקה.','No trials are waiting.'))),rest.length?card(L('כבר נבדקו','Already reviewed'),h('div.list',null,rest.map(trialItem))):'');
    return;
  }
  const t=trial(id);
  if(!t) return void page.append(empty(L('הניסוי לא נמצא.','Trial not found.')));
  const head=h('div.title');page.append(head);
  if(!t.take) return void page.append(card(id,h('p',null,L('העותק המקומי הוסר אחרי אימות בדרייב. כדי לנתח שוב, הורד את תיקיית הניסוי מהדרייב וייבא אותה במסך ההיסטוריה.','The local copy was removed after it was verified in Drive. To analyse again, download the trial folder from Drive and import it on the history screen.')),t.derived.cloud?.files?.['Raw/Video.mp4']?.url&&h('a',{href:t.derived.cloud.files['Raw/Video.mp4'].url,target:'_blank',rel:'noopener'},L('פתיחה בדרייב','Open in Drive'))));
  await loadLimb();
  let x=await analysis(t),row_=0,edit=false,pick=null,first=0,time=0,abort=null;
  const m=t.meta,times=x.raw.frames.video,stamps=x.raw.frames.t;

  // ---------- player ----------
  const url=URL.createObjectURL(videoOf(t)),v=h('video',{src:url,playsInline:true,preload:'auto'}),over=h('canvas'),player=h('div.player',null,v,over);
  v.muted=true;
  const seek=h('input',{type:'range',min:0,max:1000,value:0,'aria-label':L('מיקום בווידאו','Position')}),stamp=h('span.num.soft',{style:'min-width:120px'}),fig=h('div.leg',{style:'height:230px'}),leg=legFigure(fig),reading=h('div.stack',{style:'gap:6px'});
  leg.direction(m.walking_direction_in_image==='left');
  const show={points:true,map:!!t.derived.pose};
  let legAt=null,mapping=null,light;
  const which=h('div.row.which',{role:'group','aria-label':L('איזה סרטון להציג','Which video to show')}),maps=h('div'),keyAngle=h('b.num'),keySource=h('small'),keyBox=h('aside.key');
  const play=button('',()=>v.paused?v.play():v.pause(),{icon:'play',title:L('ניגון או עצירה','Play or pause'),name:'play'});
  v.onplay=v.onpause=()=>play.replaceChildren(icon(v.paused?'play':'pause'));
  const nearest=ms=>{let lo=0,hi=times.length-1;while(hi-lo>1){const k=(lo+hi)>>1;times[k]<=ms?lo=k:hi=k}return ms-times[lo]<times[hi]-ms?lo:hi};
  const toFrame=k=>{k=Math.max(0,Math.min(times.length-1,k));v.pause();v.currentTime=first+(times[k]+3)/1000};
  const toTime=ms=>{let k=0;const s=stamps;let lo=0,hi=s.length-1;while(hi-lo>1){k=(lo+hi)>>1;s[k]<=ms?lo=k:hi=k}toFrame(ms-s[lo]<s[hi]-ms?lo:hi)};
  let frame=0;
  const rowOf=k=>{const i=t.derived.pose?.i;if(!i) return -1;let lo=0,hi=i.length-1;while(lo<=hi){const q=(lo+hi)>>1;if(i[q]===k) return q;i[q]<k?lo=q+1:hi=q-1}return -1};
  const area=()=>{const W=player.clientWidth,H=player.clientHeight,r=(v.videoWidth||16)/(v.videoHeight||9),w=Math.min(W,H*r),g=w/r;return {x:(W-w)/2,y:(H-g)/2,w,h:g,W,H}};
  function overlay(){
    const k=devicePixelRatio||1,o=mapOptions(),full=area(),now=legAt?.(stamps[frame]),a=o.zoom && now && !edit?{...full,...closeUp(now,full)}:full,c=over.getContext('2d'),grow=a.w/full.w;
    v.style.transform=grow===1?'':`translate(${a.x-full.x*grow}px,${a.y-full.y*grow}px) scale(${grow})`;
    if(show.map && now){keyAngle.textContent=angleText(now);keySource.textContent=sourceText(now)}
    if(over.width!==Math.round(a.W*k)||over.height!==Math.round(a.H*k)){over.width=Math.round(a.W*k);over.height=Math.round(a.H*k)}
    c.setTransform(k,0,0,k,0,0);c.clearRect(0,0,a.W,a.H);
    if(show.map && legAt){light=lightOf(v,v.videoWidth,v.videoHeight,now,light);drawLimb(c,now,a,{...o,light},full);if(!edit) return}
    const r=rowOf(frame),pose=t.derived.pose;
    if(r<0||!show.points) return;
    for(const side of ['L','R']){
      const main=side===x.a.side,p=Object.fromEntries(POINTS.map(n=>[n,pointAt(pose,r,side,n)])),at=q=>[a.x+q.x*a.w,a.y+q.y*a.h];
      c.globalAlpha=main?1:.35;c.lineWidth=main?4:2.5;c.lineCap='round';
      for(const [q,w] of [['hip','knee'],['knee','ankle'],['ankle','heel'],['heel','toe'],['ankle','toe']]){
        if(p[q].c<.05||p[w].c<.05) continue;
        c.strokeStyle=main&&q==='knee'?x.a.video?.valid[r]?'#ff7ad5':'#ffb74d':'#4dd0e1';c.beginPath();c.moveTo(...at(p[q]));c.lineTo(...at(p[w]));c.stroke();
      }
      for(const n of POINTS){if(p[n].c<.05) continue;c.fillStyle=p[n].edited?'#ffd54f':p[n].c<settings().min_confidence?'#ff8a65':'#fff';c.strokeStyle='#06121d';c.lineWidth=1.5;c.beginPath();c.arc(...at(p[n]),main?edit?8:5:3.5,0,7);c.fill();c.stroke()}
    }
    c.globalAlpha=1;
  }
  const near=(x_,y)=>{const r=rowOf(frame),a=area();if(r<0) return null;let best=null,d=32;for(const n of ['knee','ankle']){const p=pointAt(t.derived.pose,r,x.a.side,n),q=Math.hypot(a.x+p.x*a.w-x_,a.y+p.y*a.h-y);if(q<d){d=q;best=n}}return best};
  let drag=null;
  const spot=e=>{const b=over.getBoundingClientRect(),a=area();return {px:e.clientX-b.left,py:e.clientY-b.top,x:(e.clientX-b.left-a.x)/a.w,y:(e.clientY-b.top-a.y)/a.h}};
  over.onpointerdown=e=>{const s=spot(e);drag=near(s.px,s.py);if(drag) over.setPointerCapture(e.pointerId)};
  over.onpointermove=e=>{if(!drag) return;const s=spot(e),pose=t.derived.pose;pose.edited={...pose.edited,[frame]:{...pose.edited?.[frame],[x.a.side+drag]:[Math.max(0,Math.min(1,s.x)),Math.max(0,Math.min(1,s.y))]}};overlay()};
  over.onpointerup=busy(async()=>{if(!drag) return;const n=drag;drag=null;await update(t,{pose:{...t.derived.pose}},{what:'pose-point',frame,point:x.a.side+n,after:t.derived.pose.edited[frame][x.a.side+n].map(q=>+q.toFixed(4))});await again()});

  let charts=[],imuAt,showing=0;
  function sync_(){
    time=stamps[frame]??times[frame]??0;
    const r=rowOf(frame),i=imuAt(time),vd=r>=0?x.a.video?.v[r]:NaN,why=r>=0?x.a.video?.why[r]:'',phase=(m.phases||[]).find(p=>time>=p.start_ms&&time<p.end_ms);
    leg.show(i);
    stamp.textContent=`${num(time/1000,2)} s · #${frame}`;
    if(document.activeElement!==seek) seek.value=times.length>1?frame/(times.length-1)*1000:0;
    const line=(n,q)=>h('div',null,h('small',null,n+' '),h('b.num',null,q));
    reading.replaceChildren(line('IMU',qty(i,'°')),line(L('וידאו','Video'),x.a.video?Number.isFinite(vd)?qty(vd,'°'):({confidence:L('ביטחון נמוך','low confidence'),length:L('אורך שוק חריג','odd shank length'),jump:L('קפיצה','jump'),time:L('אין זמן','no time')}[why]||'–'):L('לא נותח','not analysed')),
      line(L('הפרש','Difference'),qty(i-vd,'°')),line(L('שלב','Step'),phase?phaseName(phase.type):'–'));
    for(const c of charts) c.cursor(time);
    overlay();
  }
  const onFrame=(_,meta)=>{if(!alive) return;frame=nearest((meta.mediaTime-first)*1000);sync_();v.requestVideoFrameCallback?.(onFrame)};
  let alive=true;
  v.addEventListener('loadeddata',()=>{
    if(v.requestVideoFrameCallback){v.requestVideoFrameCallback((_,meta)=>{first=meta.mediaTime;onFrame(_,meta)});v.currentTime=.0001}
    else v.ontimeupdate=()=>{frame=nearest(v.currentTime*1000);sync_()};
  },{once:true});
  seek.oninput=()=>toFrame(Math.round(seek.value/1000*(times.length-1)));
  const speeds=choose('1',['0.1','0.25','0.5','1'].map(s=>[s,s+'×']),s=>v.playbackRate=Number(s),{'aria-label':L('מהירות ניגון','Playback speed')});
  const side=h('div.stack'),below=h('div.stack');
  const cinema=button('',()=>theatre(!screen_.classList.contains('cinema')),{icon:'expand',title:L('מסך מלא','Full screen'),name:'cinema'});
  const figures=h('div.figures',null,fig,reading),screen_=h('section.card.screen',null,which,h('div.stage',null,player,keyBox),
    h('div.controls',null,button('',()=>toFrame(frame-1),{icon:'back',title:L('פריים אחורה','Previous frame'),name:'prev'}),play,button('',()=>toFrame(frame+1),{icon:'next',title:L('פריים קדימה','Next frame'),name:'nextframe'}),seek,speeds,stamp,cinema));
  // Fills the window, and the whole screen where the browser allows it (not on an iPhone).
  function theatre(on){
    screen_.classList.toggle('cinema',on);cinema.replaceChildren(icon(on?'shrink':'expand'));cinema.title=on?L('יציאה ממסך מלא','Leave full screen'):L('מסך מלא','Full screen');
    if(on) screen_.requestFullscreen?.().catch(()=>{});else if(document.fullscreenElement) document.exitFullscreen();
  }
  screen_.onfullscreenchange=()=>{if(!document.fullscreenElement) theatre(false)};
  const keys=e=>{
    if(!alive || document.querySelector('dialog[open]') || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName) && e.key!=='Escape') return;
    if(e.key==='Escape' && screen_.classList.contains('cinema')) theatre(false);
    else if(e.key===' '){e.preventDefault();play.click()}else if(e.key==='ArrowLeft') toFrame(frame-1);else if(e.key==='ArrowRight') toFrame(frame+1);
  };
  document.addEventListener('keydown',keys);
  page.append(screen_,h('div.review',null,below,side));

  // ---------- panels ----------
  async function again(){x=await analysis(t);paint()}
  const poseState=h('div');
  async function detect(){
    if(m.synthetic) toast(L('זהו ציור ולא אדם. המודל לא נבנה לציורים, ולכן צפוי שהרבה פריימים ייפסלו.','This is a drawing, not a person. The model is not made for drawings, so many frames will be rejected.'),'warn');
    abort=new AbortController();
    const bar=h('progress',{max:1,value:0}),text=h('small',null,L('טוען את המודל','Loading the model'));
    let started=performance.now(),now='';
    poseState.replaceChildren(h('div.stack',{style:'gap:6px'},bar,text,button(L('ביטול','Cancel'),()=>abort.abort(),{icon:'x'})));
    try{
      await runPose(t,{signal:abort.signal,progress:(p,stage)=>{if(stage!==now){now=stage;started=performance.now()}bar.value=p;const left=(performance.now()-started)/p*(1-p)/1000;text.textContent=`${stage==='map'?L('יוצר את הסרטון הממופה','Making the mapped video'):L('מנתח את הווידאו','Analysing the video')} ${Math.round(p*100)}%`+(p>.03?` · ${L('נשארו בערך','about')} ${Math.ceil(left)} ${L('שנ׳','s left')}`:'')}});
      show.map=true;
      toast(L('הווידאו נותח במכשיר הזה.','The video was analysed on this device.'));
    }catch(e){if(e.name!=='AbortError') throw e}
    finally{abort=null;if(alive) await again()}
  }
  async function decide(status){
    const a=x.a;
    let reason='',notes=t.derived.review?.notes||'';
    const weak=status==='approved' && a.quality.level!=='pass',must=status==='rejected'||weak;
    const ok=await dialog({title:status==='approved'?L('אישור הניסוי','Approve the trial'):L('פסילת הניסוי','Reject the trial'),yes:status==='approved'?L('אישור','Approve'):L('פסילה','Reject'),danger:status==='rejected',body:h('div.stack',null,
      weak&&h('p.notice.warn',null,L(`בדיקת האיכות: ${levelName(a.quality.level)}. אפשר לאשר עם נימוק, והתוצאה תישאר מסומנת כך.`,`Quality check: ${levelName(a.quality.level)}. You may approve with a reason; the result stays marked.`)),
      status==='rejected'&&h('p',null,L('הקבצים נשמרים ולא נמחקים. הניסוי לא ייכלל בניתוח המשותף.','The files are kept, not deleted. The trial is left out of the combined analysis.')),
      field(must?L('סיבה (חובה)','Reason (required)'):L('סיבה','Reason'),h('input',{'data-name':'reason',oninput:e=>reason=e.target.value})),field(L('הערות','Notes'),h('textarea',{value:notes,oninput:e=>notes=e.target.value}))),ok:()=>must&&!reason.trim()?'!'+L('כתוב סיבה.','Write a reason.'):true});
    if(!ok) return;
    await update(t,{review:{status,reason:reason.trim(),notes,at:new Date().toISOString(),quality_at_decision:a.quality.level}},{what:'review',before:t.derived.review?.status,after:status+(reason?': '+reason:'')});
    if(status==='approved' && settings().upload_on_approve && driveLink() && !m.synthetic) enqueue(t.id);
    paint();
  }
  async function setSync(next,note){
    const old=x.a.sync;
    await update(t,{sync:next},{what:'sync',before:old?.ok?{method:old.method,offset_ms:old.offset_ms,drift_ms:old.drift_ms}:null,note});
    x=await analysis(t);
    const s=x.a.sync;t.derived.log.at(-1).after=s?.ok?{method:s.method,offset_ms:s.offset_ms,drift_ms:s.drift_ms}:null;
    await update(t,{log:t.derived.log});
    x=await analysis(t);paint();
  }
  const marks={start:{},end:{},...Object.fromEntries((t.derived.sync?.pairs||[]).map(p=>[p.place,{imu:p.imu,video:p.video}]))};
  function syncPanel(){
    const s=x.a.sync,rows=(s?.events||[]).map(e=>[e.place==='start'?L('תחילה','Start'):L('סוף','End'),e.ok?badge('pass',L('זוהה','Found')):badge('fail',SYNC_REASONS()[e.reason]||'–'),qty(e.lag,'ms'),num(e.r,3)]);
    const set=()=>{const p=['start','end'].filter(k=>Number.isFinite(marks[k].imu)&&Number.isFinite(marks[k].video)).map(k=>({place:k,...marks[k]}));if(!p.length) return toast(L('סמן לפחות אירוע אחד בשני האותות.','Mark at least one event in both signals.'),'warn');return setSync({mode:'manual',pairs:p})};
    const line=k=>h('div.item',null,h('b',{style:'min-width:52px'},k==='start'?L('תחילה','Start'):L('סוף','End')),button(`${L('וידאו','Video')}: ${Number.isFinite(marks[k].video)?num(marks[k].video/1000,3)+' s':L('סמן את הפריים','mark this frame')}`,()=>{marks[k].video=time;paint()},{name:'mark-video-'+k}),
      button(`IMU: ${Number.isFinite(marks[k].imu)?num(marks[k].imu/1000,3)+' s':L('בחר בגרף','pick on chart')}`,()=>{pick=k;paint();toast(L('לחץ בגרף ה־IMU על אותו אירוע.','Tap the same event on the IMU chart.'))},{kind:pick===k?'on':'',name:'mark-imu-'+k}));
    return h('details',{open:!s?.ok&&!!x.a.video,'data-panel':'sync'},h('summary',null,L('סנכרון','Synchronisation'),' ',s?.ok?badge(s.drift_known?'pass':'warn',`\u2066${num(s.offset_ms)} ms\u2069`+(s.drift_known?'':' · '+L('סחיפה לא ידועה','drift unknown'))):badge('na',L('לא נקבע','Not set'))),
      rows.length?table([L('בעיטות','Kicks'),L('מצב','State'),L('היסט','Offset'),L('התאמה (r)','Match (r)')],rows):h('p.soft',null,L('הסנכרון מחושב אחרי ניתוח הווידאו, לפי הבעיטות בלבד.','Sync is computed after the video analysis, from the kicks only.')),
      s?.ok&&h('p',null,`${L('סחיפת שעון','Clock drift')}: ${s.drift_known?qty(s.drift_ms_per_min,'ms/min'):L('לא ידועה, אין אירוע שני','unknown, no second event')}. RMSE: ${qty(x.a.before.rmse,'°',2)} ${L('לפני','before')}, ${qty(x.a.stats.rmse,'°',2)} ${L('אחרי','after')}.`),
      h('p.soft',null,L('סימון ידני: עצור בפריים של שיא הבעיטה, סמן, ואז לחץ על אותו שיא בגרף ה־IMU.','Manual marking: stop at the frame of the kick peak, mark it, then tap the same peak on the IMU chart.')),line('start'),line('end'),
      row(button(L('החלת הסימון','Apply marks'),busy(set),{kind:'primary',name:'apply-sync'}),t.derived.sync?.mode==='manual'&&button(L('חזרה לאוטומטי','Back to automatic'),busy(()=>setSync({mode:'auto'})),{icon:'repeat'})));
  }
  // ---------- original and mapped ----------
  function mapPanel(){
    const s=settings(),state=mapState(t,x),info=t.derived.mapped,color=k=>s.map_cords==='natural'?'#ead07c':NERVES[k].color,set=k=>v=>{change({[k]:v});overlay();mapPanel()};
    which.replaceChildren(...[[false,L('הסרטון המקורי','Original video')],[true,L('מיפוי אנטומיה ועצבים','Anatomy and nerve map')]].map(([v_,text])=>h('button',{type:'button',class:show.map===v_?'on':'','aria-pressed':String(show.map===v_),disabled:v_&&!legAt,'data-name':v_?'view-map':'view-original',onclick:()=>{show.map=v_;mapPanel();overlay()}},text)),
      legAt&&tick(s.map_zoom,L('תקריב על הרגל','Close-up of the leg'),set('map_zoom'),{'data-name':'map-zoom'})||'');
    // The key stands beside the picture, never on it. A nerve in the list can be pressed.
    keyBox.replaceChildren(...(show.map&&legAt?[h('div.key-angle',null,h('small',null,L('זווית השוק','Shank angle')),keyAngle,keySource),
      h('div.key-list',null,shownNerves().map(k=>h('button',{type:'button','aria-pressed':String(s.map_nerve===k),class:s.map_nerve && s.map_nerve!==k?'off':'','data-nerve':k,onclick:()=>set('map_nerve')(s.map_nerve===k?'':k)},h('i',{style:'--c:'+color(k)}),h('span',null,(s.map_numbers?NUMBER[k]+'. ':'')+L(NERVES[k].name.he,NERVES[k].name.en))))),
      ...(s.map_style==='tissue'?[h('div.key-tissue',null,TISSUES.map(([c_,n])=>h('span',null,h('i',{style:'--c:'+c_}),n())))]:[]),h('small',null,NOTE())]:[figures]));
    if(!legAt) return maps.replaceChildren(h('p.soft',{style:'margin:0'},L('המיפוי יופיע אחרי ניתוח הווידאו. הניתוח מוצא איפה הרגל בכל פריים.','The map appears after the video analysis, which finds the leg in every frame.')));
    const same=info && Object.entries(mapOptions()).every(([k,v_])=>info[k]===v_);
    const make=button(info?L('יצירה מחדש','Make again'):L('יצירת הסרטון הממופה','Make the mapped video'),busy(async()=>{
      const stop=new AbortController(),bar=h('progress',{max:1,value:0}),text=h('small',null,'0%');
      mapping=stop;
      line.replaceChildren(h('div.stack',{style:'gap:6px;width:100%'},bar,text,h('small',null,L('השאר את הדף פתוח ומוצג.','Keep this page open and visible.')),button(L('ביטול','Cancel'),()=>stop.abort(),{icon:'x'})));
      try{await makeMapped(t,{signal:stop.signal,progress:p=>{bar.value=p;text.textContent=Math.round(p*100)+'%'}});toast(L('הסרטון הממופה נשמר ליד המקור.','The mapped video was saved next to the original.'))}
      catch(e){if(e.name!=='AbortError') throw e}
      finally{mapping=null;if(alive) paint()}
    }),{kind:state==='ready' && same?'':'primary',icon:'body',name:'make-map',disabled:!!abort});
    const line=h('div.row',null,make,...(info?[button(L('הורדת הסרטון הממופה','Download the mapped video'),busy(async()=>save(await mappedVideo(t),t.id+'_anatomy_map.mp4')),{icon:'down',name:'get-map'})]:[]),button(L('הורדת המקור','Download the original'),()=>{const f=videoOf(t);save(f,t.id+(/webm/.test(f.type)?'.webm':'.mp4'))},{icon:'down',kind:'text',name:'get-original'}));
    maps.replaceChildren(...[h('div.grid',null,
        field(L('סגנון','Style'),choose(s.map_style,[['real',L('מציאותי','Lifelike')],['tissue',L('מפת רקמות','Tissue map')],['drawing',L('תרשים','Drawing')]],set('map_style'),{'data-name':'map-style'})),
        field(L('עצב מודגש','Highlighted nerve'),choose(s.map_nerve,[['',L('כל העצבים','All nerves')],...Object.entries(NERVES).map(([k,n])=>[k,L(n.name.he,n.name.en)])],set('map_nerve'),{'data-name':'map-nerve'})),
        field(L('צבע העצבים','Nerve colour'),choose(s.map_cords,[['key',L('צבע לכל עצב','One colour per nerve')],['natural',L('טבעי','Natural')]],set('map_cords'),{'data-name':'map-cords'})),
        field(L('עוצמת השכבה','Layer strength'),h('input',{type:'range',min:.3,max:1,step:.05,value:s.map_strength,'data-name':'map-strength',oninput:e=>{change({map_strength:Number(e.target.value)});overlay()},onchange:mapPanel}))),
      h('div.row',null,tick(s.map_arc,L('קשת הזווית על הרגל','Angle arc on the leg'),set('map_arc'),{'data-name':'map-arc'}),tick(s.map_numbers,L('מספרים על העצבים','Numbers on the nerves'),set('map_numbers'),{'data-name':'map-numbers'})),
      h('p',{style:'margin:10px 0'},info?state==='old'?badge('warn',L('הניתוח השתנה מאז. צור מחדש, הסרטון הישן לא ייכלל בייצוא.','The analysis changed since. Make it again; the old one is left out of exports.')):!same?badge('warn',L('הסרטון השמור נוצר בסגנון אחר','The saved video has a different style')):badge('pass',L('נשמר','Saved')+` \u2066${num(info.size/1e6,1)} MB\u2069`):badge('na',L('עוד לא נוצר קובץ','No file yet')),
        info&&state==='ready'?h('small',null,` ${L('הרגל זוהתה ב־','Leg found in ')}${num(info.frames_with_leg/info.frames*100,0)}% ${L('מהפריימים','of frames')}, ${num(info.frames_by_sensor/info.frames*100,0)}% ${L('לפי זווית החיישן','by the sensor angle')}.`):''),line,
      tick(s.map_auto,L('ליצור אוטומטית אחרי כל ניתוח וידאו','Make it automatically after every video analysis'),v_=>change({map_auto:v_}),{'data-name':'map-auto'}),
      h('small',null,x.a.sync?.ok?L('הטיית השוק מהחיישן, והמיקום בתמונה מניתוח הווידאו. העצבים והשרירים הם המחשה ולא זוהו אצל הנבדק. הסרטון המקורי לא משתנה.','The shank tilt is from the sensor and the place in the picture from the video analysis. Nerves and muscles are an illustration, not detected in the participant. The original is not changed.')
        :L('אין סנכרון מאומת, ולכן גם ההטיה היא מהווידאו ולא מהחיישן. העצבים והשרירים הם המחשה.','There is no verified sync, so the tilt is also from the video, not the sensor. Nerves and muscles are an illustration.'))].filter(Boolean));
  }
  function paint(){
    if(mapping) return;
    legAt=t.derived.pose?track(x,t.derived.pose):null;
    if(!legAt) show.map=false;
    const a=x.a,q=a.quality,pose=t.derived.pose,s=settings(),opened=[...side.querySelectorAll('details[open]')].map(d=>d.dataset.panel),scroll=scrollY;
    imuAt=interpolator(a.imu.tc,a.imu.v,50);
    head.replaceChildren(h('h1',null,h('span.num',null,m.person),` · ${L('ניסוי','Trial')} ${m.trial}`),m.synthetic&&badge('warn',L('נתונים סינתטיים','Synthetic data'))||'',badge(reviewLevel(t),reviewName(t)),badge(cloudLevel(cloudState(t)),cloudName(cloudState(t))),h('span.push'),
      button(L('אישור','Approve'),busy(()=>decide('approved')),{icon:'check',kind:'good',name:'approve'}),button(L('פסילה','Reject'),busy(()=>decide('rejected')),{icon:'x',name:'reject'}),
      button(L('חזרה על הניסוי','Repeat trial'),()=>{setDraft({subject:m.person,side:m.leg||'R',heading:m.walking_direction_in_image||'right',condition:m.condition||'',speed:m.walking_speed||'',rep:m.repetition||1,...(m.protocol&&data.protocols.some(p=>p.id===m.protocol.id)?{protocol:m.protocol.id}:{})});go('setup')},{icon:'repeat'}),
      h('p',null,`${day(m.started_at)} · ${L('מפגש','Session')} ${sessionOf(t)} · ${protocolName(m)} · ${L('רגל','Leg')} ${a.side==='L'?L('שמאל','left'):L('ימין','right')}`));
    poseState.replaceChildren(...[pose?h('p',{style:'margin:0 0 8px'},`${pose.model}. ${pose.i.length} ${L('פריימים','frames')}, ${qty(q.items.find(i=>i.key==='pose_valid').value,'%')} ${L('תקינים','valid')}.`):h('p.notice',null,L('הווידאו עוד לא נותח. הניתוח רץ במכשיר הזה והווידאו לא נשלח לשום מקום. במחשב זה מהיר יותר.','The video is not analysed yet. The analysis runs on this device and the video is not sent anywhere. A computer is faster.')),
      row(button(pose?L('ניתוח מחדש','Analyse again'):L('ניתוח הווידאו','Analyse the video'),busy(async()=>{if(pose && Object.keys(pose.edited||{}).length && !await ask(L('לנתח מחדש?','Analyse again?'),L('התיקונים הידניים יוחלפו.','Manual corrections will be replaced.'))) return;await detect()}),{kind:pose?'':'primary',icon:'body',name:'analyse'}),
        pose&&button(L('תיקון נקודות','Edit points'),()=>{edit=!edit;player.classList.toggle('editing',edit);v.pause();paint();if(edit) toast(L('גרור את הברך או הקרסול בפריים הזה.','Drag the knee or ankle in this frame.'))},{icon:'edit',kind:edit?'on':'',name:'edit-points'}),
        pose?.edited?.[frame]&&button(L('ביטול תיקון בפריים','Undo in this frame'),busy(async()=>{const e={...t.derived.pose.edited};delete e[frame];await update(t,{pose:{...t.derived.pose,edited:e}},{what:'pose-undo',frame});await again()}),{kind:'text'}),
        pose&&button(show.points?L('הסתרת נקודות','Hide points'):L('הצגת נקודות','Show points'),()=>{show.points=!show.points;overlay();paint()},{kind:'text'}),
        h('label.button',{style:'cursor:pointer'},icon('up'),L('ייבוא Pose.csv','Import Pose.csv'),h('input',{type:'file',accept:'.csv',hidden:true,onchange:async e=>{try{const f=e.target.files[0];if(!f) return;const p=readPose(await f.text(),f.name);await update(t,{pose:p},{what:'pose',after:'imported '+f.name});await again()}catch(z){toast(z.message,'bad')}}})))].filter(Boolean));
    side.replaceChildren(
      card(L('איכות הנתונים','Data quality'),h('div.row',{style:'margin-bottom:8px'},badge(q.level,levelName(q.level)),h('small',null,q.level==='na'?L('חלק מהבדיקות עוד לא אפשריות, ולכן הניסוי לא מוצג כתקין.','Some checks are not possible yet, so the trial is not shown as passed.'):L('ספים הנדסיים, ניתנים לשינוי בהגדרות','Engineering limits, editable in Settings'))),
        table([L('מדד','Measure'),L('ערך','Value'),''],q.items.map(i=>[QUALITY_NAMES[i.key](),qty(i.value,i.limit.unit,i.key==='pairs'?0:1),badge(i.level,levelName(i.level))])),
        h('small',null,`${L('דגימות שאבדו','Lost samples')}: ${a.imu.lost} · ${L('פריימים שלא נכללו','Frames excluded')}: ${qty(a.excluded,'%')}`),
        (m.warnings||[]).length?h('p.notice.warn',{style:'margin-top:10px'},m.warnings.join(' ')):'',m.recovery?h('p.notice.warn',null,L('ההקלטה שוחזרה אחרי שהדף נסגר.','Recovered after the page closed.')):''),
      card(L('סרטון עם אנטומיה ועצבים','Video with anatomy and nerves'),maps),
      card(L('ניתוח הווידאו','Video analysis'),poseState,
        h('details',{'data-panel':'leg',open:opened.includes('leg')},h('summary',null,L('רגל וקטע לניתוח','Leg and range')),h('div.grid',null,field(L('הרגל בווידאו','Leg in the video'),choose(a.side,[['R',L('ימין','Right')],['L',L('שמאל','Left')]],async w=>{await update(t,{leg:w},{what:'leg',before:a.side,after:w});await again()}))),
          h('p.soft',{style:'margin-top:8px'},`${L('נותח','Analysed')}: ${a.windows.map(w=>`\u2066${num(w[0]/1000)}–${num(w[1]/1000)} s\u2069`).join(', ')||'–'}. ${L('גרור בגרף המשותף כדי לבחור קטע.','Drag on the combined chart to choose a range.')}`),
          t.derived.range&&button(L('ביטול הקטע','Clear range'),busy(async()=>{await update(t,{range:undefined},{what:'range',before:t.derived.range,after:null});await again()}),{icon:'x',name:'clear-range'})),
        syncPanel()),
      card(L('הסכמה: IMU פחות וידאו','Agreement: IMU minus video'),a.stats.n>2?h('div',null,table([L('מדד','Measure'),L('ערך','Value')],STAT_ROWS().map(([k,n,u])=>[n,statText(a.stats,k,u)])),h('small',null,R_NOTE())):h('p.soft',null,!pose?L('נדרש ניתוח וידאו.','Needs the video analysis.'):L('אין סנכרון מאומת, ולכן לא מוצגים מדדי שגיאה.','No verified sync, so no error values are shown.')),
        h('div.row',{style:'margin-top:10px'},button(L('ניתוח מלא','Full analysis'),()=>go('analysis/'+encodeURIComponent(t.id)),{icon:'chart'}),choose('',[['',L('ייצוא','Export')],...KINDS()],async(k,el)=>{el.value='';if(k) await busy(()=>exportTrials([t],k))()},{style:'width:auto','data-name':'export'}))));
    for(const d of side.querySelectorAll('details')) if(opened.includes(d.dataset.panel)) d.open=true;
    const sel=async r=>{await update(t,{range:r.map(Math.round)},{what:'range',before:t.derived.range||null,after:r.map(Math.round)});await again()};
    const jump=ms=>toTime(ms),pickImu=ms=>{if(!pick) return jump(ms);const s=a.sync;marks[pick].imu=s?.ok?(ms-s.offset_ms+s.drift*s.reference_ms)/(1+s.drift):ms;pick=null;paint()};
    charts=[chart(specs.overlay(t,a),{height:250,onSeek:jump,onSelect:sel,name:t.id+'_overlay'}),chart(specs.imu(t,a),{height:190,onSeek:pickImu,name:t.id+'_imu'}),...(a.video?[chart(specs.video(t,a),{height:190,onSeek:jump,name:t.id+'_video'})]:[])];
    if(t.derived.range) charts[0].select(t.derived.range);
    const events=[...(m.events||[]).map((e,i)=>[e.t_ms,L('אירוע ','Event ')+(i+1),e.label]),...(m.notes_timed||[]).map(e=>[e.t_ms,L('הערה','Note'),e.text]),...a.imu.gaps.map(([p,r])=>[p,L('נתונים חסרים','Missing data'),qty(r-p,'ms',0)])].sort((p,r)=>p[0]-r[0]);
    below.replaceChildren(card('',...charts),h('div.cols',null,card(L('אירועים, הערות ונתונים חסרים','Events, notes and missing data'),m.notes?h('p',null,m.notes):'',events.length?h('div.list',null,events.map(([ms,n,d])=>h('div.item',null,button(`\u2066${num(ms/1000,2)} s\u2069`,()=>jump(ms),{kind:'text'}),h('div.grow',null,h('b',null,n),h('small',null,d||''))))):h('p.soft',null,L('אין.','None.'))),
      card(L('יומן שינויים','Change history'),(t.derived.log||[]).length?h('div.list',null,[...t.derived.log].reverse().slice(0,30).map(l=>h('div.item',null,h('small.num',null,day(l.at)),h('div.grow',null,h('b',null,l.what+(l.frame!==undefined?` #${l.frame}`:'')),h('small',{dir:'auto'},[l.before,l.after].map(z=>z===null||z===undefined?'–':typeof z==='object'?JSON.stringify(z,(k,n)=>typeof n==='number'?+n.toFixed(3):n):String(z)).join(' → ')))))):h('p.soft',null,L('אין שינויים. קובצי המקור נשמרים תמיד כמו שהוקלטו.','No changes. The source files always stay as recorded.')))));
    mapPanel();sync_();scrollTo(0,scroll);
  }
  paint();
  const resize=new ResizeObserver(overlay);resize.observe(player);
  return ()=>{alive=false;document.removeEventListener('keydown',keys);if(document.fullscreenElement) document.exitFullscreen();abort?.abort();mapping?.abort();resize.disconnect();v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(url)};
}
