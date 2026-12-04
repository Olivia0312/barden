import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.glb':'model/gltf-binary','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/harness'){res.setHeader('Content-Type','text/html');res.end('<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/room-3d.css"><style>body{margin:0;background:#faf6eb}#host{height:760px;display:flex}.room3d{--ink:#345940}</style><script type="importmap">{"imports":{"three":"/vendor/three/three.module.min.js"}}</script><main id="host"></main>');return;}
  if(pathname.startsWith('/api/')){res.writeHead(404,{'Content-Type':'application/json'});res.end('{}');return;}
  try{const file=path.join(root,pathname==='/'?'index.html':decodeURIComponent(pathname));res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true});
await context.addInitScript(()=>{localStorage.setItem('barden-local-mode','yes');localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');window.soundStarts=0;const original=AudioContext.prototype.createBufferSource;AudioContext.prototype.createBufferSource=function(){const source=original.call(this),start=source.start.bind(source);source.start=(...args)=>{window.soundStarts++;return start(...args);};return source;};});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
page.on('console',message=>{if(message.type()==='error'&&/THREE|WebGL|GLSL/.test(message.text()))errors.push(message.text());});
const ready=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
async function setup(){
  await page.goto(base+'/harness');
  await page.evaluate(async()=>{
    const {mountRoom3D,room3DMarkup}=await import('/src/room-3d.js'),{normalizeRoom3D}=await import('/src/room-3d-model.js');
    window.model=normalizeRoom3D();for(const [id,item] of Object.entries(model.items))item.visible=id==='armchair';Object.assign(model.items.armchair,{x:0,z:0});
    document.querySelector('#host').innerHTML=room3DMarkup(true);window.room=mountRoom3D(document.querySelector('[data-room-3d]'),{model,editing:true,feedbackVolume:()=>.4});
    document.querySelector('canvas').addEventListener('pointerdown',e=>window.pointerId=e.pointerId,{capture:true});
  });await ready();
}
async function point(id,currentModel){
  return page.evaluate(async({id,currentModel})=>{
    const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js'),{cameraFrustum}=await import('/src/room-camera.js');
    const root=document.querySelector('[data-room-3d]'),canvas=root.querySelector('canvas'),r=canvas.getBoundingClientRect(),c=JSON.parse(root.dataset.camera),f=cameraFrustum(c.width,c.height,c.framing);
    const camera=new THREE.OrthographicCamera(f.left,f.right,f.top,f.bottom,.1,100);camera.position.fromArray(c.position);camera.zoom=c.zoom;camera.lookAt(new THREE.Vector3(...c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
    const world=createRoomScene();world.sync(currentModel||window.model);world.scene.updateMatrixWorld(true);const meshes=[];world.objects.get(id).traverse(m=>{if(m.isMesh)meshes.push(m);});const ray=new THREE.Raycaster();let found;
    outer:for(const mesh of meshes){mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox;for(const x of [.25,.5,.75])for(const y of [.25,.5,.75])for(const z of [.25,.75]){
      const v=mesh.localToWorld(new THREE.Vector3(b.min.x+(b.max.x-b.min.x)*x,b.min.y+(b.max.y-b.min.y)*y,b.min.z+(b.max.z-b.min.z)*z)).project(camera),px=r.x+(v.x+1)*r.width/2,py=r.y+(1-v.y)*r.height/2;
      if(px<r.x+15||px>r.right-15||py<r.y+90||py>r.bottom-180||document.elementFromPoint(px,py)!==canvas)continue;
      ray.setFromCamera(new THREE.Vector2(v.x,v.y),camera);let n=ray.intersectObjects([...world.objects.values()].filter(o=>o.visible),true)[0]?.object;while(n&&!n.userData.itemId)n=n.parent;
      if(n?.userData.itemId===id){found={x:px,y:py};break outer;}
    }}world.dispose();if(!found)throw Error('No visible point: '+id);return found;
  },{id,currentModel});
}
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{resolve(q.result);db.close();};};}));
try{
  await mkdir('qa-v030',{recursive:true});await setup();
  let p=await point('armchair');const dimensions=await page.locator('canvas').boundingBox();await page.mouse.click(p.x,p.y);assert.equal(await page.evaluate(()=>soundStarts),0,'Selecting is silent');assert.deepEqual(await page.locator('canvas').boundingBox(),dimensions,'Selection does not move the viewport');
  await page.mouse.move(p.x,p.y);await page.mouse.down();
  const before=await page.evaluate(()=>structuredClone(model.items.armchair));
  const burst=await page.evaluate(p=>{const canvas=document.querySelector('canvas'),start={...model.items.armchair},t=performance.now();for(let i=1;i<=60;i++)canvas.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:window.pointerId,clientX:p.x+i/3,clientY:p.y+10,buttons:1}));return {elapsed:performance.now()-t,unchanged:model.items.armchair.x===start.x&&model.items.armchair.z===start.z};},p);
  assert.ok(burst.unchanged,'Pointer bursts are coalesced until the animation frame');
  await page.mouse.move(p.x+20,p.y+10);await page.mouse.up();await page.waitForTimeout(100);
  const placed=await page.evaluate(()=>({...model.items.armchair}));assert.notDeepEqual(placed,before);assert.equal(await page.evaluate(()=>soundStarts),1,'One sound for one successful drop');
  await page.screenshot({path:'qa-v030/placement.png'});
  p=await point('armchair');await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+15,p.y-10,{steps:4});await page.keyboard.press('Escape');await page.mouse.up();
  assert.deepEqual(await page.evaluate(()=>({...model.items.armchair})),placed,'Escape restores the whole drag');assert.equal(await page.evaluate(()=>soundStarts),1,'Cancelled movement stays silent');
  console.log('PASS drag coalescing, final pointer, stable viewport, one-shot feedback, cancellation',burst);

  p=await point('armchair');const cdp=await context.newCDPSession(page),soundBefore=await page.evaluate(()=>soundStarts);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:p.x,y:p.y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:p.x+12,y:p.y+6}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:p.x+12,y:p.y+6},{id:2,x:p.x+62,y:p.y+6}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:p.x-8,y:p.y+6},{id:2,x:p.x+82,y:p.y+6}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.deepEqual(await page.evaluate(()=>({...model.items.armchair})),placed,'Two-finger zoom cancels accidental furniture movement');assert.equal(await page.evaluate(()=>soundStarts),soundBefore);
  console.log('PASS touch drag interrupted by pinch without moving furniture or feedback');

  const effects=await page.evaluate(async()=>{const THREE=await import('three'),{createPlacementFeedback}=await import('/src/placement-feedback.js');const scene=new THREE.Scene(),f=createPlacementFeedback(scene,{volume:()=>0}),item=model.items.armchair,def={w:1.4,d:1.2};for(let i=0;i<100;i++)f.trigger(item,def);const nodes=scene.children.length,particles=scene.children[0].geometry.attributes.position.count;f.animate(performance.now()+600);const expired=!scene.children[0].visible;f.trigger(item,def,{reducedMotion:true});const reduced=!scene.children[0].visible;f.dispose();return {nodes,particles,expired,reduced,disposed:scene.children.length===0};});
  assert.deepEqual(effects,{nodes:1,particles:14,expired:true,reduced:true,disposed:true});

  // Exercise actual drop guides against surfaces, and compare the cached check
  // with the uncached commit validator across valid and blocked candidates.
  const guides=await page.evaluate(async()=>{room.destroy();const {normalizeRoom3D,dropSurfaces3D,surfaceDropPose3D,canPlaceAccessory3D,createAccessoryPlacementCheck}=await import('/src/room-3d-model.js'),{createRoomScene}=await import('/src/room-3d-scene.js'),{createAccessoryDrop}=await import('/src/room-3d-drop.js'),THREE=await import('three');const m=normalizeRoom3D(),world=createRoomScene();world.sync(m);world.scene.updateMatrixWorld(true);const check=createAccessoryPlacementCheck(m,'vase');let samples=0;for(const t of dropSurfaces3D(m,'vase'))for(const x of [t.minX,(t.minX+t.maxX)/2,t.maxX])for(const z of [t.minZ,(t.minZ+t.maxZ)/2,t.maxZ]){const pose=surfaceDropPose3D(m,'vase',t,x,z);if(check(pose)!==canPlaceAccessory3D(m,'vase',pose))throw Error('Cached collision mismatch');samples++;}const c=new THREE.PerspectiveCamera(45,1,.1,100);c.position.set(7,7,9);c.lookAt(0,1,0);c.updateMatrixWorld();const t=performance.now(),drop=createAccessoryDrop({root:document.querySelector('[data-room-3d]'),world,model:m,id:'vase',camera:c,canvas:document.querySelector('canvas'),requestRender(){}}),ms=performance.now()-t;const original={...m.items.vase};drop.update({clientX:-10,clientY:-10});const rejected=!drop.finish();const preserved=JSON.stringify(m.items.vase)===JSON.stringify(original);world.dispose();return {samples,ms,rejected,preserved};});assert.ok(guides.samples>10&&guides.rejected&&guides.preserved);console.log('PASS cached surface collision, invalid drop, bounded particles, reduced motion',guides);

  await page.goto(base);await ready();await page.getByRole('button',{name:'查看房间全貌',exact:true}).click();await page.waitForTimeout(120);
  let state=await saved();p=await point('record-player',state.room3d);await page.touchscreen.tap(p.x,p.y);await page.waitForFunction(()=>document.querySelector('[data-room-3d]').dataset.musicPlaying==='true');assert.equal(await page.locator('.sheet-panel').count(),0,'Record player does not open details');
  await page.touchscreen.tap(p.x,p.y);await page.waitForFunction(()=>document.querySelector('[data-room-3d]').dataset.musicPlaying==='false');await page.getByRole('button',{name:'音乐',exact:true}).click();await page.locator('.music-art').waitFor();await page.getByRole('button',{name:'关闭',exact:true}).click();

  const requests=[];await context.route('http://127.0.0.1:4174/**',async route=>{const r=route.request();if(r.method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':base,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type, X-Barden-Request'}});requests.push(r.postDataJSON()?.id);await route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':base,'Access-Control-Allow-Credentials':'true'},contentType:'application/json',body:JSON.stringify({error:'测试：歌曲暂不可用'})});});
  // Persist metadata only; reload must not request a stream until a user taps.
  await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,tx=db.transaction('data','readwrite'),store=tx.objectStore('data'),q=store.get('state');q.onsuccess=()=>{const s=q.result;s.settings.musicResume={source:'netease',id:'123456',name:'上次听的歌',artist:'测试歌手'};store.put(s,'state');};tx.oncomplete=()=>{db.close();resolve();};};}));
  await page.reload();await ready();assert.equal(requests.length,0,'No autoplay or stream request on reload');assert.equal(await page.locator('[data-room-3d]').getAttribute('data-music-track'),'上次听的歌');
  state=await saved();p=await point('record-player',state.room3d);await page.touchscreen.tap(p.x,p.y);await page.waitForFunction(()=>document.body.innerText.includes('测试：歌曲暂不可用'));assert.deepEqual(requests,['123456']);assert.equal(await page.locator('.sheet-panel').count(),0,'Failed quick-play leaves the room visible');
  await page.screenshot({path:'qa-v030/quick-play.png'});assert.deepEqual(errors,[]);console.log('PASS record-player quick play/pause, tab details, remembered online song, no autoplay, failure recovery');
}catch(e){await page.screenshot({path:'qa-v030/failure.png'});throw e;}finally{await browser.close();await new Promise(r=>server.close(r));}
