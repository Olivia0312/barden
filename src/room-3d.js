import * as THREE from 'three';
import {CAMERA_VERSION,MIN_ROOM_ZOOM,MAX_ROOM_ZOOM,closeupCamera,overviewCamera,normalizeCamera,cameraFrustum} from './room-camera.js';
import {OrbitControls} from '../vendor/three/OrbitControls.js';
import {createRoomScene} from './room-3d-scene.js';
import {ROOM_LAMPS} from './room-atmosphere.js';
import {createAccessoryDrop} from './room-3d-drop.js';
import {createPlacementFeedback} from './placement-feedback.js';
import {PHOTO_FRAMES} from './personal-room.js';
import {furniture3D,snapshot3D,restore3D,move3D,rotate3D,settle3D,visibility3D} from './room-3d-model.js';

const glyphs={lock:'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5ZM12 14v3',unlock:'M7 10V7a5 5 0 0 1 9-3M5 10h14v11H5ZM12 14v3',home:'M3 11l9-8 9 8M5 10v11h14V10M9 21v-7h6v7',add:'M12 5v14M5 12h14',power:'M12 2v9M6 5a8 8 0 1 0 12 0',left:'M4 10a8 8 0 1 1 2 9M4 4v6h6',right:'M20 10a8 8 0 1 0-2 9m2-15v6h-6',detail:'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6',hide:'M3 5h18v4H3zM5 9v11h14V9m-10 4h6'};
const toolIcon=key=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+glyphs[key]+'"/></svg>';
export function room3DMarkup(editing){
  const action=(name,label,glyph,aria=label)=>'<button data-3d-action="'+name+'" aria-label="'+aria+'">'+toolIcon(glyph)+'<span>'+label+'</span></button>';
  return `<section class="room3d ${editing?'is-editing':''}" data-room-3d>
    <div class="room3d-viewport">
      <canvas tabindex="0" aria-label="三维书房。拖动转动视角，双指或滚轮缩放。${editing?'选中家具可拖动，方向键微调，R 旋转。':'点击桌上的书续读，点击纸片回到原文，点击书柜选书，点击唱片机听音乐。'}"></canvas>
      ${editing?'<div class="room3d-editbar"><div class="room3d-tools" role="group" aria-label="装修工具"><button data-3d-action="move" aria-pressed="true">摆家具</button><button data-3d-action="orbit" aria-pressed="false">转视角</button></div><button class="room3d-view" data-3d-action="overview" aria-label="查看房间全貌">'+toolIcon('detail')+'</button><button class="room3d-add" data-action="open-furniture" aria-label="打开家具库">'+toolIcon('add')+'</button></div><div class="room3d-zoom"><button data-3d-action="zoom-in" aria-label="放大房间">＋</button><span></span><button data-3d-action="zoom-out" aria-label="缩小房间">−</button></div>':
        '<div class="room3d-camera" role="group" aria-label="视角控制"><output class="room-announcement" data-camera-zoom aria-label="房间缩放">100%</output><button data-3d-action="zoom-out" aria-label="缩小房间" title="缩小">−</button><button class="room3d-camera-overview" data-3d-action="overview" aria-label="查看房间全貌" title="全貌">'+toolIcon('detail')+'</button><button data-3d-action="zoom-in" aria-label="放大房间" title="放大">＋</button><button class="room3d-camera-lock" data-3d-action="lock-view" aria-label="固定当前视角" aria-pressed="false" title="保存并固定视角">'+toolIcon('unlock')+'</button></div>'}
      <p class="room3d-drop-label" role="status" aria-live="polite" hidden></p>
      <p class="room3d-message" aria-live="polite" hidden></p>
    </div>
    ${editing?`<div class="room3d-dock" hidden>
      <div class="room3d-selection" hidden>
        <div class="room3d-selection-head"><img data-3d-thumbnail alt=""><span data-3d-name></span><button data-3d-action="deselect" aria-label="取消选择家具">×</button></div>
        <nav aria-label="家具操作">${action('rotate-left','左旋','left','向左旋转家具')}${action('rotate-right','右旋','right','向右旋转家具')}${action('detail','靠近','detail')}${action('hide','收起','hide')}${action('lamp','关灯','power')}${action('photo','换照片','detail')}</nav>
      </div></div>`:''}
    <div class="room-announcement" aria-live="polite"></div>
  </section>`;
}

export function mountRoom3D(root,{model,life,editing=false,catState,selection='',camera:savedCamera,onCameraChange,onSelect,onActivate,onNotice,onToggleLamp,onCustomizeFrame,feedbackVolume}){
  const canvas=root.querySelector('canvas'),viewport=root.querySelector('.room3d-viewport');
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
  const camera=new THREE.OrthographicCamera(-5.7,5.7,7,-7,.1,100);
  const controls=new OrbitControls(camera,canvas);
  controls.enableDamping=false;controls.minZoom=MIN_ROOM_ZOOM;controls.maxZoom=MAX_ROOM_ZOOM;
  controls.minPolarAngle=.22;controls.maxPolarAngle=Math.PI/2-.08;
  controls.panSpeed=.65;controls.rotateSpeed=.55;controls.zoomSpeed=.8;
  let animationTimer=0,frame=0,disposed=false,selected='',tool='move',drag=null,pinch=null,tap=null,pendingActivation='';
  const initialCamera=normalizeCamera(savedCamera,{editing});
  let framing=initialCamera.framing,locked=initialCamera.locked,bookmark=initialCamera.bookmark,readyToSave=false,restoringCamera=false;
  let width=1,height=1,wheelTimer=0,contextLost=false,displayedCamera='',pendingDragPoint=null,lastShadow=0;
  const selectionBounds=new THREE.Box3();
  const pointers=new Map(),abort=new AbortController(),signal=abort.signal;
  const world=createRoomScene(requestRender,{catState,editing});world.sync(model);
  const feedback=createPlacementFeedback(world.scene,{volume:feedbackVolume});
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const selectionBox=new THREE.Box3Helper(new THREE.Box3(),0x385e48);selectionBox.material.depthTest=true;selectionBox.material.transparent=true;selectionBox.material.opacity=.75;selectionBox.renderOrder=5;selectionBox.visible=false;world.scene.add(selectionBox);
  const raycaster=new THREE.Raycaster(),ndc=new THREE.Vector2();
  const getPose=()=>({position:camera.position.toArray(),target:controls.target.toArray(),zoom:camera.zoom,framing});
  const getCamera=()=>({...getPose(),version:CAMERA_VERSION,locked,bookmark:bookmark?structuredClone(bookmark):null});
  function enableControls(){controls.enabled=!locked&&!drag&&!pinch;canvas.style.cursor=locked?'default':drag?'grabbing':'grab';}
  function project(){Object.assign(camera,cameraFrustum(width,height,framing));camera.updateProjectionMatrix();}
  function syncCameraControls(){
    const signature=[camera.zoom,locked,framing,!!bookmark].join(':');
    if(displayedCamera===signature)return;displayedCamera=signature;
    root.querySelectorAll('.room3d-camera > :not(.room3d-camera-lock)').forEach(node=>node.hidden=locked);
    root.dataset.cameraLocked=String(locked);root.dataset.cameraFraming=framing;
    const output=root.querySelector('[data-camera-zoom]');if(output)output.textContent=Math.round(camera.zoom*100)+'%';
    root.querySelectorAll('[data-3d-action="zoom-in"]').forEach(button=>button.disabled=locked||camera.zoom>=MAX_ROOM_ZOOM-1e-6);
    root.querySelectorAll('[data-3d-action="zoom-out"]').forEach(button=>button.disabled=locked||camera.zoom<=MIN_ROOM_ZOOM+1e-6);
    const overviewButton=root.querySelector('[data-3d-action="overview"]');
    if(overviewButton){
      const home=!editing&&framing==='overview',label=home?(bookmark?'返回保存的视角':'返回近景'):'查看房间全貌';
      overviewButton.disabled=locked;overviewButton.setAttribute('aria-label',label);overviewButton.title=label;
      overviewButton.innerHTML=toolIcon(home?'home':'detail');
    }
    const lock=root.querySelector('[data-3d-action="lock-view"]');
    if(lock){lock.setAttribute('aria-pressed',String(locked));lock.setAttribute('aria-label',locked?'解锁视角':'固定当前视角');lock.title=locked?'已固定 · 点击解锁':'保存并固定视角';lock.innerHTML=toolIcon(locked?'lock':'unlock');}
  }
  function requestRender(){clearTimeout(animationTimer);if(!disposed&&!frame&&!contextLost)frame=requestAnimationFrame(draw);}
  function draw(time){
    frame=0;if(disposed||contextLost)return;
    flushDrag();
    world.cutaway(camera,!editing&&framing==='portrait');
    if(selected&&model.items[selected].visible&&!drag?.drop){const group=world.objects.get(selected);group.updateWorldMatrix(true,false);selectionBox.box.copy(selectionBounds).applyMatrix4(group.matrixWorld);selectionBox.visible=true;}else selectionBox.visible=false;
    const animating=world.animate(time,!motion.matches&&!document.hidden&&!drag);
    const settling=feedback.animate(time);
    renderer.shadowMap.autoUpdate=!drag;
    if(drag&&time-lastShadow>=48){renderer.shadowMap.needsUpdate=true;lastShadow=time;}
    world.render(renderer,camera,model,selectionBox);
    root.dataset.camera=JSON.stringify({...getCamera(),width,height});
    syncCameraControls();
    root.dataset.occlusion=model.occlusion;
    root.dataset.ready='true';
    const atmosphere=world.atmosphereSnapshot();root.dataset.atmosphere=JSON.stringify(atmosphere);
    const cat=world.catSnapshot();root.dataset.cat=JSON.stringify({x:cat.x,y:cat.y,z:cat.z,heading:cat.heading,mode:cat.mode,sleep:cat.poseSleep,remaining:cat.remaining,paused:cat.paused,visible:cat.visible,phase:cat.phase});
    if(settling&&!document.hidden)requestRender();else if(animating)animationTimer=setTimeout(requestRender,50);
  }
  function setLife(value){
    life=value;
    world.setLife(value);root.dataset.currentBook=model.items['closed-book']?.bookId||'';root.dataset.roomBooks=JSON.stringify((value?.roomBooks||[]).filter(b=>model.items[b.itemId]?.visible).map(b=>b.id));root.dataset.pinCount=value?.pins?.length||0;
    root.dataset.musicPlaying=String(!!value?.audio?.playing);root.dataset.musicTrack=value?.audio?.track||'';
    root.dataset.sceneName=value?.sceneName||'';if(editing&&selected)select(selected);requestRender();
  }
  function sync(){world.sync(model);requestRender();}
  function announce(text){root.querySelector('.room-announcement').textContent=text;}
  function saveCamera(){if(readyToSave&&!disposed&&!restoringCamera)onCameraChange?.(getCamera());}
  function applyCamera(pose){
    restoringCamera=true;clearTimeout(wheelTimer);
    camera.position.fromArray(pose.position);controls.target.fromArray(pose.target);camera.zoom=pose.zoom;framing=pose.framing;
    project();controls.update();restoringCamera=false;requestRender();
  }
  function setView(action){
    if(drag)return;
    if(action==='lock-view'&&!editing){
      locked=!locked;if(locked)bookmark=getPose();
      enableControls();syncCameraControls();requestRender();saveCamera();
      announce(locked?'当前视角和大小已保存并固定':'视角已解锁');
      onNotice?.(locked?'视角已固定':'可以调整视角了');return;
    }
    if(locked||!['overview','zoom-in','zoom-out','home-view','default-view'].includes(action))return;
    if(action==='default-view')applyCamera(closeupCamera());
    else if(action==='home-view'||action==='overview'&&!editing&&framing==='overview')applyCamera(bookmark||closeupCamera());
    else if(action==='overview')applyCamera(overviewCamera());
    else{camera.zoom=THREE.MathUtils.clamp(camera.zoom*(action==='zoom-in'?1.2:1/1.2),MIN_ROOM_ZOOM,MAX_ROOM_ZOOM);project();requestRender();}
    syncCameraControls();saveCamera();
  }
  function select(id){
    selected=id&&model.items[id]?.visible?id:'';root.dataset.selectedId=selected;onSelect?.(selected);
    const panel=root.querySelector('.room3d-selection');if(!panel)return;panel.hidden=!selected;
    root.querySelector('.room3d-dock').hidden=!selected;
    if(selected){
      const group=world.objects.get(selected);group.updateWorldMatrix(true,true);
      selectionBounds.makeEmpty();const inverse=group.matrixWorld.clone().invert(),relative=new THREE.Matrix4(),box=new THREE.Box3();
      group.traverse(node=>{if(!node.isMesh||!node.visible)return;node.geometry.computeBoundingBox();relative.multiplyMatrices(inverse,node.matrixWorld);selectionBounds.union(box.copy(node.geometry.boundingBox).applyMatrix4(relative));});
      const book=life?.roomBooks?.find(b=>b.itemId===selected);
      panel.querySelector('[data-3d-thumbnail]').src=book?.cover||furniture3D(selected).thumbnail;
      panel.querySelector('[data-3d-name]').textContent=book?.title||furniture3D(selected).name;
      const hide=panel.querySelector('[data-3d-action=hide]');hide.querySelector('span').textContent=book?'收回书架':'收起';hide.setAttribute('aria-label',book?'收回书架':'收起');
      const lampToggle=panel.querySelector('[data-3d-action=lamp]'),lamp=ROOM_LAMPS.some(l=>l.id===selected);lampToggle.hidden=!lamp;
      panel.querySelector('[data-3d-action=photo]').hidden=!Object.hasOwn(PHOTO_FRAMES,selected);
      if(lamp){const on=life?.atmosphere?.lamps[selected]!==false;lampToggle.setAttribute('aria-pressed',String(on));lampToggle.querySelector('span').textContent=on?'关灯':'开灯';lampToggle.setAttribute('aria-label',on?'关灯':'开灯');}
      panel.querySelectorAll('[data-3d-action^="rotate-"]').forEach(node=>node.disabled=!!furniture3D(selected).wall);
      announce('已选择'+(book?.title||furniture3D(selected).name));
    }
    requestRender();
  }
  function focusItem(id){
    if(!model.items[id]?.visible)return;select(id);
    const box=new THREE.Box3().setFromObject(world.objects.get(id)),center=box.getCenter(new THREE.Vector3());
    const delta=center.clone().sub(controls.target);camera.position.add(delta);controls.target.copy(center);
    camera.zoom=Math.min(3.3,Math.max(1.65,4.5/Math.max(furniture3D(id).w,furniture3D(id).h,1.1)));
    camera.updateProjectionMatrix();controls.update();requestRender();saveCamera();
  }
  function cast(event){
    const rect=canvas.getBoundingClientRect();ndc.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);
    raycaster.setFromCamera(ndc,camera);
    return raycaster;
  }
  function hitDetail(event){
    const hits=cast(event).intersectObjects([...world.objects.values(),...(!editing?[world.catGroup]:[])].filter(group=>group.visible),true);
    for(const intersection of hits){
      let node=intersection.object,pinId='';while(node&&!node.userData.itemId){if(node.userData.roomCat)return {id:'',activation:null};pinId ||= node.userData.pinId||'';node=node.parent;}
      if(node){const id=node.userData.itemId;return {id,activation:ROOM_LAMPS.some(l=>l.id===id)?{type:'lamp',id}:Object.hasOwn(PHOTO_FRAMES,id)?{type:'frame',id}:id==='window'?'atmosphere':pinId?{type:'pin',id:pinId}:node.userData.bookId?{type:'book',id:node.userData.bookId}:furniture3D(id)?.action};}
    }
    return {id:'',activation:null};
  }
  const hit=event=>hitDetail(event).id;
  function pointOnPlane(event,plane){return cast(event).ray.intersectPlane(plane,new THREE.Vector3());}
  function stop(event){event.preventDefault();event.stopImmediatePropagation();}
  function placementFeedback(id){
    if(!model.items[id]?.visible)return;
    feedback.trigger(model.items[id],furniture3D(id),{reducedMotion:motion.matches,pixelRatio:renderer.getPixelRatio()});requestRender();
  }
  function flushDrag(){
    const event=pendingDragPoint;pendingDragPoint=null;if(!drag||!event)return;
    if(Math.hypot(event.clientX-drag.screen.x,event.clientY-drag.screen.y)>5)drag.moved=true;
    if(!drag.moved)return;
    if(furniture3D(drag.id).accessory){
      drag.drop ||= createAccessoryDrop({root,world,model,id:drag.id,camera,canvas,requestRender});drag.drop.update(event);
    }else{
      const point=pointOnPlane(event,drag.plane);if(!point)return;
      const delta=point.sub(drag.start);drag.blocked=!move3D(model,drag.id,drag.snapshot,delta.x,delta.y,delta.z);
      world.syncTransforms(model,Object.keys(drag.snapshot));
    }
  }
  function finishDrag(cancel=false){
    if(!drag)return;
    if(!cancel)flushDrag();pendingDragPoint=null;
    const current=drag,id=current.id;let placed=false;
    if(current.drop){
      placed=current.drop.finish(cancel);if(!cancel&&!placed)onNotice?.('这里放不下，已放回原位');
    }else if(cancel)restore3D(model,current.snapshot);else if(current.moved){
      settle3D(model,id);if(current.blocked)onNotice?.('这里放不下，已停在可用位置');placed=!current.blocked;
    }
    const before=current.snapshot[id],after=model.items[id],changed=['x','y','z','parent'].some(k=>before[k]!==after[k]);
    drag=null;renderer.shadowMap.autoUpdate=true;renderer.shadowMap.needsUpdate=true;enableControls();sync();
    if(placed&&changed)placementFeedback(id);
  }
  canvas.addEventListener('pointerdown',event=>{
    pendingActivation='';
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(!editing){
      tap=pointers.size===1&&event.button===0?{...hitDetail(event),pointer:event.pointerId,x:event.clientX,y:event.clientY}:null;
    }
    if(pointers.size===2&&drag){
      finishDrag(true);const [a,b]=[...pointers.values()];
      pinch={distance:Math.hypot(a.x-b.x,a.y-b.y),zoom:camera.zoom};controls.enabled=false;
      canvas.setPointerCapture(event.pointerId);stop(event);return;
    }
    if(pinch){stop(event);return;}
    canvas.focus({preventScroll:true});
    if(!editing||tool==='orbit'||event.button!==0||pointers.size>1)return;
    const id=hit(event);if(!id){select('');return;}
    select(id);feedback.prime();const item=model.items[id],wall=furniture3D(id).wall;
    const plane=new THREE.Plane(new THREE.Vector3(0,wall?0:1,wall?1:0),-(wall?item.z:item.y));
    const start=pointOnPlane(event,plane);if(!start)return;
    drag={id,plane,start,snapshot:snapshot3D(model,id),pointer:event.pointerId,moved:false,screen:{x:event.clientX,y:event.clientY}};
    controls.enabled=false;canvas.setPointerCapture(event.pointerId);canvas.style.cursor='grabbing';stop(event);
  },{capture:true,signal});
  canvas.addEventListener('pointermove',event=>{
    if(tap&&Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>8)tap=null;
    if(pointers.has(event.pointerId))pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pinch){
      if(pointers.size>=2){const [a,b]=[...pointers.values()];camera.zoom=THREE.MathUtils.clamp(pinch.zoom*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,pinch.distance),.65,3.8);camera.updateProjectionMatrix();requestRender();}
      stop(event);return;
    }
    if(!drag||event.pointerId!==drag.pointer)return;
    pendingDragPoint={clientX:event.clientX,clientY:event.clientY};requestRender();
    stop(event);
  },{capture:true,signal});
  function release(event){
    if(tap){
      const candidate=tap;tap=null;
      if(event.type==='pointerup'&&event.pointerId===candidate.pointer&&pointers.size===1&&Math.hypot(event.clientX-candidate.x,event.clientY-candidate.y)<=8&&hit(event)===candidate.id){
        const end=hitDetail(event),action=JSON.stringify(candidate.activation)===JSON.stringify(end.activation)?candidate.activation:null;
        // Activate on the ensuing click, so its compatibility event cannot
        // fall through onto a book or track in the newly mounted page.
        if(action)pendingActivation=action;
      }
    }
    pointers.delete(event.pointerId);
    if(pinch){
      if(!pointers.size){pinch=null;enableControls();saveCamera();}stop(event);return;
    }
    if(drag&&event.pointerId===drag.pointer){if(event.type==='pointerup')pendingDragPoint={clientX:event.clientX,clientY:event.clientY};finishDrag(event.type!=='pointerup');stop(event);}
  }
  canvas.addEventListener('pointerup',release,{capture:true,signal});
  canvas.addEventListener('pointercancel',release,{capture:true,signal});
  canvas.addEventListener('lostpointercapture',event=>{
    tap=null;
    if(drag&&event.pointerId===drag.pointer)finishDrag(true);
    pointers.delete(event.pointerId);if(!pointers.size){pinch=null;enableControls();}
  },{signal});
  canvas.addEventListener('contextmenu',event=>event.preventDefault(),{signal});
  controls.addEventListener('change',()=>{requestRender();if(readyToSave&&!restoringCamera){clearTimeout(wheelTimer);wheelTimer=setTimeout(saveCamera,180);}});
  controls.addEventListener('end',saveCamera);
  canvas.addEventListener('wheel',event=>{if(locked)event.preventDefault();},{passive:false,capture:true,signal});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){finishDrag(true);feedback.clear();saveCamera();}requestRender();},{signal});
  window.addEventListener('pagehide',saveCamera,{signal});motion.addEventListener('change',requestRender,{signal});
  function setTool(next){
    tool=next;
    root.querySelectorAll('.room3d-tools button').forEach(node=>node.setAttribute('aria-pressed',String(node.getAttribute('data-3d-action')===tool)));
  }
  root.addEventListener('click',event=>{
    if(drag)return;
    if(event.target===canvas&&pendingActivation){const action=pendingActivation;pendingActivation='';event.preventDefault();onActivate?.(action);return;}
    const action=event.target.closest('[data-3d-action]')?.getAttribute('data-3d-action');if(!action)return;
    if(action==='overview'||action==='lock-view')setView(action);
    if(action==='move'||action==='orbit')setTool(action);
    if(action==='zoom-in'||action==='zoom-out'){
      setView(action);
    }
    if(action==='deselect')select('');
    if(!selected)return;
    if(action==='detail')focusItem(selected);
    if(action==='lamp')onToggleLamp?.(selected);
    if(action==='photo'&&Object.hasOwn(PHOTO_FRAMES,selected))onCustomizeFrame?.(selected);
    if(action==='rotate-left'||action==='rotate-right'){if(!rotate3D(model,selected,(action==='rotate-left'?-1:1)*Math.PI/12))onNotice?.('空间不足，暂时无法旋转');sync();}
    if(action==='hide'){visibility3D(model,selected,false);select('');sync();}
  },{signal});
  canvas.addEventListener('keydown',event=>{
    if(drag){if(event.key==='Escape'){event.preventDefault();finishDrag(true);}return;}
    if(!editing||!selected)return;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
      event.preventDefault();const amount=event.shiftKey ? .25 : .08,wall=furniture3D(selected).wall;
      const dx=event.key==='ArrowLeft'?-amount:event.key==='ArrowRight'?amount:0;
      const dy=event.key==='ArrowUp'?amount:event.key==='ArrowDown'?-amount:0;
      move3D(model,selected,snapshot3D(model,selected),dx,wall?dy:0,wall?0:-dy);settle3D(model,selected);sync();
    }else if(event.key.toLowerCase()==='r'){if(!rotate3D(model,selected,Math.PI/12))onNotice?.('空间不足，暂时无法旋转');sync();}
    else if(event.key==='Escape')select('');
  },{signal});
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();contextLost=true;if(drag)finishDrag(true);root.dataset.ready='false';
    const message=root.querySelector('.room3d-message');message.textContent='画面暂时中断，正在恢复…';message.hidden=false;
  },{signal});
  canvas.addEventListener('webglcontextrestored',()=>{contextLost=false;root.querySelector('.room3d-message').hidden=true;requestRender();},{signal});
  function resize(){
    const rect=viewport.getBoundingClientRect();if(rect.width===width&&rect.height===height)return;
    width=Math.max(1,rect.width);height=Math.max(1,rect.height);
    project();
    renderer.setSize(width,height,false);requestRender();
  }
  const clockTimer=setInterval(()=>{if(!document.hidden)requestRender();},15000);
  const observer=new ResizeObserver(resize);observer.observe(viewport);
  resize();applyCamera(initialCamera);enableControls();readyToSave=true;syncCameraControls();
  if(life)setLife(life);if(editing&&selection)select(selection);
  return {
    getCamera,getCatState:()=>world.catState(),getSelection:()=>selected,focusItem,setLife,setView,placementFeedback,
    refresh(){sync();select(model.items[selected]?.visible?selected:'');},
    setLight(value){world.light(value);requestRender();},
    destroy(){
      disposed=true;clearInterval(clockTimer);clearTimeout(animationTimer);drag?.drop?.dispose();abort.abort();observer.disconnect();clearTimeout(wheelTimer);cancelAnimationFrame(frame);controls.dispose();
      feedback.dispose();selectionBox.geometry.dispose();selectionBox.material.dispose();world.scene.remove(selectionBox);world.dispose();renderer.dispose();renderer.forceContextLoss();
    }
  };
}
