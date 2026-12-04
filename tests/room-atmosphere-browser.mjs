import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
const reader=async()=>{await page.locator('[data-reader][data-ready=true]').waitFor();await page.waitForTimeout(150);};
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{resolve(q.result);db.close();};};}));
const settle=async()=>{await page.waitForTimeout(800);return saved();};
const close=async()=>{await page.getByRole('button',{name:'关闭',exact:true}).click();if(await page.getByRole('heading',{name:'书房设置',exact:true}).count())await page.getByRole('button',{name:'关闭',exact:true}).click();if(await page.getByRole('heading',{name:'书房选项',exact:true}).count())await page.getByRole('button',{name:'关闭',exact:true}).click();};
async function point(id,pinId=''){
  await page.waitForFunction(()=>{const root=document.querySelector('[data-room-3d]'),r=root.querySelector('canvas').getBoundingClientRect(),c=JSON.parse(root.dataset.camera);return Math.abs(c.width-r.width)<1&&Math.abs(c.height-r.height)<1;});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const state=await saved();return page.evaluate(async({id,pinId,state})=>{
    const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js'),{pinView,resumeBook}=await import('/src/room-life.js');
    const root=document.querySelector('[data-room-3d]'),canvas=root.querySelector('canvas'),r=canvas.getBoundingClientRect(),c=JSON.parse(root.dataset.camera);
    const {cameraFrustum}=await import('/src/room-camera.js'),f=cameraFrustum(c.width,c.height,c.framing);const camera=new THREE.OrthographicCamera(f.left,f.right,f.top,f.bottom,.1,100);camera.position.fromArray(c.position);camera.zoom=c.zoom;camera.lookAt(new THREE.Vector3(...c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
    const {placedBooks}=await import('/src/room-books.js');const world=createRoomScene();world.sync(state.room3d);world.setLife({atmosphere:state.settings.atmosphere,roomBooks:placedBooks(state.room3d,state.books),pins:state.roomLife.pins.map(p=>pinView(state,p)),audio:{}});world.scene.updateMatrixWorld(true);
    const ray=new THREE.Raycaster(),meshes=[];world.objects.get(id).traverse(n=>{if(n.isMesh&&(!pinId||n.userData.pinId===pinId))meshes.push(n);});let found;
    outer:for(const mesh of meshes){mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox;
      for(const x of [.2,.5,.8])for(const y of [.2,.5,.8])for(const z of [.2,.8]){
        const v=mesh.localToWorld(new THREE.Vector3(b.min.x+(b.max.x-b.min.x)*x,b.min.y+(b.max.y-b.min.y)*y,b.min.z+(b.max.z-b.min.z)*z)).project(camera),px=r.x+(v.x+1)*r.width/2,py=r.y+(1-v.y)*r.height/2;
        if(px<r.x+10||px>r.right-10||py<r.y+75||py>r.bottom-20||document.elementFromPoint(px,py)!==canvas)continue;
        ray.setFromCamera(new THREE.Vector2(v.x,v.y),camera);const hit=ray.intersectObjects([...world.objects.values()].filter(o=>o.visible),true)[0];let n=hit?.object,pin='';while(n&&!n.userData.itemId){pin ||= n.userData.pinId||'';n=n.parent;}
        if(n?.userData.itemId===id&&(!pinId||pin===pinId)){found={x:px,y:py};break outer;}
      }
    }world.dispose();if(!found)throw Error('No visible point for '+id+' '+pinId);return found;
  },{id,pinId,state});
}
async function tap(id,pinId){const p=await point(id,pinId);await page.touchscreen.tap(p.x,p.y);}
async function fit(){
  const small=await page.locator('button:visible').evaluateAll(ns=>ns.filter(n=>!n.disabled).map(n=>({name:n.getAttribute('aria-label')||n.textContent,r:n.getBoundingClientRect()})).filter(v=>v.r.width<43.9||v.r.height<43.9).map(v=>({name:v.name,w:v.r.width,h:v.r.height})));assert.deepEqual(small,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}

const save=async()=>{await page.getByRole('button',{name:'保存布置',exact:true}).click();await page.getByRole('button',{name:'装修',exact:true}).waitFor();await room();};
const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function project(v){return page.evaluate(async v=>{
 const THREE=await import('three'),root=document.querySelector('[data-room-3d]'),r=root.querySelector('canvas').getBoundingClientRect(),c=JSON.parse(root.dataset.camera);
 const {cameraFrustum}=await import('/src/room-camera.js'),f=cameraFrustum(c.width,c.height,c.framing);const camera=new THREE.OrthographicCamera(f.left,f.right,f.top,f.bottom,.1,100);camera.position.fromArray(c.position);camera.zoom=c.zoom;camera.lookAt(new THREE.Vector3(...c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
 const p=new THREE.Vector3(...v).project(camera);return {x:r.x+(p.x+1)*r.width/2,y:r.y+(1-p.y)*r.height/2};
},v);}

const atmosphere=()=>page.locator('[data-room-3d]').evaluate(n=>JSON.parse(n.dataset.atmosphere));
const openAtmosphere=async()=>{await page.getByRole('button',{name:'氛围',exact:true}).click();await page.getByRole('button',{name:'窗外',exact:true}).click();};
try{
 await page.goto('http://127.0.0.1:4173/');await room();await page.getByRole('button',{name:'查看房间全貌',exact:true}).click();await settle();const original=await saved();assert.equal(original.settings.atmosphere.mode,'clock');
 await tap('floor-lamp');await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.atmosphere).lamps['floor-lamp'].intensity===0);assert.equal((await settle()).settings.atmosphere.lamps['floor-lamp'],false);assert.ok((await atmosphere()).lamps['desk-lamp'].intensity>0);
 await page.reload();await room();assert.equal((await atmosphere()).lamps['floor-lamp'].on,false);await tap('floor-lamp');await tap('desk-lamp');await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.atmosphere).lamps['desk-lamp'].intensity===0);await tap('desk-lamp');
 await tap('window');await page.getByRole('heading',{name:'氛围',exact:true}).waitFor();assert.equal(await page.getByRole('switch').count(),1);await fit();
 await page.getByRole('button',{name:'午后',exact:true}).click();await page.getByRole('button',{name:'晴天',exact:true}).click();await close();await frame();assert.ok((await atmosphere()).sunlight>0);await page.screenshot({path:'barden-v013-afternoon.png'});
 console.log('PASS real lamp taps switch only their own light and persist; real window opens controls; daylight illuminates the room');
 await openAtmosphere();await page.getByRole('button',{name:'夜晚',exact:true}).click();await close();await frame();assert.equal((await atmosphere()).sunlight,0);await page.screenshot({path:'barden-v013-night.png'});
 await openAtmosphere();await page.getByRole('button',{name:'灯光',exact:true}).click();for(const name of ['落地灯','桌上台灯','折臂工作灯','纸罩落地灯']){const sw=page.getByRole('switch',{name,exact:true});if(await sw.getAttribute('aria-checked')==='true')await sw.click();}
 await close();await frame();assert.ok(Object.values((await atmosphere()).lamps).every(v=>v.intensity===0));await page.screenshot({path:'barden-v013-lights-off.png'});
 await openAtmosphere();await page.getByRole('button',{name:'灯光',exact:true}).click();await page.getByRole('switch',{name:'落地灯',exact:true}).click();await page.getByRole('switch',{name:'桌上台灯',exact:true}).click();await page.getByRole('button',{name:'窗外',exact:true}).click();await page.getByRole('button',{name:'黄昏',exact:true}).click();await close();await frame();assert.equal((await atmosphere()).hour,17.5);await page.screenshot({path:'barden-v013-sunset.png'});
 await openAtmosphere();await page.getByRole('button',{name:'雨天',exact:true}).click();await close();await frame();assert.equal((await atmosphere()).sunlight,0);assert.equal((await atmosphere()).weather,'rain');
 await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.atmosphere).motion===false);await page.emulateMedia({reducedMotion:'no-preference'});await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.atmosphere).motion===true);
 await openAtmosphere();await page.getByRole('switch',{name:/窗外动态/}).click();await close();await frame();assert.equal((await atmosphere()).motion,false);
 console.log('PASS night and rain remove direct sun; all four switches work; reduced motion and explicit pause stop scenery animation');
 const beforeDraft=(await saved()).settings.atmosphere;
 await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'家具',exact:true}).click();await page.getByRole('button',{name:'定位桌上台灯',exact:true}).click();await page.getByRole('button',{name:'关灯',exact:true}).click();await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.atmosphere).lamps['desk-lamp'].intensity===0);await fit();await page.screenshot({path:'barden-v013-lamp-dock.png'});
 await page.getByRole('button',{name:'窗外',exact:true}).click();await page.getByRole('button',{name:'清晨',exact:true}).click();await close();await page.getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'放弃修改',exact:true}).click();await room();assert.deepEqual((await saved()).settings.atmosphere,beforeDraft);
 await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'打开家具库',exact:true}).click();await page.getByRole('button',{name:'灯具',exact:true}).click();await page.getByRole('button',{name:'放入折臂工作灯',exact:true}).click();await page.getByRole('button',{name:'开灯',exact:true}).click();await save();assert.ok((await atmosphere()).lamps['task-lamp'].intensity>0);await tap('task-lamp');await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.atmosphere).lamps['task-lamp'].intensity===0);
 await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'打开家具库',exact:true}).click();await page.getByRole('button',{name:'灯具',exact:true}).click();await page.getByRole('button',{name:'放入纸罩落地灯',exact:true}).click();await page.getByRole('button',{name:'开灯',exact:true}).click();await save();assert.ok((await atmosphere()).lamps['paper-floor-lamp'].intensity>0);await tap('paper-floor-lamp');await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.atmosphere).lamps['paper-floor-lamp'].intensity===0);
 console.log('PASS lamp dock respects decoration drafts; cancel restores all light/time settings; both library lamps produce actual light and respond to mesh taps');
 await openAtmosphere();await page.getByRole('button',{name:'午后',exact:true}).click();await page.getByRole('button',{name:'晴天',exact:true}).click();await close();
 await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'家具',exact:true}).click();await page.getByRole('button',{name:'收起窗与窗帘',exact:true}).click();await close();await save();assert.equal((await atmosphere()).sunlight,0);assert.equal((await atmosphere()).motion,false);
 await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'打开家具库',exact:true}).click();await page.getByRole('button',{name:'放入窗与窗帘',exact:true}).click();await save();assert.ok((await atmosphere()).sunlight>0);
 await page.getByRole('button',{name:'氛围',exact:true}).click();await page.getByRole('button',{name:'＋ 保存当前组合',exact:true}).click();await page.locator('#scene-name').fill('窗前晚风');await page.getByRole('button',{name:'黄昏',exact:true}).click();await page.getByRole('button',{name:'雨天',exact:true}).click();await page.getByRole('switch',{name:'折臂工作灯',exact:true}).click();await page.getByRole('button',{name:'保存并使用',exact:true}).click();await page.getByRole('button',{name:'＋ 保存当前组合',exact:true}).waitFor();await close();await page.locator('.sheet-panel').waitFor({state:'hidden'});await room();let state=await saved();assert.equal(state.settings.atmosphere.hour,17.5);assert.equal(state.settings.atmosphere.weather,'rain');assert.equal(state.settings.atmosphere.lamps['task-lamp'],true);
 await page.reload();await room();assert.equal((await atmosphere()).hour,17.5);assert.equal((await atmosphere()).weather,'rain');assert.ok((await atmosphere()).lamps['task-lamp'].intensity>0);
 for(const width of [320,430]){await page.setViewportSize({width,height:844});await openAtmosphere();await fit();await page.screenshot({path:'barden-v013-controls-'+width+'.png'});await close();}
 assert.deepEqual((await saved()).books,original.books);assert.deepEqual((await saved()).notes,original.notes);assert.deepEqual(errors,[]);console.log('PASS storing the window removes its light; restoring recovers it; personal scenes save weather/time/all switches; narrow mobile controls and existing data retained');
 // Verify actual pixels from the real renderer, not just a CSS class or state.
 const pixels=await page.evaluate(async()=>{
  const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js'),{normalizeRoom3D}=await import('/src/room-3d-model.js'),{normalizeAtmosphere}=await import('/src/room-atmosphere.js');
  const renderer=new THREE.WebGLRenderer({antialias:false});renderer.setSize(160,160);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.shadowMap.enabled=true;
  const rt=new THREE.WebGLRenderTarget(160,160),world=createRoomScene(),model=normalizeRoom3D(),camera=new THREE.PerspectiveCamera(35,1,.1,50),win=model.items.window;
  world.sync(model);camera.position.set(win.x,win.y+1,win.z+3.3);camera.lookAt(win.x,win.y+1,win.z);camera.updateProjectionMatrix();
  const options=normalizeAtmosphere({mode:'manual',hour:14,weather:'rain',motion:true});world.setLife({atmosphere:options});
  function frame(t,enabled=true){world.animate(t,enabled);renderer.setRenderTarget(rt);world.render(renderer,camera);const a=new Uint8Array(160*160*4);renderer.readRenderTargetPixels(rt,0,0,160,160,a);return a;}
  const a=frame(1000),b=frame(7000);options.motion=false;world.setLife({atmosphere:options});const c=frame(8000),d=frame(14000);
  const diff=(x,y)=>x.reduce((n,v,i)=>n+(Math.abs(v-y[i])>2?1:0),0);const result={moving:diff(a,b),paused:diff(c,d)};world.dispose();rt.dispose();renderer.dispose();renderer.forceContextLoss();return result;
 });assert.ok(pixels.moving>100,JSON.stringify(pixels));assert.equal(pixels.paused,0);console.log('PASS rendered 3D scenery pixels animate and become completely stable when motion is paused',pixels);
}catch(e){await page.screenshot({path:'room-atmosphere-failure.png'});console.log('ERRORS',errors);throw e;}finally{await browser.close();}
