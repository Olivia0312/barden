import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce',deviceScaleFactor:2});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true});
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{resolve(q.result);db.close();};};}));
const settle=()=>page.waitForTimeout(200);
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
 await mkdir('qa-v027',{recursive:true});await page.goto('http://localhost:4173/');await room();
 const initial=await saved();assert.equal(initial.room3d.items['room-tv'].visible,false);
 const imageData=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=1200;const c=canvas.getContext('2d');c.fillStyle='#b9d4ce';c.fillRect(0,0,1800,1200);c.fillStyle='#eee5ce';c.beginPath();c.arc(1300,260,110,0,7);c.fill();c.fillStyle='#637e66';c.beginPath();c.moveTo(0,1200);c.lineTo(850,400);c.lineTo(1800,1200);c.fill();c.fillStyle='#d99770';c.fillRect(980,690,300,300);return canvas.toDataURL('image/png').split(',')[1];});
 const fixture={name:'personal-photo.png',mimeType:'image/png',buffer:Buffer.from(imageData,'base64')};
 // Existing artwork is directly tappable; saves and cancels must be independent.
 await button('查看房间全貌').click();await settle();await tap('wall-art');
 await page.locator('[data-photo-file]').setInputFiles(fixture);await page.waitForFunction(()=>!document.querySelector('[data-photo-key="zoom"]').disabled&&!document.querySelector('.photo-adjust').hidden);
 await page.locator('[data-photo-key="zoom"]').fill('1.6');await page.locator('.photo-adjust summary').click();await page.locator('[data-photo-key="x"]').fill('0.7');
 await page.locator('.photo-adjust summary').click();await page.screenshot({path:'qa-v027/photo-editor.png'});
 const cropBounds=await page.locator('.photo-preview').boundingBox(),canvasBounds=await page.locator('.photo-preview canvas').boundingBox();assert.ok(canvasBounds.y+canvasBounds.height<=cropBounds.y+cropBounds.height);
 const canvas=page.locator('.photo-preview canvas'),bounds=await canvas.boundingBox();await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);await page.mouse.down();await page.mouse.move(bounds.x+bounds.width/2-20,bounds.y+bounds.height/2);await page.mouse.up();assert.notEqual(await page.locator('[data-photo-key="x"]').inputValue(),'0.7');await page.locator('.photo-adjust summary').click();await page.locator('[data-photo-key="x"]').fill('0.7');
 const hit=await button('保存照片').evaluate(n=>{const r=n.getBoundingClientRect();return n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});assert.equal(hit,true,'Save stays visible when position controls expand');
 await button('保存照片').click();await page.locator('[data-photo-editor]').waitFor({state:'detached'});await settle();
 const stored=await saved();assert.equal(stored.photos['wall-art'].zoom,1.6);assert.equal(stored.photos['wall-art'].x,.7);
 const dimensions=await page.evaluate(async src=>{const img=new Image();img.src=src;await img.decode();return [img.naturalWidth,img.naturalHeight];},stored.photos['wall-art'].src);assert.equal(Math.max(...dimensions),1280);
 await page.reload();await room();await tap('wall-art');assert.equal(await page.locator('[data-photo-key="zoom"]').inputValue(),'1.6');
 await page.locator('[data-photo-key="zoom"]').fill('2.3');await button('取消').click();assert.equal((await saved()).photos['wall-art'].zoom,1.6);
 // A failed photo save must keep the editor and original persisted picture.
 await tap('wall-art');await page.waitForFunction(()=>!document.querySelector('[data-photo-key="zoom"]').disabled);await page.locator('[data-photo-key="zoom"]').fill('2');
 await page.evaluate(()=>{window.originalTransaction=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(store,mode,...args){if(mode==='readwrite')throw new DOMException('fixture quota','QuotaExceededError');return window.originalTransaction.call(this,store,mode,...args);};});
 await button('保存照片').click();await page.waitForFunction(()=>document.querySelector('[data-photo-status]').textContent.includes('未保存'));assert.equal((await saved()).photos['wall-art'].zoom,1.6);
 await page.evaluate(()=>{IDBDatabase.prototype.transaction=window.originalTransaction;});await button('取消').click();
 await button('更多选项').click();await button('相框').click();await page.locator('[data-action="edit-frame"][data-id="desk-frame"]').click();
 await page.locator('[data-photo-file]').setInputFiles(fixture);await page.waitForFunction(()=>!document.querySelector('[data-photo-action="save"]').disabled);await button('保存照片').click();await page.locator('[data-photo-editor]').waitFor({state:'detached'});
 assert.equal((await saved()).photos['desk-frame'].zoom,1);assert.equal((await saved()).photos['wall-art'].zoom,1.6);
 await page.locator('[data-action="place-personal"][data-id="desk-frame"]').click();await room();await button('换照片').click();await page.locator('[data-photo-editor]').waitFor();await page.locator('[data-photo-action="cancel"]').click();await button('保存布置').click();await room();
 // Place TV without rearranging existing objects, then use an actual mesh hit.
 await button('更多选项').click();await button('观影').click();await button('放入电视').click();await room();await button('保存布置').click();await room();
 const placed=await saved();assert.equal(placed.room3d.items['room-tv'].visible,true);assert.equal(placed.room3d.items['desk-frame'].visible,true);
 for(const [id,item] of Object.entries(initial.room3d.items))if(!['room-tv','desk-frame'].includes(id))assert.deepEqual(placed.room3d.items[id],item);
 if(await button('查看房间全貌').count())await button('查看房间全貌').click();await settle();await page.screenshot({path:'qa-v027/personal-room.png'});await tap('room-tv');await page.locator('[data-cinema]').waitFor();
 await page.screenshot({path:'qa-v027/cinema-empty.png'});
 await button('＋ 添加视频').click();await page.locator('#cinema-link').fill('https://b23.tv/a1');await button('加入片单').click();assert.match(await page.locator('[data-form-status]').textContent(),/短链接/);
 await page.locator('#cinema-link').fill('https://www.bilibili.com/video/BV1B7411m7LV/?p=2');await page.locator('#cinema-name').fill('留给周末的一段影像');await button('加入片单').click();await page.locator('.cinema-form').waitFor({state:'hidden'});
 assert.equal((await saved()).cinema.items.length,1);
 await button('＋ 添加视频').click();await page.locator('#cinema-link').fill('https://www.bilibili.com/video/BV1B7411m7LV/?p=2');await button('加入片单').click();assert.match(await page.locator('[data-form-status]').textContent(),/已经/);await button('取消').click();
 // Fixture verifies our embed URL/lifecycle; real remote playback is probed separately.
 await context.route('https://player.bilibili.com/player.html*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0;background:#243b35;color:#eee;height:100vh;display:grid;place-items:center;font:14px sans-serif">官方播放器 · 测试占位</body>'}));
 await button('观看留给周末的一段影像').click();await page.locator('.cinema-player iframe').waitFor();await settle();
 const src=await page.locator('iframe').getAttribute('src');assert.ok(src.startsWith('https://player.bilibili.com/player.html?'));assert.equal(new URL(src).searchParams.get('p'),'2');assert.equal(new URL(src).searchParams.get('autoplay'),'0');
 assert.ok((await page.locator('iframe').getAttribute('sandbox')).includes('allow-presentation'));
 for(const width of [320,390,430]){await page.setViewportSize({width,height:844});await settle();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.ok(await page.locator('[data-cinema]').evaluate(n=>n.scrollWidth<=n.clientWidth+1));}
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'qa-v027/cinema-player-fixture.png'});await page.locator('.cinema-source summary').click();assert.ok(await page.locator('.cinema-source details').getAttribute('open')!==null);assert.ok(await page.locator('[data-cinema]').evaluate(n=>n.scrollWidth<=n.clientWidth+1));await page.locator('.cinema-source summary').click();
 await button('返回').click();await room();assert.equal(await page.locator('iframe').count(),0);
 await button('更多选项').click();await button('相框').click();await page.locator('[data-action="edit-frame"][data-id="wall-art"]').click();await page.waitForFunction(()=>!document.querySelector('[data-photo-action="remove"]').disabled);await button('恢复原画').click();await button('保存照片').click();await page.locator('[data-photo-editor]').waitFor({state:'detached'});assert.equal((await saved()).photos['wall-art'],undefined);assert.ok((await saved()).photos['desk-frame']);
 await page.goto('http://localhost:4173/?view=cinema');await button('观看留给周末的一段影像').waitFor();assert.equal(await page.locator('iframe').count(),0);
 assert.match(await page.locator('.cinema-watch small').textContent(),/上次打开/);
 await page.locator('.cinema-item-more summary').click();await button('移除').click();await page.locator('.cinema-empty').waitFor();assert.equal((await saved()).cinema.items.length,0);
 assert.deepEqual(errors,[]);console.log('PASS photo upload/crop/cancel/reload, independent frames, TV placement and mesh activation, watchlist validation/persistence, iframe lifecycle, 320–430 px layouts.');
}catch(error){await page.screenshot({path:'qa-v027/failure.png',fullPage:true});console.error('PAGE ERRORS',errors);throw error;}finally{await browser.close();}
