import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
try{
  const page=await browser.newPage({viewport:{width:512,height:512},deviceScaleFactor:1});
  await page.route('**/personal-assets',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0"><script type="importmap">{"imports":{"three":"/vendor/three/three.module.min.js"}}</script></body>'}));
  await page.goto('http://localhost:4173/personal-assets');
  await mkdir('assets/personal-furniture',{recursive:true});
  for(const id of ['desk-frame','room-tv']){
    const result=await page.evaluate(async id=>{
      const THREE=await import('three'),{createPersonalFurniture}=await import('/src/personal-furniture.js'),{GLTFExporter}=await import('/vendor/three/exporters/GLTFExporter.js');
      const scene=new THREE.Scene();scene.background=new THREE.Color('#eeeddf');
      const group=createPersonalFurniture(id);scene.add(group);
      scene.add(new THREE.HemisphereLight('#fff8eb','#8c927f',2));const light=new THREE.DirectionalLight('#fff2db',3);light.position.set(-3,5,4);scene.add(light);
      const bounds=new THREE.Box3().setFromObject(group),size=bounds.getSize(new THREE.Vector3()),target=bounds.getCenter(new THREE.Vector3()),span=Math.max(size.x,size.y)*1.4;
      const camera=new THREE.OrthographicCamera(-span/2,span/2,span/2,-span/2,.01,30);camera.position.copy(target).add(new THREE.Vector3(2.5,1.4,5));camera.lookAt(target);
      const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(512,512);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;document.body.replaceChildren(renderer.domElement);renderer.render(scene,camera);
      const png=renderer.domElement.toDataURL('image/png').split(',')[1],buffer=await new GLTFExporter().parseAsync(group,{binary:true});
      let binary='';const bytes=new Uint8Array(buffer);for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
      const info={triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,size:size.toArray()};
      const geos=new Set(),mats=new Set();group.traverse(n=>{if(n.geometry)geos.add(n.geometry);if(n.material)mats.add(n.material);});geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());renderer.dispose();
      return {png,glb:btoa(binary),info};
    },id);
    await writeFile(`assets/personal-furniture/${id}.png`,Buffer.from(result.png,'base64'));
    await writeFile(`assets/personal-furniture/${id}.glb`,Buffer.from(result.glb,'base64'));
    console.log(id,JSON.stringify(result.info));
  }
}finally{await browser.close();}
