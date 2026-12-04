import * as THREE from 'three';
import {furniture3D,dropSurfaces3D,surfaceDropPose3D,createAccessoryPlacementCheck,placeAccessory3D,accessoryBounds3D} from './room-3d-model.js';

// A transient drag session. The saved model stays untouched until pointer-up.
// The surface volumes are also the hit targets, so the visible area and drop
// destination use the same geometry in every camera angle.
export function createAccessoryDrop({root,world,model,id,camera,canvas,requestRender}){
  const original=world.objects.get(id),start={...model.items[id]},parentBoxes=new Map(),ownedGeometries=[],ownedMaterials=[],ghostMaterials=[];
  const overlay=new THREE.Group();overlay.name='drop-zones';world.scene.add(overlay);
  const ownGeometry=g=>(ownedGeometries.push(g),g),ownMaterial=m=>(ownedMaterials.push(m),m);
  const label=root.querySelector('.room3d-drop-label');
  const ghost=original.clone(true);ghost.name='drop-preview';
  ghost.traverse(node=>{
    if(node.isMesh){
      const cloneMaterial=m=>{const material=ownMaterial(m.clone());material.transparent=true;material.opacity=.78;material.depthWrite=false;ghostMaterials.push(material);return material;};
      // Keep scalar materials scalar: ungrouped geometry does not render with
      // a material array, which would make the placement preview disappear.
      node.material=Array.isArray(node.material)?node.material.map(cloneMaterial):cloneMaterial(node.material);
      node.castShadow=false;node.receiveShadow=false;
    }
  });
  overlay.add(ghost);original.visible=false;
  const ray=new THREE.Raycaster(),mouse=new THREE.Vector2(),ground=new THREE.Plane(new THREE.Vector3(0,1,0),0);
  let candidate=null,valid=false,activeKey='',disposed=false,ghostValid=null;
  const colorReady=new THREE.Color('#afd398'),colorBlocked=new THREE.Color('#bb7254');
  function parentGeometry(parentId){
    if(parentBoxes.has(parentId))return parentBoxes.get(parentId);
    const group=world.objects.get(parentId),inverse=group.matrixWorld.clone().invert(),result=[];
    group.traverse(mesh=>{
      if(!mesh.isMesh||!mesh.visible)return;
      mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox,transform=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld),local=new THREE.Box3();
      for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])local.expandByPoint(new THREE.Vector3(x,y,z).applyMatrix4(transform));
      result.push(local);
    });parentBoxes.set(parentId,result);return result;
  }
  world.scene.updateMatrixWorld(true);
  function clearParent(pose,target){
    const parent=model.items[target.parent],dx=pose.x-parent.x,dz=pose.z-parent.z,c=Math.cos(parent.rotation),s=Math.sin(parent.rotation);
    const b=accessoryBounds3D(id,{...pose,x:dx*c-dz*s,y:pose.y-parent.y,z:dx*s+dz*c,rotation:pose.rotation-parent.rotation});
    // The shelf slab below the object is the support, not an obstacle. Books,
    // dividers, back panels, arms and upper shelves remain solid obstacles.
    return !parentGeometry(target.parent).some(o=>o.max.y>b.minY+.035&&o.min.y<b.maxY-.008&&o.max.x>b.minX+.005&&o.min.x<b.maxX-.005&&o.max.z>b.minZ+.005&&o.min.z<b.maxZ-.005);
  }
  const placementCheck=createAccessoryPlacementCheck(model,id);
  const poseValid=(pose,target)=>placementCheck(pose)&&(!target||clearParent(pose,target));
  const regions=dropSurfaces3D(model,id).map(target=>{
    const parent=model.items[target.parent],w=Math.max(.02,target.maxX-target.minX),d=Math.max(.02,target.maxZ-target.minZ);
    const center={x:(target.minX+target.maxX)/2,z:(target.minZ+target.maxZ)/2};
    const group=new THREE.Group();group.position.set(parent.x,target.y,parent.z);group.rotation.y=parent.rotation;overlay.add(group);
    const volumeHeight=Math.min(.4,Math.max(.16,target.clearance-.03));
    const material=ownMaterial(new THREE.MeshBasicMaterial({color:colorReady,transparent:true,opacity:.2,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
    // Sample usable centers. Only free parts glow; built-in books and objects
    // already resting on the surface leave unlit holes.
    const geometry=ownGeometry(new THREE.BufferGeometry());let free=0,built=false;
    function buildGuide(){
      if(built)return;built=true;const vertices=[],cols=Math.max(1,Math.ceil(w/.22)),rows=Math.max(1,Math.ceil(d/.22));
      for(let x=0;x<cols;x++)for(let z=0;z<rows;z++){
        const x0=target.minX+x*w/cols,x1=x0+w/cols,z0=target.minZ+z*d/rows,z1=z0+d/rows;
        if(!poseValid(surfaceDropPose3D(model,id,target,(x0+x1)/2,(z0+z1)/2),target))continue;free++;
        vertices.push(x0,.013,z0,x0,.013,z1,x1,.013,z1,x0,.013,z0,x1,.013,z1,x1,.013,z0);
      }
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeBoundingSphere();
    }
    const fill=new THREE.Mesh(geometry,material);fill.renderOrder=4;group.add(fill);
    const box=ownGeometry(new THREE.BoxGeometry(w,volumeHeight,d)),edges=ownGeometry(new THREE.EdgesGeometry(box));
    const lineMaterial=ownMaterial(new THREE.LineBasicMaterial({color:colorReady,transparent:true,opacity:.52,depthTest:true,depthWrite:false}));
    const outline=new THREE.LineSegments(edges,lineMaterial);outline.position.set(center.x,volumeHeight/2+.012,center.z);outline.renderOrder=4;group.add(outline);
    // Raycast directly against this volume, even while its guide is hidden.
    const pick=new THREE.Mesh(box);pick.position.copy(outline.position);group.add(pick);pick.visible=false;
    const corners=[];for(const x of [target.minX,target.maxX])for(const y of [0,volumeHeight])for(const z of [target.minZ,target.maxZ])corners.push(new THREE.Vector3(x,y,z));
    group.visible=false;return {target,group,pick,corners,material,lineMaterial,buildGuide,get free(){return free;}};
  });
  overlay.updateMatrixWorld(true);
  function projectedBounds(region,rect){
    const points=region.corners.map(p=>region.group.localToWorld(p.clone()).project(camera));
    return {left:Math.min(...points.map(p=>rect.x+(p.x+1)*rect.width/2)),right:Math.max(...points.map(p=>rect.x+(p.x+1)*rect.width/2)),top:Math.min(...points.map(p=>rect.y+(1-p.y)*rect.height/2)),bottom:Math.max(...points.map(p=>rect.y+(1-p.y)*rect.height/2))};
  }
  const obstaclesList=[...world.objects.entries()].filter(([key,obj])=>key!==id&&obj.visible).map(([,obj])=>obj);
  const boundsCache=new Map();let boundsKey='';
  function update(event){
    const rect=canvas.getBoundingClientRect(),inside=event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom&&document.elementFromPoint(event.clientX,event.clientY)===canvas;
    mouse.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);ray.setFromCamera(mouse,camera);
    let hovered=null,nearby=null,nearest=Infinity;
    const obstacles=inside?ray.intersectObjects(obstaclesList,true):[];
    const key=[rect.x,rect.y,rect.width,rect.height,camera.zoom].join(':');if(boundsKey!==key){boundsKey=key;boundsCache.clear();}
    for(const region of regions){
      if(!boundsCache.has(region))boundsCache.set(region,projectedBounds(region,rect));
      const b=boundsCache.get(region),distance=Math.hypot(Math.max(b.left-event.clientX,0,event.clientX-b.right),Math.max(b.top-event.clientY,0,event.clientY-b.bottom));
      region.group.visible=inside&&distance<52;if(region.group.visible)region.buildGuide();
      region.material.opacity=.18;region.lineMaterial.opacity=region.free?.45:.22;region.lineMaterial.color.copy(region.free?colorReady:colorBlocked);
      if(inside&&distance<nearest){nearest=distance;nearby=region;}
      if(!inside)continue;
      const hit=ray.intersectObject(region.pick)[0];if(!hit)continue;
      // Do not select a shelf through furniture that is in front of its region.
      if(obstacles[0]&&obstacles[0].distance<hit.distance-.04)continue;
      if(!hovered||hit.distance<hovered.hit.distance)hovered={region,hit};
    }
    let target=null;
    if(hovered){
      const {region,hit}=hovered;region.buildGuide();target=region.target;
      const local=world.objects.get(target.parent).worldToLocal(hit.point.clone());
      candidate=surfaceDropPose3D(model,id,target,local.x,local.z);valid=poseValid(candidate,target);
      region.group.visible=true;region.material.opacity=valid?.4:.15;region.lineMaterial.opacity=.95;region.lineMaterial.color.copy(valid?colorReady:colorBlocked);
    }else{
      const point=ray.ray.intersectPlane(ground,new THREE.Vector3());
      candidate=point?{...start,x:point.x,y:0,z:point.z,parent:null,hiddenBy:null}:null;
      valid=inside&&!!candidate&&poseValid(candidate);
    }
    if(candidate){ghost.position.set(candidate.x,candidate.y,candidate.z);ghost.rotation.y=candidate.rotation;}
    ghost.visible=!!candidate;
    if(ghostValid!==valid){ghostValid=valid;for(const material of ghostMaterials){material.opacity=valid?.85:.42;if(material.emissive)material.emissive.set(valid?'#14351b':'#762c17').multiplyScalar(valid?.08:.22);}}
    activeKey=target?.key||'';
    root.dataset.dropTarget=activeKey;root.dataset.dropValid=String(valid);
    label.hidden=!inside;
    label.dataset.state=valid?'ready':'blocked';
    label.textContent=target?(valid?target.label+' · 松手放置':'这里放不下，换个位置'):nearby&&nearest<52?'拖入高亮区域':valid?'地面 · 松手放置':'这里放不下';
    label.style.left=THREE.MathUtils.clamp(event.clientX-rect.left,95,rect.width-95)+'px';
    label.style.top=THREE.MathUtils.clamp(event.clientY-rect.top-62,128,Math.max(128,rect.height-180))+'px';
    requestRender();
  }
  function dispose(){
    if(disposed)return;disposed=true;world.scene.remove(overlay);original.visible=model.items[id].visible;
    ownedGeometries.forEach(g=>g.dispose());ownedMaterials.forEach(m=>m.dispose());
    // Raycast-only meshes share the geometry above but own their default material.
    regions.forEach(r=>r.pick.material.dispose());
    label.hidden=true;delete root.dataset.dropTarget;delete root.dataset.dropValid;requestRender();
  }
  return {update,finish(cancel=false){const placed=!cancel&&valid&&candidate&&placeAccessory3D(model,id,candidate);dispose();return !!placed;},dispose};
}
