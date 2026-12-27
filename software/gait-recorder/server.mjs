// הרצה במחשב: node server.mjs ואז http://localhost:8080
import http from 'node:http';
import {readFile} from 'node:fs/promises';
const types={html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',webmanifest:'application/manifest+json'};
http.createServer(async(req,res)=>{
  const name=new URL(req.url,'http://x').pathname.slice(1)||'index.html';
  try{
    if(!/^[\w-]+\.(html|js|css|png|webmanifest)$/.test(name)) throw 0;
    const body=await readFile(new URL(name,import.meta.url));
    res.writeHead(200,{'Content-Type':types[name.split('.').pop()]+';charset=utf-8','Cache-Control':'no-store'}).end(body);
  }catch{res.writeHead(404).end()}
}).listen(process.env.PORT||8080,'127.0.0.1',()=>console.log('http://localhost:'+(process.env.PORT||8080)));
