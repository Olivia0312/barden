import {chromium} from 'playwright';
import assert from 'node:assert/strict';

// Render the real preview module in an isolated scene. Pixel comparison catches
// invisible previews even when drag coordinates and saved state are correct.
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto('http://127.0.0.1:4173/');
  const result=await page.evaluate(async()=>{
    const THREE=await import('three');
    const {createRoomScene}=await import('/src/room-3d-scene.js');
    const {normalizeRoom3D}=await import('/src/room-3d-model.js');
    const {createAccessoryDrop}=await import('/src/room-3d-drop.js');
    const root=document.createElement('div');root.style.cssText='position:fixed;inset:0;z-index:99999;background:white';
    root.innerHTML='<p class="room3d-drop-label" hidden></p>';document.body.append(root);
    const renderer=new THREE.WebGLRenderer({antialias:false});renderer.setSize(390,600);root.append(renderer.domElement);
    const canvas=renderer.domElement,model=normalizeRoom3D();
    for(const [id,item] of Object.entries(model.items)){item.visible=['desk','teacup'].includes(id);item.parent=null;item.rotation=0;}
    Object.assign(model.items.desk,{x:0,y:0,z:0});Object.assign(model.items.teacup,{x:0,y:0,z:2});
    const world=createRoomScene();world.sync(model);
    const camera=new THREE.OrthographicCamera(-3,3,600/390*3,-600/390*3,.1,100);camera.position.set(7,6,9);camera.lookAt(0,1,0);camera.updateMatrixWorld();
    const drag=createAccessoryDrop({root,world,model,id:'teacup',camera,canvas,requestRender(){}});
    const p=new THREE.Vector3(0,1.48,0).project(camera),rect=canvas.getBoundingClientRect();
    drag.update({clientX:rect.x+(p.x+1)*rect.width/2,clientY:rect.y+(1-p.y)*rect.height/2});
    const target=new THREE.WebGLRenderTarget(390,600),withPreview=new Uint8Array(390*600*4),withoutPreview=new Uint8Array(withPreview.length);
    renderer.setRenderTarget(target);renderer.render(world.scene,camera);renderer.readRenderTargetPixels(target,0,0,390,600,withPreview);
    world.scene.getObjectByName('drop-preview').visible=false;
    renderer.render(world.scene,camera);renderer.readRenderTargetPixels(target,0,0,390,600,withoutPreview);
    let changed=0;for(let i=0;i<withPreview.length;i+=4)if(Math.abs(withPreview[i]-withoutPreview[i])+Math.abs(withPreview[i+1]-withoutPreview[i+1])+Math.abs(withPreview[i+2]-withoutPreview[i+2])>12)changed++;
    const result={target:root.dataset.dropTarget,valid:root.dataset.dropValid,changed};
    drag.dispose();world.dispose();target.dispose();renderer.dispose();root.remove();return result;
  });
  assert.equal(result.target,'desk:0');assert.equal(result.valid,'true');assert.ok(result.changed>12,'Preview must contribute visible pixels: '+JSON.stringify(result));
  console.log('PASS real accessory preview renders visible pixels',result);
}finally{await browser.close();}
