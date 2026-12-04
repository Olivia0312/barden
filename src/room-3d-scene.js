import {ROOM_LAMPS} from './room-atmosphere.js';
import * as THREE from 'three';
import {RoundedBoxGeometry} from '../vendor/three/RoundedBoxGeometry.js';
import {FURNITURE_3D,ROOM_BOOK_PREFIX} from './room-3d-model.js';
import {ROOM_ASSETS} from './room-assets.js';
import {createNordicFurniture} from './nordic-models.js';
import {createRoomLifeVisuals} from './room-life-scene.js';
import {createRoomAtmosphere} from './room-atmosphere-scene.js';
import {createRoomCat} from './room-cat-scene.js';
import {createPersonalFurniture,createPhotoVisuals} from './personal-furniture.js';

const C={cream:'#fff0d3',peach:'#edc1a6',pink:'#d8958a',red:'#b95639',green:'#385e48',leaf:'#5b7852',sage:'#a3ad80',wood:'#986448',gold:'#b88a45',blue:'#abc5bd',paper:'#f8e8ca'};

// Every furnishing is a group of real meshes, with its own world transform.
// Only the framed print is a flat image, as it would be in a physical room.
export function createRoomScene(onAsset,{catState,editing=false}={}){
  const scene=new THREE.Scene();scene.background=new THREE.Color('#f5ead8');
  const palette=new Map(),geometryCache=new Map(),textures=new Set();
  const mat=(color,extra={})=>{
    const key=color+JSON.stringify(extra);
    if(!palette.has(key))palette.set(key,new THREE.MeshStandardMaterial({color,roughness:.88,metalness:0,...extra}));
    return palette.get(key);
  };
  const geometry=(key,make)=>{if(!geometryCache.has(key))geometryCache.set(key,make());return geometryCache.get(key);};
  function mesh(parent,geo,color,x=0,y=0,z=0,extra={}){
    const node=new THREE.Mesh(geo,typeof color==='string'?mat(color,extra):color);
    node.position.set(x,y,z);node.castShadow=true;node.receiveShadow=true;parent.add(node);return node;
  }
  const box=(p,w,h,d,color,x=0,y=0,z=0,r=.025)=>mesh(p,
    geometry(['box',w,h,d,r].join(','),()=>r?new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/3,h/3,d/3)):new THREE.BoxGeometry(w,h,d)),color,x,y,z);
  const cylinder=(p,top,bottom,h,color,x=0,y=0,z=0)=>mesh(p,
    geometry(['cyl',top,bottom,h].join(','),()=>new THREE.CylinderGeometry(top,bottom,h,24)),color,x,y,z);
  function ball(p,rx,ry,rz,color,x=0,y=0,z=0){
    const node=mesh(p,geometry('sphere',()=>new THREE.SphereGeometry(1,16,12)),color,x,y,z);node.scale.set(rx,ry,rz);return node;
  }
  function tube(p,points,radius,color){
    const curve=new THREE.CatmullRomCurve3(points.map(a=>new THREE.Vector3(...a)));
    return mesh(p,new THREE.TubeGeometry(curve,Math.max(12,points.length*4),radius,6,false),color);
  }
  function torus(p,radius,t,color,x,y,z){return mesh(p,new THREE.TorusGeometry(radius,t,8,32),color,x,y,z);}
  function pot(p,size=.4,color=C.pink){
    cylinder(p,size*.49,size*.36,size*.8,color,0,size*.4,0);
    cylinder(p,size*.53,size*.53,size*.09,color,0,size*.79,0);
    cylinder(p,size*.46,size*.46,.015,'#665039',0,size*.83,0);
  }
  function plant(p,size=1,flower=false){
    pot(p,size*.36,flower?C.cream:C.pink);
    for(let i=0;i<7;i++){
      const angle=i*2.399,x=Math.cos(angle)*size*.27,z=Math.sin(angle)*size*.25,h=size*(.58+(i%3)*.16);
      tube(p,[[0,size*.3,0],[x*.35,h*.6,z*.35],[x,h,z]],size*.011,C.green);
      for(let j=0;j<2;j++){
        const leaf=ball(p,size*.095,size*.2,size*.035,i%2?C.leaf:C.green,x*(.5+j*.4),h*(.6+j*.23),z*(.5+j*.4));
        leaf.rotation.set(.2,angle,(i%2?-.7:.7));
      }
      if(flower&&i%2===0){
        const bloom=new THREE.Group();bloom.position.set(x,h,z);p.add(bloom);
        for(let k=0;k<5;k++){
          const a=k*Math.PI*2/5,petal=ball(bloom,size*.09,size*.14,size*.035,C.red,Math.sin(a)*size*.105,Math.cos(a)*size*.105,0);
          petal.rotation.z=-a;
        }
        ball(bloom,size*.04,size*.04,size*.05,C.gold,0,0,.035);
      }
    }
  }
  function legs(p,w,d,h,color,r=.055){for(const x of [-w/2,w/2])for(const z of [-d/2,d/2])cylinder(p,r,r*.8,h,color,x,h/2,z);}
  function book(p,w,h,d,color,x,y,z,rotation=0){
    const group=new THREE.Group();group.position.set(x,y,z);group.rotation.z=rotation;p.add(group);
    box(group,w,h,d,color,0,h/2,0,.007);
    box(group,w*.75,.015,.008,C.gold,0,h*.2,d/2+.004,.002);
    box(group,w*.75,.015,.008,C.gold,0,h*.83,d/2+.004,.002);
  }
  function stripes(){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');ctx.fillStyle=C.cream;ctx.fillRect(0,0,128,128);
    ctx.fillStyle=C.sage;for(let i=0;i<4;i++)ctx.fillRect(i*32,0,13,128);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;textures.add(texture);
    return new THREE.MeshStandardMaterial({map:texture,roughness:1});
  }
  const textile=stripes();palette.set('textile',textile);
  const root=new THREE.Group();scene.add(root);
  const floorBase=box(root,8.65,.22,6.22,'#c4ad88',0,-.15,0,.065);
  box(root,8.4,.09,6,C.paper,0,-.025,0,.015);
  for(let row=0;row<8;row++)for(let col=0;col<4;col++){
    const x=-3.15+col*2.1,z=-2.625+row*.75;
    box(root,2.085,.012,.735,(row+col)%3===0?'#dfc7a4':'#e9d3b0',x,.027,z,.005);
  }
  const backWall=new THREE.Group(),leftWall=new THREE.Group();root.add(backWall,leftWall);
  box(backWall,8.52,3.65,.12,C.peach,0,1.825,-3.04,.015);
  box(backWall,8.4,1.04,.055,'#e7c5a3',0,.52,-2.95,.01);
  box(backWall,8.4,.055,.09,C.cream,0,1.05,-2.92,.008);
  box(backWall,8.4,.12,.09,C.cream,0,.08,-2.92,.008);
  for(let x=-4;x<=4;x+=.4)box(backWall,.012,.85,.018,'#cbb18e',x,.53,-2.91,.002);
  box(leftWall,.12,3.65,6.13,'#edd7b8',-4.25,1.825,-.03,.015);
  box(leftWall,.055,1.04,6,'#e4ccaa',-4.17,.52,0,.01);
  box(leftWall,.09,.055,6,C.cream,-4.14,1.05,0,.008);
  box(leftWall,.09,.12,6,C.cream,-4.14,.08,0,.008);
  // A soft floor receives the diorama's contact shadow.
  const ground=mesh(scene,new THREE.PlaneGeometry(200,200),mat('#f5ead8'),0,-.28,0);ground.rotation.x=-Math.PI/2;ground.castShadow=false;

  // Continue the floor beyond the cutaway slab in the close-up presentation.
  // Placement bounds and furniture coordinates remain the same in both views.
  const floorCanvas=document.createElement('canvas');floorCanvas.width=512;floorCanvas.height=512;
  const floorCtx=floorCanvas.getContext('2d');
  for(let row=0;row<8;row++)for(let col=0;col<4;col++){
    floorCtx.fillStyle=(row+col)%3===0?'#dfc7a4':'#e9d3b0';floorCtx.fillRect(col*128,row*64,128,64);
    floorCtx.strokeStyle='#c9b28f';floorCtx.lineWidth=.7;floorCtx.strokeRect(col*128,row*64,128,64);
  }
  const floorTexture=new THREE.CanvasTexture(floorCanvas);floorTexture.colorSpace=THREE.SRGBColorSpace;
  floorTexture.wrapS=floorTexture.wrapT=THREE.RepeatWrapping;floorTexture.repeat.set(60/8.4,60/6);textures.add(floorTexture);
  const interiorFloor=mesh(scene,new THREE.PlaneGeometry(60,60),mat('#ffffff',{map:floorTexture}),0,.015,0);
  interiorFloor.rotation.x=-Math.PI/2;interiorFloor.castShadow=false;interiorFloor.visible=false;

  const builders={
    'record-player'(p){
      legs(p,1.03,.43,.25,C.wood,.045);
      box(p,1.3,.65,.64,C.wood,0,.56,0,.025);
      box(p,1.2,.48,.015,'#574b3c',0,.57,.327,.005);
      box(p,.05,.48,.04,C.wood,.16,.57,.34,.004);
      for(let i=0;i<6;i++)book(p,.07,.37,.28,[C.cream,C.green,C.red][i%3],-.5+i*.09,.34,.22,(i-2)*.015);
      for(let i=0;i<8;i++)box(p,.018,.38,.018,'#b58e68',.28+i*.042,.56,.349,.003);
      box(p,1.32,.09,.68,'#b78e67',0,.93,0,.025);
      box(p,1.12,.12,.54,C.green,0,1.025,0,.025);
      const disc=new THREE.Group();disc.name='record-disc';disc.position.set(-.15,1.094,0);p.add(disc);
      cylinder(disc,.22,.22,.016,'#292e2b');
      for(const r of [.16,.185,.205]){const ring=torus(disc,r,.002,'#4e534d',0,.011,0);ring.rotation.x=Math.PI/2;}
      cylinder(disc,.065,.065,.019,C.red,0,.012,0);
      box(disc,.035,.003,.012,C.cream,.035,.024,0,.001);
      cylinder(p,.009,.009,.027,C.gold,-.15,1.12,0);
      cylinder(p,.045,.045,.025,C.gold,.4,1.105,-.14);
      const arm=new THREE.Group();arm.name='record-arm';arm.position.set(.4,1.105,-.14);p.add(arm);
      tube(arm,[[0,.025,0],[-.08,.035,.16],[-.25,.025,.27]],.012,C.cream);
      box(arm,.06,.025,.055,C.gold,-.26,.015,.28,.005);
      for(const x of [.38,.47])cylinder(p,.022,.022,.012,C.gold,x,1.095,.19);
    },
    rug(p){
      box(p,4.9,.028,3.1,C.cream,0,.014,0,.008);
      for(let row=0;row<5;row++){
        const points=Array.from({length:41},(_,i)=>{const x=-2.33+i*4.66/40;return [x,.035,-1.23+row*.61+Math.sin(i*.5)*.10];});
        tube(p,points,.022,C.red);
      }
      for(let x=-2.3;x<2.4;x+=.16)for(const z of [-1.59,1.59])box(p,.017,.012,.12,C.cream,x,.01,z,.003);
    },
    bookcase(p){
      box(p,1.85,2.95,.1,C.green,0,1.475,-.28);
      for(const x of [-.89,.89])box(p,.09,2.95,.65,C.green,x,1.475,0);
      for(const y of [.12,.8,1.48,2.16,2.9])box(p,1.85,.1,.65,C.green,0,y,0);
      box(p,1.98,.12,.74,C.green,0,2.96,0);
      const colors=[C.cream,C.red,C.sage,C.pink,C.gold,'#698880'];
      for(let row=0;row<4;row++){
        let x=-.75;
        for(let i=0;i<9;i++){
          const w=.10+(i%3)*.025,h=.4+((i*5+row*3)%7)*.025;
          if(!(row===1&&i<3)&&!(row===3&&i>6))book(p,w,h,.39,colors[(row*3+i)%6],x,.17+row*.68,.03,(i===5?.07:0));
          x+=w+.035;
        }
      }
    },
    window(p){
      // Slim mullions, inset glazing and softly folded curtain fabric.
      box(p,2.17,.1,.19,C.cream,0,1.94,.08);
      box(p,2.28,.13,.32,C.cream,0,.02,.12);
      for(const x of [-1.04,0,1.04])box(p,.075,1.93,.19,C.cream,x,.97,.1);
      box(p,2.1,.06,.16,C.cream,0,.98,.1);
      for(const side of [-1,1])for(let i=0;i<4;i++){
        const x=side*(.79+i*.072),curtain=cylinder(p,.057,.078,1.85,'#f2dfbb',x,.99,.25);
        curtain.scale.z=.7;
      }
    },
    armchair(p){
      legs(p,1.12,1.02,.37,C.wood,.065);
      box(p,1.43,.34,1.32,C.red,0,.49,0,.13);
      box(p,1.3,.25,1.18,'#c96a4c',0,.76,.09,.11);
      const back=box(p,1.42,1.05,.34,C.red,0,1.16,-.58,.16);back.rotation.x=-.10;
      for(const x of [-.69,.69])box(p,.31,.63,1.33,C.red,x,.93,.04,.15);
      // Upholstery piping gives the chair a readable, rounded silhouette.
      for(const x of [-.69,.69])tube(p,[[x,.96,.72],[x,1.23,.52],[x,1.24,-.38]],.012,'#db8a68');
    },
    cushion(p){const pillow=box(p,.64,.65,.25,textile,0,.325,0,.10);pillow.rotation.x=-.2;},
    desk(p){
      legs(p,2.17,.82,1.19,C.pink,.07);
      box(p,2.5,.12,1.12,'#d9978e',0,1.27,0,.035);
      box(p,2.18,.21,.08,'#c58073',0,1.10,.43,.02);
      for(const x of [-.56,.56]){
        box(p,1.04,.19,.05,'#dfa69a',x,1.10,.48,.012);
        ball(p,.035,.035,.035,C.gold,x,1.1,.525);
      }
    },
    'desk-chair'(p){
      legs(p,.55,.52,.66,C.green,.04);
      box(p,.77,.12,.76,C.green,0,.7,0,.06);
      box(p,.66,.08,.63,C.cream,0,.79,.02,.035);
      for(const x of [-.32,.32])cylinder(p,.034,.034,.88,C.green,x,1.06,-.31);
      box(p,.76,.35,.11,C.green,0,1.33,-.32,.10);
      for(const x of [-.16,0,.16])cylinder(p,.015,.015,.39,C.green,x,1.06,-.32);
    },
    'side-table'(p){
      cylinder(p,.34,.38,.065,C.wood,0,.06,0);
      cylinder(p,.07,.13,.69,C.wood,0,.41,0);
      cylinder(p,.41,.41,.09,C.red,0,.775,0);
      cylinder(p,.38,.38,.012,C.pink,0,.826,0);
    },
    'floor-lamp'(p){
      cylinder(p,.32,.35,.06,C.gold,0,.03,0);
      tube(p,[[0,.06,0],[0,1.9,0],[.04,2.4,0],[.32,2.46,0],[.43,2.31,0]],.028,C.gold);
      cylinder(p,.19,.43,.4,C.cream,.40,2.16,0).name='lamp-shade';
      const shade=mat('#fce1a9',{emissive:'#ffc164',emissiveIntensity:.25,side:THREE.DoubleSide});
      cylinder(p,.01,.38,.02,shade,.40,1.966,0);
      const light=new THREE.PointLight('#ffe0a3',1.8,3,2);light.position.set(.4,1.91,0);p.add(light);
    },
    'desk-lamp'(p){
      cylinder(p,.19,.21,.04,C.green,0,.02,0);
      tube(p,[[0,.04,0],[0,.5,0],[.08,.63,0],[.16,.58,0]],.018,C.gold);
      const shade=ball(p,.25,.16,.20,C.green,.16,.54,0);shade.scale.y=.17;
      cylinder(p,.19,.20,.03,C.cream,.16,.42,0);
    },
    teacup(p){
      cylinder(p,.17,.12,.028,C.cream,0,.014,0);
      cylinder(p,.105,.075,.18,C.cream,0,.12,0);
      cylinder(p,.089,.089,.008,'#795238',0,.213,0);
      torus(p,.07,.018,C.cream,.13,.13,0);
    },
    'closed-book'(p){
      box(p,.55,.018,.4,C.red,0,.01,0,.005);
      box(p,.52,.055,.37,C.cream,0,.045,0,.003);
      box(p,.55,.018,.4,C.red,0,.08,0,.005);
      box(p,.02,.08,.4,C.red,-.265,.04,0,.003);
      box(p,.27,.004,.02,C.gold,.02,.091,0,.001);
    },
    vase(p){
      const points=[[.07,0],[.12,.04],[.12,.15],[.06,.24],[.055,.3]].map(a=>new THREE.Vector2(...a));
      mesh(p,new THREE.LatheGeometry(points,24),C.cream);
      tube(p,[[0,.23,0],[.03,.45,0],[-.01,.62,0]],.009,C.green);
      const leaf=ball(p,.04,.10,.015,C.green,.06,.43,0);leaf.rotation.z=-.6;
      for(let i=0;i<5;i++){
        const a=i*Math.PI*2/5,petal=ball(p,.055,.08,.025,C.red,Math.sin(a)*.06,.62+Math.cos(a)*.06,0);petal.rotation.z=-a;
      }
      ball(p,.025,.025,.03,C.gold,0,.62,.02);
    },
    'floor-plant'(p){plant(p,2.02);},
    'hibiscus-plant'(p){plant(p,1.45,true);},
    'shelf-plant-top'(p){plant(p,.55);},
    'shelf-plant-bottom'(p){plant(p,.5);},
    'trailing-plant'(p){
      pot(p,.32,C.cream);
      for(let i=0;i<5;i++){
        const x=(i-2)*.09,z=.2+Math.sin(i)*.12,drop=.45+(i%3)*.23;
        tube(p,[[0,.25,0],[x,.27,z],[x+.08,-drop*.5,z+.03],[x-.04,-drop,z+.06]],.009,C.green);
        for(let j=0;j<5;j++){
          const leaf=ball(p,.075,.12,.028,j%2?C.leaf:C.sage,x+(j%2?.05:-.04),.15-j*drop/5,z+.03);
          leaf.rotation.z=j%2?.5:-.5;
        }
      }
    },
    pinboard(p){
      box(p,1.28,.9,.08,C.wood,0,.45,0,.02);
      box(p,1.18,.80,.02,'#c9aa7e',0,.45,.05,.008);
    },
    'wall-art'(p){
      box(p,.82,1.1,.10,C.green,0,.55,0,.018);
      box(p,.73,1,.018,C.cream,0,.55,.06,.004);
      const asset=ROOM_ASSETS['wall-art'];
      let disposed=false;
      const texture=new THREE.TextureLoader().load(asset.src,()=>{if(!disposed)onAsset?.();});
      texture.colorSpace=THREE.SRGBColorSpace;
      const b=asset.bounds;texture.repeat.set(b.width/asset.width,b.height/asset.height);texture.offset.set(b.x/asset.width,1-(b.y+b.height)/asset.height);
      textures.add(texture);
      const paper=new THREE.MeshStandardMaterial({map:texture,transparent:true,roughness:1});palette.set('art',paper);
      mesh(p,new THREE.PlaneGeometry(.70,.95),paper,0,.55,.075);
      texture.addEventListener('dispose',()=>{disposed=true;});
    }
  };
  const objects=new Map();
  for(const def of FURNITURE_3D){
    const group=def.personal?createPersonalFurniture(def.id):def.library?createNordicFurniture(def.id):new THREE.Group();
    group.name=def.id;group.userData.itemId=def.id;if(!def.library&&!def.personal)builders[def.id](group);objects.set(def.id,group);scene.add(group);
  }
  const life=createRoomLifeVisuals(objects,onAsset);
  const photos=createPhotoVisuals(objects,onAsset);
  life.update();
  const atmosphere=createRoomAtmosphere(scene,objects);let lastTime=0;
  const cat=createRoomCat(scene,{initial:catState,editing});
  return {
    scene,objects,catGroup:cat.root,catSnapshot:()=>cat.snapshot(),catState:()=>cat.save(),setLife:value=>{life.update(value);photos.update(value?.photos);if(value?.atmosphere)atmosphere.set(value.atmosphere);},
    atmosphereSnapshot:()=>atmosphere.snapshot(),
    animate(time,enabled,date){lastTime=time||0;const outdoor=atmosphere.tick(lastTime,enabled,date),music=life.animate(lastTime,enabled),pet=cat.animate(lastTime,enabled);return outdoor||music||pet;},
    sync(model){
      for(const id of Object.keys(model.items).filter(id=>id.startsWith(ROOM_BOOK_PREFIX)&&!objects.has(id))){const g=new THREE.Group();g.name=id;g.userData.itemId=id;builders['closed-book'](g);objects.set(id,g);scene.add(g);}
      for(const [id,group] of objects){const item=model.items[id];if(!item){group.visible=false;continue;}group.userData.bookId=item.bookId||'';group.position.set(item.x,item.y,item.z);group.rotation.y=item.rotation;group.visible=item.visible;}atmosphere.sync(model);cat.sync(model);},
    syncTransforms(model,ids){
      for(const id of ids){const group=objects.get(id),item=model.items[id];if(!group||!item)continue;group.position.set(item.x,item.y,item.z);group.rotation.y=item.rotation;group.visible=item.visible;}
      if(ids.some(id=>id==='window'||ROOM_LAMPS.some(l=>l.id===id)))atmosphere.sync(model);
    },
    cutaway(camera,interior=false){interiorFloor.visible=interior;floorBase.visible=!interior;backWall.visible=camera.position.z> -2.8;leftWall.visible=camera.position.x> -4;},
    light(value){atmosphere.light(value);},
    render(renderer,camera){atmosphere.render(renderer,camera,lastTime);renderer.render(scene,camera);},
    dispose(){
      cat.dispose();life.dispose();photos.dispose();atmosphere.dispose();
      const geos=new Set(geometryCache.values()),mats=new Set(palette.values());
      scene.traverse(node=>{if(node.geometry)geos.add(node.geometry);if(node.material)(Array.isArray(node.material)?node.material:[node.material]).forEach(m=>mats.add(m));});
      geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
    }
  };
}
