// Upload to Google Drive through the team's own Apps Script (drive/Code.gs). No Google key is stored in the app's
// source: the connection line is typed by the researcher and kept only in this browser.
import {sha256} from './files.js';
import {L} from './i18n.js';
const CHUNK=8*1024*1024; // multiple of 256 KiB, as Drive requires
const KEY='gait-drive-link'; // same key as the first app, so an existing connection is kept
export const NEEDS=2;
export const driveLink=()=>localStorage.getItem(KEY)||'';
export const validLink=link=>/^https:\/\/script\.google\.com\/(a\/)?macros\/.+\/exec#[\w-]{16,}$/.test(link);
export function setDriveLink(link){link?localStorage.setItem(KEY,link):localStorage.removeItem(KEY)}

const explain=code=>({
  KEY:L('מפתח החיבור לא תואם. העתק שוב את שורת החיבור.','The connection key does not match. Copy the connection line again.'),
  CONFLICT:L('בדרייב כבר יש קובץ גולמי בשם הזה עם תוכן שונה. הוא לא נדרס.','Drive already has a raw file with this name and different content. It was not overwritten.'),
  EXPIRED:L('ההעלאה פגה. נסה שוב.','The upload expired. Try again.'),
  'מפתח החיבור לא תואם':L('מפתח החיבור לא תואם. העתק שוב את שורת החיבור.','The connection key does not match. Copy the connection line again.')}[code]||code);
async function call(body){
  const [url,key]=driveLink().split('#');
  let r;
  // text/plain avoids a CORS preflight, which Apps Script cannot answer.
  try{r=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({key,...body})})}
  catch{throw Error(L('אין תשובה מהדרייב. בדוק את הרשת.','No answer from Drive. Check the network.'))}
  if(!r.ok) throw Error('HTTP '+r.status);
  const text=await r.text();
  let answer;
  try{answer=JSON.parse(text)}catch{throw Object.assign(Error(L('הסקריפט לא ענה כצפוי. בפריסה בחר Who has access: Anyone.','Unexpected answer from the script. Deploy it with Who has access: Anyone.')),{final:true})}
  if(answer.error) throw Object.assign(Error(explain(answer.error)),{final:true,code:answer.error});
  return answer;
}
export async function testDrive(){
  const a=await call({action:'hello'});
  if(!(a.version>=NEEDS)) throw Object.assign(Error(L('בדרייב מותקן הסקריפט של האפליקציה הקודמת. החלף אותו ב־drive/Code.gs החדש ופרוס גרסה חדשה (מדריך הדרייב).','The script of the previous app is installed. Replace it with the new drive/Code.gs and deploy a new version (Drive guide).')),{old:true});
  return a;
}
const base64=blob=>new Promise((ok,fail)=>{
  const r=new FileReader();
  r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));
  r.onerror=()=>fail(r.error);
  r.readAsDataURL(blob);
});
// Uploads one file and checks the SHA-256 that Drive computed. Returns {file, sha256, size, verified, url}.
export async function uploadFile({path,name,blob,replace=false},progress=()=>{}){
  const total=blob.size,hash=await sha256(blob,p=>progress(p*.1));
  const started=await call({action:'start',path,name,type:(blob.type||'application/octet-stream').split(';')[0],total,sha256:hash,replace});
  let done=started.exists?started:null,sent=0,failures=0;
  while(!done){
    try{
      const answer=await call({action:'part',upload:started.upload,total,from:sent,data:await base64(blob.slice(sent,sent+CHUNK))});
      if(answer.done){done=answer;break}
      sent=answer.next;failures=0;
      progress(.1+sent/total*.9);
    }catch(e){
      if(e.final || ++failures>4) throw e;
      await new Promise(r=>setTimeout(r,1000*2**failures));
      // The part may have landed although the answer was lost.
      const state=await call({action:'state',upload:started.upload,total}).catch(()=>null);
      if(state?.done) done=state;
      else if(state) sent=state.next;
    }
  }
  if(!done.sha256) for(let i=0;i<4 && !done.sha256;i++){ // Drive may need a moment to compute it
    await new Promise(r=>setTimeout(r,1500));
    done={...done,...await call({action:'check',file:done.file})};
  }
  progress(1);
  if(done.size!==total || done.sha256 && done.sha256!==hash) throw Error(L('הקובץ בדרייב שונה מהמקור.','The file in Drive differs from the original.'));
  return {file:done.file,url:done.url,size:total,sha256:hash,verified:done.sha256===hash,at:new Date().toISOString()};
}
// Asks Drive again, used before a local copy may be deleted.
export async function stillThere(entry){
  const now=await call({action:'check',file:entry.file});
  return !now.missing && now.sha256===entry.sha256 && now.size===entry.size;
}
