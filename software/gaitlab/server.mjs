// On a computer: node server.mjs, then open http://127.0.0.1:8080
import http from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {extname,join,normalize,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url)),port=Number(process.env.PORT)||8080;
const types={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.png':'image/png','.webp':'image/webp','.txt':'text/plain;charset=utf-8','.svg':'image/svg+xml',
  '.webmanifest':'application/manifest+json','.wasm':'application/wasm','.task':'application/octet-stream','.mp4':'video/mp4','.bin':'application/octet-stream','.md':'text/markdown;charset=utf-8'};
http.createServer(async(req,res)=>{
  try{
    const name=decodeURIComponent(new URL(req.url,'http://x').pathname),file=normalize(join(root,name.endsWith('/')?name+'index.html':name)),type=types[extname(file)];
    if(!file.startsWith(root) || !type || file.slice(root.length).split(sep).some(p=>p.startsWith('.'))) throw 0;
    const s=await stat(file);
    if(!s.isFile()) throw 0;
    res.writeHead(200,{'Content-Type':type,'Content-Length':s.size,'Cache-Control':'no-cache'});
    req.method==='HEAD'?res.end():createReadStream(file).pipe(res);
  }catch{res.writeHead(404).end()}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port));
