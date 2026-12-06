import {cp,mkdir,readFile,writeFile,readdir,lstat,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
export function backendOrigin(value=''){
  if(!value.trim())return '';
  let url;try{url=new URL(value);}catch{throw Error('BARDEN_BACKEND_ORIGIN 必须是 HTTPS 服务地址。');}
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!url.hostname.includes('.')||/^[\d.]+$/.test(url.hostname)||url.hostname.endsWith('.local')||url.hostname.endsWith('.localhost'))throw Error('BARDEN_BACKEND_ORIGIN 只接受无路径、无凭据的公网 HTTPS 地址。');
  return url.origin;
}
export function previewBackendOrigin(value){
  let url;try{url=new URL(value);}catch{throw Error('预览后台需要本机 HTTP 地址。');}
  if(url.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('预览后台只接受无路径、无凭据的本机 HTTP 地址。');
  return url.origin;
}
export function webRoutes(backend=''){
  return [
    {src:'/(.*)',headers:{'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'},continue:true},
    {src:'/api(?:/.*)?',headers:{'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','Vercel-CDN-Cache-Control':'no-store'},continue:true},
    backend?{src:'/api/(.*)',dest:backend+'/api/$1'}:{src:'/api(?:/.*)?',dest:'/service-unavailable.json',status:503},
    {src:'/(?:sw.js|web-config.js|manifest.webmanifest|index.html|music-test.html)?',headers:{'Cache-Control':'no-cache'},continue:true},
    {src:'/(?:src|vendor|assets)/.*|/[^/]+\.css',headers:{'Cache-Control':'public, max-age=0, must-revalidate'},continue:true},
    {handle:'filesystem'},
    {src:'/(.*)',status:404,dest:'/404.html'}
  ];
}
async function filesIn(directory,prefix=''){
  const result=[];
  for(const entry of await readdir(directory,{withFileTypes:true})){
    const name=prefix+entry.name;
    if(entry.isSymbolicLink()||entry.name.startsWith('.'))continue;
    if(entry.isDirectory())result.push(...await filesIn(path.join(directory,entry.name),name+'/'));
    else result.push(name);
  }
  return result.sort();
}
export async function buildWeb({destination=path.join(root,'.vercel/output'),backend=process.env.BARDEN_BACKEND_ORIGIN||'',previewBackend=''}={}){
  if(previewBackend){
    if(backend||path.resolve(destination).startsWith(path.join(root,'.vercel')+path.sep))throw Error('本机后台仅用于独立预览，不能写入 Vercel 发布产物。');
    backend=previewBackendOrigin(previewBackend);
  }else backend=backendOrigin(backend);
  const {version}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
  const staticDir=path.join(destination,'static');
  await rm(destination,{recursive:true,force:true});await mkdir(staticDir,{recursive:true});
  // A positive allowlist: never copy the checkout, .env, accounts, QA or native signing data.
  const entries=['index.html',...(await readdir(root)).filter(name=>name.endsWith('.css')),'src','assets','vendor'];
  for(const name of entries)await cp(path.join(root,name),path.join(staticDir,name),{recursive:true,filter:async file=>!(await lstat(file)).isSymbolicLink()&&!path.basename(file).startsWith('.')});
  const imports={three:'./vendor/three/three.module.min.js'};
  for(const name of (await readdir(path.join(root,'src'))).filter(n=>n.endsWith('.js')).sort())imports['./src/'+name]='./src/'+name+'?v='+version;
  let html=await readFile(path.join(staticDir,'index.html'),'utf8');
  html=html.replace(/<title>.*?<\/title>/,'<title>Barden</title>')
    .replace(/<script type="importmap">.*?<\/script>/,'<script type="importmap">'+JSON.stringify({imports})+'</script>')
    .replace(/(href="\.\/[^"?]+\.css)(?:\?[^\"]*)?"/g,'$1?v='+version+'"')
    .replace(/(src="\.\/src\/boot\.js)(?:\?[^\"]*)?"/,'$1?v='+version+'"')
    .replace('</head>',`<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/assets/app-icons/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="default"><meta name="apple-mobile-web-app-title" content="Barden"><script src="/web-config.js"></script></head>`);
  await writeFile(path.join(staticDir,'index.html'),html);
  const musicTest=(await readFile(path.join(root,'web/music-test.html'),'utf8'))
    .replace(/(href="\.\/[^"?]+\.css)"/g,'$1?v='+version+'"')
    .replace('src="./src/music-test.js"','src="./src/music-test.js?v='+version+'"')
    .replace('</head>','<script type="importmap">'+JSON.stringify({imports})+'</script></head>');
  await writeFile(path.join(staticDir,'music-test.html'),musicTest);
  await writeFile(path.join(staticDir,'web-config.js'),'globalThis.__BARDEN_WEB__='+JSON.stringify({mode:backend?'connected':'local',version})+';\n');
  await writeFile(path.join(staticDir,'manifest.webmanifest'),JSON.stringify({id:'/',name:'Barden',short_name:'Barden',lang:'zh-CN',start_url:'/',scope:'/',display:'standalone',background_color:'#faf6eb',theme_color:'#faf6eb',description:'一间属于你的阅读书房',icons:[{src:'/assets/app-icons/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/assets/app-icons/icon-512.png',sizes:'512x512',type:'image/png'}]},null,2));
  await writeFile(path.join(staticDir,'service-unavailable.json'),JSON.stringify({error:'此站点暂未连接在线服务，可以继续使用本机书房。',code:'service-unavailable'}));
  await writeFile(path.join(staticDir,'404.html'),'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Barden</title><body style="background:#faf6eb;color:#355e49;font:18px system-ui;padding:10vh 8vw"><h1>这一页不在书房里</h1><a href="/">回到 Barden</a></body></html>');
  const files=await filesIn(staticDir),hash=createHash('sha256');
  for(const file of files){hash.update(file);hash.update(await readFile(path.join(staticDir,file)));}
  const workerTemplate=await readFile(path.join(root,'web/service-worker.js'),'utf8');
  hash.update(workerTemplate);
  const shell=['/','/web-config.js','/manifest.webmanifest',...Object.values(imports).map(v=>'/'+v.replace(/^\.\//,'')),
    ...files.filter(f=>f.startsWith('vendor/')&&f.endsWith('.js')).map(f=>'/'+f),
    '/assets/room-layers/wall-art.webp',
    ...[...html.matchAll(/href="\.\/([^" ]+\.css\?v=[^"]+)"/g)].map(m=>'/'+m[1]),
    ...files.filter(f=>/^assets\/app-icons\//.test(f)).map(f=>'/'+f)];
  // Only shipped assets are cacheable. User photos, API responses and third-party media never are.
  const assets=files.filter(f=>f.startsWith('assets/')||f.startsWith('vendor/')).map(f=>'/'+f);
  hash.update(JSON.stringify({shell,assets}));
  const build=hash.digest('hex').slice(0,16);
  let worker=workerTemplate;
  worker=worker.replace('__BARDEN_BUILD__',JSON.stringify({id:build,shell:[...new Set(shell)],assets}));
  await writeFile(path.join(staticDir,'sw.js'),worker);
  await writeFile(path.join(destination,'config.json'),JSON.stringify({version:3,routes:webRoutes(backend)},null,2));
  return {version,build,mode:backend?'connected':'local',staticDir,files:files.length};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(await buildWeb(),null,2));
