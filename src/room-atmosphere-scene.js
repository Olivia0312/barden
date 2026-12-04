import * as THREE from 'three';
import {normalizeAtmosphere,atmosphereAt,ROOM_LAMPS} from './room-atmosphere.js';

// A small real 3D landscape is rendered into the window. It has independent
// depth, lighting and camera parallax, without drawing scenery around the room.
export function createRoomAtmosphere(scene,objects){
  const windowGroup=objects.get('window'),owned=new Set(),lampNodes=new Map();
  const own=r=>(owned.add(r),r),color=new THREE.Color();
  let settings=normalizeAtmosphere(),model=null,level=1,current=atmosphereAt(settings),dirty=true,lastOutdoor=-Infinity,lastClock='',disposed=false,animateOutside=false;
  const sky=new THREE.Scene(),target=own(new THREE.WebGLRenderTarget(512,512,{depthBuffer:true}));
  target.texture.colorSpace=THREE.SRGBColorSpace;
  const outdoorCamera=new THREE.PerspectiveCamera(43,2.01/1.82,.1,70);
  const material=(value,extra={})=>own(new THREE.MeshStandardMaterial({color:value,roughness:1,...extra}));
  const sphere=own(new THREE.SphereGeometry(1,14,10)),cylinder=own(new THREE.CylinderGeometry(1,1,1,8)),cube=own(new THREE.BoxGeometry(1,1,1));
  function mesh(parent,geo,mat,position=[0,0,0],scale=[1,1,1]){const node=new THREE.Mesh(geo,mat);node.position.fromArray(position);node.scale.fromArray(scale);parent.add(node);return node;}
  const skyMat=own(new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{top:{value:new THREE.Color()},bottom:{value:new THREE.Color()}},
    vertexShader:'varying vec3 vPosition;void main(){vPosition=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform vec3 top;uniform vec3 bottom;varying vec3 vPosition;void main(){float h=smoothstep(-.1,.65,normalize(vPosition).y);gl_FragColor=vec4(mix(bottom,top,h),1.);#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'}));
  // Shader chunk directives must start on their own line.
  skyMat.fragmentShader=skyMat.fragmentShader.replace(';#include',';\n#include');
  mesh(sky,sphere,skyMat,[0,0,-8],[40,40,40]);
  const outdoorAmbient=new THREE.HemisphereLight('#fff0d5','#456444',2),outdoorSun=new THREE.DirectionalLight('#fff5d8',2);sky.add(outdoorAmbient,outdoorSun);
  outdoorSun.position.set(-4,8,2);
  const meadow=material('#80966a'),grass=material('#657e50'),hillFar=material('#9daea0'),hillNear=material('#789080'),trunk=material('#755b43');
  mesh(sky,sphere,meadow,[0,-3.5,-4],[18,3,16]);
  for(let i=0;i<5;i++){mesh(sky,sphere,i%2?hillFar:hillNear,[-14+i*7,-.6,-22-i%2*4],[6.4,3.7+i%3,5]);}
  mesh(sky,sphere,grass,[-8,-2.3,-7],[10,3,8]);
  const leaves=[material('#6b8758'),material('#8b9b62'),material('#536d49')],trees=[];
  for(let i=0;i<13;i++){
    const tree=new THREE.Group(),x=i<7?-10+i*2.4:3+(i-7)*1.4,z=i<7?-12-i%3:-4-(i-7)*1.3;
    tree.position.set(x,-.8,z);tree.scale.setScalar(.7+(i%4)*.18);sky.add(tree);
    mesh(tree,cylinder,trunk,[0,1,0],[.085,2,.085]);
    const canopy=new THREE.Group();canopy.position.y=1.3;tree.add(canopy);
    for(let j=0;j<5;j++)mesh(canopy,sphere,leaves[(i+j)%3],[Math.sin(j*2.4)*.52,.3+(j%3)*.38,Math.cos(j*2.4)*.42],[.57,.7,.52]);
    trees.push(canopy);
  }
  const cottage=new THREE.Group();cottage.position.set(-3.6,-.55,-9);sky.add(cottage);
  mesh(cottage,cube,material('#efe3c8'),[0,.5,0],[1.6,1,.95]);
  const roof=mesh(cottage,own(new THREE.ConeGeometry(1.25,.65,4)),material('#ae785e'),[0,1.3,0],[1,.85,.8]);roof.rotation.y=Math.PI/4;
  mesh(cottage,cube,material('#53645a'),[-.35,.5,.49],[.25,.4,.02]);mesh(cottage,cube,material('#879b96'),[.35,.6,.49],[.4,.3,.02]);
  const cloudMat=own(new THREE.MeshBasicMaterial({color:'#fff5dd',transparent:true,opacity:.85})),clouds=[];
  for(let i=0;i<5;i++){
    const group=new THREE.Group();group.position.set(-10+i*5,3.6+(i%3)*.65,-12-i%2*4);sky.add(group);clouds.push(group);
    for(let j=0;j<4;j++)mesh(group,sphere,cloudMat,[(j-1.5)*.5,(j%2)*.15,0],[.7,.28+j%2*.12,.35]);
  }
  const sunOrb=mesh(sky,sphere,own(new THREE.MeshBasicMaterial({color:'#ffe9ad'})),[-4,4,-17],[.5,.5,.5]);
  const moon=mesh(sky,sphere,own(new THREE.MeshBasicMaterial({color:'#e9e7cf'})),[3,4.6,-16],[.32,.32,.32]);
  const starPositions=[];for(let i=0;i<45;i++)starPositions.push(Math.sin(i*8.17)*14,2.5+(i%11)*.5,-18-(i%7));
  const starsGeo=own(new THREE.BufferGeometry());starsGeo.setAttribute('position',new THREE.Float32BufferAttribute(starPositions,3));
  const stars=new THREE.Points(starsGeo,own(new THREE.PointsMaterial({color:'#e8eddb',size:.055,sizeAttenuation:true,transparent:true})));sky.add(stars);
  const rainCount=110,rainPositions=new Float32Array(rainCount*6),rainGeometry=own(new THREE.BufferGeometry());rainGeometry.setAttribute('position',new THREE.BufferAttribute(rainPositions,3));
  for(let i=0;i<rainCount;i++){const x=Math.sin(i*11.3)*7,y=4-(i*.37%7),z=-1-(i%13)*.75;rainPositions.set([x,y,z,x-.045,y-.24,z],i*6);}
  const rain=new THREE.LineSegments(rainGeometry,own(new THREE.LineBasicMaterial({color:'#d6e2df',transparent:true,opacity:.48})));sky.add(rain);
  const glass=mesh(windowGroup,own(new THREE.PlaneGeometry(2.01,1.82)),own(new THREE.MeshBasicMaterial({map:target.texture})),[0,.99,.025]);glass.name='window-landscape';
  glass.castShadow=false;glass.receiveShadow=false;

  const ambient=new THREE.HemisphereLight('#fff1dc','#756e55',1),fill=new THREE.DirectionalLight('#b7c8d8',.2);fill.position.set(4,5,6);scene.add(ambient,fill);
  // A pane-shaped light projection illuminates actual receiving meshes and
  // casts furniture shadows. The source sits just inside the movable window.
  const sun=new THREE.SpotLight('#ffe0a2',0,14,.64,.28,1.4);sun.name='window-sunlight';sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-.00015;sun.shadow.normalBias=.025;sun.shadow.radius=3;scene.add(sun,sun.target);
  const mask=document.createElement('canvas');mask.width=mask.height=128;const ctx=mask.getContext('2d');ctx.fillStyle='black';ctx.fillRect(0,0,128,128);ctx.fillStyle='white';
  for(const x of [10,68])for(const y of [10,68])ctx.fillRect(x,y,50,50);
  sun.map=own(new THREE.CanvasTexture(mask));sun.map.minFilter=THREE.LinearFilter;
  const shafts=new THREE.Group();shafts.name='window-light-rays';scene.add(shafts);
  const rayMaterials=[],rayMeshes=[];
  for(let i=0;i<4;i++){
    const g=own(new THREE.BufferGeometry());g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(18),3));
    const m=own(new THREE.MeshBasicMaterial({color:'#ffe8b4',transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}));
    const shaft=new THREE.Mesh(g,m);shaft.renderOrder=1;shafts.add(shaft);rayMaterials.push(m);rayMeshes.push(shaft);
  }
  const lampSpec={
    'floor-lamp':{position:[.4,1.91,0],power:14,range:5},'desk-lamp':{position:[.16,.4,0],power:8,range:3},
    'task-lamp':{position:[.31,.64,0],power:9,range:3},'paper-floor-lamp':{position:[0,1.66,0],power:7,range:4,paper:true}
  };
  for(const def of ROOM_LAMPS){
    const group=objects.get(def.id),spec=lampSpec[def.id],emissives=[];
    group.traverse(node=>{if(node.isLight)node.intensity=0;if(node.isMesh){
      const materials=Array.isArray(node.material)?node.material:[node.material];
      const next=materials.map(m=>{if(!m.emissive||m.emissive.getHex()===0&&node.name!=='lamp-shade')return m;const clone=own(m.clone());if(node.name==='lamp-shade'){clone.emissive.set('#ffd594');clone.userData.lampGlow=.3;}emissives.push(clone);return clone;});node.material=Array.isArray(node.material)?next:next[0];
    }});
    const light=spec.paper?new THREE.PointLight('#ffd995',0,spec.range,1.6):new THREE.SpotLight('#ffdf9d',0,spec.range,.91,.68,1.6);
    light.name='lamp-light';light.position.fromArray(spec.position);light.castShadow=true;light.shadow.mapSize.set(256,256);light.shadow.normalBias=.025;light.shadow.bias=-.0002;light.shadow.radius=2;group.add(light);
    if(!spec.paper){light.target.position.set(spec.position[0]+.12,-.2,.12);group.add(light.target);}
    const bulb=mesh(group,sphere,own(new THREE.MeshStandardMaterial({color:'#fff0cd',emissive:'#ffca7d',emissiveIntensity:0})),spec.position,[.07,.025,.07]);bulb.name='lamp-bulb';emissives.push(bulb.material);lampNodes.set(def.id,{light,spec,emissives});
  }
  function applyLighting(){
    const daylight=current.daylight,weather=current.weather==='rain'?.58:1,win=model?.items.window;
    ambient.color.set('#b4c4df').lerp(color.set('#fff1d6'),daylight);ambient.groundColor.set('#535e69').lerp(color.set('#a29b70'),daylight);
    ambient.intensity=(.4+daylight*1.65*weather)*level;fill.intensity=(.16+daylight*.45*weather)*level;
    scene.background.copy(color.set('#b8bec5').lerp(new THREE.Color('#f5ead8'),Math.min(1,daylight+.2)));
    sun.intensity=win?.visible?current.sunlight*54*level:0;sun.color.set('#fff1c8').lerp(color.set('#ffb96c'),current.warmth);
    if(win){
      sun.position.set(win.x,win.y+1.2,win.z+.28);sun.target.position.set(win.x+current.sunX*2.4,.05,Math.min(2.4,win.z+2.5+current.warmth*2));
      const direction=sun.target.position.clone().sub(sun.position).normalize();
      for(let i=0;i<4;i++){
        const a=new THREE.Vector3(win.x+(i%2? .06:-.72),win.y+(i<2?1.7:.9),win.z+.2),b=a.clone().add(new THREE.Vector3(.65,0,0));
        const endA=a.clone().addScaledVector(direction,Math.min(4.8,(a.y-.08)/Math.max(.2,-direction.y))),endB=b.clone().add(endA.clone().sub(a));
        rayMeshes[i].geometry.attributes.position.array.set([...a,...b,...endA,...b,...endB,...endA]);rayMeshes[i].geometry.attributes.position.needsUpdate=true;rayMeshes[i].geometry.computeBoundingSphere();
        rayMaterials[i].opacity=current.sunlight*.022*level;rayMaterials[i].color.copy(sun.color);
      }
    }
    shafts.visible=!!win?.visible&&sun.intensity>.01;
    for(const [id,node] of lampNodes){const active=settings.lamps[id]&&!!model?.items[id]?.visible;node.light.intensity=active?node.spec.power*level:0;node.emissives.forEach(m=>m.emissiveIntensity=active?(m.userData.lampGlow||(node.spec.paper?.65:1.3))*level:0);}
    const night=new THREE.Color('#152c49'),dayTop=new THREE.Color(current.weather==='rain'?'#7e969e':'#91c2cb'),dayBottom=new THREE.Color(current.weather==='rain'?'#b7c3bc':'#ede6bd');
    skyMat.uniforms.top.value.copy(night).lerp(dayTop,daylight*.85+current.twilight*.12);
    skyMat.uniforms.bottom.value.set('#43586a').lerp(dayBottom,Math.min(1,daylight+current.twilight*.6));
    if(current.weather==='clear')skyMat.uniforms.bottom.value.lerp(color.set('#e9af86'),current.warmth*.55);
    outdoorAmbient.intensity=.17+daylight*1.85*weather;outdoorSun.intensity=daylight*2.4*weather;outdoorSun.color.copy(sun.color);
    cloudMat.color.set(current.weather==='rain'?'#a8b8b8':'#fff3db');cloudMat.opacity=.2+daylight*.6;
    sunOrb.visible=current.sunlight>.05;sunOrb.position.x=-current.sunX*7;sunOrb.position.y=2.5+daylight*3;
    moon.visible=daylight<.08&&current.weather==='clear';stars.visible=daylight<.05&&current.weather==='clear';rain.visible=current.weather==='rain';
    dirty=true;
  }
  function tick(time,enabled,date=new Date()){
    const next=atmosphereAt(settings,date),key=[Math.floor(next.hour*60),next.weather].join(':');
    if(key!==lastClock){lastClock=key;current=next;applyLighting();}
    animateOutside=!!model?.items.window?.visible&&settings.motion&&enabled;
    if(animateOutside&&time-lastOutdoor>=66){
      const t=time/1000;
      clouds.forEach((g,i)=>g.position.x=((i*5+t*.12)%26)-13);
      trees.forEach((g,i)=>g.rotation.z=Math.sin(t*.7+i)*.025);
      for(let i=0;i<rainCount;i++){const x=Math.sin(i*11.3)*7,y=4-((i*.37+t*3)%7),z=-1-(i%13)*.75;rainPositions.set([x,y,z,x-.045,y-.24,z],i*6);}
      rainGeometry.attributes.position.needsUpdate=true;rainGeometry.computeBoundingSphere();dirty=true;
    }
    return animateOutside;
  }
  function render(renderer,camera,time){
    if(!model?.items.window?.visible)return;
    const win=model.items.window,offset=camera.position.clone().sub(new THREE.Vector3(win.x,win.y+1,win.z)),angle=Math.atan2(offset.x,Math.max(.5,offset.z)),x=Math.max(-.9,Math.min(.9,angle*.8)),y=1.15+Math.min(.35,Math.max(-.1,offset.y*.025));
    if(Math.abs(outdoorCamera.position.x-x)>.002||Math.abs(outdoorCamera.position.y-y)>.002){outdoorCamera.position.set(x,y,6);outdoorCamera.lookAt(x*.3,.9,-10);dirty=true;}
    if(dirty){const previous=renderer.getRenderTarget(),xr=renderer.xr.enabled;renderer.xr.enabled=false;renderer.setRenderTarget(target);renderer.render(sky,outdoorCamera);renderer.setRenderTarget(previous);renderer.xr.enabled=xr;dirty=false;lastOutdoor=time;}
  }
  return {
    set(value){settings=normalizeAtmosphere(value);current=atmosphereAt(settings);lastClock='';applyLighting();},
    sync(value){model=value;applyLighting();},light(value){level=Math.max(.2,Math.min(1,value/100));applyLighting();},tick,render,
    snapshot(){return {hour:current.hour,time:current.time,phase:current.phase,weather:current.weather,mode:settings.mode,motion:animateOutside,sunlight:sun.intensity,lamps:Object.fromEntries([...lampNodes].map(([id,n])=>[id,{on:settings.lamps[id],intensity:n.light.intensity,position:n.light.getWorldPosition(new THREE.Vector3()).toArray()}]))};},
    dispose(){if(disposed)return;disposed=true;sun.shadow.dispose();for(const n of lampNodes.values())n.light.shadow.dispose();owned.forEach(r=>r.dispose());scene.remove(ambient,fill,sun,sun.target,shafts);glass.removeFromParent();}
  };
}
