import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {FURNITURE_3D,rotate3D} from '../src/room-3d-model.js';
const dir=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
const ready=()=>page.locator('[data-room-3d][data-ready="true"]').waitFor();
const saved=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('reading-cottage-prototype',1);request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{const db=request.result,get=db.transaction('data').objectStore('data').get('state');get.onsuccess=()=>{resolve(get.result);db.close();};get.onerror=()=>reject(get.error);};
}));
const camera=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(JSON.parse(document.querySelector('[data-room-3d]').dataset.camera)))));
async function select(id){
  await page.getByRole('button',{name:'家具',exact:true}).click();
  await page.locator(`[data-action="select-room-item"][data-id="${id}"]`).click();
  await ready();await page.waitForFunction(id=>document.querySelector('[data-room-3d]').dataset.selectedId===id,id);
}
async function save(){await page.getByRole('button',{name:'保存布置',exact:true}).click();await page.getByRole('button',{name:'装修',exact:true}).waitFor();await ready();}
// Project real mesh surfaces and check occlusion with the same public Three.js
// scene builder. No controller test hooks or synthetic state mutations are used.
async function meshPoint(id,model){
  return page.evaluate(async({id,model})=>{
    const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js');
    const node=document.querySelector('[data-room-3d]'),canvas=node.querySelector('canvas'),rect=canvas.getBoundingClientRect(),data=JSON.parse(node.dataset.camera);
    const camera=new THREE.OrthographicCamera(-5.7,5.7,5.7*data.height/data.width,-5.7*data.height/data.width,.1,100);
    camera.position.fromArray(data.position);camera.zoom=data.zoom;camera.lookAt(new THREE.Vector3(...data.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
    const world=createRoomScene();world.sync(model);world.scene.updateMatrixWorld(true);
    const meshes=[];world.objects.get(id).traverse(m=>{if(m.isMesh)meshes.push(m);});
    const points=[];
    for(const mesh of meshes){
      mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox;
      for(const x of [.25,.5,.75])for(const y of [.25,.5,.75])for(const z of [.2,.8]){
        const v=new THREE.Vector3(b.min.x+(b.max.x-b.min.x)*x,b.min.y+(b.max.y-b.min.y)*y,b.min.z+(b.max.z-b.min.z)*z);
        points.push(mesh.localToWorld(v));
      }
    }
    const ray=new THREE.Raycaster();let found=null;
    for(const point of points){
      const v=point.clone().project(camera),x=rect.x+(v.x+1)*rect.width/2,y=rect.y+(1-v.y)*rect.height/2;
      if(x<rect.left+18||x>rect.right-25||y<rect.top+115||y>rect.bottom-25||document.elementFromPoint(x,y)!==canvas)continue;
      ray.setFromCamera(new THREE.Vector2(v.x,v.y),camera);
      const hit=ray.intersectObjects([...world.objects.values()].filter(o=>o.visible),true)[0];if(!hit)continue;
      let target=hit.object;while(target&&!target.userData.itemId)target=target.parent;
      if(target?.userData.itemId===id){found={x,y};break;}
    }
    world.dispose();if(!found)throw new Error('No visible mesh point for '+id);return found;
  },{id,model});
}
async function drag(id,model,dx=15,dy=7){
  const p=await meshPoint(id,model);await page.mouse.move(p.x,p.y);await page.mouse.down();
  assert.equal(await page.locator('[data-room-3d]').getAttribute('data-selected-id'),id);
  await page.mouse.move(p.x+dx,p.y+dy,{steps:6});
  const dropValid=await page.locator('[data-room-3d]').getAttribute('data-drop-valid');
  await page.mouse.up();return {point:p,dropValid};
}
try{
  await page.goto('http://127.0.0.1:4173/');await ready();
  const initial=await saved();assert.equal(initial.version,9);assert.equal(Object.keys(initial.room3d.items).length,41);
  await page.screenshot({path:resolve(dir,'room3d-home-preview.png')});
  const view=await page.locator('.room3d canvas').boundingBox(),beforeCamera=await camera();
  await page.mouse.move(view.x+140,view.y+170);await page.mouse.down();await page.mouse.move(view.x+225,view.y+200,{steps:8});await page.mouse.up();
  assert.notDeepEqual((await camera()).position,beforeCamera.position,'Orbit changes real camera position');
  await page.getByRole('button',{name:'查看房间全貌'}).click();
  const beforeZoom=(await camera()).zoom;await page.getByRole('button',{name:'放大房间'}).click();assert.ok((await camera()).zoom>beforeZoom);
  await page.getByRole('button',{name:'查看房间全貌'}).click();
  console.log('PASS orbit and zoom');

  let model=initial.room3d;
  for(const def of FURNITURE_3D.filter(item=>!item.library)){
    await page.getByRole('button',{name:'装修',exact:true}).click();await select(def.id);
    const result=await drag(def.id,model);await save();
    const next=(await saved()).room3d;
    if(def.accessory&&result.dropValid==='false'){
      assert.deepEqual(next.items[def.id],model.items[def.id],'An invalid accessory drop must retain its original placement');
      console.log('PASS blocked drop returns '+def.id);
    }else{
      assert.notDeepEqual([next.items[def.id].x,next.items[def.id].y,next.items[def.id].z],[model.items[def.id].x,model.items[def.id].y,model.items[def.id].z],'Pointer drag must move '+def.id);
      console.log('PASS drag '+def.id);
    }
    model=next;
  }
  await page.reload();await ready();assert.deepEqual((await saved()).room3d,model,'All 21 transforms survive reload');
  assert.deepEqual((await saved()).room,initial.room,'3D editing preserves 2D layout');
  assert.deepEqual((await saved()).notes,initial.notes);assert.deepEqual((await saved()).books,initial.books);

  await page.getByRole('button',{name:'装修',exact:true}).click();await select('desk');
  await page.getByRole('button',{name:'向右旋转家具'}).click();await page.screenshot({path:resolve(dir,'room3d-detail-preview.png')});
  await page.getByRole('button',{name:'收起',exact:true}).click();
  await page.getByRole('button',{name:'取消',exact:true}).click();assert.deepEqual((await saved()).room3d,model,'Cancel discards changes');
  await page.getByRole('button',{name:'装修',exact:true}).click();await select('desk');
  const expectedRotation=structuredClone(model),canRotate=rotate3D(expectedRotation,'desk',Math.PI/12);
  await page.getByRole('button',{name:'向右旋转家具'}).click();await save();
  const rotated=(await saved()).room3d;assert.deepEqual(rotated.items,expectedRotation.items,'Rotation and attached objects respect the room after all drag attempts');
  model=rotated;
  console.log('PASS persistence, cancellation, '+(canRotate?'group rotation':'blocked group rotation'));

  await page.getByRole('button',{name:'装修',exact:true}).click();await select('armchair');
  const point=await meshPoint('armchair',model),cdp=await context.newCDPSession(page),zoom=(await camera()).zoom;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:point.x,y:point.y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:point.x+8,y:point.y+3}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:point.x+8,y:point.y+3},{id:2,x:point.x+58,y:point.y+3}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:point.x-8,y:point.y+3},{id:2,x:point.x+78,y:point.y+3}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForTimeout(150);assert.ok((await camera()).zoom>zoom);
  await save();assert.deepEqual((await saved()).room3d,model,'Pinch beginning on furniture cancels accidental movement');
  console.log('PASS touch pinch from furniture');

  await page.getByRole('button',{name:'装修',exact:true}).click();await select('desk');await page.getByRole('button',{name:'收起',exact:true}).click();await save();
  const hidden=(await saved()).room3d;assert.equal(hidden.items.desk.visible,false);
  for(const id of Object.keys(model.items).filter(id=>model.items[id].parent==='desk'))assert.equal(hidden.items[id].visible,false);
  await page.getByRole('button',{name:'装修',exact:true}).click();await select('desk');await save();assert.equal((await saved()).room3d.items.desk.visible,true);
  console.log('PASS hide and restore');

  for(const width of [320,375,430]){
    await page.setViewportSize({width,height:740});await page.waitForTimeout(180);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const canvas=await page.locator('.room3d canvas').boundingBox();assert.ok(canvas.width<=width&&canvas.height>300);
  }
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.getByRole('button',{name:'插画',exact:true}).count(),0);
  await page.getByRole('button',{name:'书架',exact:true}).click();await page.locator('.spine').first().click();
  assert.ok(await page.locator('.reader-text').isVisible());assert.equal(await page.locator('.room3d').count(),0);
  const previous=await saved();
  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('reading-cottage-prototype',1);
    request.onsuccess=()=>{const db=request.result,tx=db.transaction('data','readwrite'),store=tx.objectStore('data'),get=store.get('state');
      get.onsuccess=()=>{const state=get.result;delete state.room3d;delete state.settings.roomView;state.version=4;store.put(state,'state');};
      tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
  }));
  await page.reload();await ready();const migrated=await saved();
  assert.equal(migrated.version,9);assert.equal(migrated.settings.roomView,'3d');
  assert.deepEqual(migrated.books,previous.books);assert.deepEqual(migrated.notes,previous.notes);assert.deepEqual(migrated.room,previous.room);
  console.log('PASS migration from 2D-only data');

  const fallbackContext=await browser.newContext({viewport:{width:390,height:844}});
  await fallbackContext.addInitScript(()=>{
    localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){return type.includes('webgl')?null:original.call(this,type,...args);};
  });
  const fallback=await fallbackContext.newPage();await fallback.goto('http://127.0.0.1:4173/');
  await fallback.getByRole('button',{name:'重新加载 3D 小屋'}).click();await fallback.locator('.room3d-error').waitFor();
  await fallback.getByRole('button',{name:'书架',exact:true}).click();assert.ok(await fallback.locator('.bookshelf').isVisible());await fallbackContext.close();
  console.log('PASS WebGL unavailable fallback');
  assert.deepEqual(errors,[]);console.log('PASS mobile widths, 3D only, fullscreen reader; no page errors');
}catch(error){await page.screenshot({path:resolve(dir,'room3d-test-failure.png')});throw error;}
finally{await browser.close();}
