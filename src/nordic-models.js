import * as THREE from 'three';
import {RoundedBoxGeometry} from '../vendor/three/RoundedBoxGeometry.js';
import {NORDIC_BY_ID} from './nordic-catalog.js';

const C={oak:'#b99168',edge:'#a07c55',birch:'#d6bd94',cream:'#eae3d1',linen:'#d6cdb5',sage:'#80937b',dark:'#3f5146',metal:'#647664',clay:'#bc8066',paper:'#f4edda',ink:'#505c4f'};

export function createNordicFurniture(id){
  const def=NORDIC_BY_ID[id];if(!def)throw new Error('Unknown furniture: '+id);
  const p=new THREE.Group();p.name=id;p.userData={itemId:id,displayName:def.name,category:def.category};
  const materials=new Map(),geometries=new Map();
  const mat=(color,options={})=>{
    const key=color+JSON.stringify(options);if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial({color,roughness:.86,...options}));return materials.get(key);
  };
  const geo=(key,build)=>{if(!geometries.has(key))geometries.set(key,build());return geometries.get(key);};
  function mesh(g,color,x=0,y=0,z=0,parent=p){
    const m=new THREE.Mesh(g,typeof color==='string'?mat(color):color);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
  }
  const box=(w,h,d,color,x=0,y=0,z=0,r=.012,parent=p)=>mesh(geo(['b',w,h,d,r].join(),()=>r?new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/3,h/3,d/3)):new THREE.BoxGeometry(w,h,d)),color,x,y,z,parent);
  const cyl=(rt,rb,h,color,x=0,y=0,z=0,parent=p)=>mesh(geo(['c',rt,rb,h].join(),()=>new THREE.CylinderGeometry(rt,rb,h,20)),color,x,y,z,parent);
  const sphere=(rx,ry,rz,color,x=0,y=0,z=0,parent=p)=>{const m=mesh(geo('s',()=>new THREE.SphereGeometry(1,16,10)),color,x,y,z,parent);m.scale.set(rx,ry,rz);return m;};
  function rod(a,b,r,color,parent=p){
    const from=new THREE.Vector3(...a),to=new THREE.Vector3(...b),delta=to.clone().sub(from),m=cyl(r,r,delta.length(),color,0,0,0,parent);
    m.position.copy(from.add(to).multiplyScalar(.5));m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());return m;
  }
  function curve(points,r,color,parent=p){return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v))),points.length*6,r,8,false),color,0,0,0,parent);}
  function ring(radius,t,color,x,y,z,parent=p){return mesh(geo(['r',radius,t].join(),()=>new THREE.TorusGeometry(radius,t,6,40)),color,x,y,z,parent);}
  function legs(w,d,h,color,r=.045){for(const x of [-w/2,w/2])for(const z of [-d/2,d/2])rod([x*1.08,.035,z*1.08],[x,h,z],r,color);}
  function woodTop(w,d,y,color=C.oak){
    box(w,.085,d,color,0,y-.0425,0,.022);
    // Subtle physical inlays suggest timber grain without texture dependencies.
    for(let i=0;i<4;i++)box(w*.86,.0015,.004,C.birch,0,y+.001,-d*.33+i*d*.21,.0005);
  }
  function handle(x,y,z,width=.14){box(width,.022,.026,C.edge,x,y,z,.006);}
  function wheel(x,z,r=.052,y=.055){const m=cyl(r,r,.037,C.dark,x,y,z);m.rotation.z=Math.PI/2;cyl(.012,.012,.07,C.metal,x,y+.055,z);}
  function book(x,y,z,w=.1,h=.34,color=C.clay,parent=p){
    box(w,h,.27,color,x,y+h/2,z,.004,parent);box(w*.6,.01,.006,C.paper,x,y+.08,z+.139,.001,parent);
  }
  function drawer(x,y,z,w,h,color=C.cream){box(w,h,.045,color,x,y,z,.008);box(w*.32,.025,.008,C.edge,x,y+h*.32,z+.025,.008);}
  function leaf(x,y,z,angle,size=.2,parent=p){const m=sphere(size*.35,size,size*.055,C.sage,x,y,z,parent);m.rotation.set(.3,angle,angle*.3);return m;}
  function bin(x,y,z,w,d,h,parent=p){
    box(w,.03,d,C.linen,x,y+.015,z,.008,parent);
    for(const a of [-1,1])box(.025,h,d,C.linen,x+a*w/2,y+h/2,z,.008,parent);
    for(const a of [-1,1])box(w,h,.025,C.linen,x,y+h/2,z+a*d/2,.008,parent);
    box(w*.3,.018,.01,C.edge,x,y+h*.72,z+d/2+.015,.005,parent);
  }
  const builders={
    'oak-desk'(){
      woodTop(2.1,1.02,1.28);box(.67,1.10,.86,C.cream,-.63,.61,0);
      for(let i=0;i<3;i++)drawer(-.63,.27+i*.34,.445,.61,.315);
      for(const z of [-.4,.4])rod([.91,0,z],[.91,1.20,z],.044,C.oak);
      rod([.91,.2,-.4],[.91,.2,.4],.024,C.oak);
      box(1.24,.12,.06,C.oak,.34,1.16,-.43);
    },
    'trestle-desk'(){
      woodTop(2.25,1.02,1.28,C.cream);
      for(const x of [-.78,.78]){
        for(const s of [-1,1])rod([x,.03,s*.44],[x,1.2,s*.21],.046,C.birch);
        box(.16,.06,.83,C.birch,x,.36,0);box(.43,.045,.64,C.birch,x,.39,0);
        box(.23,.06,.65,C.birch,x,1.18,0);
      }
      rod([-.78,.95,-.27],[.78,.95,-.27],.025,C.birch);
    },
    'swivel-chair'(){
      cyl(.06,.075,.48,C.metal,0,.4,0);
      for(let i=0;i<5;i++){
        const a=i*Math.PI*2/5,x=Math.sin(a)*.40,z=Math.cos(a)*.40;
        rod([0,.22,0],[x,.12,z],.029,C.metal);wheel(x,z);
      }
      box(.80,.18,.75,C.sage,0,.74,0,.08);
      curve([[0,.74,-.28],[0,1.04,-.4],[0,1.34,-.36]],.042,C.metal);
      const back=box(.75,.71,.14,C.sage,0,1.34,-.34,.068);back.rotation.x=-.1;
      for(const x of [-.41,.41]){rod([x,.72,-.2],[x,1.03,-.2],.025,C.metal);box(.075,.055,.44,C.dark,x,1.05,-.015,.025);}
      rod([.1,.65,0],[.30,.65,.05],.018,C.dark);
    },
    'bentwood-chair'(){
      for(const x of [-.52,.52]){
        curve([[x,.05,.54],[x,.05,-.42],[x,.30,-.55],[x,.62,-.53],[x,1.12,-.30],[x,1.16,.39],[x,1.08,.49]],.041,C.birch);
        curve([[x,.08,.52],[x,.48,.45],[x,.63,.12],[x,.70,-.43]],.035,C.birch);
      }
      const seat=box(.96,.15,1,C.linen,0,.66,.03,.06);seat.rotation.x=.1;
      const back=box(.96,.87,.15,C.linen,0,1.15,-.45,.06);back.rotation.x=-.24;
      box(.80,.24,.12,C.cream,0,1.45,-.34,.05);
      rod([-.52,.65,-.4],[.52,.65,-.4],.034,C.birch);
      rod([-.52,.18,.46],[.52,.18,.46],.028,C.birch);
    },
    'reading-bench'(){
      legs(1.64,.49,.18,C.oak,.04);box(1.95,.53,.76,C.cream,0,.43,0);
      for(const x of [-.48,.48]){drawer(x,.43,.39,.92,.46);}
      box(1.94,.17,.76,C.sage,0,.775,0,.06);
      for(const x of [-.45,.45])for(const z of [-.16,.16])sphere(.018,.006,.018,C.metal,x,.86,z);
    },
    'linen-stool'(){
      legs(.61,.50,.4,C.birch,.04);box(.75,.10,.64,C.oak,0,.38,0,.015);
      box(.83,.23,.72,C.linen,0,.495,0,.08);
      for(const z of [-.26,.26])rod([-.28,.51,z],[.28,.51,z],.005,C.cream);
    },
    'cube-shelf'(){
      for(const x of [-.71,.71])box(.08,1.53,.56,C.cream,x,.855,0);
      for(const y of [.13,.83,1.58])box(1.5,.08,.56,C.cream,0,y,0);
      box(.065,1.38,.56,C.cream,0,.86,0);
      for(const x of [-.61,.61])for(const z of [-.20,.20])box(.07,.10,.07,C.oak,x,.05,z);
      bin(.37,.17,0,.55,.44,.43);
      for(let i=0;i<4;i++)book(-.58+i*.13,.17,.05,.10,.44-i*.035,[C.sage,C.clay,C.linen,C.oak][i]);
      for(let i=0;i<3;i++)box(.46,.085,.34,[C.oak,C.sage,C.cream][i],.34,.91+i*.09,0);
    },
    'drawer-unit'(){
      box(.8,1.16,.76,C.cream,0,.64,0);
      for(let i=0;i<5;i++)drawer(0,.22+i*.205,.39,.73,.187);
      for(const x of [-.30,.30])for(const z of [-.27,.27])wheel(x,z,.04,.04);
    },
    'rolling-cart'(){
      for(const x of [-.30,.30])for(const z of [-.20,.20]){wheel(x,z,.05);rod([x,.12,z],[x,1.13,z],.018,C.sage);}
      for(const y of [.25,.67,1.09]){
        box(.76,.035,.55,C.sage,0,y,0,.015);
        for(const z of [-.26,.26])box(.74,.12,.025,C.sage,0,y+.055,z,.01);
        for(const x of [-.365,.365])box(.025,.12,.52,C.sage,x,y+.055,0,.01);
      }
      curve([[-.3,1.1,-.20],[-.3,1.23,-.20],[.3,1.23,-.20],[.3,1.1,-.20]],.019,C.sage);
    },
    'glass-cabinet'(){
      legs(1.38,.42,.26,C.oak,.035);
      box(1.7,1.2,.045,C.birch,0,.86,-.3);
      for(const x of [-.82,.82])box(.06,1.2,.65,C.oak,x,.86,0);
      for(const y of [.28,.80,1.43])box(1.7,.06,.65,C.oak,0,y,0);
      const glass=mat('#cbd5c4',{transparent:true,opacity:.22,depthWrite:false,roughness:.22});
      for(const x of [-.405,.405]){
        box(.75,1.05,.016,glass,x,.86,.33,.003).castShadow=false;
        for(const dx of [-.38,.38])box(.037,1.10,.035,C.oak,x+dx,.86,.35);
        for(const y of [.31,1.41])box(.80,.035,.035,C.oak,x,y,.35);
        sphere(.025,.025,.023,C.dark,x+(x<0?.27:-.27),.9,.39);
      }
      for(let i=0;i<4;i++)book(-.62+i*.13,.83,.04,.1,.40-i*.025,[C.clay,C.linen,C.sage,C.birch][i]);
      bin(.39,.31,0,.53,.42,.34);
    },
    'ladder-shelf'(){
      for(const x of [-.54,.54]){
        rod([x,.02,-.30],[x,2.28,-.30],.033,C.oak);
        rod([x,.02,.36],[x,2.28,-.13],.033,C.oak);
      }
      for(let i=0;i<4;i++){
        const y=.28+i*.6,d=.75-i*.13,z=-.30+d/2;
        box(1.17,.055,d,C.birch,0,y-.027,z,.01);
        box(1.17,.11,.025,C.oak,0,y+.025,-.31);
      }
    },
    'magazine-rack'(){
      for(const x of [-.35,.35]){
        rod([x,.03,-.24],[x,.71,.22],.028,C.oak);
        rod([x,.03,.24],[x,.71,-.22],.028,C.oak);
        sphere(.035,.035,.035,C.edge,x,.37,0);
      }
      for(const z of [-.22,.22])rod([-.4,.70,z],[.4,.70,z],.024,C.oak);
      const fabric=new THREE.Shape();fabric.moveTo(-.22,.66);fabric.quadraticCurveTo(0,.18,.22,.66);fabric.lineTo(.22,.70);fabric.quadraticCurveTo(0,.25,-.22,.70);
      const sling=mesh(new THREE.ExtrudeGeometry(fabric,{depth:.67,bevelEnabled:false,curveSegments:16}),C.linen);sling.rotation.y=-Math.PI/2;sling.position.x=.335;
      for(let i=0;i<3;i++){const b=box(.52,.31,.035,[C.sage,C.clay,C.paper][i],0,.52,-.07+i*.065,.004);b.rotation.x=-.14+i*.12;}
    },
    'task-lamp'(){
      cyl(.21,.23,.038,C.dark,0,.02,0);
      const a=[0,.055,0],b=[-.13,.43,0],c=[.21,.76,0];
      rod(a,b,.020,C.metal);rod([.055,.055,0],[-.075,.43,0],.012,C.metal);
      rod(b,c,.020,C.metal);rod([-.075,.43,0],[.25,.72,0],.012,C.metal);
      for(const [x,y,z] of [b,c])sphere(.037,.037,.037,C.dark,x,y,z);
      const shade=new THREE.Group();shade.position.set(.26,.76,0);shade.rotation.z=.5;p.add(shade);
      cyl(.075,.18,.20,C.dark,0,0,0,shade);
      cyl(.168,.168,.012,mat(C.paper,{emissive:'#ffe3a4',emissiveIntensity:.16}),0,-.102,0,shade);
      curve([[0,.04,-.02],[-.05,.02,-.20],[.10,.014,-.22]],.008,C.dark);
    },
    'paper-floor-lamp'(){
      cyl(.27,.29,.05,C.oak,0,.025,0);cyl(.025,.03,1.49,C.oak,0,.78,0);
      const points=[[.05,1.24],[.30,1.34],[.40,1.56],[.42,1.73],[.36,1.95],[.18,2.11],[.06,2.15]].map(v=>new THREE.Vector2(...v));
      mesh(new THREE.LatheGeometry(points,40),mat(C.paper,{emissive:'#f2cf92',emissiveIntensity:.12,side:THREE.DoubleSide}));
      for(let i=0;i<13;i++){
        const y=1.31+i*.061,r=.415*Math.sqrt(Math.max(0,1-((y-1.72)/.46)**2));
        const line=ring(r,.005,'#d1c4a6',0,y,0);line.rotation.x=Math.PI/2;
      }
      curve([[.03,.035,0],[.15,.018,.15],[.36,.018,.17]],.007,C.edge);
    },
    'wall-shelf'(){
      for(const x of [-.68,.68]){
        box(.035,.94,.04,C.metal,x,.47,-.12);
        for(const y of [.05,.87]){rod([x,y,-.12],[x,y,.24],.014,C.metal);rod([x,y-.15,-.12],[x,y,.20],.012,C.metal);}
      }
      for(const y of [.08,.90])box(1.66,.05,.40,C.birch,0,y-.025,.055,.012);
    },
    pegboard(){
      box(1.36,1.12,.045,C.birch,0,.56,0,.025);
      for(let row=0;row<7;row++)for(let col=0;col<10;col++){
        const hole=cyl(.013,.013,.004,C.edge,-.57+col*.126,.12+row*.145,.024);hole.rotation.x=Math.PI/2;hole.castShadow=false;
      }
      for(const x of [-.42,-.16,.12])curve([[x,.80,.04],[x,.80,.13],[x,.74,.17],[x,.71,.12]],.01,C.dark);
      box(.49,.035,.25,C.cream,.25,.28,.13);
      for(const x of [-.32,-.02]){
        box(.22,.22,.17,C.cream,x,.32,.12,.015);
        for(let i=0;i<3;i++){const pen=cyl(.009,.009,.25,[C.clay,C.dark,C.oak][i],x-.06+i*.045,.52,.12);pen.rotation.z=(i-1)*.1;}
      }
      box(.27,.29,.012,C.paper,.37,.67,.032,.002);
      box(.09,.035,.012,C.sage,.37,.81,.042,.003);
    },
    'wall-clock'(){
      const rim=cyl(.36,.36,.08,C.oak,0,.36,0);rim.rotation.x=Math.PI/2;
      const face=cyl(.318,.318,.012,C.paper,0,.36,.046);face.rotation.x=Math.PI/2;
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6,tick=box(.012,i%3===0?.055:.030,.006,C.ink,Math.sin(a)*.27,.36+Math.cos(a)*.27,.056,.002);tick.rotation.z=-a;
      }
      const minute=box(.014,.25,.008,C.ink,.059,.462,.063,.003);minute.rotation.z=-Math.PI/6;
      const hour=box(.019,.16,.008,C.ink,-.061,.412,.065,.003);hour.rotation.z=.85;
      sphere(.023,.023,.01,C.clay,0,.36,.075);
    },
    'woven-basket'(){
      box(.61,.035,.46,C.birch,0,.02,0,.02);
      for(let j=0;j<11;j++){
        const y=.05+j*.037;
        for(const z of [-.23,.23])box(.64,.024,.021,j%2?C.oak:C.birch,0,y,z,.006);
        for(const x of [-.31,.31])box(.021,.024,.47,j%2?C.birch:C.oak,x,y,0,.006);
      }
      for(let i=0;i<12;i++)for(const z of [-.24,.24])box(.012,.44,.01,C.birch,-.29+i*.052,.24,z,.004);
      for(let i=0;i<8;i++)for(const x of [-.32,.32])box(.012,.44,.012,C.birch,x,.24,-.21+i*.06,.004);
      for(const x of [-.32,.32])curve([[x,.43,-.1],[x,.58,-.08],[x,.58,.08],[x,.43,.1]],.019,C.oak);
    },
    'desk-organizer'(){
      box(.69,.025,.45,C.birch,0,.013,0);
      for(const x of [-.32,-.12,.08])box(.018,.48,.42,C.birch,x,.25,0,.005);
      box(.41,.48,.018,C.birch,-.12,.25,-.21,.005);
      for(let i=0;i<2;i++)box(.13,.35,.31,[C.paper,C.sage][i],-.22+i*.20,.20,.01,.004);
      for(const y of [.04,.18,.32])box(.23,.019,.42,C.birch,.21,y,0,.004);
      box(.018,.34,.42,C.birch,.33,.18,0,.004);
      for(let i=0;i<3;i++)box(.18,.006,.29,C.paper,.21,.20+i*.009,.02,.001);
    },
    'plant-stand'(){
      for(const x of [-.23,.23])for(const z of [-.23,.23])rod([x,.01,z],[x,.67,z],.026,C.oak);
      rod([-.26,.38,0],[.26,.38,0],.023,C.oak);rod([0,.38,-.26],[0,.38,.26],.023,C.oak);
      cyl(.27,.21,.40,C.cream,0,.61,0);cyl(.25,.25,.01,'#695c45',0,.816,0);
      for(let i=0;i<7;i++){
        const a=i*2.4,h=1.17+(i%3)*.18,x=Math.sin(a)*.24,z=Math.cos(a)*.24;
        curve([[0,.80,0],[x*.45,1.03,z*.45],[x,h,z]],.009,C.dark);
        leaf(x,h,z,a,.18);leaf(x*.65,h-.18,z*.65,a+1,.15);
      }
    }
  };
  builders[id]();return p;
}

export function disposeFurniture(group){
  const geos=new Set(),mats=new Set();group.traverse(node=>{if(node.geometry)geos.add(node.geometry);if(node.material)(Array.isArray(node.material)?node.material:[node.material]).forEach(m=>mats.add(m));});
  geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());
}
