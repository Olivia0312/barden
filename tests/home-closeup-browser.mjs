import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce',deviceScaleFactor:2});
await context.addInitScript(()=>{localStorage.setItem('barden-local-mode','yes');localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true});
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
const camera=()=>page.locator('[data-room-3d]').evaluate(n=>JSON.parse(n.dataset.camera));
const pose=c=>({position:c.position.map(v=>+v.toFixed(8)),target:c.target.map(v=>+v.toFixed(8)),zoom:c.zoom,framing:c.framing,locked:c.locked,bookmark:c.bookmark});
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{resolve(q.result);db.close();};};}));
const settle=()=>page.waitForTimeout(250);
const close=()=>button('关闭').click();
async function point(id,pinId=''){
  await page.waitForFunction(()=>{const root=document.querySelector('[data-room-3d]'),r=root.querySelector('canvas').getBoundingClientRect(),c=JSON.parse(root.dataset.camera);return Math.abs(c.width-r.width)<1&&Math.abs(c.height-r.height)<1;});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const state=await saved();return page.evaluate(async({id,pinId,state})=>{
    const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js'),{pinView,resumeBook}=await import('/src/room-life.js');
    const root=document.querySelector('[data-room-3d]'),canvas=root.querySelector('canvas'),r=canvas.getBoundingClientRect(),c=JSON.parse(root.dataset.camera);
    const {cameraFrustum}=await import('/src/room-camera.js'),f=cameraFrustum(c.width,c.height,c.framing);const camera=new THREE.OrthographicCamera(f.left,f.right,f.top,f.bottom,.1,100);camera.position.fromArray(c.position);camera.zoom=c.zoom;camera.lookAt(new THREE.Vector3(...c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
    const world=createRoomScene();world.sync(state.room3d);world.setLife({book:resumeBook(state),pins:state.roomLife.pins.map(p=>pinView(state,p)),audio:{}});world.scene.updateMatrixWorld(true);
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
try{
 await mkdir('qa-v026',{recursive:true});await page.goto(process.env.BARDEN_TEST_URL||'http://127.0.0.1:4173');await room();
 assert.equal((await camera()).framing,'portrait');
 const initial=await saved();
 await button('氛围').click();await button('窗外').click();await button('午后').click();await close();await settle();
 await page.screenshot({path:'qa-v026/home-390.png'});
 await button('放大房间').click();await settle();await button('固定当前视角').click();await settle();
 const locked=pose(await camera());assert.equal(locked.locked,true);assert.equal(locked.zoom,1.2);assert.ok(locked.bookmark);
 assert.equal(await button('放大房间').isVisible(),false);assert.equal(await button('查看房间全貌').isVisible(),false);assert.ok((await page.locator('.room3d-camera').boundingBox()).width<=56);
 const rect=await page.locator('canvas').boundingBox();
 await page.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.5);await page.mouse.down();await page.mouse.move(rect.x+rect.width*.8,rect.y+rect.height*.65,{steps:8});await page.mouse.up();await page.mouse.wheel(0,-200);await settle();assert.deepEqual(pose(await camera()),locked);
 const cdp=await context.newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:130,y:350,id:1},{x:230,y:350,id:2}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:80,y:300,id:1},{x:280,y:400,id:2}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settle();assert.deepEqual(pose(await camera()),locked);
 // Locked view still lets the user activate visible furniture.
 await tap('bookcase');await page.locator('.shelf-view').waitFor();await button('返回').click();await room();assert.deepEqual(pose(await camera()),locked);
 await page.reload();await room();assert.deepEqual(pose(await camera()),locked);assert.deepEqual(pose((await saved()).settings.room3DCamera),locked);
 await page.screenshot({path:'qa-v026/locked.png'});
 await button('装修').click();await room();assert.equal((await camera()).locked,false);assert.equal((await camera()).framing,'overview');
 await button('放大房间').click();await button('保存布置').click();await page.locator('.device-home').waitFor();await room();assert.deepEqual(pose(await camera()),locked);
 await button('解锁视角').click();await button('查看房间全貌').click();await settle();assert.equal((await camera()).framing,'overview');
 await page.screenshot({path:'qa-v026/overview.png'});await button('返回保存的视角').click();await settle();
 const restored=pose(await camera());assert.deepEqual({...restored,locked:true},locked);
 await button('更多选项').click();await button('默认近景').click();await settle();assert.equal((await camera()).zoom,1);
 await button('更多选项').click();await button('回到保存的视角').click();await settle();assert.equal((await camera()).zoom,1.2);
 await button('更多选项').click();await button('默认近景').click();await settle();
 // Drag adjusts the unlocked camera; it persists without replacing the bookmark.
 const before=await camera();await page.mouse.move(190,400);await page.mouse.down();await page.mouse.move(210,410,{steps:4});await page.mouse.up();await settle();assert.notDeepEqual((await camera()).position,before.position);assert.deepEqual((await camera()).bookmark,before.bookmark);
 await button('更多选项').click();await button('默认近景').click();await settle();
 for(const [width,height] of [[320,740],[390,844],[430,932],[844,390]]){
  await page.setViewportSize({width,height});await settle();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const undersized=await page.locator('button:visible').evaluateAll(ns=>ns.filter(n=>!n.disabled&&!n.closest('[inert]')).map(n=>({name:n.getAttribute('aria-label')||n.textContent,r:n.getBoundingClientRect()})).filter(({r})=>r.width<43.9||r.height<43.9));assert.deepEqual(undersized,[]);
  const canvas=await page.locator('canvas').boundingBox(),home=await page.locator('.home-view').boundingBox();assert.ok(canvas.height/home.height>.98);
  await page.screenshot({path:`qa-v026/home-${width}.png`});
 }
 await page.setViewportSize({width:390,height:844});await button('固定当前视角').click();await settle();const fixed=pose(await camera());
 await button('氛围').click();await button('窗外').click();await button('夜晚').click();await settle();
 const canvas=await page.locator('canvas').boundingBox(),panel=await page.locator('.ambience-panel').boundingBox();assert.ok(canvas.y+canvas.height<=panel.y+1);assert.deepEqual(pose(await camera()),fixed);
 await page.screenshot({path:'qa-v026/ambience.png'});await close();await settle();assert.deepEqual(pose(await camera()),fixed);
 const after=await saved();assert.deepEqual(after.books,initial.books);assert.deepEqual(after.notes,initial.notes);assert.deepEqual(after.room3d,initial.room3d);
 assert.deepEqual(errors,[]);
 console.log('PASS close-up full-screen layout; save/lock blocks drag, pinch, wheel; furniture remains tappable; reload and navigation preserve camera; edit isolated; overview/return; 320/390/430/landscape; live ambience; books/notes/layout retained');
}catch(error){await page.screenshot({path:'qa-v026/failure.png'});throw error;}finally{await browser.close();}
