import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[],missing=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()===404)missing.push(r.url());});
const ready=()=>page.locator('[data-room-3d][data-ready="true"]').waitFor();
const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,g=db.transaction('data').objectStore('data').get('state');g.onsuccess=()=>{resolve(g.result);db.close();};};}));
async function save(){await page.getByRole('button',{name:'保存布置',exact:true}).click();await page.getByRole('button',{name:'装修',exact:true}).waitFor();await ready();}
async function point(id){
 const model=(await saved()).room3d;
 return page.evaluate(async({id,model})=>{
   const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js'),root=document.querySelector('[data-room-3d]'),canvas=root.querySelector('canvas'),rect=canvas.getBoundingClientRect(),c=JSON.parse(root.dataset.camera);
   const camera=new THREE.OrthographicCamera(-5.7,5.7,5.7*c.height/c.width,-5.7*c.height/c.width,.1,100);camera.position.fromArray(c.position);camera.zoom=c.zoom;camera.lookAt(new THREE.Vector3(...c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
   const world=createRoomScene();world.sync(model);world.scene.updateMatrixWorld(true);const ray=new THREE.Raycaster();let result;
   outer:for(let y=rect.top+120;y<rect.bottom-20;y+=3)for(let x=rect.left+10;x<rect.right-10;x+=3){
     if(document.elementFromPoint(x,y)!==canvas)continue;ray.setFromCamera(new THREE.Vector2((x-rect.x)/rect.width*2-1,1-(y-rect.y)/rect.height*2),camera);
     const hits=ray.intersectObjects([...world.objects.values()].filter(o=>o.visible),true);let hit=hits[0]?.object;
     while(hit&&!hit.userData.itemId)hit=hit.parent;
     if(hit?.userData.itemId===id){result={x,y};break outer;}
   }world.dispose();if(!result)throw Error('No visible point for '+id);return result;
 },{id,model});
}
async function targets(){
 const invalid=await page.locator('button:visible').evaluateAll(nodes=>nodes.filter(n=>!n.disabled).map(n=>({name:n.getAttribute('aria-label')||n.textContent.trim(),r:n.getBoundingClientRect()})).filter(({r})=>r.height<43.9||r.width<43.9).map(({name,r})=>({name,w:r.width,h:r.height})));
 assert.deepEqual(invalid,[],'All visible enabled touch controls are at least 44×44');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}
try{
 await page.goto('http://127.0.0.1:4173/');await ready();const initial=await saved();await targets();
 assert.equal(await page.locator('[data-action="room-view"]').count(),0);
 assert.equal(await page.locator('[data-room-entry]').count(),0,'Furniture opens directly without floating labels');
 await page.screenshot({path:'barden-v07-home.png'});
 // Direct mesh touches, rather than label buttons.
 let p=await point('bookcase');await page.touchscreen.tap(p.x,p.y);await page.locator('.bookshelf').waitFor();await targets();
 await page.screenshot({path:'barden-v07-shelf.png'});
 await page.locator('.spine').first().click();await page.locator('.reader-text').waitFor();await targets();
 await page.getByRole('button',{name:'返回',exact:true}).click();await page.getByRole('button',{name:'返回',exact:true}).click();await ready();
 p=await point('record-player');await page.touchscreen.tap(p.x,p.y);await page.getByRole('heading',{name:'背景音乐',exact:true}).waitFor();await targets();
 await page.getByRole('button',{name:/雨落窗边/}).click();assert.ok(await page.locator('[data-action="music-track"].active').count());
 await page.screenshot({path:'barden-v07-music.png'});await page.getByRole('button',{name:'关闭',exact:true}).click();await ready();
 console.log('PASS real mesh taps open shelf/music; reader remains fullscreen');
 // Dragging from an interactive mesh must only rotate the camera.
 p=await point('bookcase');await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+45,p.y+25,{steps:6});await page.mouse.up();await frame();assert.ok(await page.locator('.room3d').isVisible());assert.equal(await page.locator('.sheet-panel').count(),0);
 await page.getByRole('button',{name:'查看房间全貌'}).click();await frame();
 p=await point('record-player');const cdp=await context.newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:p.x,y:p.y}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:p.x,y:p.y},{id:2,x:p.x+50,y:p.y}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:p.x-10,y:p.y},{id:2,x:p.x+65,y:p.y}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await frame();assert.equal(await page.locator('.sheet-panel').count(),0);
 console.log('PASS orbit/pinch beginning on bookcase or player does not open pages');
 // Selecting the first object reveals controls without shifting the canvas under the finger.
 await page.getByRole('button',{name:'装修',exact:true}).click();await ready();
 assert.equal(await page.locator('.room3d-dock').isVisible(),false);
 assert.equal(await page.locator('.room3d-prompt').count(),0);
 await page.getByRole('button',{name:'查看房间全貌'}).click();await frame();
 const unselected=await page.locator('.room3d canvas').boundingBox();
 await page.screenshot({path:'barden-v071-edit-idle.png'});
 p=await point('armchair');await page.touchscreen.tap(p.x,p.y);await frame();
 assert.equal(await page.locator('[data-room-3d]').getAttribute('data-selected-id'),'armchair');
 assert.equal(await page.locator('.room3d-dock').isVisible(),true);
 assert.deepEqual(await page.locator('.room3d canvas').boundingBox(),unselected);
 await targets();await page.screenshot({path:'barden-v071-edit-selected.png'});
 await page.getByRole('button',{name:'取消选择家具'}).click();await frame();
 assert.equal(await page.locator('.room3d-dock').isVisible(),false);
 assert.deepEqual(await page.locator('.room3d canvas').boundingBox(),unselected);
 p=await point('armchair');await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+25,p.y+12,{steps:5});await page.mouse.up();await frame();
 assert.equal(await page.locator('[data-room-3d]').getAttribute('data-selected-id'),'armchair');
 assert.deepEqual(await page.locator('.room3d canvas').boundingBox(),unselected);
 await page.getByRole('button',{name:'收起',exact:true}).click();assert.equal(await page.locator('.room3d-dock').isVisible(),false);
 await page.getByRole('button',{name:'取消',exact:true}).click();await ready();
 assert.deepEqual((await saved()).room3d,initial.room3d);
 console.log('PASS no idle panel, select/deselect/store visibility, stable canvas during first drag');
 // Store every original object (including nested accessories), then restore via library.
 await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'家具',exact:true}).click();
 for(const [id,item] of Object.entries(initial.room3d.items).filter(([,item])=>item.visible)){
   const button=page.locator(`[data-action="toggle-room-item"][data-id="${id}"]`);
   if((await button.textContent())==='收起')await button.click();
 }
 await page.getByRole('button',{name:'关闭',exact:true}).click();await page.getByRole('button',{name:'＋ 家具',exact:true}).click();
 await page.getByRole('button',{name:'已收纳',exact:true}).click();assert.equal(await page.locator('.furniture-card').count(),40);
 await page.locator('.furniture-card img').evaluateAll(nodes=>Promise.all(nodes.map(n=>{n.loading='eager';return n.decode();})));await targets();await page.screenshot({path:'barden-v07-library.png'});
 await page.getByRole('button',{name:'放入绿漆书柜',exact:true}).click();await ready();assert.equal(await page.locator('[data-room-3d]').getAttribute('data-selected-id'),'bookcase');
 await targets();await page.screenshot({path:'barden-v07-edit.png'});await save();await page.reload();await ready();
 const restored=await saved();assert.ok(restored.room3d.items.bookcase.visible);assert.ok(restored.room3d.items['trailing-plant'].visible);assert.equal(restored.room3d.items['record-player'].visible,false);
 assert.deepEqual(restored.books.map(({location,lastRead,...b})=>b),initial.books.map(({location,lastRead,...b})=>b));assert.deepEqual(restored.notes.map(({anchor,...n})=>n),initial.notes.map(({anchor,...n})=>n));
 assert.equal(await page.locator('[data-room-entry="record-player"]').isVisible(),false);
 // Bottom navigation remains usable even when the physical entrance is stored.
 await page.getByRole('button',{name:'音乐',exact:true}).click();await page.getByRole('heading',{name:'背景音乐'}).waitFor();await page.getByRole('button',{name:'关闭',exact:true}).click();
 console.log('PASS all initial furniture returns to the library, books remain separate; parent restore; persistence and tabs');
 // Legacy settings/data migration keeps actual content intact.
 await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('data','readwrite'),s=t.objectStore('data'),g=s.get('state');g.onsuccess=()=>{const v=g.result;v.version=7;v.room3d.version=3;delete v.room3d.items['record-player'];v.room3d.order=v.room3d.order.filter(id=>id!=='record-player');v.settings.roomView='2d';v.room={version:2,items:{desk:{x:123,y:321}}};s.put(v,'state');};t.oncomplete=()=>{db.close();resolve();};};}));
 await page.reload();await ready();const migrated=await saved();assert.equal(migrated.settings.roomView,'3d');assert.equal(migrated.room3d.version,5);assert.equal(migrated.room.items.desk.x,123);assert.deepEqual(migrated.books,restored.books);assert.deepEqual(migrated.notes,restored.notes);assert.deepEqual(migrated.room3d.items.bookcase,restored.room3d.items.bookcase);
 for(const width of [320,375,430]){
  await page.setViewportSize({width,height:740});await frame();await targets();await page.getByRole('button',{name:'书架',exact:true}).click();await targets();await page.getByRole('button',{name:'管理',exact:true}).click();await targets();await page.getByRole('button',{name:'完成',exact:true}).click();await page.getByRole('button',{name:'返回',exact:true}).click();await ready();
  await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'家具',exact:true}).click();await targets();await page.getByRole('button',{name:'定位绿漆书柜',exact:true}).click();await ready();await targets();await page.getByRole('button',{name:'取消',exact:true}).click();await ready();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);console.log('PASS 320/375/390/430 touch targets, legacy migration, no missing assets or JS errors');
}catch(e){await page.screenshot({path:'mobile-upgrade-failure.png'});throw e;}finally{await browser.close();}
