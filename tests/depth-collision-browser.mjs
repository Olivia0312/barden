const BASE=process.env.BARDEN_TEST_URL||'http://127.0.0.1:4173';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {collisionPairs3D} from '../src/room-3d-model.js';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
await context.route('**/api/auth/session',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({enabled:false,user:null})}));
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const ready=()=>page.locator('[data-room-3d][data-ready="true"]').waitFor();
const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,g=db.transaction('data').objectStore('data').get('state');g.onsuccess=()=>{resolve(g.result);db.close();};};}));
async function setState(state){await page.evaluate(state=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('data','readwrite');t.objectStore('data').put(state,'state');t.oncomplete=()=>{db.close();resolve();};};}),state);await page.reload();await ready();}
async function save(){await page.getByRole('button',{name:'保存布置',exact:true}).click();await page.getByRole('button',{name:'装修',exact:true}).waitFor();await ready();}
try{
 await page.goto(BASE+'/');await ready();const original=await saved();
 const pixels=await page.evaluate(async()=>{
  const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js'),{normalizeRoom3D}=await import('/src/room-3d-model.js');
  const model=normalizeRoom3D();for(const [id,item] of Object.entries(model.items)){item.visible=['bookcase','armchair'].includes(id);item.x=0;item.rotation=0;}
  model.items.bookcase.z=-1.7;model.items.armchair.z=.8;
  const world=createRoomScene();world.sync(model);
  for(const [id,color] of [['bookcase',0x1651d4],['armchair',0xd63f28]]){const material=new THREE.MeshBasicMaterial({color});world.objects.get(id).traverse(n=>{if(n.isMesh)n.material=material;});}
  const renderer=new THREE.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});renderer.setSize(320,320);renderer.outputColorSpace=THREE.SRGBColorSpace;
  const camera=new THREE.OrthographicCamera(-2,2,2,-2,.1,100);
  function pixel(z){camera.position.set(0,1.1,z);camera.lookAt(0,1.1,0);camera.updateMatrixWorld();world.cutaway(camera);world.render(renderer,camera,model);const out=new Uint8Array(4),gl=renderer.getContext();gl.readPixels(160,136,1,1,gl.RGBA,gl.UNSIGNED_BYTE,out);return [...out];}
  const front=pixel(9);model.occlusion='layers';model.order.reverse();const legacy=pixel(9),back=pixel(-9);
  world.dispose();renderer.dispose();renderer.forceContextLoss();return {front,legacy,back};
 });
 assert.ok(pixels.front[0]>pixels.front[2]);assert.deepEqual(pixels.legacy,pixels.front);assert.ok(pixels.back[2]>pixels.back[0]);
 console.log('PASS depth pixels follow camera; legacy layer ordering cannot override real occlusion');
 const fixture=structuredClone(original);
 for(const [id,item] of Object.entries(fixture.room3d.items)){item.visible=['bookcase','record-player'].includes(id);item.parent=null;item.rotation=0;}
 Object.assign(fixture.room3d.items.bookcase,{x:0,z:-.8});Object.assign(fixture.room3d.items['record-player'],{x:0,z:1.8});
 await setState(fixture);await page.getByRole('button',{name:'装修',exact:true}).click();await ready();
 await page.getByRole('button',{name:'家具',exact:true}).click();await page.getByRole('heading',{name:'房间家具'}).waitFor();
 assert.equal(await page.locator('[data-action="reorder-room-layer"],[data-action="natural-occlusion"]').count(),0);
 await page.getByRole('button',{name:'定位黑胶唱片机',exact:true}).click();await ready();await frame();
 assert.equal(await page.locator('[data-3d-action^="layer-"]').count(),0);
 const drag=await page.evaluate(async model=>{
  const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js');
  const root=document.querySelector('[data-room-3d]'),canvas=root.querySelector('canvas'),r=canvas.getBoundingClientRect(),c=JSON.parse(root.dataset.camera);
  const camera=new THREE.OrthographicCamera(-5.7,5.7,5.7*c.height/c.width,-5.7*c.height/c.width,.1,100);camera.position.fromArray(c.position);camera.zoom=c.zoom;camera.lookAt(new THREE.Vector3(...c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const world=createRoomScene();world.sync(model);world.scene.updateMatrixWorld(true);const ray=new THREE.Raycaster();let start;
  outer:for(let y=r.top+120;y<r.bottom-150;y+=4)for(let x=r.left+15;x<r.right-20;x+=4){
   if(document.elementFromPoint(x,y)!==canvas)continue;ray.setFromCamera(new THREE.Vector2((x-r.x)/r.width*2-1,1-(y-r.y)/r.height*2),camera);
   let hit=ray.intersectObjects([...world.objects.values()].filter(o=>o.visible),true)[0]?.object;while(hit&&!hit.userData.itemId)hit=hit.parent;
   if(hit?.userData.itemId==='record-player'){start={x,y};break outer;}
  }
  const a=new THREE.Vector3(0,0,1.8).project(camera),b=new THREE.Vector3(0,0,-2.2).project(camera);world.dispose();
  if(!start)throw Error('No clickable player mesh');return {start,end:{x:start.x+(b.x-a.x)*r.width/2,y:start.y-(b.y-a.y)*r.height/2}};
 },fixture.room3d);
 await page.mouse.move(drag.start.x,drag.start.y);await page.mouse.down();await page.mouse.move(drag.end.x,drag.end.y,{steps:10});await page.mouse.up();await frame();
 await page.screenshot({path:'barden-v08-collision.png'});await save();const moved=await saved();
 assert.deepEqual(collisionPairs3D(moved.room3d),[]);assert.ok(moved.room3d.items['record-player'].z>-.8+.37+.335);assert.ok(moved.room3d.items['record-player'].z<1.8);
 await page.reload();await ready();assert.deepEqual((await saved()).room3d,moved.room3d);
 console.log('PASS pointer drag stops at bookcase, controls removed, safe layout survives save/reload');
 const legacy=structuredClone(original);legacy.version=8;legacy.room3d.version=4;legacy.room3d.occlusion='layers';legacy.room3d.order.reverse();Object.assign(legacy.room3d.items['record-player'],{x:legacy.room3d.items.bookcase.x,z:legacy.room3d.items.bookcase.z});delete legacy.room3dBeforeCollision;
 await setState(legacy);const repaired=await saved();assert.equal(repaired.version,9);assert.equal(repaired.room3d.occlusion,'depth');assert.deepEqual(collisionPairs3D(repaired.room3d),[]);
 assert.deepEqual(repaired.room3dBeforeCollision,legacy.room3d);assert.deepEqual(repaired.books,legacy.books);assert.deepEqual(repaired.notes,legacy.notes);assert.deepEqual(repaired.room3d.items.bookcase,legacy.room3d.items.bookcase);
 await page.screenshot({path:'barden-v08-home.png'});
 await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'家具',exact:true}).click();await page.getByRole('button',{name:'定位黑胶唱片机',exact:true}).click();await ready();await page.screenshot({path:'barden-v08-edit.png'});
 await page.getByRole('button',{name:'取消',exact:true}).click();assert.deepEqual((await saved()).room3d,repaired.room3d);
 assert.deepEqual(errors,[]);console.log('PASS old overlaps repaired with backup; books/notes retained; cancel leaves save unchanged');
}catch(error){await page.screenshot({path:'depth-collision-failure.png'});throw error;}finally{await browser.close();}
