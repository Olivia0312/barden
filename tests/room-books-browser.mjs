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
const close=()=>page.getByRole('button',{name:'关闭',exact:true}).click();
async function point(id,pinId=''){
  const state=await saved();return page.evaluate(async({id,pinId,state})=>{
    const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js'),{pinView,resumeBook}=await import('/src/room-life.js');
    const root=document.querySelector('[data-room-3d]'),canvas=root.querySelector('canvas'),r=canvas.getBoundingClientRect(),c=JSON.parse(root.dataset.camera);
    const camera=new THREE.OrthographicCamera(-5.7,5.7,5.7*c.height/c.width,-5.7*c.height/c.width,.1,100);camera.position.fromArray(c.position);camera.zoom=c.zoom;camera.lookAt(new THREE.Vector3(...c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
    const {placedBooks}=await import('/src/room-books.js');const world=createRoomScene();world.sync(state.room3d);world.setLife({roomBooks:placedBooks(state.room3d,state.books),pins:state.roomLife.pins.map(p=>pinView(state,p)),audio:{}});world.scene.updateMatrixWorld(true);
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
 const camera=new THREE.OrthographicCamera(-5.7,5.7,5.7*c.height/c.width,-5.7*c.height/c.width,.1,100);camera.position.fromArray(c.position);camera.zoom=c.zoom;camera.lookAt(new THREE.Vector3(...c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
 const p=new THREE.Vector3(...v).project(camera);return {x:r.x+(p.x+1)*r.width/2,y:r.y+(1-p.y)*r.height/2};
},v);}
try{
 await page.goto('http://127.0.0.1:4173/');await room();const initial=await saved();assert.equal(initial.room3d.items['closed-book'].bookId,'demo-0');
 await page.getByRole('button',{name:'书架',exact:true}).click();await page.getByRole('button',{name:'阅读一间自己的小屋',exact:true}).click();await reader();await page.getByRole('button',{name:'下一页',exact:true}).click();const progress=(await settle()).books.find(b=>b.id==='demo-1').location;
 await page.getByRole('button',{name:'返回',exact:true}).click();await page.getByRole('button',{name:'摆放图书',exact:true}).click();assert.equal(await page.locator('.room-book-row').count(),8);await fit();await page.screenshot({path:'barden-v012-book-picker.png'});
 await page.getByRole('button',{name:'放入书房：一间自己的小屋',exact:true}).click();await room();assert.equal(await page.locator('[data-3d-name]').innerText(),'一间自己的小屋');assert.equal(await page.getByRole('button',{name:'收回书架',exact:true}).isVisible(),true);assert.equal((await saved()).room3d.items['room-book:demo-1'],undefined);await fit();
 await page.getByRole('button',{name:'取消',exact:true}).click();await room();assert.equal((await saved()).room3d.items['room-book:demo-1'],undefined);
 console.log('PASS shelf lists every book; taking a book enters decoration; cancellation does not persist it');
 await page.getByRole('button',{name:'书架',exact:true}).click();await page.getByRole('button',{name:'摆放图书',exact:true}).click();await page.getByRole('button',{name:'放入书房：一间自己的小屋',exact:true}).click();await room();await page.screenshot({path:'barden-v012-book-edit.png'});await save();
 await page.getByRole('button',{name:'＋ 家具',exact:true}).click();await page.getByRole('button',{name:'图书',exact:true}).click();assert.equal(await page.locator('.room-book-row').count(),8);await page.getByRole('button',{name:'放入书房：雨停以后',exact:true}).click();await room();await save();await page.reload();await room();
 let state=await saved();for(const [id,book] of [['closed-book','demo-0'],['room-book:demo-1','demo-1'],['room-book:demo-2','demo-2']]){assert.equal(state.room3d.items[id].bookId,book);assert.ok(state.room3d.items[id].visible);}
 await page.screenshot({path:'barden-v012-room-books.png'});
 for(const [id,title] of [['closed-book','窗边来信'],['room-book:demo-1','一间自己的小屋'],['room-book:demo-2','雨停以后']]){await tap(id);await reader();assert.equal(await page.locator('.reader-header h1').innerText(),title);if(id==='room-book:demo-1')assert.deepEqual((await saved()).books.find(b=>b.id==='demo-1').location,progress);await page.getByRole('button',{name:'返回',exact:true}).click();await room();}
 console.log('PASS multiple independent books survive reload; real mesh taps open their own book and progress, never the last-read substitute');
 const beforeReturn=await saved(),other=structuredClone(beforeReturn.room3d.items['room-book:demo-2']);
 await page.getByRole('button',{name:'书架',exact:true}).click();assert.match(await page.locator('.spine[data-id="demo-1"]').innerText(),/已取出/);await page.screenshot({path:'barden-v012-shelf.png'});
 await page.getByRole('button',{name:'摆放图书',exact:true}).click();await page.getByRole('button',{name:'收回书架：一间自己的小屋',exact:true}).click();state=await saved();assert.equal(state.room3d.items['room-book:demo-1'].visible,false);assert.deepEqual(state.room3d.items['room-book:demo-2'],other);assert.deepEqual(state.books.find(b=>b.id==='demo-1').location,progress);assert.deepEqual(state.notes,beforeReturn.notes);
 await close();await page.getByRole('button',{name:'管理',exact:true}).click();await page.getByRole('button',{name:'选择雨停以后',exact:true}).click();await page.getByRole('button',{name:'收回书架',exact:true}).waitFor();await fit();await page.getByRole('button',{name:'完成',exact:true}).click();
 for(const width of [320,430]){await page.setViewportSize({width,height:844});await page.getByRole('button',{name:'摆放图书',exact:true}).click();await fit();await close();}
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'导入图书',exact:true}).click();await page.locator('#book-file').setInputFiles({name:'自己的新书.txt',mimeType:'text/plain',buffer:Buffer.from('第一章 测试\n一页新的故事。'.repeat(30))});await page.locator('#import-title').fill('自己的新书');await page.getByRole('button',{name:'放入书架',exact:true}).click();await page.locator('.sheet-panel').waitFor({state:'hidden'});
 await page.getByRole('button',{name:'摆放图书',exact:true}).click();await page.getByRole('button',{name:'放入书房：自己的新书',exact:true}).click();await room();await save();state=await saved();const imported=state.books.find(b=>b.title==='自己的新书');assert.ok(state.room3d.items['room-book:'+imported.id].visible);
 console.log('PASS individual return preserves all reading data; imported books can be placed too; 320/390/430 mobile targets fit');
 // Isolated fixture: move the real dynamic book mesh from the floor onto a table.
 const fixture=structuredClone(state),id='room-book:demo-2';for(const [key,item] of Object.entries(fixture.room3d.items)){item.visible=['desk',id].includes(key);item.hiddenBy=null;}
 Object.assign(fixture.room3d.items[id],{x:0,y:0,z:1.7,parent:null,rotation:0});Object.assign(fixture.room3d.items.desk,{x:1.6,z:-1.2,rotation:0});fixture.settings.room3DCamera=null;
 await page.evaluate(state=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('data','readwrite');t.objectStore('data').put(state,'state');t.oncomplete=()=>{db.close();resolve();};};}),fixture);await page.reload();await room();await page.getByRole('button',{name:'装修',exact:true}).click();await room();await frame();
 const p=await point(id);await page.mouse.move(p.x,p.y);await page.mouse.down();assert.equal(await page.locator('[data-room-3d]').getAttribute('data-selected-id'),id);
 const q=await project([1.6,1.40,-1.2]);await page.mouse.move(q.x,q.y,{steps:8});await page.waitForFunction(()=>document.querySelector('[data-room-3d]').dataset.dropTarget==='desk:0');assert.equal(await page.locator('[data-room-3d]').getAttribute('data-drop-valid'),'true');await page.screenshot({path:'barden-v012-book-drop.png'});await page.mouse.up();await save();assert.equal((await saved()).room3d.items[id].parent,'desk');assert.equal((await saved()).room3d.items[id].y,1.33);
 await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'家具',exact:true}).click();await page.getByRole('button',{name:'定位雨停以后',exact:true}).click();await room();await page.getByRole('button',{name:'收回书架',exact:true}).click();await save();assert.equal((await saved()).room3d.items[id].visible,false);
 assert.deepEqual(errors,[]);console.log('PASS dynamic book uses visual drop volume and real surface attachment; selected-book dock returns just that book; no JS errors');
}catch(e){await page.screenshot({path:'room-books-failure.png'});console.log('ERRORS',errors);throw e;}finally{await browser.close();}
