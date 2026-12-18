/** Standalone preview for the prebuilt release. No npm dependencies needed.
 * It binds ONLY to localhost and serves only files inside dist.
 */
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {stat,realpath} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {execFile} from 'node:child_process';
const base=fileURLToPath(new URL('../dist/',import.meta.url));
const root=await realpath(base).catch(()=>null);
if(!root){console.error('Falta dist. Executa npm ci i npm run build.');process.exit(1);}
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const port=4174,host='127.0.0.1',url=`http://${host}:${port}/`;
const server=http.createServer(async(req,res)=>{
  try{
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
    const raw=decodeURIComponent(new URL(req.url,url).pathname);
    if(raw.includes('\\')||raw.includes('\0')){res.writeHead(400);res.end();return;}
    const candidate=path.resolve(root,'.'+(raw==='/'?'/index.html':raw));
    if(!candidate.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
    const actual=await realpath(candidate).catch(()=>null);
    if(!actual||!actual.startsWith(root+path.sep)){res.writeHead(404);res.end();return;}
    const info=await stat(actual);
    if(!info.isFile()){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':types[path.extname(actual).toLowerCase()]??'application/octet-stream','Content-Length':info.size,'Cache-Control':'no-store','X-The-Archive-Version':'4.0.5','X-Content-Type-Options':'nosniff'});
    if(req.method==='HEAD'){res.end();return;}
    createReadStream(actual).on('error',()=>res.destroy()).pipe(res);
  }catch{if(!res.headersSent)res.writeHead(400);res.end();}
});
server.on('error',error=>{console.error('No s’ha pogut iniciar The Archive V4.0.5:',error.message);if(error.code==='EADDRINUSE')console.error('Port 4174 ocupat. Tanca el servidor de la prova anterior abans de continuar.');process.exit(1);});
server.listen(port,host,()=>{
  console.log('The Archive V4.0.5 — '+url+'\nTanca aquesta finestra o prem Ctrl+C per aturar el servidor.');
  if(process.argv.includes('--open')&&process.platform==='win32')execFile('rundll32.exe',['url.dll,FileProtocolHandler',url+'?rev=4.0.5'],()=>{});
});
