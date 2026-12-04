const BASE=process.env.BARDEN_TEST_URL||'http://127.0.0.1:4173';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
await context.route('**/api/auth/session',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({enabled:false,user:null})}));
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const ready=()=>page.locator('[data-room-3d][data-ready="true"]').waitFor();
const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{resolve(q.result);db.close();};};}));
async function setState(state){await page.evaluate(state=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('data','readwrite');t.objectStore('data').put(state,'state');t.oncomplete=()=>{db.close();resolve();};};}),state);await page.reload();await ready();}
async function save(){await page.getByRole('button',{name:'保存布置',exact:true}).click();await page.getByRole('button',{name:'装修',exact:true}).waitFor();await ready();}
async function project(v){return page.evaluate(async v=>{
 const THREE=await import('three'),root=document.querySelector('[data-room-3d]'),r=root.querySelector('canvas').getBoundingClientRect(),c=JSON.parse(root.dataset.camera);
 const camera=new THREE.OrthographicCamera(-5.7,5.7,5.7*c.height/c.width,-5.7*c.height/c.width,.1,100);camera.position.fromArray(c.position);camera.zoom=c.zoom;camera.lookAt(new THREE.Vector3(...c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
 const p=new THREE.Vector3(...v).project(camera);return {x:r.x+(p.x+1)*r.width/2,y:r.y+(1-p.y)*r.height/2};
},v);}
async function begin(item){const p=await project([item.x,item.y+.12,item.z+.025]);await page.mouse.move(p.x,p.y);await page.mouse.down();assert.equal(await page.locator('[data-room-3d]').getAttribute('data-selected-id'),'teacup');return p;}
async function move(point){await page.mouse.move(point.x,point.y,{steps:8});await frame();}
async function expectTarget(key){await page.waitForFunction(key=>document.querySelector('[data-room-3d]').dataset.dropTarget===key,key);assert.equal(await page.locator('[data-room-3d]').getAttribute('data-drop-valid'),'true');}
try{
 await page.goto(BASE+'/');await ready();const initial=await saved(),fixture=structuredClone(initial);
 for(const [id,item] of Object.entries(fixture.room3d.items)){item.visible=['bookcase','desk','teacup'].includes(id);item.parent=null;item.hiddenBy=null;item.rotation=0;}
 Object.assign(fixture.room3d.items.bookcase,{x:-2,z:-1.9});Object.assign(fixture.room3d.items.desk,{x:1.6,z:-1.2});Object.assign(fixture.room3d.items.teacup,{x:0,y:0,z:1.7});
 await setState(fixture);await page.getByRole('button',{name:'装修',exact:true}).click();await ready();await frame();
 await begin(fixture.room3d.items.teacup);await move(await project([1.6,1.48,-1.2]));await expectTarget('desk:0');
 assert.match(await page.locator('.room3d-drop-label').innerText(),/松手放置/);await page.screenshot({path:'barden-v09-table-preview.png'});
 assert.deepEqual((await saved()).room3d.items.teacup,fixture.room3d.items.teacup,'Hover never persists an unfinished drag');
 await page.mouse.up();await frame();assert.equal(await page.locator('.room3d-drop-label').isVisible(),false);await save();
 let state=await saved();assert.equal(state.room3d.items.teacup.parent,'desk');assert.equal(state.room3d.items.teacup.y,1.33);await page.reload();await ready();assert.deepEqual((await saved()).room3d.items.teacup,state.room3d.items.teacup);
 console.log('PASS drag from floor directly into visible tabletop volume, preview, commit, save/reload');
 // An empty opening on the second shelf, above the shelf plane itself.
 await setState(fixture);await page.getByRole('button',{name:'装修',exact:true}).click();await ready();await frame();
 await begin(fixture.room3d.items.teacup);await move(await project([-2.62,.98,-1.86]));await expectTarget('bookcase:1');await page.screenshot({path:'barden-v09-shelf-preview.png'});await page.mouse.up();await save();
 state=await saved();assert.equal(state.room3d.items.teacup.parent,'bookcase');assert.equal(state.room3d.items.teacup.y,.85);
 console.log('PASS specific shelf opening places on that shelf, regardless of original height');
 // The visible top is 3.02m, and must not be clamped back to the old 3m limit.
 await setState(fixture);await page.getByRole('button',{name:'装修',exact:true}).click();await ready();await frame();
 await begin(fixture.room3d.items.teacup);await move(await project([-1.7,3.12,-1.9]));await expectTarget('bookcase:4');await page.mouse.up();await save();state=await saved();assert.equal(state.room3d.items.teacup.y,3.02);await page.reload();await ready();assert.equal((await saved()).room3d.items.teacup.y,3.02);
 console.log('PASS top cap height survives normalization');
 // A book-filled opening is not a valid landing spot, even though the shelf
 // itself is the item's intended parent and excluded by coarse floor collision.
 await setState(fixture);await page.getByRole('button',{name:'装修',exact:true}).click();await ready();await frame();
 await begin(fixture.room3d.items.teacup);await move(await project([-1.75,1.70,-1.85]));assert.equal(await page.locator('[data-room-3d]').getAttribute('data-drop-valid'),'false');await page.screenshot({path:'barden-v09-blocked-preview.png'});await page.mouse.up();await save();assert.deepEqual((await saved()).room3d.items.teacup,fixture.room3d.items.teacup);
 console.log('PASS occupied shelf rejects drop and returns object to its original position');
 // A rotated table uses the same visible surface for picking and placement.
 const rotated=structuredClone(fixture);rotated.room3d.items.desk.rotation=.55;
 await setState(rotated);await page.getByRole('button',{name:'装修',exact:true}).click();await ready();await frame();
 await begin(rotated.room3d.items.teacup);await move(await project([1.6,1.48,-1.2]));await expectTarget('desk:0');await page.mouse.up();await save();assert.equal((await saved()).room3d.items.teacup.parent,'desk');
 console.log('PASS rotated surface');
 // Escape and a second finger cancel the preview without committing a pose.
 await setState(fixture);await page.getByRole('button',{name:'装修',exact:true}).click();await ready();await frame();
 await begin(fixture.room3d.items.teacup);await move(await project([1.6,1.48,-1.2]));await expectTarget('desk:0');await page.keyboard.press('Escape');await page.mouse.up();assert.equal(await page.locator('.room3d-drop-label').isVisible(),false);await save();assert.deepEqual((await saved()).room3d.items.teacup,fixture.room3d.items.teacup);
 await page.getByRole('button',{name:'装修',exact:true}).click();await ready();await frame();
 const cdp=await context.newCDPSession(page),p=await project([0,.12,1.725]),q=await project([1.6,1.48,-1.2]);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:p.x,y:p.y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:q.x,y:q.y}]});await expectTarget('desk:0');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:q.x,y:q.y},{id:2,x:q.x-50,y:q.y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:q.x+10,y:q.y},{id:2,x:q.x-65,y:q.y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 assert.equal(await page.locator('.room3d-drop-label').isVisible(),false);await save();assert.deepEqual((await saved()).room3d.items.teacup,fixture.room3d.items.teacup);
 assert.deepEqual((await saved()).books,initial.books);assert.deepEqual((await saved()).notes,initial.notes);assert.deepEqual(errors,[]);console.log('PASS Escape, touch pinch rollback, no JS errors, books/notes retained');
}catch(error){await page.screenshot({path:'surface-drop-failure.png'});throw error;}finally{await browser.close();}
