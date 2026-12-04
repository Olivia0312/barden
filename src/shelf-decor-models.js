import * as THREE from 'three';
import {RoundedBoxGeometry} from '../vendor/three/RoundedBoxGeometry.js';

// Original shelf miniatures. Shared muted materials and a single rendering setup.
export function createShelfMiniature(kind){
  const root=new THREE.Group(),materials=new Map();root.name=kind;
  const mat=(color,options={})=>{const key=color+JSON.stringify(options);if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial({color,roughness:.78,...options}));return materials.get(key);};
  function mesh(geo,color,x=0,y=0,z=0,parent=root){const m=new THREE.Mesh(geo,typeof color==='string'?mat(color):color);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;}
  const box=(w,h,d,color,x=0,y=0,z=0,parent=root)=>mesh(new RoundedBoxGeometry(w,h,d,2,Math.min(.008,w/5,h/5,d/5)),color,x,y,z,parent);
  const sphere=(rx,ry,rz,color,x=0,y=0,z=0,parent=root)=>{const m=mesh(new THREE.SphereGeometry(1,32,24),color,x,y,z,parent);m.scale.set(rx,ry,rz);return m;};
  const cyl=(rt,rb,h,color,x=0,y=0,z=0,parent=root)=>mesh(new THREE.CylinderGeometry(rt,rb,h,48),color,x,y,z,parent);
  const curve=(points,r,color,parent=root)=>mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),32,r,8,false),color,0,0,0,parent);
  function lathe(points,color,parent=root){return mesh(new THREE.LatheGeometry(points.map(p=>new THREE.Vector2(...p)),48),color,0,0,0,parent);}
  const brass=mat('#a58a51',{metalness:.48,roughness:.48}),oak=mat('#92694b',{roughness:.8}),stone=mat('#ded7c5',{roughness:.93});
  if(kind==='globe'){
    lathe([[0,0],[.18,0],[.185,.014],[.178,.032],[.15,.042],[.15,.055],[.1,.067],[.06,.085],[.045,.12],[.03,.18],[.032,.23],[0,.23]],oak);
    cyl(.151,.151,.009,brass,0,.058);cyl(.041,.04,.07,brass,0,.22);
    const globe=new THREE.Group();root.add(globe);globe.position.y=.61;globe.rotation.z=-.28;
    const texture=earthTexture();const material=mat('#ffffff',{map:texture,roughness:.87});sphere(.31,.31,.31,material,0,0,0,globe);
    const ring=mesh(new THREE.TorusGeometry(.345,.009,10,96),brass,0,0,0,globe);ring.rotation.y=.22;
    cyl(.014,.014,.058,brass,0,.324,0,globe);cyl(.014,.014,.058,brass,0,-.324,0,globe);
    curve([[0,.23,0],[.07,.25,0],[.1,.30,0]],.014,brass);
    // Latitude/longitude marks are part of the globe's own texture, not UI lines.
    root.userData.texture=texture;
  }else if(kind==='oak-frame'){
    function frame(w,h,openingW,openingH,color,z,depth){
      const s=new THREE.Shape();s.moveTo(-w/2,-h/2);s.lineTo(w/2,-h/2);s.lineTo(w/2,h/2);s.lineTo(-w/2,h/2);s.closePath();
      const hole=new THREE.Path();hole.moveTo(-openingW/2,-openingH/2);hole.lineTo(-openingW/2,openingH/2);hole.lineTo(openingW/2,openingH/2);hole.lineTo(openingW/2,-openingH/2);hole.closePath();s.holes.push(hole);
      return mesh(new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:.008,bevelThickness:.008}),color,0,.48,z);
    }
    box(.66,.88,.055,'#705239',0,.48,-.018);frame(.66,.88,.535,.755,oak,.015,.045);
    frame(.532,.752,.43,.59,'#eee5d2',.061,.006);
    const texture=botanicalTexture(),photo=mesh(new THREE.PlaneGeometry(.43,.59),mat('#ffffff',{map:texture,roughness:1}),0,.48,.073);
    // Exact orthographic photo corners are exported for the editable-photo layer.
    root.userData.photoSurface=photo;
    box(.05,.69,.04,'#77563e',.18,.36,-.19).rotation.x=-.32;
    box(.44,.022,.31,'#79583c',0,.025,-.08);
    for(const x of [-.306,.306])curve([[x,.08,.067],[x+.002,.3,.068],[x-.002,.6,.068],[x,.88,.067]],.0009,'#ab8661');
    root.userData.texture=texture;
  }else throw Error('Unknown miniature: '+kind);
  root.userData.kind=kind;return root;
}
function earthTexture(){
  const c=document.createElement('canvas');c.width=1024;c.height=512;const ctx=c.getContext('2d');ctx.fillStyle='#6f928a';ctx.fillRect(0,0,1024,512);
  const polys=[[[170,70],[140,72],[125,60],[110,56],[100,45],[85,50],[65,55],[50,50],[45,35],[55,22],[75,10],[95,5],[105,-5],[120,-10],[130,0],[145,20],[165,40]],[[5,35],[32,30],[48,12],[42,-12],[28,-34],[17,-35],[8,-17],[-6,5],[-17,18],[-12,29]],[[8,36],[-9,40],[-10,54],[7,60],[14,71],[32,70],[42,55],[35,40]],[[113,-12],[138,-10],[153,-26],[147,-39],[125,-35],[114,-24]],[[-168,65],[-143,70],[-120,73],[-100,75],[-60,60],[-55,48],[-75,40],[-82,25],[-98,16],[-111,30],[-125,48],[-150,57]],[[-80,9],[-62,10],[-47,-3],[-36,-10],[-50,-28],[-67,-55],[-74,-41],[-72,-19],[-81,-4]],[[-50,60],[-22,73],[-38,83],[-62,77]]];
  for(const poly of polys){ctx.beginPath();poly.forEach(([lon,lat],i)=>{const x=(lon+180)/360*1024,y=(90-lat)/180*512;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.closePath();ctx.fillStyle='#d4c6a5';ctx.fill();ctx.strokeStyle='#9eac92';ctx.lineWidth=1.4;ctx.stroke();}
  ctx.strokeStyle='#627e7370';ctx.lineWidth=.65;for(let x=0;x<=1024;x+=1024/12){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,512);ctx.stroke();}for(let y=0;y<=512;y+=512/6){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(1024,y);ctx.stroke();}
  const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}
function botanicalTexture(){
  const c=document.createElement('canvas');c.width=384;c.height=528;const ctx=c.getContext('2d');ctx.fillStyle='#e5d7b9';ctx.fillRect(0,0,384,528);
  ctx.fillStyle='#ab7352';ctx.beginPath();ctx.ellipse(192,420,68,84,0,0,Math.PI*2);ctx.fill();ctx.fillRect(158,326,68,50);
  ctx.strokeStyle='#4f6750';ctx.lineWidth=5;for(let i=0;i<5;i++){ctx.beginPath();ctx.moveTo(190,346);ctx.quadraticCurveTo(145+i*22,222,95+i*47,105+Math.abs(i-2)*28);ctx.stroke();for(let j=0;j<3;j++){ctx.save();ctx.translate(116+i*38,155+j*47);ctx.rotate((i-2)*.3+(j%2?.8:-.8));ctx.fillStyle=j%2?'#637955':'#79845e';ctx.beginPath();ctx.ellipse(0,0,18,38,0,0,Math.PI*2);ctx.fill();ctx.restore();}}
  const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}
export function disposeShelfMiniature(root){const geometries=new Set(),materials=new Set(),textures=new Set();root.traverse(node=>{if(node.geometry)geometries.add(node.geometry);for(const material of [].concat(node.material||[])){materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value);}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}
