const cacheName='imu-shell-1';
const paths=['./','./app.js','./frames.js','./192.png','./512.png','./manifest.webmanifest'];
const urls=paths.map(path=>new URL(path,self.registration.scope).href);
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(urls))));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET' || !urls.includes(event.request.url)) return;
  event.respondWith(fetch(event.request).catch(()=>caches.match(event.request)));
});
