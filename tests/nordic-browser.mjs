import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {NORDIC_CATALOG} from '../src/nordic-catalog.js';
import {visibility3D,collisionPairs3D} from '../src/room-3d-model.js';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const ready=()=>page.locator('[data-room-3d][data-ready="true"]').waitFor();
async function save(){await page.getByRole('button',{name:'保存布置',exact:true}).click();await page.getByRole('button',{name:'装修',exact:true}).waitFor();await ready();}
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,g=db.transaction('data').objectStore('data').get('state');g.onsuccess=()=>{resolve(g.result);db.close();};};}));
async function add(id){await page.getByRole('button',{name:'＋ 家具',exact:true}).click();await page.locator(`[data-action="add-furniture"][data-id="${id}"]`).click();await ready();}
async function meshPoint(id,model){
  return page.evaluate(async({id,model})=>{
    const THREE=await import('three'),{createRoomScene}=await import('/src/room-3d-scene.js');
    const root=document.querySelector('[data-room-3d]'),canvas=root.querySelector('canvas'),rect=canvas.getBoundingClientRect(),c=JSON.parse(root.dataset.camera);
    const camera=new THREE.OrthographicCamera(-5.7,5.7,5.7*c.height/c.width,-5.7*c.height/c.width,.1,100);camera.position.fromArray(c.position);camera.zoom=c.zoom;camera.lookAt(new THREE.Vector3(...c.target));camera.updateProjectionMatrix();camera.updateMatrixWorld();
    const world=createRoomScene();world.sync(model);world.scene.updateMatrixWorld(true);const meshes=[];world.objects.get(id).traverse(m=>{if(m.isMesh)meshes.push(m);});
    const ray=new THREE.Raycaster();let found=null;
    for(const mesh of meshes){
      mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox;
      for(const a of [.25,.5,.75])for(const f of [.25,.5,.75]){
        const v=mesh.localToWorld(new THREE.Vector3(b.min.x+(b.max.x-b.min.x)*a,b.min.y+(b.max.y-b.min.y)*f,b.max.z-.002)).project(camera);
        const x=rect.x+(v.x+1)*rect.width/2,y=rect.y+(1-v.y)*rect.height/2;
        if(x<rect.left+20||x>rect.right-20||y<rect.top+115||y>rect.bottom-25||document.elementFromPoint(x,y)!==canvas)continue;
        ray.setFromCamera(new THREE.Vector2(v.x,v.y),camera);const hit=ray.intersectObjects([...world.objects.values()].filter(o=>o.visible),true)[0];if(!hit)continue;
        let target=hit.object;while(target&&!target.userData.itemId)target=target.parent;
        if(target?.userData.itemId===id){found={x,y};break;}
      }if(found)break;
    }
    world.dispose();if(!found)throw Error('No visible mesh point for '+id);return found;
  },{id,model});
}
try{
  await page.goto('http://127.0.0.1:4173/');await ready();const before=await saved(),model=structuredClone(before.room3d);
  assert.equal(Object.values(model.items).filter(item=>item.visible).length,21);
  await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'＋ 家具',exact:true}).click();
  assert.equal(await page.locator('.furniture-card').count(),40);
  for(const [name,count] of [['桌椅',10],['收纳',7],['灯具',4],['墙面',6],['摆件',4],['已收纳',20],['全部',40]]){
    await page.getByRole('button',{name,exact:true}).click();assert.equal(await page.locator('.furniture-card').count(),count);
  }
  await page.getByRole('button',{name:'关闭',exact:true}).click();
  for(const item of NORDIC_CATALOG){
    await add(item.id);assert.equal(await page.locator('[data-room-3d]').getAttribute('data-selected-id'),item.id);
    assert.equal(visibility3D(model,item.id,true),true);const point=await meshPoint(item.id,model);
    await page.mouse.move(point.x,point.y);await page.mouse.down();
    assert.equal(await page.locator('[data-room-3d]').getAttribute('data-selected-id'),item.id);
    await page.mouse.move(point.x-15,point.y+7,{steps:5});await page.mouse.up();
    if(!item.wall)await page.getByRole('button',{name:'向右旋转家具'}).click();
    else assert.equal(await page.getByRole('button',{name:'向右旋转家具'}).isDisabled(),true);
    await page.getByRole('button',{name:'收起',exact:true}).click();model.items[item.id].visible=false;
    console.log('PASS add, pointer drag, rotate/hide '+item.id);
  }
  await save();
  const changed=await saved();
  for(const item of NORDIC_CATALOG)assert.equal(changed.room3d.items[item.id].visible,false);
  assert.deepEqual(collisionPairs3D(changed.room3d),[]);assert.notDeepEqual(changed.room3d.items['oak-desk'],before.room3d.items['oak-desk']);
  assert.deepEqual(changed.room,before.room);assert.deepEqual(changed.books,before.books);assert.deepEqual(changed.notes,before.notes);
  await page.getByRole('button',{name:'装修',exact:true}).click();await add('bentwood-chair');await page.getByRole('button',{name:'取消',exact:true}).click();assert.deepEqual((await saved()).room3d,changed.room3d);
  await page.getByRole('button',{name:'装修',exact:true}).click();await add('bentwood-chair');await save();await page.reload();await ready();
  assert.equal((await saved()).room3d.items['bentwood-chair'].visible,true);
  await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'家具',exact:true}).click();
  assert.equal(await page.locator('.room-layer-row').count(),41);await page.getByRole('button',{name:'定位曲木阅读椅',exact:true}).click();await ready();
  await page.getByRole('button',{name:'＋ 家具',exact:true}).click();
  for(const width of [320,375,430]){await page.setViewportSize({width,height:740});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  console.log('PASS filters, 41 layers, save, cancel, reload, mobile library, original data retained');

  const gallery=await context.newPage();await gallery.goto('http://127.0.0.1:4173/furniture-library.html');
  await gallery.locator('.card').last().waitFor();await gallery.locator('img').evaluateAll(nodes=>Promise.all(nodes.map(n=>n.decode())));
  for(const item of NORDIC_CATALOG){
    await gallery.locator(`[data-id="${item.id}"]`).click();await gallery.locator('dialog[open] canvas').waitFor();
    assert.equal(await gallery.locator('dialog h2').innerText(),item.name);assert.equal(await gallery.locator('.download').getAttribute('href'),item.model);
    await gallery.getByRole('button',{name:'关闭详情'}).click();
  }
  assert.deepEqual(errors,[]);console.log('PASS all 20 gallery previews and download links');
}catch(error){await page.screenshot({path:'nordic-test-failure.png'});throw error;}finally{await browser.close();}
