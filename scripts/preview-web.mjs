import {createServer,request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildWeb,previewBackendOrigin} from './build-web.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.glb':'model/gltf-binary','.mp3':'audio/mpeg'};
export function createWebPreview({directory=path.join(root,'.vercel/output/static'),apiTarget=''}={}){
  return createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost');
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-cache');
    if(url.pathname==='/api'||url.pathname.startsWith('/api/')){
      res.setHeader('Cache-Control','private, no-store');
      const target=typeof apiTarget==='function'?apiTarget():apiTarget;
      if(target){
        // Local verification of the same-origin reverse proxy; never included in static output.
        try{
          const headers={...req.headers};delete headers.host;delete headers.connection;
          // Keep the original local origin paired with its Host for the backend's
          // CSRF checks. Never rewrite or strip Origin to make a request pass.
          if(['127.0.0.1','localhost','[::1]'].includes(new URL(target).hostname)){
            const host=new URL('http://'+(req.headers.host||''));
            if(!['localhost','127.0.0.1','[::1]'].includes(host.hostname)){res.writeHead(403);res.end();return;}
            headers.host=host.host;
          }
          // Node fetch overwrites Host, so use the HTTP client and stream files
          // through without buffering an entire book or study in the preview.
          const endpoint=new URL(url.pathname+url.search,target);
          await new Promise((resolve,reject)=>{
            const forward=(endpoint.protocol==='https:'?httpsRequest:httpRequest)(endpoint,{method:req.method,headers,timeout:30000},response=>{
              res.statusCode=response.statusCode;
              for(const key of ['content-type','content-disposition','content-length','content-encoding','x-book-format','location','set-cookie'])if(response.headers[key])res.setHeader(key,response.headers[key]);
              response.on('error',reject);response.on('end',resolve);response.pipe(res);
            });
            forward.on('error',reject);forward.on('timeout',()=>forward.destroy(Error('timeout')));
            req.on('aborted',()=>forward.destroy());req.pipe(forward);
          });return;
        }catch{if(res.headersSent)res.destroy();else{res.writeHead(502,{'Content-Type':'application/json'});res.end('{"error":"后台服务暂时不可用","code":"network"}');}return;}
      }
      res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"此站点暂未连接在线服务。","code":"service-unavailable"}');return;
    }
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});res.end();return;}
    try{
      const relative=decodeURIComponent(url.pathname).replace(/^\//,'')||'index.html';
      const filename=path.resolve(directory,relative),base=path.resolve(directory)+path.sep;
      if(!filename.startsWith(base)||relative.split('/').some(p=>p.startsWith('.'))||(await stat(filename)).isDirectory())throw Error();
      const bytes=await readFile(filename);res.setHeader('Content-Type',types[path.extname(filename)]||'application/octet-stream');res.end(req.method==='HEAD'?undefined:bytes);
    }catch{res.writeHead(404,{'Content-Type':'text/html; charset=utf-8'});res.end('<!doctype html><html lang="zh-CN"><title>Barden</title><a href="/">回到书房</a></html>');}
  });
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.BARDEN_WEB_PORT||4182);
  const args=process.argv.slice(2);
  if(args.length&&!(args.length===2&&args[0]==='--backend'))throw Error('用法：npm run preview:web [-- --backend http://127.0.0.1:4180]');
  const apiTarget=args.length?previewBackendOrigin(args[1]):'';
  let directory=path.join(root,'.vercel/output/static');
  if(apiTarget){
    const response=await fetch(apiTarget+'/api/auth/session',{signal:AbortSignal.timeout(3000)});
    if(!response.ok||(await response.json()).enabled!==true)throw Error('请先启动 Barden 账号后台，再打开联网预览。');
    ({staticDir:directory}=await buildWeb({destination:path.join(root,'.web-preview'),backend:'',previewBackend:apiTarget}));
  }
  await stat(path.join(directory,'index.html'));
  createWebPreview({directory,apiTarget}).listen(port,'127.0.0.1',()=>console.log('Barden web preview: http://localhost:'+port+(apiTarget?'（已连接本机后台）':'')));
}
