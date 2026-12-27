// Local storage in IndexedDB.
//   takes   raw trials: {id, meta, files:[[name, blob]]}. Written once, never changed by analysis.
//   parts   one-second pieces of a running recording, for recovery.
//   derived everything computed or decided later: review, pose, sync, cloud state. One row per trial.
//   mapped  the video with the anatomy map, {id, blob}. Can always be made again from the takes and derived rows.
//   subjects, protocols
// The database name and the first two stores are those of the first recorder app,
// so its recordings open here without any conversion.
const NAME='gait-recorder',VERSION=3;
function open(){
  return new Promise((ok,fail)=>{
    const r=indexedDB.open(NAME,VERSION);
    r.onupgradeneeded=()=>{
      const has=n=>r.result.objectStoreNames.contains(n);
      if(!has('takes')) r.result.createObjectStore('takes',{keyPath:'id'});
      if(!has('parts')) r.result.createObjectStore('parts',{keyPath:['id','n']});
      for(const n of ['derived','subjects','protocols','mapped']) if(!has(n)) r.result.createObjectStore(n,{keyPath:'id'});
    };
    r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result)};
    r.onerror=()=>fail(r.error);
    r.onblocked=()=>fail(Error('GaitLab is open in another tab with an older version. Close it and reload.'));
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
export const all=store=>run(store,'readonly',s=>s.getAll());
export const get=(store,id)=>run(store,'readonly',s=>s.get(id));
export const put=(store,row)=>run(store,'readwrite',s=>s.put(row));
export const remove=(store,id)=>run(store,'readwrite',s=>s.delete(id));
// A raw trial is only ever added. Adding an existing id fails instead of overwriting it.
export const addTake=take=>run('takes','readwrite',s=>s.add(take));

const range=id=>IDBKeyRange.bound([id,0],[id,Infinity]);
export const savePart=part=>run('parts','readwrite',s=>s.put(part));
export const partsOf=id=>run('parts','readonly',s=>s.getAll(range(id)));
export const deleteParts=id=>run('parts','readwrite',s=>s.delete(range(id)));
export const partIds=async()=>[...new Set((await run('parts','readonly',s=>s.getAllKeys())).map(k=>k[0]))];
export async function space(){
  const e=await navigator.storage?.estimate?.().catch(()=>null);
  return e?.quota?{free:e.quota-e.usage,used:e.usage}:null;
}
