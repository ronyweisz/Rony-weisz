// Works offline after the first load. Online, the newest files always win.
const CACHE='gaitlab-2.5.0',BIG='gaitlab-pose-0.10.21';
const FILES=['./','index.html','style.css','manifest.webmanifest','192.png','512.png','demo.mp4','assets/shank.webp','assets/shank-tissue.webp','assets/leg.webp','assets/leg-tissue.webp','assets/heel-raise.webp','assets/LICENSE-anatomy.txt','assets/system.bin','assets/LICENSE-system.txt','vendor/three/three.js',
  ...['analysis','anatomy','app','bus','camera','center','charts','cloud','data','demo','demo-model','draw-walker','drive','experiment','export','feedback','files','gait','heel-raise','i18n','leg','limb','mapped','mp4','nerve-map','pose','posemodel','protocol','recorder','reel','report','sensor','settings','signal','stats','store','sync','system-scene','system-sim','timing','ui','warp'].map(f=>`js/${f}.js`),
  ...['analysis','anatomy','calibrate','cloud','dashboard','history','live','review','settings','setup','subjects','system'].map(f=>`js/screens/${f}.js`)];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>/^(gait-recorder|gaitlab)/.test(x) && x!==CACHE && x!==BIG).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET' || u.origin!==location.origin) return;
  if(u.pathname.includes('/vendor/')){ // large and fixed: kept from the install or from the first use
    e.respondWith(caches.open(BIG).then(async c=>await caches.match(e.request)||fetch(e.request).then(r=>{if(r.ok) c.put(e.request,r.clone());return r})));
    return;
  }
  e.respondWith(fetch(e.request).then(r=>{
    if(r.status===200){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}
    return r;
  }).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
