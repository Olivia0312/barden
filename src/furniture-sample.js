import * as THREE from 'three';
import {OrbitControls} from '../vendor/three/OrbitControls.js';
import {GLTFExporter} from '../vendor/three/exporters/GLTFExporter.js';
import {ARMCHAIR_COLORS,createRefinedArmchair,createRefinedCushion,setArmchairColor,disposeRefinedFurniture} from './refined-armchair.js';
import {createRoomScene} from './room-3d-scene.js';
import {normalizeRoom3D} from './room-3d-model.js';

const canvas=document.querySelector('canvas'),viewport=document.querySelector('.viewer'),notice=document.querySelector('.notice');
let renderer,controls,room,chair,roomChair,roomPillow,frame=0,mode='studio',disposed=false;
let currentColor='terracotta',pillowVisible=true;
const camera=new THREE.PerspectiveCamera(35,1,.02,100);
const studio=new THREE.Scene();studio.background=new THREE.Color('#f5f0e7');
function notify(message){notice.textContent=message;notice.hidden=false;setTimeout(()=>notice.hidden=true,4500);}
function render(){
  frame=0;if(disposed||!renderer)return;
  controls.update();
  if(mode==='room'){room.cutaway(camera,true);room.animate(0,false,new Date('2026-12-01T14:30:00+08:00'));room.render(renderer,camera);}
  else renderer.render(studio,camera);
}
function requestRender(){if(!frame&&!disposed)frame=requestAnimationFrame(render);}
function lighting(){
  studio.add(new THREE.HemisphereLight('#fff8ed','#b0a18a',2.15));
  const key=new THREE.DirectionalLight('#fff6e9',3.0);key.position.set(-3.5,5,4);key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-3,right:3,top:3,bottom:-3,near:.1,far:12});key.shadow.bias=-.0002;key.shadow.normalBias=.012;key.shadow.radius=4;studio.add(key);
  const fill=new THREE.DirectionalLight('#e0e8f0',.85);fill.position.set(4,2,3);studio.add(fill);
  const rim=new THREE.DirectionalLight('#fff2dc',1.2);rim.position.set(1,4,-4);studio.add(rim);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:'#f5f0e7',roughness:1}));ground.rotation.x=-Math.PI/2;ground.position.y=-.008;ground.receiveShadow=true;studio.add(ground);
  // A subtle contact shadow keeps the feet grounded without a postprocessing pass.
  const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d'),gradient=ctx.createRadialGradient(128,128,14,128,128,125);
  gradient.addColorStop(0,'rgba(63,43,26,.25)');gradient.addColorStop(.55,'rgba(63,43,26,.12)');gradient.addColorStop(1,'rgba(63,43,26,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,256,256);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(2.5,2.2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.002;studio.add(shadow);
}
function setView(view='reset'){
  const aspect=viewport.clientWidth/viewport.clientHeight;
  if(mode==='studio'){
    const distance=aspect<1?5.5:4.4;controls.target.set(0,.83,0);
    if(view==='front')camera.position.set(0,1.7,distance);
    else if(view==='back')camera.position.set(-2.9,2.1,-3.7);
    else if(view==='detail'){controls.target.set(-.29,1.07,.22);camera.position.set(-1.35,1.75,1.65);}
    else camera.position.set(2.65,2.05,distance*.81);
    controls.minDistance=1.1;controls.maxDistance=8;controls.maxPolarAngle=Math.PI/2+.03;
  }else{
    controls.target.set(-.65,.95,.12);
    if(view==='detail'){controls.target.set(-.65,1,.15);camera.position.set(1,2.35,3.2);}
    else if(view==='back')camera.position.set(-3.7,3.1,-1.9);
    else if(view==='front')camera.position.set(-.65,3.3,7.7);
    else camera.position.set(3.1,4.5,8.4);
    controls.minDistance=2;controls.maxDistance=14;controls.maxPolarAngle=Math.PI/2-.05;
  }
  camera.zoom=1;camera.updateProjectionMatrix();controls.update();requestRender();
}
function ensureRoom(){
  if(room)return;
  room=createRoomScene(requestRender,{editing:true});
  const group=room.objects.get('armchair');group.clear();roomChair=createRefinedArmchair({color:ARMCHAIR_COLORS[currentColor],withCushion:false});group.add(roomChair);
  const pillowGroup=room.objects.get('cushion');pillowGroup.clear();roomPillow=createRefinedCushion();pillowGroup.add(roomPillow);
  const model=normalizeRoom3D();
  // Raise the sample pillow to the refined seat; do not write to saved room data.
  model.items.cushion.y=.86;room.sync(model);roomPillow.visible=pillowVisible;
  room.setLife({atmosphere:{weather:'clear',mode:'manual',hour:14.5}});
}
function stats(){
  let triangles=0,meshes=0;const materials=new Set();
  chair.traverse(n=>{if(n.isMesh&&n.visible){meshes++;triangles+=(n.geometry.index?.count||n.geometry.attributes.position.count)/3;materials.add(n.material);}});
  const bounds=new THREE.Box3().setFromObject(chair);return {triangles,meshes,materials:materials.size,bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},size:bounds.getSize(new THREE.Vector3()).toArray()};
}
async function exportGLB(){return new GLTFExporter().parseAsync(chair,{binary:true,onlyVisible:true});}
try{
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  controls=new OrbitControls(camera,canvas);controls.enableDamping=false;controls.enablePan=true;controls.rotateSpeed=.65;controls.zoomSpeed=.75;controls.minPolarAngle=.18;controls.addEventListener('change',requestRender);
  lighting();chair=createRefinedArmchair();studio.add(chair);
  const resize=new ResizeObserver(()=>{const w=viewport.clientWidth,h=viewport.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();requestRender();});resize.observe(viewport);
  document.querySelectorAll('[data-mode]').forEach(button=>button.addEventListener('click',()=>{
    mode=button.dataset.mode;if(mode==='room')ensureRoom();
    document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));setView();
  }));
  document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>setView(button.dataset.view)));
  document.querySelectorAll('[data-color]').forEach(button=>button.addEventListener('click',()=>{
    currentColor=button.dataset.color;setArmchairColor(chair,ARMCHAIR_COLORS[currentColor]);if(roomChair)setArmchairColor(roomChair,ARMCHAIR_COLORS[currentColor]);
    document.querySelectorAll('[data-color]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));document.querySelector('#color-name').textContent=button.getAttribute('aria-label');requestRender();
  }));
  document.querySelector('#pillow-toggle').addEventListener('change',event=>{
    pillowVisible=event.target.checked;chair.getObjectByName('striped-loose-cushion').visible=pillowVisible;if(roomPillow)roomPillow.visible=pillowVisible;requestRender();
  });
  document.querySelector('#download').addEventListener('click',async event=>{
    const b=event.currentTarget;b.disabled=true;
    try{const buffer=await exportGLB(),url=URL.createObjectURL(new Blob([buffer],{type:'model/gltf-binary'})),a=document.createElement('a');
      a.href=url;a.download=`barden-reading-chair-${currentColor}.glb`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch{notify('模型导出失败，请重试。');}finally{b.disabled=false;}
  });
  setView();document.querySelector('.loading').hidden=true;
  // Read-only geometry/camera diagnostics and export for reproducible asset QA.
  window.furnitureSample={stats,exportGLB,snapshot:()=>({mode,color:currentColor,pillowVisible,camera:camera.position.toArray(),target:controls.target.toArray(),render:renderer.info.render})};
  document.documentElement.dataset.ready='true';
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();notify('画面暂时中断，请刷新重新打开。');});
  window.addEventListener('pagehide',()=>{disposed=true;cancelAnimationFrame(frame);resize.disconnect();controls.dispose();room?.dispose();if(roomChair)disposeRefinedFurniture(roomChair);if(roomPillow)disposeRefinedFurniture(roomPillow);disposeRefinedFurniture(chair);renderer.dispose();},{once:true});
}catch(error){document.querySelector('.loading').textContent='暂时无法显示 3D 样品，请使用支持 WebGL 的浏览器重新打开。';console.error(error);}
