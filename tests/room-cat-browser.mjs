import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'no-preference'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true}),room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
const cat=()=>page.locator('[data-room-3d]').evaluate(n=>JSON.parse(n.dataset.cat));
async function shot(name){await page.waitForTimeout(180);await page.screenshot({path:'qa-v020/'+name+'.png'});}
try{
  await mkdir('qa-v020',{recursive:true});await page.goto('http://127.0.0.1:4173/?v=0.20.0');await room();
  // Only this browser context is populated; no user's furniture or settings are edited.
  await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('data','readwrite'),s=t.objectStore('data'),q=s.get('state');q.onsuccess=()=>{const state=q.result;state.settings.atmosphere={...state.settings.atmosphere,mode:'manual',hour:14,weather:'clear'};state.settings.room3DCamera={position:[9,8.4,12],target:[.3,.8,.8],zoom:1.6};s.put(state,'state');};t.oncomplete=()=>{db.close();resolve();};};}));
  await page.reload();await room();assert.equal((await cat()).visible,true);
  await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.cat).mode==='running',{},{timeout:12000});
  const before=await cat();await page.waitForFunction(p=>{const c=JSON.parse(document.querySelector('[data-room-3d]').dataset.cat);return Math.hypot(c.x-p.x,c.z-p.z)>.35;},before,{timeout:12000});await shot('cat-in-room');
  await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.cat).paused);const resting=await cat();assert.equal(resting.sleep,1);await shot('cat-resting-room');await page.waitForTimeout(350);assert.deepEqual(await cat(),resting);
  await button('个人主页').click();await page.getByRole('heading',{name:'个人',exact:true}).waitFor();await button('返回').click();await room();const returned=await cat();assert.ok(Math.hypot(resting.x-returned.x,resting.z-returned.z)<.001,'Room navigation keeps the cat in its place');
  await page.emulateMedia({reducedMotion:'no-preference'});await button('装修').click();await room();assert.equal((await cat()).paused,true);assert.equal((await cat()).sleep,1);await button('打开家具库').click();assert.equal(await page.locator('.furniture-card').filter({hasText:'小猫'}).count(),0);await button('关闭').click();await button('取消').click();await room();assert.equal((await cat()).paused,false);
  for(const width of [320,430]){await page.setViewportSize({width,height:844});await room();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await shot('room-'+width);}
  // Render the production meshes up close; compare actual awake / sleeping poses.
  const closeup=await context.newPage();await closeup.goto('http://127.0.0.1:4173/?view=profile');await closeup.setViewportSize({width:700,height:700});
  await closeup.evaluate(async()=>{
    const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js'),{normalizeRoom3D}=await import('/src/room-3d-model.js'),{normalizeAtmosphere}=await import('/src/room-atmosphere.js');
    const host=document.createElement('div');host.style.cssText='position:fixed;inset:0;z-index:100000;background:#faf6eb';document.body.append(host);
    const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(700,700);renderer.setPixelRatio(1);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;host.append(renderer.domElement);
    window.renderCatPose=(sleeping)=>{
      window.catWorld?.dispose();const world=createRoomScene(undefined,{catState:{x:.7,z:2,heading:.35,mode:sleeping?'sleeping':'idle',remaining:20,sleep:sleeping?1:0}}),model=normalizeRoom3D();world.sync(model);world.setLife({atmosphere:normalizeAtmosphere({mode:'manual',hour:14,weather:'clear',motion:false})});world.animate(0,true);
      const camera=new THREE.OrthographicCamera(-.8,.8,.8,-.8,.1,50);camera.position.set(2.3,1.5,4.4);camera.lookAt(.7,.4,2);camera.updateProjectionMatrix();world.cutaway(camera);world.render(renderer,camera);
      const box=new THREE.Box3().setFromObject(world.catGroup),size=box.getSize(new THREE.Vector3());window.catWorld=world;window.catRenderer=renderer;
      const materials=[];world.catGroup.traverse(n=>{if(n.isMesh)materials.push(n.material.depthTest&&n.material.depthWrite&&!n.material.transparent);});
      return {height:size.y,meshes:materials.length,naturalDepth:materials.every(Boolean),snapshot:world.catSnapshot()};
    };
  });
  const awake=await closeup.evaluate(()=>window.renderCatPose(false));await closeup.waitForTimeout(150);await closeup.screenshot({path:'qa-v020/cat-awake.png'});
  const asleep=await closeup.evaluate(()=>window.renderCatPose(true));await closeup.waitForTimeout(150);await closeup.screenshot({path:'qa-v020/cat-asleep.png'});
  assert.ok(awake.meshes>30&&awake.naturalDepth);assert.ok(asleep.height<awake.height*.85,JSON.stringify({awake:awake.height,asleep:asleep.height}));assert.equal(asleep.snapshot.mode,'sleeping');
  await closeup.evaluate(()=>{window.catWorld.dispose();window.catRenderer.dispose();window.catRenderer.forceContextLoss();});await closeup.close();
  assert.deepEqual(errors,[]);console.log('PASS live movement, reduced-motion pause, room return position, editing rest, pet excluded from furniture, 320/390/430 layouts, articulated sleeping pose and real mesh depth/shadows');
}catch(error){await shot('failure');throw error;}finally{await browser.close();}
