// Every text is written in both languages where it is used: L('עברית','English').
let lang='he';
export const L=(he,en)=>lang==='he'?he:en;
export const language=()=>lang;
export function setLanguage(next){
  lang=next==='en'?'en':'he';
  if(globalThis.document){document.documentElement.lang=lang;document.documentElement.dir=lang==='he'?'rtl':'ltr'}
}
export const num=(x,digits=1)=>Number.isFinite(x)?x.toFixed(digits).replace('-','\u2212'):'–';
// A number with its unit, kept left-to-right inside Hebrew text.
export const qty=(x,unit='',digits=1)=>'\u2066'+num(x,digits)+(unit && Number.isFinite(x)?(/^[°%]/.test(unit)?'':' ')+unit:'')+'\u2069';
export const day=(iso,time=true)=>iso?new Date(iso).toLocaleString(lang==='he'?'he-IL':'en-GB',time?{dateStyle:'short',timeStyle:'short'}:{dateStyle:'short'}):'–';
export const bytes=n=>n>=1e9?qty(n/1e9,'GB'):n>=1e6?qty(n/1e6,'MB'):qty(n/1e3,'KB',0);

// The device's own date and time, written like an ISO time.
export const localIso=(d=new Date())=>new Date(d-d.getTimezoneOffset()*6e4).toISOString();
