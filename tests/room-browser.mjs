import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {ROOM_CATALOG} from '../src/room-catalog.js';

const dir=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
const layer=id=>page.locator(`[data-layer-id="${id}"]`);
const position=id=>layer(id).evaluate(node=>({x:parseFloat(node.style.left),y:parseFloat(node.style.top)}));
const saved=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('reading-cottage-prototype',1);request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{const db=request.result,get=db.transaction('data').objectStore('data').get('state');get.onsuccess=()=>{resolve(get.result);db.close();};get.onerror=()=>reject(get.error);};
}));
async function select(id){
  await page.getByRole('button',{name:'图层',exact:true}).click();
  await page.locator(`[data-action="select-room-item"][data-id="${id}"]`).click();
  await page.waitForFunction(id=>document.querySelector('[data-wide-room]').dataset.selectedId===id,id);
}
// Find a real painted pixel inside the visible part of the selected object.
// This tests actual silhouette picking, including skinny lamps and chair gaps.
async function opaquePoint(id){
  return page.evaluate(async id=>{
    const {ROOM_ASSETS}=await import('/src/room-assets.js'),{ROOM_BY_ID}=await import('/src/room-catalog.js');
    const node=document.querySelector(`[data-layer-id="${id}"]`),img=node.querySelector('img');await img.decode();
    const a=ROOM_ASSETS[ROOM_BY_ID[id].asset],b=a.bounds;
    const canvas=document.createElement('canvas'),ratio=Math.min(1,384/Math.max(b.width,b.height));
    canvas.width=Math.round(b.width*ratio);canvas.height=Math.round(b.height*ratio);
    const ctx=canvas.getContext('2d');ctx.drawImage(img,b.x,b.y,b.width,b.height,0,0,canvas.width,canvas.height);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data,rect=node.getBoundingClientRect(),view=document.querySelector('.room-viewport').getBoundingClientRect();
    let best=null,distance=Infinity;
    for(let y=2;y<canvas.height-2;y+=2)for(let x=2;x<canvas.width-2;x+=2){
      const u=(x+.5)/canvas.width,v=(y+.5)/canvas.height,px=rect.x+u*rect.width,py=rect.y+v*rect.height;
      if(px<view.left+20||px>view.right-20||py<view.top+70||py>view.bottom-80)continue;
      if([-1,0,1].some(dy=>[-1,0,1].some(dx=>pixels[((y+dy)*canvas.width+x+dx)*4+3]<180)))continue;
      const d=(u-.5)**2+(v-.55)**2;if(d<distance){distance=d;best={x:px,y:py};}
    }
    if(!best)throw new Error('No visible painted pixel for '+id);return best;
  },id);
}
async function drag(id,dx=14,dy=9){
  const p=await opaquePoint(id);await page.mouse.move(p.x,p.y);await page.mouse.down();
  await page.mouse.move(p.x+dx,p.y+dy,{steps:5});await page.mouse.up();
}
try{
  await page.goto('http://127.0.0.1:4173/');
  await page.getByRole('button',{name:'插画',exact:true}).click();
  await page.locator('.room-layer').first().waitFor();
  await page.locator('.room-layer img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
  assert.equal(await page.locator('.room-layer').count(),20);
  assert.match(await page.locator('.room-art').getAttribute('src'),/empty-room/);
  const beforePan=await page.locator('.room-world').boundingBox(),viewport=await page.locator('.room-viewport').boundingBox();
  const cdp=await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:280,y:viewport.y+220}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:90,y:viewport.y+220}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.ok((await page.locator('.room-world').boundingBox()).x<beforePan.x-100);
  await page.getByRole('button',{name:'装修',exact:true}).click();
  const initial=(await saved()).room;
  const view=await page.locator('.room-viewport').boundingBox(),whole=await page.locator('.room-world').boundingBox();
  assert.ok(Math.abs(view.width-whole.width)<1);
  await page.screenshot({path:resolve(dir,'room-overview-preview.png')});

  for(const definition of ROOM_CATALOG){
    await select(definition.id);const before=await position(definition.id);
    await drag(definition.id);
    assert.notDeepEqual(await position(definition.id),before,'Real drag must move '+definition.id);
    assert.equal(await page.locator('[data-wide-room]').getAttribute('data-selected-id'),definition.id);
  }
  await page.getByRole('button',{name:'取消',exact:true}).click();
  assert.deepEqual((await saved()).room,initial,'Cancel keeps the entire saved room unchanged');

  await page.getByRole('button',{name:'装修',exact:true}).click();
  await select('desk');
  const deskBefore=await position('desk'),vaseBefore=await position('vase'),lampBefore=await position('desk-lamp');
  await drag('desk',-45,0);
  const deskAfter=await position('desk'),shift=deskAfter.x-deskBefore.x;
  assert.ok(shift<-10);assert.ok(Math.abs((await position('vase')).x-vaseBefore.x-shift)<.01);
  assert.ok(Math.abs((await position('desk-lamp')).x-lampBefore.x-shift)<.01);
  await select('vase');await drag('vase',-15,0);const detached=await position('vase');
  await select('desk');await drag('desk',-20,0);assert.deepEqual(await position('vase'),detached);

  await select('armchair');await page.getByRole('button',{name:'置前',exact:true}).click();
  assert.ok(Number(await layer('armchair').evaluate(node=>node.style.zIndex))>Number(await layer('desk').evaluate(node=>node.style.zIndex)));
  await page.getByRole('button',{name:'置后',exact:true}).click();
  assert.equal(await layer('armchair').evaluate(node=>node.style.zIndex),'1');
  await page.getByRole('button',{name:'收起',exact:true}).click();
  assert.equal(await layer('armchair').isVisible(),false);assert.equal(await layer('cushion').isVisible(),false);
  await select('armchair');assert.equal(await layer('cushion').isVisible(),true);

  // The pan tool must drag the camera even when the finger starts on furniture.
  await select('desk');const deskFixed=await position('desk'),worldFixed=await page.locator('.room-world').boundingBox();
  const panPoint=await opaquePoint('desk');await page.getByRole('button',{name:'移动家具',exact:true}).click();
  await page.mouse.move(panPoint.x,panPoint.y);await page.mouse.down();await page.mouse.move(panPoint.x-38,panPoint.y,{steps:5});await page.mouse.up();
  assert.deepEqual(await position('desk'),deskFixed);assert.notEqual((await page.locator('.room-world').boundingBox()).x,worldFixed.x);
  await page.getByRole('button',{name:'拖动画面',exact:true}).click();

  await select('vase');const pinchBefore=await position('vase'),p=await opaquePoint('vase');
  const zoomBefore=await page.locator('.room-world').boundingBox();
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:p.x,y:p.y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:p.x,y:p.y},{id:2,x:p.x-75,y:p.y+25}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:p.x-10,y:p.y},{id:2,x:p.x-48,y:p.y+20}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.deepEqual(await position('vase'),pinchBefore);assert.ok((await page.locator('.room-world').boundingBox()).width<zoomBefore.width);
  await select('vase');await layer('vase').focus();await page.keyboard.press('ArrowLeft');
  assert.ok((await position('vase')).x<pinchBefore.x);
  await page.locator('#light-range').fill('88');
  const positions=await page.locator('.room-layer').evaluateAll(nodes=>Object.fromEntries(nodes.map(node=>[node.dataset.layerId,{x:node.style.left,y:node.style.top,z:node.style.zIndex,hidden:node.hidden}])));
  await page.getByRole('button',{name:'保存布置'}).click();await page.getByRole('button',{name:'装修',exact:true}).waitFor();
  await page.reload();await page.locator('.room-art').waitFor();
  assert.deepEqual(await page.locator('.room-layer').evaluateAll(nodes=>Object.fromEntries(nodes.map(node=>[node.dataset.layerId,{x:node.style.left,y:node.style.top,z:node.style.zIndex,hidden:node.hidden}]))),positions);
  assert.equal((await saved()).room.items.vase.parent,null);assert.equal((await saved()).settings.light,88);

  await page.getByRole('button',{name:'装修',exact:true}).click();await page.getByRole('button',{name:'图层',exact:true}).click();
  for(const definition of ROOM_CATALOG){
    const button=page.getByRole('button',{name:'收起'+definition.name,exact:true});if(await button.count())await button.click();
  }
  await page.getByRole('button',{name:'关闭',exact:true}).click();
  assert.equal(await page.locator('.room-layer:visible').count(),0,'All furniture can be removed, exposing only empty background');
  await page.screenshot({path:resolve(dir,'room-empty-preview.png')});
  await page.getByRole('button',{name:'图层',exact:true}).click();
  for(const definition of ROOM_CATALOG){
    const row=page.locator(`[data-action="toggle-room-item"][data-id="${definition.id}"]`);
    if((await row.getAttribute('aria-label')).startsWith('放回'))await row.click();
  }
  await page.getByRole('button',{name:'关闭',exact:true}).click();assert.equal(await page.locator('.room-layer:not([hidden])').count(),20);
  await select('desk');await page.screenshot({path:resolve(dir,'room-detail-preview.png')});
  await page.getByRole('button',{name:'图层',exact:true}).click();await page.screenshot({path:resolve(dir,'room-layers-preview.png')});await page.getByRole('button',{name:'关闭',exact:true}).click();
  for(const width of [320,375,430]){
    await page.setViewportSize({width,height:width===320?568:844});
    const dimensions=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,save:document.querySelector('[data-action="save-decorate"]').getBoundingClientRect().bottom,height:innerHeight}));
    assert.ok(dimensions.scroll<=dimensions.width);assert.ok(dimensions.save<=dimensions.height);
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  await select('floor-lamp');await page.waitForFunction(()=>Number(document.querySelector('#room-zoom').value)>50);
  assert.equal(await page.locator('[data-wide-room]').getAttribute('data-selected-id'),'floor-lamp');

  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('reading-cottage-prototype',1);request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{const db=request.result,transaction=db.transaction('data','readwrite'),store=transaction.objectStore('data'),get=store.get('state');
      get.onsuccess=()=>{const value=get.result;value.version=3;value.room={version:1,vase:{x:1610,y:487,visible:false}};value.books[0].page=1;value.notes[0].body='迁移前的笔记';store.put(value,'state');};
      transaction.oncomplete=()=>{db.close();resolve();};transaction.onerror=()=>reject(transaction.error);};
  }));
  await page.reload();await page.locator('.room-art').waitFor();const migrated=await saved();
  assert.equal(migrated.version,7);assert.equal(migrated.room.items.vase.x,1576);assert.equal(migrated.room.items.vase.visible,false);
  assert.equal(migrated.books[0].page,1);assert.equal(migrated.notes[0].body,'迁移前的笔记');
  assert.deepEqual(errors,[]);
  console.log('PASS 20 real layer drags, alpha picking, group movement/detach, z-order, hide/restore, empty background, cancel, save/reload, pan tool, touch pinch, keyboard, 320/375/430 layout, animation, migration');
}catch(error){await page.screenshot({path:resolve(dir,'room-test-failure.png')});throw error;}
finally{await browser.close();}
