import * as THREE from 'three';

// Authored in Barden scene units, Y up, front +Z. No external textures or shaders.
// Separate upholstery, piping, feet and pillow survive a standard GLB export.
export const ARMCHAIR_COLORS={terracotta:'#b65b3e',olive:'#777e5c',oat:'#c8b69a'};

function canvasTexture(canvas,color=false){
  const t=new THREE.CanvasTexture(canvas);if(color)t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;return t;
}
function textureCanvas(size,paint){
  const c=document.createElement('canvas');c.width=c.height=size;const ctx=c.getContext('2d');
  const data=ctx.createImageData(size,size);paint(data.data,size);ctx.putImageData(data,0,0);return c;
}
const noise=(x,y)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n);};
function weaveTextures(){
  const size=256,height=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const cellX=Math.floor(x/8),cellY=Math.floor(y/8),over=(cellX+cellY)%2;
    const warp=Math.pow(Math.sin(Math.PI*((x%8)+.5)/8),.55),weft=Math.pow(Math.sin(Math.PI*((y%8)+.5)/8),.55);
    height[y*size+x]=(over?warp:weft)*.68+(over?weft:warp)*.13+noise(x,y)*.12;
  }
  const albedo=textureCanvas(size,data=>{for(let i=0;i<height.length;i++){const v=222+height[i]*31;data.set([v,v-1,v-3,255],i*4);}});
  const normal=textureCanvas(size,data=>{for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const sample=(a,b)=>height[((b+size)%size)*size+(a+size)%size];
    const n=new THREE.Vector3((sample(x-1,y)-sample(x+1,y))*.8,(sample(x,y-1)-sample(x,y+1))*.8,1).normalize();
    data.set([(n.x*.5+.5)*255,(n.y*.5+.5)*255,(n.z*.5+.5)*255,255],(y*size+x)*4);
  }});
  const map=canvasTexture(albedo,true),normalMap=canvasTexture(normal);map.repeat.set(4.5,4.5);normalMap.repeat.set(4.5,4.5);
  return {map,normalMap};
}
function upholstery(color,textures){
  const material=new THREE.MeshPhysicalMaterial({color,roughness:.90,metalness:0,...textures,
    normalScale:new THREE.Vector2(.65,.65),sheen:.32,sheenRoughness:.85,sheenColor:new THREE.Color('#ead8c2')});
  material.name='woven-upholstery';return material;
}
function woodMaterial(){
  const c=textureCanvas(256,(data,n)=>{for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const bend=Math.sin(y/n*Math.PI*2)*2.3+Math.sin(y/n*Math.PI*6)*.7;
    const grain=Math.sin((x+bend)*.8)*2+Math.sin((x+bend)*2.2)+noise(x,y)*3;
    data.set([111+grain,76+grain*.76,47+grain*.5,255],(y*n+x)*4);
  }});
  const m=new THREE.MeshStandardMaterial({map:canvasTexture(c,true),roughness:.62});m.name='oiled-walnut';return m;
}

// Densely sample a beveled box, then soften each broad face. This retains a
// clean perimeter while giving the seat, back and pillow a stuffed silhouette.
function softGeometry(w,h,d,{radius=.1,bulge=.015,indent=0,wrinkle=0,segments=22}={}){
  const g=new THREE.BoxGeometry(w,h,d,segments,segments,segments),p=g.attributes.position,uv=g.attributes.uv,faceNormals=g.attributes.normal;
  const half=new THREE.Vector3(w/2,h/2,d/2),r=Math.min(radius,w/2-.001,h/2-.001,d/2-.001),inner=half.clone().subScalar(r),v=new THREE.Vector3(),q=new THREE.Vector3();
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);q.copy(v).clamp(inner.clone().negate(),inner);
    const delta=v.clone().sub(q).normalize();v.copy(q).addScaledVector(delta,r);
    const a=v.x/half.x,b=v.y/half.y,c=v.z/half.z;
    const dome=(a,b)=>Math.pow(Math.max(0,1-a*a),1.2)*Math.pow(Math.max(0,1-b*b),1.2);
    v.x+=Math.sign(a)*bulge*.35*dome(b,c)*Math.abs(a);
    v.y+=Math.sign(b)*bulge*dome(a,c)*Math.abs(b);
    v.z+=Math.sign(c)*bulge*dome(a,b)*Math.abs(c);
    if(b>0)v.y-=indent*Math.exp(-(a*a*6+(c+.12)*(c+.12)*6))*b;
    if(wrinkle&&Math.abs(c)>.5){
      const edge=Math.exp(-Math.pow((Math.abs(a)-.72)*7,2));
      v.z+=wrinkle*Math.sin(b*24+a*7)*edge*Math.pow(Math.abs(b),2)*Math.sign(c);
    }
    p.setXYZ(i,v.x,v.y,v.z);
    // Metre-like UV scale keeps the weave density consistent across components.
    const nx=faceNormals.getX(i),ny=faceNormals.getY(i);
    if(Math.abs(nx)>.5)uv.setXY(i,v.z,v.y);
    else if(Math.abs(ny)>.5)uv.setXY(i,v.x,v.z);
    else uv.setXY(i,v.x,v.y);
  }
  p.needsUpdate=true;uv.needsUpdate=true;g.computeVertexNormals();
  // Smooth the shared positions across the six UV islands without losing UVs.
  const buckets=new Map(),norm=g.attributes.normal;
  for(let i=0;i<p.count;i++){
    const k=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*1e5)).join(',');
    if(!buckets.has(k))buckets.set(k,{sum:new THREE.Vector3(),ids:[]});
    const b=buckets.get(k);b.sum.add(new THREE.Vector3().fromBufferAttribute(norm,i));b.ids.push(i);
  }
  for(const b of buckets.values()){b.sum.normalize();for(const i of b.ids)norm.setXYZ(i,b.sum.x,b.sum.y,b.sum.z);}
  norm.needsUpdate=true;g.computeBoundingSphere();return g;
}
function addMesh(parent,name,geometry,material,position=[0,0,0]){
  const m=new THREE.Mesh(geometry,material);m.name=name;m.castShadow=m.receiveShadow=true;m.position.fromArray(position);parent.add(m);return m;
}
function roundedLoop(w,h,r,plane,offset){
  const points=[];
  for(let corner=0;corner<4;corner++){
    const cx=corner===0||corner===3?w/2-r:-w/2+r,cy=corner<2?h/2-r:-h/2+r;
    for(let step=0;step<=12;step++){
      const angle=(corner*90+step*90/12)*Math.PI/180;
      const u=cx+r*Math.cos(angle),v=cy+r*Math.sin(angle);
      points.push(plane==='xz'?new THREE.Vector3(u,offset,v):plane==='xy'?new THREE.Vector3(u,v,offset):new THREE.Vector3(offset,v,u));
    }
  }
  return points;
}
function piping(parent,name,points,material,radius=.006){
  const curve=new THREE.CatmullRomCurve3(points,true,'centripetal');
  return addMesh(parent,name,new THREE.TubeGeometry(curve,144,radius,5,true),material);
}
// Project the welt onto the finished soft mesh; the contour follows bulges
// and cannot disappear inside the cushion or float in front of its corners.
function surfaceLoop(mesh,points,axis,side=1){
  const proxy=new THREE.Mesh(mesh.geometry),ray=new THREE.Raycaster();proxy.updateMatrixWorld();
  return points.map(point=>{
    const origin=point.clone(),direction=new THREE.Vector3();
    if(axis==='radial'){
      direction.set(-point.x,0,-point.z).normalize();origin.addScaledVector(direction,-3);
    }else{origin[axis]=3*side;direction[axis]=-side;}
    ray.set(origin,direction);const hit=ray.intersectObject(proxy,false)[0];
    return hit?hit.point.addScaledVector(hit.face.normal,.003):point;
  });
}
function feet(root,material){
  // Turned, slightly splayed walnut feet with softened top/bottom edges.
  const profile=[new THREE.Vector2(0,0),new THREE.Vector2(.043,0),new THREE.Vector2(.052,.012),new THREE.Vector2(.067,.255),new THREE.Vector2(.064,.275),new THREE.Vector2(0,.278)];
  const geometry=new THREE.LatheGeometry(profile,24);
  for(const x of [-.57,.57])for(const z of [-.49,.49]){
    const foot=addMesh(root,`walnut-foot-${x<0?'left':'right'}-${z>0?'front':'rear'}`,geometry,material,[x,.015,z]);
    foot.rotation.z=-Math.sign(x)*.065;foot.rotation.x=Math.sign(z)*.06;
  }
}
export function createRefinedCushion(){
  const root=new THREE.Group();root.name='striped-loose-cushion';
  const textures=weaveTextures();
  const striped=textureCanvas(512,(data,n)=>{for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const green=Math.floor(x/(n/8))%2===0;const nudge=noise(x,y)*9-4;
    const color=green?[137,151,112]:[231,220,195];data.set([...color.map(v=>v+nudge),255],(y*n+x)*4);
  }});
  // Pillow uses its own full-face UVs; weave and stripes have separate repeats.
  const material=upholstery('#ffffff',{map:canvasTexture(striped,true),normalMap:textures.normalMap});
  textures.map.dispose();material.normalMap.repeat.set(6,6);material.name='sage-striped-linen';
  const body=addMesh(root,'loose-cushion',softGeometry(.66,.65,.22,{radius:.095,bulge:.038,wrinkle:.007,segments:26}),material,[0,.325,0]);
  const uv=body.geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/.66+.5,uv.getY(i)/.65+.5);
  body.rotation.x=-.20;
  const edgeMat=new THREE.MeshStandardMaterial({color:'#b4b995',roughness:1});edgeMat.name='pillow-welt';
  // Place the welt at the cushion's broad middle plane, where the cloth panels meet.
  piping(body,'pillow-edge',surfaceLoop(body,roundedLoop(.625,.615,.09,'xy',0),'z'),edgeMat,.0035);
  root.userData.asset='Barden original · refined striped pillow';return root;
}
export function createRefinedArmchair({color=ARMCHAIR_COLORS.terracotta,withCushion=true}={}){
  const root=new THREE.Group();root.name='barden-reading-chair';
  const fabric=upholstery(color,weaveTextures()),welt=fabric.clone();welt.name='upholstery-welt';welt.color.multiplyScalar(1.035);
  const wood=woodMaterial();feet(root,wood);
  addMesh(root,'upholstered-base',softGeometry(1.53,.36,1.32,{radius:.14,bulge:.016}),fabric,[0,.435,.015]);
  const rear=addMesh(root,'outer-back',softGeometry(1.46,1.12,.29,{radius:.135,bulge:.024}),fabric,[0,1.115,-.535]);rear.rotation.x=-.085;
  const back=addMesh(root,'back-cushion',softGeometry(1.24,.92,.27,{radius:.115,bulge:.031,wrinkle:.002}),fabric,[0,1.20,-.37]);back.rotation.x=-.11;
  piping(back,'back-welt',surfaceLoop(back,roundedLoop(1.19,.87,.105,'xy',0),'z'),welt,.005);
  const seat=addMesh(root,'seat-cushion',softGeometry(1.10,.255,1.105,{radius:.10,bulge:.024,indent:.012}),fabric,[0,.743,.115]);
  piping(seat,'seat-welt-upper',surfaceLoop(seat,roundedLoop(1.075,1.08,.105,'xz',.055),'radial'),welt,.0055);
  piping(seat,'seat-welt-lower',surfaceLoop(seat,roundedLoop(1.075,1.08,.105,'xz',-.055),'radial'),welt,.0045);
  for(const side of [-1,1]){
    const arm=addMesh(root,side<0?'left-arm':'right-arm',softGeometry(.32,.73,1.40,{radius:.145,bulge:.016,segments:26}),fabric,[side*.665,.89,.035]);
    // Welt follows the rounded front face rather than floating above the arm.
    piping(arm,'arm-front-welt',surfaceLoop(arm,roundedLoop(.265,.665,.127,'xy',0),'z'),welt,.005);
    piping(arm,'arm-side-welt',surfaceLoop(arm,roundedLoop(1.31,.635,.16,'yz',0),'x',side),welt,.0045);
  }
  const under=new THREE.MeshStandardMaterial({color:'#51433a',roughness:1});under.name='underside-dust-cover';
  addMesh(root,'underside',softGeometry(1.22,.022,1.06,{radius:.009,segments:4}),under,[0,.258,0]);
  if(withCushion){const pillow=createRefinedCushion();pillow.position.set(0,.86,-.09);root.add(pillow);}
  root.userData={asset:'Barden original · reading chair sample 01',version:1,units:'Barden scene units',front:'+Z',up:'+Y'};
  return root;
}
export function setArmchairColor(root,color){
  const materials=new Set();root.traverse(n=>{if(n.isMesh&&(n.material.name.startsWith('upholstery-')||n.material.name==='woven-upholstery'))materials.add(n.material);});
  for(const m of materials){m.color.set(color);if(m.name==='upholstery-welt')m.color.multiplyScalar(1.035);}
}
export function disposeRefinedFurniture(root){
  const geometries=new Set(),materials=new Set(),textures=new Set();
  root.traverse(n=>{if(n.geometry)geometries.add(n.geometry);if(n.material)for(const m of [n.material].flat())materials.add(m);});
  for(const m of materials){for(const value of Object.values(m))if(value?.isTexture)textures.add(value);m.dispose();}
  geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());
}
