// Experiment protocols. A copy of the protocol is stored inside every trial, so later edits never change past trials.
import {L} from './i18n.js';
export const PHASES={ // type -> name, does it enter the validation analysis
  stand:{name:()=>L('עמידה','Standing'),analysed:false},
  sync:{name:()=>L('בעיטות סנכרון','Sync kicks'),analysed:false},
  walk:{name:()=>L('הליכה','Walking'),analysed:true},
  turn:{name:()=>L('סיבוב','Turn'),analysed:false},
  rest:{name:()=>L('מנוחה','Rest'),analysed:false},
  other:{name:()=>L('אחר','Other'),analysed:true}
};
export const defaultProtocol=()=>({
  id:'validation-walk',version:1,builtin:true,
  name:{he:'הליכת ולידציה',en:'Validation walk'},
  condition:'',speed:'',sensor_position:'',camera_position:'',
  reps:1,rest_s:60,
  notes:{he:'צילום מהצד, 90°, כ־3 מ׳, על חצובה, 60fps.',en:'Side view, 90°, about 3 m, tripod, 60 fps.'},
  steps:[
    {type:'stand',seconds:2,note:{he:'עמידה ישרה בלי תנועה',en:'Stand straight and still'}},
    {type:'sync',seconds:5,note:{he:'שלוש בעיטות קצרות, ואז עמידה',en:'Three short kicks, then stand'}},
    {type:'walk',seconds:0,note:{he:'הליכה רגילה בניצב למצלמה',en:'Walk normally, square to the camera'}},
    {type:'sync',seconds:5,note:{he:'עצירה ושלוש בעיטות נוספות',en:'Stop and kick three more times'}}
  ]});
// Text fields may be a string typed by the researcher or {he,en}.
export const words=x=>x && typeof x==='object'?L(x.he,x.en):x||'';
export const phaseName=type=>(PHASES[type]||PHASES.other).name();
export const plannedSeconds=p=>p.steps.reduce((s,x)=>s+(x.seconds||0),0);
export function checkProtocol(p){
  const bad=[];
  if(!words(p.name).trim()) bad.push(L('חסר שם לפרוטוקול.','The protocol needs a name.'));
  if(!p.steps.length) bad.push(L('נדרש לפחות שלב אחד.','At least one step is needed.'));
  if(p.steps.some(s=>!(s.seconds>=0 && s.seconds<=600))) bad.push(L('משך שלב הוא 0 עד 600 שניות.','A step lasts 0 to 600 seconds.'));
  if(!(p.reps>=1 && p.reps<=50)) bad.push(L('מספר החזרות הוא 1 עד 50.','Repetitions must be 1 to 50.'));
  return bad;
}
export const syncSteps=p=>p.steps.filter(s=>s.type==='sync').length;
