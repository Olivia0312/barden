import * as THREE from 'three';
import {RoundedBoxGeometry} from '../vendor/three/RoundedBoxGeometry.js';
import {PHOTO_FRAMES,paintPhoto} from './personal-room.js';

export function createPersonalFurniture(id){
  const group=new THREE.Group(),materials=new Map(),geometries=new Map();
  const mat=color=>{if(!materials.has(color))materials.set(color,new THREE.MeshStandardMaterial({color,roughness:.65}));return materials.get(color);};
  function box(w,h,d,color,x,y,z,r=.012){const key=[w,h,d,r].join();if(!geometries.has(key))geometries.set(key,new RoundedBoxGeometry(w,h,d,2,r));const m=new THREE.Mesh(geometries.get(key),mat(color));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;group.add(m);return m;}
  if(id==='desk-frame'){
    box(.60,.54,.10,'#b69468',0,.29,0);
    box(.53,.43,.012,'#eee6d3',0,.29,.056);
    box(.48,.36,.006,'#a4afa1',0,.29,.066);
    const back=box(.06,.39,.035,'#856c4c',0,.20,-.12);back.rotation.x=-.43;
    box(.60,.025,.22,'#b69468',0,.012,-.04);
  }else if(id==='room-tv'){
    for(const x of [-.55,.55])for(const z of [-.17,.17]){const leg=box(.06,.36,.06,'#72533c',x,.18,z);leg.rotation.z=-x*.12;}
    box(1.40,.10,.52,'#825b41',0,.35,0,.02);
    box(1.45,.87,.48,'#986f50',0,.83,0,.045);
    box(1.34,.75,.028,'#d4c9ad',0,.84,.248,.025);
    box(1.08,.65,.035,'#4d5146',-.105,.85,.273,.03);
    const screen=box(1.00,.57,.013,'#253f3c',-.105,.85,.296,.025);screen.name='television-screen';
    for(let i=0;i<2;i++){const knob=new THREE.Mesh(new THREE.CylinderGeometry(.038,.038,.025,20),mat('#79674d'));knob.rotation.x=Math.PI/2;knob.position.set(.55,1.02-i*.17,.28);group.add(knob);}
    for(let i=0;i<7;i++)box(.10,.008,.01,'#9b8c6e',.55,.63+i*.019,.269,.002);
    box(.045,.012,.013,'#bbad81',.55,.49,.272,.003);
    box(.40,.008,.006,'#54716a',-.11,.60,.305,.002);
  }else throw new Error('Unknown personal furniture');
  return group;
}

export function createPhotoVisuals(objects,onChange){
  const entries=new Map();let disposed=false;
  function clear(id){const entry=entries.get(id);if(!entry)return;entry.token++;entry.mesh.removeFromParent();entry.texture.dispose();entry.mesh.geometry.dispose();entry.mesh.material.dispose();entries.delete(id);}
  return {
    update(photos={}){
      for(const [id,frame] of Object.entries(PHOTO_FRAMES)){
        const value=photos[id],parent=objects.get(id);if(!parent)continue;
        if(!value){clear(id);continue;}
        let entry=entries.get(id);if(entry&&entry.value.src===value.src&&entry.value.x===value.x&&entry.value.y===value.y&&entry.value.zoom===value.zoom)continue;
        if(!entry){
          const canvas=document.createElement('canvas');canvas.width=Math.round(512*frame.width/Math.max(frame.width,frame.height));canvas.height=Math.round(512*frame.height/Math.max(frame.width,frame.height));
          const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
          const mesh=new THREE.Mesh(new THREE.PlaneGeometry(frame.width,frame.height),new THREE.MeshStandardMaterial({map:texture,roughness:.85}));mesh.name='personal-photo';mesh.position.fromArray(frame.position);mesh.visible=false;parent.add(mesh);
          entry={mesh,canvas,texture,token:0};entries.set(id,entry);
        }
        entry.value={...value};const token=++entry.token,image=new Image();
        image.onload=()=>{if(disposed||token!==entry.token)return;paintPhoto(entry.canvas.getContext('2d'),image,value);entry.texture.needsUpdate=true;entry.mesh.visible=true;onChange?.();};
        image.onerror=()=>{if(!disposed&&token===entry.token){entry.mesh.visible=false;onChange?.();}};image.src=value.src;
      }
    },
    dispose(){disposed=true;for(const id of [...entries.keys()])clear(id);}
  };
}
