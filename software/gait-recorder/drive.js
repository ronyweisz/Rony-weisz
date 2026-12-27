// העלאה לדרייב דרך סקריפט Apps Script פרטי של המשתמש (drive/Code.gs).
const CHUNK=8*1024*1024; // multiple of 256 KiB, as Drive requires
const KEY='gait-drive-link';
export const driveLink=()=>localStorage.getItem(KEY)||'';
export const validLink=link=>/^https:\/\/script\.google\.com\/(a\/)?macros\/.+\/exec#[\w-]{16,}$/.test(link);
export function setDriveLink(link){link?localStorage.setItem(KEY,link):localStorage.removeItem(KEY)}

async function call(body){
  const [url,key]=driveLink().split('#');
  // text/plain avoids a CORS preflight, which Apps Script cannot answer.
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({key,...body})});
  if(!r.ok) throw Error('HTTP '+r.status);
  const answer=await r.json();
  if(answer.error) throw Object.assign(Error(answer.error),{final:true});
  return answer;
}
export const testDrive=()=>call({action:'hello'});

const base64=blob=>new Promise((ok,fail)=>{
  const r=new FileReader();
  r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));
  r.onerror=()=>fail(r.error);
  r.readAsDataURL(blob);
});

async function uploadFile(folder,name,blob,progress){
  const total=blob.size;
  const {upload}=await call({action:'start',folder,name,type:blob.type.split(';')[0],total});
  let sent=0,failures=0;
  while(true){
    try{
      const part=blob.slice(sent,sent+CHUNK);
      const answer=await call({action:'part',upload,total,from:sent,data:await base64(part)});
      if(answer.done) return progress(total);
      sent=answer.next;
      failures=0;
      progress(sent);
    }catch(e){
      if(e.final || ++failures>4) throw e;
      await new Promise(r=>setTimeout(r,1000*2**failures));
      // The part may have landed although the answer was lost.
      const state=await call({action:'state',upload,total}).catch(()=>null);
      if(state?.done) return progress(total);
      if(state) sent=state.next;
    }
  }
}

// files: [[name, blob]]. Skips names already in done, so a retry continues.
export async function uploadTake(folder,files,done,progress){
  const total=files.reduce((s,f)=>s+f[1].size,0);
  let before=0;
  for(const [name,blob] of files){
    if(!done.includes(name)){
      await uploadFile(folder,name,blob,sent=>progress((before+sent)/total));
      done.push(name);
    }
    before+=blob.size;
    progress(before/total);
  }
}
