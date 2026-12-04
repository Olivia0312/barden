import * as THREE from 'three';
import {createCatBrain} from './room-cat-model.js';

// A small articulated mesh: real depth, contact shadows and no billboard sprites.
export function createRoomCat(scene,{initial,editing=false,random}={}){
  const brain=createCatBrain({initial,random}),root=new THREE.Group();root.name='barden-cat';root.userData.roomCat=true;scene.add(root);
  const resources=new Set(),own=r=>(resources.add(r),r),palette=new Map();
  const material=color=>{if(!palette.has(color))palette.set(color,own(new THREE.MeshStandardMaterial({color,roughness:.94})));return palette.get(color);};
  const fur='#ce9864',cream='#f5e5c8',stripe='#ad754c',pink='#c99286',ink='#3e4435';
  const sphere=own(new THREE.SphereGeometry(1,16,12));
  function ball(parent,color,scale,position){const m=new THREE.Mesh(sphere,material(color));m.scale.fromArray(scale);m.position.fromArray(position);m.castShadow=m.receiveShadow=true;parent.add(m);return m;}
  function curve(parent,points,radius,color){const g=own(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),Math.max(8,points.length*3),radius,5,false));const m=new THREE.Mesh(g,material(color));parent.add(m);return m;}
  const torso=new THREE.Group();root.add(torso);
  ball(torso,fur,[.19,.20,.31],[0,0,0]);
  ball(torso,cream,[.15,.15,.17],[0,-.055,.17]);
  for(const z of [-.17,-.035]){
    const r=Math.sqrt(1-(z/.31)**2);
    curve(torso,Array.from({length:7},(_,i)=>{const a=-1.15+i*2.3/6;return [.193*r*Math.sin(a),.203*r*Math.cos(a),z];}),.014,stripe);
  }
  const head=new THREE.Group();root.add(head);
  ball(head,fur,[.22,.20,.19],[0,0,0]);
  ball(head,cream,[.095,.068,.06],[-.059,-.055,.15]);ball(head,cream,[.095,.068,.06],[.059,-.055,.15]);
  ball(head,pink,[.026,.018,.017],[0,-.022,.207]);
  curve(head,[[0,-.038,.205],[0,-.061,.208],[-.022,-.075,.199]],.0045,ink);
  curve(head,[[0,-.061,.208],[.022,-.075,.199]],.0045,ink);
  for(const x of [-.043,0,.043]){const mark=ball(head,stripe,[.014,.047,.009],[x,.116,.152]);mark.rotation.z=x*3;}
  const earGeometry=own(new THREE.BufferGeometry());
  earGeometry.setAttribute('position',new THREE.Float32BufferAttribute([-.08,0,.055,.08,0,.055,0,.18,0,-.08,0,-.035,.08,0,-.035,0,.15,-.035],3));
  earGeometry.setIndex([0,1,2,4,3,5,0,2,5,0,5,3,1,4,5,1,5,2,0,3,4,0,4,1]);earGeometry.computeVertexNormals();
  const innerEar=own(new THREE.BufferGeometry());innerEar.setAttribute('position',new THREE.Float32BufferAttribute([-.045,.028,.049,.045,.028,.049,0,.13,.017],3));innerEar.computeVertexNormals();
  const ears=[];
  for(const side of [-1,1]){
    const ear=new THREE.Group();ear.position.set(side*.138,.117,0);ear.rotation.z=-side*.18;head.add(ear);ears.push(ear);
    const outer=new THREE.Mesh(earGeometry,material(fur));outer.castShadow=true;ear.add(outer);ear.add(new THREE.Mesh(innerEar,material(pink)));
  }
  const openEyes=new THREE.Group(),closedEyes=new THREE.Group();head.add(openEyes,closedEyes);
  for(const side of [-1,1]){
    ball(openEyes,ink,[.020,.029,.012],[side*.087,.014,.174]);ball(openEyes,cream,[.006,.007,.004],[side*.087-.005,.023,.185]);
    curve(closedEyes,[[side*.087-.028,.004,.177],[side*.087,-.006,.183],[side*.087+.028,.004,.177]],.008,ink);
    for(const [y,d] of [[-.05,.03],[-.08,-.015]])curve(head,[[side*.10,y,.185],[side*.20,y+d,.16],[side*.27,y+d,.12]],.0035,cream);
  }
  const legs=[];
  for(const x of [-.13,.13])for(const z of [-.205,.205]){
    const leg=new THREE.Group();leg.userData.base={x,z};root.add(leg);legs.push(leg);
    ball(leg,fur,[.052,.11,.057],[0,-.09,0]);ball(leg,cream,[.064,.043,.082],[0,-.197,.018]);
  }
  const points=Array.from({length:10},(_,i)=>new THREE.Vector3(0,.34+i*.04,-.28-i*.02)),tailCurve=new THREE.CatmullRomCurve3(points);
  const rings=28,sides=8,tailGeometry=own(new THREE.TubeGeometry(tailCurve,rings,.035,sides,false));
  const colors=[];for(let i=0;i<=rings;i++){const s=i/rings,c=new THREE.Color(s>.8?cream:s>.34&&s<.44||s>.59&&s<.69?stripe:fur);for(let j=0;j<=sides;j++)colors.push(c.r,c.g,c.b);}
  tailGeometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const tail=new THREE.Mesh(tailGeometry,own(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.94})));tail.castShadow=tail.receiveShadow=true;root.add(tail);
  const tailTip=ball(root,cream,[.027,.027,.027],[0,.6,-.45]);
  const tangent=new THREE.Vector3(),previousTangent=new THREE.Vector3(),normal=new THREE.Vector3(),binormal=new THREE.Vector3(),center=new THREE.Vector3(),axis=new THREE.Vector3();
  let lastTime=null,paused=true,poseSleep=1,gait=0,disposed=false;
  function pose(dt,enabled){
    const state=brain.state;root.visible=state.visible;if(!state.visible)return;
    poseSleep=enabled?state.sleep:1;
    const sleep=poseSleep,t=state.phase,moving=enabled&&['walking','running'].includes(state.mode),run=state.mode==='running',speed=moving?(run?10:5):0;
    gait+=dt*speed;
    root.position.set(state.x,state.y,state.z);root.rotation.y=state.heading;
    const bounce=moving?Math.abs(Math.sin(gait*2))*(run?.035:.012):0,breath=enabled?Math.sin(t*2.2)*.006:0;
    torso.position.set(0,.30-.10*sleep+bounce+breath,0);torso.scale.set(1+.07*sleep,1-.12*sleep,1-.08*sleep);
    torso.rotation.z=moving?Math.sin(gait)*.025:0;
    head.position.set(.09*sleep,.50-.25*sleep+bounce,.28-.015*sleep);head.rotation.set(-.04-.12*sleep,-.45*sleep+(enabled&&!moving&&sleep<.1?Math.sin(t*.65)*.10:0),-.27*sleep);
    ears.forEach((ear,i)=>ear.rotation.z=(i?-.18:.18)+(enabled?Math.pow(Math.max(0,Math.sin(t*.9+i*2)),24)*.10:0));
    const closed=sleep>.55||enabled&&Math.sin(t*.72)>.996;closedEyes.visible=closed;openEyes.visible=!closed;
    legs.forEach(leg=>{
      const {x,z}=leg.userData.base,phase=gait+(x*z>0?0:Math.PI),swing=moving?Math.sin(phase)*(run?.65:.42):0;
      leg.position.set(x*(1-.2*sleep),.25-.13*sleep+bounce+Math.max(0,Math.sin(phase))*(moving?.018:0),z*(1-.18*sleep));
      leg.scale.y=1-.64*sleep;leg.rotation.x=swing*(1-sleep)-.65*sleep;
    });
    for(let i=0;i<points.length;i++){
      const s=i/(points.length-1),a=Math.PI*(1-s),wag=enabled?Math.sin(t*1.9+s*1.6)*.045*s:0;
      const awake=[wag,.34+s*.37,-.28-Math.sin(s*Math.PI/2)*.21];
      const curled=[Math.sin(a)*.30,.16+Math.sin(s*Math.PI)*.02,Math.cos(a)*.29];
      points[i].set(awake[0]*(1-sleep)+curled[0]*sleep,awake[1]*(1-sleep)+curled[1]*sleep,awake[2]*(1-sleep)+curled[2]*sleep);
    }
    // Deform one continuous tube instead of adding geometries or visible joints.
    const positions=tailGeometry.attributes.position,normals=tailGeometry.attributes.normal;
    for(let i=0;i<=rings;i++){
      const s=i/rings,r=.038-.011*s;tailCurve.getPoint(s,center);tailCurve.getTangent(s,tangent).normalize();
      // Parallel transport keeps adjacent rings aligned through every tail bend.
      if(i===0)normal.crossVectors(tangent,axis.set(0,0,1)).normalize();
      else{
        axis.crossVectors(previousTangent,tangent);const turn=axis.length();
        if(turn>1e-7)normal.applyAxisAngle(axis.multiplyScalar(1/turn),Math.atan2(turn,previousTangent.dot(tangent)));
      }
      binormal.crossVectors(tangent,normal).normalize();previousTangent.copy(tangent);
      for(let j=0;j<=sides;j++){
        const a=j/sides*Math.PI*2,c=-Math.cos(a),sin=Math.sin(a),x=normal.x*c+binormal.x*sin,y=normal.y*c+binormal.y*sin,z=normal.z*c+binormal.z*sin,index=i*(sides+1)+j;
        positions.setXYZ(index,center.x+x*r,center.y+y*r,center.z+z*r);normals.setXYZ(index,x,y,z);
      }
    }
    positions.needsUpdate=normals.needsUpdate=true;tailGeometry.computeBoundingSphere();tailGeometry.computeBoundingBox();
    tailTip.position.copy(points.at(-1));
  }
  return {
    root,
    sync(model){brain.sync(model);pose(0,!paused);},
    animate(time,enabled){
      if(disposed)return false;
      const dt=lastTime===null?0:Math.max(0,Math.min(.1,(time-lastTime)/1000));lastTime=time;
      const wasPaused=paused;paused=!enabled||editing;brain.advance(dt,!paused);if(!paused||!wasPaused)pose(dt,!paused);return !paused&&brain.state.visible;
    },
    snapshot(){const s=brain.snapshot();return {...s,paused,poseSleep};},
    save:()=>brain.snapshot(),
    dispose(){disposed=true;root.removeFromParent();resources.forEach(resource=>resource.dispose());resources.clear();}
  };
}
