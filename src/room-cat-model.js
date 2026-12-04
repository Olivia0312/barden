import {ROOM_3D,roomFurniture3D,accessoryBounds3D} from './room-3d-model.js';

// A conservative floor footprint covers the head, paws and curled tail.
export const CAT_RADIUS=.54;
const STEP=.2,dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function createCatNavigation(model){
  const edgeX=ROOM_3D.width/2-CAT_RADIUS-.12,edgeZ=ROOM_3D.depth/2-CAT_RADIUS-.12;
  const obstacles=roomFurniture3D(model).flatMap(def=>{
    const item=model.items[def.id];if(!item?.visible||def.wall||def.id==='rug')return [];
    const b=accessoryBounds3D(def.id,item);return b.minY<.82&&b.maxY>.08?[b]:[];
  });
  function clear(x,z){
    if(Math.abs(x)>edgeX||Math.abs(z)>edgeZ)return false;
    return obstacles.every(b=>Math.hypot(Math.max(b.minX-x,0,x-b.maxX),Math.max(b.minZ-z,0,z-b.maxZ))>CAT_RADIUS);
  }
  function segment(a,b){const n=Math.max(1,Math.ceil(dist(a,b)/.065));for(let i=0;i<=n;i++)if(!clear(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n))return false;return true;}
  const nodes=[],cells=new Map(),nx=Math.floor(edgeX*2/STEP),nz=Math.floor(edgeZ*2/STEP);
  for(let ix=0;ix<=nx;ix++)for(let iz=0;iz<=nz;iz++){
    const x=-edgeX+ix*STEP,z=-edgeZ+iz*STEP;if(!clear(x,z))continue;
    const node={x,z,ix,iz,index:nodes.length};cells.set(ix+','+iz,node);nodes.push(node);
  }
  const nearest=(p,connected=false)=>nodes.reduce((best,n)=>(!best||dist(p,n)<dist(p,best))&&(!connected||segment(p,n))?n:best,null);
  function pathFrom(p,random){
    const start=nearest(p,true);if(!start)return [];
    const queue=[start],previous=new Map([[start.index,null]]);
    for(let q=0;q<queue.length;q++){
      const node=queue[q];
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
        const next=cells.get((node.ix+dx)+','+(node.iz+dz));
        if(!next||previous.has(next.index)||!segment(node,next))continue;
        previous.set(next.index,node.index);queue.push(next);
      }
    }
    let choices=queue.filter(n=>dist(n,p)>.9);
    if(random()<.65){const front=choices.filter(n=>n.z>-.7);if(front.length)choices=front;}
    if(!choices.length)return [];
    let node=choices[Math.min(choices.length-1,Math.floor(random()*choices.length))],path=[];
    while(node){path.push({x:node.x,z:node.z});node=nodes[previous.get(node.index)];}path.reverse();
    // Keep necessary corners, but avoid a mechanical stair-step walk.
    const smooth=[];let from=p,i=0;
    while(i<path.length){let end=i;while(end+1<path.length&&segment(from,path[end+1]))end++;smooth.push(path[end]);from=path[end];i=end+1;}
    return smooth;
  }
  function floor(x,z){
    const rug=model.items.rug;if(!rug?.visible)return .045;
    const c=Math.cos(rug.rotation),s=Math.sin(rug.rotation),dx=x-rug.x,dz=z-rug.z;
    return Math.abs(dx*c-dz*s)<2.45&&Math.abs(dx*s+dz*c)<1.55?.09:.045;
  }
  return {clear,segment,nearest,pathFrom,floor,obstacles,nodes};
}

export function createCatBrain({random=Math.random,initial}={}){
  const range=(min,max)=>min+random()*(max-min);
  const modes=['idle','walking','running','settling','sleeping','waking'];
  const state={x:.7,z:2,y:.09,heading:Math.PI*.65,mode:'idle',remaining:.8,trips:0,phase:0,sleep:0,visible:false,path:[]};
  if(initial){for(const key of ['x','z','y','heading','remaining','trips','phase','sleep'])if(Number.isFinite(initial[key]))state[key]=initial[key];if(modes.includes(initial.mode))state.mode=initial.mode;}
  if(['running','walking'].includes(state.mode)){state.mode='idle';state.remaining=.5;}
  let navigation=null,signature='';
  function enter(mode,duration){state.mode=mode;state.remaining=duration;state.path=[];}
  function sync(model){
    const next=JSON.stringify(model.items);if(next===signature)return;signature=next;
    navigation=createCatNavigation(model);
    if(!navigation.clear(state.x,state.z)){
      const safe=navigation.nearest(state);state.visible=!!safe;if(!safe)return;
      state.x=safe.x;state.z=safe.z;enter('idle',range(.5,1.5));
    }else state.visible=true;
    if(state.path.length){let previous=state;for(const p of state.path){if(!navigation.segment(previous,p)){enter('idle',.5);break;}previous=p;}}
    state.y=navigation.floor(state.x,state.z);
  }
  function depart(){
    const path=navigation.pathFrom(state,random);
    if(!path.length){enter('settling',1.6);return;}
    const running=state.trips===0||random()<.35;enter(running?'running':'walking',0);state.path=path;
  }
  function advance(seconds,enabled=true){
    if(!navigation||!state.visible||!enabled)return state;
    // Resume from the current pose, never jump through a long background interval.
    const dt=Math.max(0,Math.min(.1,seconds));state.phase+=dt;
    const moving=state.mode==='walking'||state.mode==='running';
    if(moving){
      const target=state.path[0];if(!target){state.trips++;enter('idle',range(1,2.5));}
      else{
        const dx=target.x-state.x,dz=target.z-state.z,distance=Math.hypot(dx,dz),heading=Math.atan2(dx,dz),turn=angle(heading-state.heading);
        state.heading+=Math.max(-dt*4.5,Math.min(dt*4.5,turn));
        const step=Math.min(distance,(state.mode==='running'?1.15:.42)*dt*(Math.abs(turn)>1.0?.15:1));
        const next={x:state.x+dx/Math.max(distance,1e-9)*step,z:state.z+dz/Math.max(distance,1e-9)*step};
        if(!navigation.segment(state,next))enter('idle',.8);
        else{state.x=next.x;state.z=next.z;if(distance<=step+.001)state.path.shift();}
      }
    }else{
      state.remaining-=dt;
      if(state.remaining<=0){
        if(state.mode==='idle'){if(state.trips>=3||state.trips>=2&&random()<.65)enter('settling',1.6);else depart();}
        else if(state.mode==='settling')enter('sleeping',range(18,34));
        else if(state.mode==='sleeping')enter('waking',1.7);
        else{state.trips=0;enter('idle',range(1,2));}
      }
    }
    const sleep=state.mode==='settling'||state.mode==='sleeping'?1:0;
    state.sleep+=(sleep-state.sleep)*(1-Math.exp(-dt*3));
    state.y+=(navigation.floor(state.x,state.z)-state.y)*(1-Math.exp(-dt*9));
    return state;
  }
  return {sync,advance,state,snapshot:()=>({...state,path:state.path.map(p=>({...p}))}),navigation:()=>navigation};
}
