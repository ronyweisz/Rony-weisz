import http from 'node:http';
import {readFile} from 'node:fs/promises';

// The browser owns BLE. This optional loopback server only serves the dashboard.
const html = await readFile(new URL('./index.html', import.meta.url));
http.createServer((req,res)=>{
  if(req.method !== 'GET' || !['/', '/index.html'].includes(req.url)){
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end(html);
}).listen(8765,'127.0.0.1',()=>console.log('IMU live: http://127.0.0.1:8765'));
