import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const base=process.env.BARDEN_TEST_BASE||'http://localhost:4173';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce',deviceScaleFactor:2});
await context.addInitScript(()=>{localStorage.setItem('barden-local-mode','yes');localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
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
 await mkdir('qa-v027',{recursive:true});await page.goto(base+'/');await room();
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
 // A retired TV and watchlist in an old save remain intact, without a player entry.
 const legacy=await page.evaluate(async()=>{
   const {visibility3D}=await import('/src/room-3d-model.js');
   return new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{
     const db=r.result,t=db.transaction('data','readwrite'),store=t.objectStore('data'),q=store.get('state');let state;
     q.onsuccess=()=>{state=q.result;visibility3D(state.room3d,'room-tv',true);state.cinema={items:[{id:'BV1B7411m7LV:1',bvid:'BV1B7411m7LV',part:1,title:'保留的片单',added:123}],lastOpened:'BV1B7411m7LV:1'};store.put(state,'state');};
     t.oncomplete=()=>{db.close();resolve(state);};
   };});
 });
 await page.reload();await room();
 await button('更多选项').click();assert.equal(await button('观影').count(),0);assert.equal(await button('相框').count(),1);await close();
 await button('装修').click();await room();await button('打开家具库').click();
 assert.equal(await page.locator('.furniture-card[data-id="room-tv"]').count(),0);assert.equal(await button('影音').count(),0);assert.equal(await page.locator('.furniture-card[data-id="desk-frame"]').count(),1);
 await close();await button('取消').click();await room();
 if(await button('查看房间全貌').count())await button('查看房间全貌').click();await settle();await tap('room-tv');assert.equal(await page.locator('[data-cinema],iframe').count(),0);
 assert.deepEqual((await saved()).cinema,legacy.cinema);assert.deepEqual((await saved()).books,legacy.books);assert.deepEqual((await saved()).room3d.items['room-tv'],legacy.room3d.items['room-tv']);
 await button('更多选项').click();await button('相框').click();await page.locator('[data-action="edit-frame"][data-id="wall-art"]').click();await page.waitForFunction(()=>!document.querySelector('[data-photo-action="remove"]').disabled);await button('恢复原画').click();await button('保存照片').click();await page.locator('[data-photo-editor]').waitFor({state:'detached'});assert.equal((await saved()).photos['wall-art'],undefined);assert.ok((await saved()).photos['desk-frame']);
 await page.goto(base+'/?view=cinema');await room();assert.equal(await page.locator('[data-cinema],iframe').count(),0);assert.deepEqual((await saved()).cinema,legacy.cinema);
 assert.deepEqual(errors,[]);console.log('PASS photo editing, cinema/menu/catalog withdrawal, legacy TV decoration, watchlist and book retention, retired deep links return home.');
}catch(error){await page.screenshot({path:'qa-v027/failure.png',fullPage:true});console.error('PAGE ERRORS',errors);throw error;}finally{await browser.close();}
