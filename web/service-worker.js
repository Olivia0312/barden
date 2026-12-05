/* The web builder inserts a content-derived release ID and a public-file allowlist. */
const BUILD=__BARDEN_BUILD__;
const SHELL='barden-web-shell-'+BUILD.id,ASSETS='barden-web-assets-'+BUILD.id;
const shell=new Set(BUILD.shell),assets=new Set(BUILD.assets);
const ASSET_LIMIT=80,MAX_ASSET_BYTES=4*1024*1024;
self.addEventListener('install',event=>{
  // Complete the entire shell before offering the new release. Do not skipWaiting:
  // an update must not interrupt reading, unsaved furniture edits or another tab.
  event.waitUntil((async()=>{
    const cache=await caches.open(SHELL);
    try{await cache.addAll(BUILD.shell.map(url=>new Request(url,{cache:'reload',credentials:'omit'})));}
    catch(error){await caches.delete(SHELL);throw error;}
  })());
});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if((key.startsWith('barden-web-shell-')||key.startsWith('barden-web-assets-'))&&key!==SHELL&&key!==ASSETS)await caches.delete(key);
  await self.clients.claim();
})()));
let assetWrites=Promise.resolve();
async function publicAsset(request,event){
  const cache=await caches.open(ASSETS),cached=await cache.match(request);
  if(cached)return cached;
  const response=await fetch(request);
  if(response.ok&&!response.redirected&&response.type==='basic'){
    const copy=response.clone();
    assetWrites=assetWrites.catch(()=>{}).then(async()=>{
      // Measure actual bytes rather than trusting a compressed Content-Length header.
      if((await copy.clone().blob()).size>MAX_ASSET_BYTES)return;
      await cache.put(request,copy);
      const keys=await cache.keys();for(const key of keys.slice(0,Math.max(0,keys.length-ASSET_LIMIT)))await cache.delete(key);
    });
    event.waitUntil(assetWrites.catch(()=>{}));
  }
  return response;
}
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
  if(request.mode==='navigate'){
    if(url.pathname==='/'||url.pathname==='/index.html')event.respondWith(caches.open(SHELL).then(cache=>cache.match('/')).then(cached=>cached||fetch(request)));
    return;
  }
  const key=url.pathname+url.search;
  if(shell.has(key))event.respondWith(caches.open(SHELL).then(cache=>cache.match(key)).then(cached=>cached||fetch(request)));
  else if(!url.search&&assets.has(url.pathname))event.respondWith(publicAsset(request,event));
});
