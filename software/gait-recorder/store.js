// שמירה מקומית ב-IndexedDB. כל שנייה של הקלטה נכתבת מיד, כדי שקריסה לא תמחק ניסוי.
function open(){
  return new Promise((ok,fail)=>{
    const r=indexedDB.open('gait-recorder',1);
    r.onupgradeneeded=()=>{
      r.result.createObjectStore('takes',{keyPath:'id'});
      r.result.createObjectStore('parts',{keyPath:['id','n']});
    };
    r.onsuccess=()=>ok(r.result);
    r.onerror=()=>fail(r.error);
  });
}
async function run(store,mode,work){
  const db=await open();
  return new Promise((ok,fail)=>{
    const tx=db.transaction(store,mode),op=work(tx.objectStore(store));
    tx.oncomplete=()=>{db.close();ok(op?.result)};
    tx.onabort=tx.onerror=()=>{db.close();fail(tx.error)};
  });
}
const range=id=>IDBKeyRange.bound([id,0],[id,Infinity]);
export const saveTake=take=>run('takes','readwrite',s=>s.put(take));
export const allTakes=()=>run('takes','readonly',s=>s.getAll());
export const deleteTake=id=>run('takes','readwrite',s=>s.delete(id));
export const savePart=part=>run('parts','readwrite',s=>s.put(part));
export const partsOf=id=>run('parts','readonly',s=>s.getAll(range(id)));
export const deleteParts=id=>run('parts','readwrite',s=>s.delete(range(id)));
export const partIds=async()=>[...new Set((await run('parts','readonly',s=>s.getAllKeys())).map(k=>k[0]))];
