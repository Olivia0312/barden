// Metres in a right-handed room: Y is up, the open front faces +Z.
// Saved placements remain compatible as the furniture collection grows.
const ORIGINAL_DETAILS={
  rug:['波浪地毯','织物'],window:['窗与窗帘','墙面'],bookcase:['绿漆书柜','收纳'],
  pinboard:['纸片笔记板','墙面'],'wall-art':['绿漆墙上相框','墙面'],
  'trailing-plant':['垂吊绿萝','植物'],'shelf-plant-top':['书柜上层盆栽','植物'],'shelf-plant-bottom':['书柜下层盆栽','植物'],
  'floor-lamp':['落地灯','灯具'],armchair:['红色扶手椅','桌椅'],cushion:['条纹靠垫','织物'],
  'hibiscus-plant':['扶桑花盆栽','植物'],desk:['粉色书桌','桌椅'],'floor-plant':['落地绿植','植物'],
  'desk-chair':['绿色书椅','桌椅'],'side-table':['圆边小桌','桌椅'],teacup:['咖啡杯与碟','摆件'],
  'desk-lamp':['桌上台灯','灯具'],'closed-book':['桌上的书','摆件'],vase:['一枝小花','植物'],
  'record-player':['黑胶唱片机','音乐']
};
import {NORDIC_CATALOG} from './nordic-catalog.js';
import {PERSONAL_FURNITURE} from './personal-room.js';
export const ROOM_3D = {width:8.4,depth:6,height:3.65};
export const FURNITURE_3D = [
  {id:'record-player',x:-3.15,y:0,z:2.1,w:1.3,d:.67,h:1.12,action:'music'},
  {id:'rug',x:0,y:.025,z:.6,w:4.9,d:3.1,h:.035},
  {id:'window',x:-.65,y:1.32,z:-2.86,w:2.15,d:.22,h:1.96,wall:true},
  {id:'bookcase',action:'shelf',x:-2.8,y:0,z:-2.15,w:1.85,d:.65,h:2.95,surfaces:[.17,.85,1.53,2.21,2.95]},
  {id:'pinboard',action:'board',x:1.35,y:1.85,z:-2.86,w:1.28,d:.12,h:.9,wall:true},
  {id:'wall-art',x:2.85,y:2.08,z:-2.86,w:.82,d:.14,h:1.1,wall:true},
  {id:'trailing-plant',x:-3.37,y:2.95,z:-2.03,w:.6,d:.5,h:.34,parent:'bookcase',accessory:true},
  {id:'shelf-plant-top',x:-2.23,y:2.21,z:-2.08,w:.4,d:.38,h:.56,parent:'bookcase',accessory:true},
  {id:'shelf-plant-bottom',x:-3.34,y:.85,z:-2.08,w:.4,d:.38,h:.5,parent:'bookcase',accessory:true},
  {id:'floor-lamp',x:.55,y:0,z:-1.2,w:.85,d:.85,h:2.55},
  {id:'armchair',x:-.65,y:0,z:.3,w:1.65,d:1.55,h:1.72,rotation:-.12,surfaces:[.7]},
  {id:'cushion',x:-.63,y:.75,z:.02,w:.64,d:.3,h:.65,rotation:-.12,parent:'armchair',accessory:true},
  {id:'hibiscus-plant',x:-3.2,y:0,z:.35,w:.85,d:.85,h:1.55},
  {id:'desk',x:2.05,y:0,z:-1.65,w:2.5,d:1.12,h:1.33,surfaces:[1.33]},
  {id:'floor-plant',x:3.3,y:0,z:1.18,w:1.05,d:1.05,h:2.1},
  {id:'desk-chair',x:2,y:0,z:-.1,w:.78,d:.8,h:1.5,rotation:Math.PI},
  {id:'side-table',x:-2.1,y:0,z:1.2,w:.82,d:.82,h:.82,surfaces:[.82]},
  {id:'teacup',x:-2.1,y:.82,z:1.2,w:.3,d:.3,h:.23,parent:'side-table',accessory:true},
  {id:'desk-lamp',x:1.2,y:1.33,z:-1.72,w:.48,d:.48,h:.72,parent:'desk',accessory:true},
  {id:'closed-book',action:'resume',x:2.02,y:1.33,z:-1.5,w:.55,d:.4,h:.09,rotation:.14,parent:'desk',accessory:true},
  {id:'vase',x:2.82,y:1.33,z:-1.76,w:.28,d:.28,h:.72,parent:'desk',accessory:true}
].map(def=>({...def,name:ORIGINAL_DETAILS[def.id][0],category:ORIGINAL_DETAILS[def.id][1],caption:'书房原有家具',thumbnail:`assets/room-furniture/${def.id}.png`})).concat(NORDIC_CATALOG.map(def=>({...def,...(['cube-shelf','ladder-shelf','wall-shelf','magazine-rack'].includes(def.id)?{action:'shelf'}:{})})));
FURNITURE_3D.push(...PERSONAL_FURNITURE);
export const FURNITURE_CATEGORIES=['全部','已收纳','桌椅','收纳','灯具','墙面','植物','织物','摆件','音乐','影音'];
export const FURNITURE_BY_ID=Object.fromEntries(FURNITURE_3D.map(item=>[item.id,item]));
export const ROOM_BOOK_PREFIX='room-book:';
export function furniture3D(id){
  if(Object.hasOwn(FURNITURE_BY_ID,id))return FURNITURE_BY_ID[id];
  if(typeof id==='string'&&id.startsWith(ROOM_BOOK_PREFIX)&&id.length>ROOM_BOOK_PREFIX.length)return {...FURNITURE_BY_ID['closed-book'],id,bookId:id.slice(ROOM_BOOK_PREFIX.length),name:'书房里的书',category:'图书',action:'book',parent:null,x:0,y:0,z:1.8,defaultVisible:false};
}
export function roomFurniture3D(model){return [...FURNITURE_3D,...Object.keys(model?.items||{}).filter(id=>id.startsWith(ROOM_BOOK_PREFIX)).map(furniture3D).filter(Boolean)];}
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const number=(v,fallback)=>Number.isFinite(v)?v:fallback;
const GAP=.015,EPS=1e-6;
// Conservative solid volumes. Thin rugs and soft trailing leaves do not block
// furniture. Compound lamp volumes keep the elevated shade clear of a desk.
const SHAPES={
  rug:[],bookcase:[{w:1.98,d:.74,h:3.02}],armchair:[{w:1.72,d:1.59,h:1.72}],
  'floor-lamp':[{w:.7,d:.7,h:.08},{w:.1,d:.1,h:1.9,y:.06},{w:.86,d:.86,h:.52,x:.4,y:1.93}],
  'desk-lamp':[{w:.64,d:.42,h:.72,x:.11}],teacup:[{w:.4,d:.34,h:.24,x:.03}],
  'trailing-plant':[{w:.32,d:.32,h:.34}],
  window:[{w:2.28,d:.39,h:2.04,z:.08}]
};
function shapes(id){const d=furniture3D(id);return SHAPES[id]||[{w:d.w,d:d.d,h:d.h}];}
function boxes(id,item){
  const c=Math.cos(item.rotation),s=Math.sin(item.rotation);
  return shapes(id).map(b=>({x:item.x+(b.x||0)*c+(b.z||0)*s,z:item.z-(b.x||0)*s+(b.z||0)*c,y:item.y+(b.y||0),w:b.w,d:b.d,h:b.h,u:[c,-s],v:[s,c]}));
}
export function footprint(id,rotation=0){
  const d=furniture3D(id),c=Math.abs(Math.cos(rotation)),s=Math.abs(Math.sin(rotation));
  return {x:(d.w*c+d.d*s)/2,z:(d.w*s+d.d*c)/2};
}
function bounds(id,item,includeVisual=false){
  const parts=boxes(id,item);
  if(includeVisual){const d=furniture3D(id),c=Math.cos(item.rotation),s=Math.sin(item.rotation);parts.push({x:item.x,z:item.z,w:d.w,d:d.d,u:[c,-s],v:[s,c]});}
  if(!parts.length){const f=footprint(id,item.rotation);return {minX:item.x-f.x,maxX:item.x+f.x,minZ:item.z-f.z,maxZ:item.z+f.z};}
  return {minX:Math.min(...parts.map(b=>b.x-(Math.abs(b.u[0])*b.w+Math.abs(b.v[0])*b.d)/2)),
    maxX:Math.max(...parts.map(b=>b.x+(Math.abs(b.u[0])*b.w+Math.abs(b.v[0])*b.d)/2)),
    minZ:Math.min(...parts.map(b=>b.z-(Math.abs(b.u[1])*b.w+Math.abs(b.v[1])*b.d)/2)),
    maxZ:Math.max(...parts.map(b=>b.z+(Math.abs(b.u[1])*b.w+Math.abs(b.v[1])*b.d)/2))};
}
export function constrain3D(id,item){
  const def=furniture3D(id);if(def.wall)item.rotation=0;
  const b=bounds(id,item,true);
  item.x+=Math.max(0,-4.15-b.minX)-Math.max(0,b.maxX-4.15);
  if(def.wall){item.z=-2.86;item.y=clamp(item.y,.3,ROOM_3D.height-def.h-.15);}
  else{item.z+=Math.max(0,-2.95-b.minZ)-Math.max(0,b.maxZ-2.95);item.y=def.accessory?clamp(item.y,0,ROOM_3D.height-def.h):def.y;}
  return item;
}
export function normalizeRoom3D(value){
  const items={};
  for(const def of roomFurniture3D(value)){
    const old=value?.items?.[def.id]||{};
    items[def.id]=constrain3D(def.id,{
      x:number(old.x,def.x),y:number(old.y,def.y),z:number(old.z,def.z),
      rotation:number(old.rotation,def.rotation||0)%(Math.PI*2),visible:typeof old.visible==='boolean'?old.visible:def.defaultVisible!==false,
      parent:def.accessory?(old.parent===null?null:(furniture3D(old.parent)?.surfaces?old.parent:def.parent||null)):null,
      hiddenBy:furniture3D(old.hiddenBy)?old.hiddenBy:null,
      ...((def.bookId||def.id==='closed-book'&&typeof old.bookId==='string')?{bookId:def.bookId||old.bookId}:{})
    });
  }
  const order=[...new Set((Array.isArray(value?.order)?value.order:[]).filter(id=>Object.hasOwn(items,id)))];
  for(const id of Object.keys(items))if(!order.includes(id))order.push(id);
  // Retain inventory order for old saves; it never controls the depth buffer.
  const model={version:5,items,order,occlusion:'depth'};
  repairLayout3D(model);return model;
}
export function groupIds3D(model,id){
  const ids=new Set([id]);let changed=true;
  while(changed){changed=false;for(const [key,item] of Object.entries(model.items))if(!ids.has(key)&&ids.has(item.parent)){ids.add(key);changed=true;}}
  return [...ids];
}
export function snapshot3D(model,id){return Object.fromEntries(groupIds3D(model,id).map(key=>[key,{...model.items[key]}]));}
export function restore3D(model,snapshot){for(const [id,item] of Object.entries(snapshot))Object.assign(model.items[id],item);}
function related(items,a,b){
  for(const [child,parent] of [[a,b],[b,a]]){let key=items[child]?.parent;const visited=new Set();while(key&&!visited.has(key)){if(key===parent)return true;visited.add(key);key=items[key]?.parent;}}
  return false;
}
function intersects(a,b){
  if(a.y+a.h<=b.y+EPS||b.y+b.h<=a.y+EPS)return false;
  const dx=b.x-a.x,dz=b.z-a.z;
  for(const axis of [a.u,a.v,b.u,b.v]){
    const radius=box=>(Math.abs(axis[0]*box.u[0]+axis[1]*box.u[1])*box.w+Math.abs(axis[0]*box.v[0]+axis[1]*box.v[1])*box.d)/2;
    if(Math.abs(dx*axis[0]+dz*axis[1])>=radius(a)+radius(b)+GAP-EPS)return false;
  }
  return true;
}
export function collisionPairs3D(model){
  const ids=Object.keys(model.items).filter(id=>model.items[id].visible),result=[];
  const volumes=Object.fromEntries(ids.map(id=>[id,boxes(id,model.items[id])]));
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
    const a=ids[i],b=ids[j];if(related(model.items,a,b))continue;
    if(volumes[a].some(x=>volumes[b].some(y=>intersects(x,y))))result.push([a,b]);
  }
  return result;
}
function placementClear(model,poses,against,cached){
  const items={...model.items,...poses},ids=Object.keys(poses).filter(id=>items[id].visible);
  for(const id of ids){
    const item=items[id],b=bounds(id,item,true),def=furniture3D(id);
    if(b.minX < -4.15-EPS||b.maxX>4.15+EPS||(!def.wall&&(b.minZ < -2.95-EPS||b.maxZ>2.95+EPS)))return false;
    const volumes=boxes(id,item);
    for(const [other,target] of Object.entries(items)){
      if(id===other||!target.visible||(against&&(!against.has(other)||ids.includes(other)))||related(items,id,other))continue;
      const obstacles=cached?.get(other)||boxes(other,target);
      if(volumes.some(a=>obstacles.some(b=>intersects(a,b))))return false;
    }
  }
  return true;
}
function translated(id,origin,dx,dy,dz){
  const poses={};for(const [key,item] of Object.entries(origin))poses[key]={...item,x:item.x+dx,y:item.y+dy,z:item.z+dz};
  // Bound the whole group, retaining accessory offsets.
  let shiftX=0,shiftZ=0;
  for(const [key,item] of Object.entries(poses)){
    if(!item.visible&&key!==id)continue;
    const b=bounds(key,item,true);
    shiftX=Math.max(shiftX,-4.15-b.minX);shiftZ=Math.max(shiftZ,furniture3D(key).wall?0:-2.95-b.minZ);
  }
  for(const item of Object.values(poses)){item.x+=shiftX;item.z+=shiftZ;}
  shiftX=0;shiftZ=0;
  for(const [key,item] of Object.entries(poses)){
    if(!item.visible&&key!==id)continue;
    const b=bounds(key,item,true);shiftX=Math.min(shiftX,4.15-b.maxX);if(!furniture3D(key).wall)shiftZ=Math.min(shiftZ,2.95-b.maxZ);
  }
  for(const item of Object.values(poses)){item.x+=shiftX;item.z+=shiftZ;}
  return poses;
}
function fitsSurface(id,item,support,parent){
  const relative={...item,x:0,z:0,rotation:item.rotation-parent.rotation},b=bounds(id,relative);
  const dx=item.x-parent.x,dz=item.z-parent.z,c=Math.cos(parent.rotation),s=Math.sin(parent.rotation);
  const x=dx*c-dz*s,z=dx*s+dz*c;
  return x+b.minX>=-support.w/2+.015&&x+b.maxX<=support.w/2-.015&&z+b.minZ>=-support.d/2+.015&&z+b.maxZ<=support.d/2-.015;
}
// Explicit drop surfaces use the visible top of the mesh, not the object's
// starting drag height. Legacy heights remain valid when loading old layouts.
function surfaceArea(def,index){
  const top=index===def.surfaces.length-1;
  let area={x:0,z:0,w:def.w-.04,d:def.d-.04,height:def.surfaces[index]};
  if(def.id==='bookcase')area=top?{x:0,z:0,w:1.92,d:.68,height:3.02}:{x:0,z:.04,w:1.64,d:.50,height:def.surfaces[index]};
  if(def.id==='armchair')area={x:0,z:.12,w:1.02,d:.84,height:.885};
  if(def.id==='bentwood-chair')area={x:0,z:.1,w:.86,d:.64,height:.76};
  if(def.id==='ladder-shelf'){const d=.75-index*.13;area={x:0,z:-.30+d/2,w:1.07,d:d-.07,height:def.surfaces[index]};}
  if(def.id==='wall-shelf')area={x:0,z:.055,w:1.56,d:.34,height:def.surfaces[index]};
  if(def.id==='rolling-cart')area={x:0,z:0,w:.66,d:.45,height:def.surfaces[index]+.018};
  return area;
}
export function accessoryBounds3D(id,pose){
  const b=bounds(id,pose),volumes=boxes(id,pose);
  return {...b,minY:Math.min(...volumes.map(v=>v.y)),maxY:Math.max(...volumes.map(v=>v.y+v.h))};
}
export function dropSurfaces3D(model,id){
  const item=model.items[id],def=furniture3D(id);if(!def?.accessory||!item?.visible)return [];
  const result=[];
  for(const support of roomFurniture3D(model).filter(d=>d.surfaces&&model.items[d.id]?.visible)){
    const parent=model.items[support.id],foot=bounds(id,{...item,x:0,z:0,rotation:item.rotation-parent.rotation});
    support.surfaces.forEach((_,index)=>{
      // Closed cabinet doors are not an opening through which to drop an item.
      if(support.id==='glass-cabinet'&&index<support.surfaces.length-1)return;
      const area=surfaceArea(support,index),next=support.surfaces[index+1],clearance=next===undefined?ROOM_3D.height-parent.y-area.height:next-area.height-.06;
      if(def.h>clearance+.001)return;
      const minX=area.x-area.w/2-foot.minX,maxX=area.x+area.w/2-foot.maxX;
      const minZ=area.z-area.d/2-foot.minZ,maxZ=area.z+area.d/2-foot.maxZ;
      if(minX>maxX||minZ>maxZ)return;
      result.push({key:support.id+':'+index,parent:support.id,index,label:support.name+(support.surfaces.length>1?(index===support.surfaces.length-1?' · 顶部':' · 第'+(index+1)+'层'):' · 台面'),
        y:parent.y+area.height,area,minX,maxX,minZ,maxZ,clearance,rotation:parent.rotation});
    });
  }
  return result;
}
export function surfaceDropPose3D(model,id,target,x,z){
  const parent=model.items[target.parent],c=Math.cos(parent.rotation),s=Math.sin(parent.rotation);
  x=clamp(x,target.minX,target.maxX);z=clamp(z,target.minZ,target.maxZ);
  return {...model.items[id],x:parent.x+x*c+z*s,y:target.y,z:parent.z-x*s+z*c,parent:target.parent,hiddenBy:null};
}
function matchesDropSurface(model,id,pose,surfaces){
  const parent=model.items[pose.parent];if(!parent?.visible)return false;
  const dx=pose.x-parent.x,dz=pose.z-parent.z,c=Math.cos(parent.rotation),s=Math.sin(parent.rotation),x=dx*c-dz*s,z=dx*s+dz*c;
  const preview={...model,items:{...model.items,[id]:pose}};
  return (surfaces||dropSurfaces3D(preview,id)).some(t=>t.parent===pose.parent&&Math.abs(t.y-pose.y)<.001&&x>=t.minX-EPS&&x<=t.maxX+EPS&&z>=t.minZ-EPS&&z<=t.maxZ+EPS);
}
export function canPlaceAccessory3D(model,id,pose){
  if(!furniture3D(id)?.accessory||!model.items[id]?.visible||!pose.visible)return false;
  if(pose.parent){if(!matchesDropSurface(model,id,pose))return false;}
  else if(Math.abs(pose.y)>.001)return false;
  return placementClear(model,{[id]:pose});
}
// Other furniture remains stationary for the lifetime of a drag session.
export function createAccessoryPlacementCheck(model,id){
  const surfaces=dropSurfaces3D(model,id),cached=new Map(Object.entries(model.items).filter(([key,item])=>key!==id&&item.visible).map(([key,item])=>[key,boxes(key,item)]));
  return pose=>{
    if(!model.items[id]?.visible||!pose.visible)return false;
    if(pose.parent?!matchesDropSurface(model,id,pose,surfaces):Math.abs(pose.y)>.001)return false;
    return placementClear(model,{[id]:pose},null,cached);
  };
}
export function placeAccessory3D(model,id,pose){
  if(!canPlaceAccessory3D(model,id,pose))return false;
  Object.assign(model.items[id],pose);return true;
}
function validAttachmentHeight(support,parent,item){
  return support.surfaces.some((y,index)=>Math.abs(parent.y+y-item.y)<.09||Math.abs(parent.y+surfaceArea(support,index).height-item.y)<.09);
}
function surfacePose(model,id,pose){
  let best=null;
  const preview={...model,items:{...model.items,[id]:pose}};
  for(const target of dropSurfaces3D(preview,id)){
    const candidate={...pose,parent:target.parent,y:target.y};
    if(!matchesDropSurface(preview,id,candidate))continue;
    const score=Math.abs(target.y-pose.y);if(!best||score<best.score)best={pose:candidate,score};
  }
  return best?.pose||{...pose,parent:null,y:0};
}
export function move3D(model,id,origin,dx,dy,dz){
  const def=furniture3D(id),next=constrain3D(id,{...origin[id],x:origin[id].x+dx,y:origin[id].y+dy,z:origin[id].z+dz});
  const target=translated(id,origin,next.x-origin[id].x,next.y-origin[id].y,next.z-origin[id].z);
  if(def.accessory){
    target[id]=surfacePose(model,id,target[id]);
    if(!placementClear(model,target))return false;
    restore3D(model,target);return true;
  }
  // Sweep from the last accepted pose, so a fast pointer cannot tunnel through
  // another object even when the requested destination itself is empty.
  const start=snapshot3D(model,id),delta={x:target[id].x-start[id].x,y:target[id].y-start[id].y,z:target[id].z-start[id].z};
  const steps=Math.max(1,Math.ceil(Math.hypot(delta.x,delta.y,delta.z)/.04));
  const obstacles=new Map(Object.entries(model.items).filter(([key,item])=>!Object.hasOwn(start,key)&&item.visible).map(([key,item])=>[key,boxes(key,item)]));
  for(let i=1;i<=steps;i++){
    const pose=translated(id,start,delta.x*i/steps,delta.y*i/steps,delta.z*i/steps);
    if(!placementClear(model,pose,null,obstacles))return false;
    restore3D(model,pose);
  }
  return true;
}
export function rotate3D(model,id,angle){
  if(furniture3D(id).wall)return false;
  const before=snapshot3D(model,id),steps=Math.max(1,Math.ceil(Math.abs(angle)/(Math.PI/72)));
  for(let i=1;i<=steps;i++){
    const a=angle*i/steps,c=Math.cos(a),s=Math.sin(a),poses={};
    for(const [key,item] of Object.entries(before)){
      const dx=item.x-before[id].x,dz=item.z-before[id].z;
      poses[key]={...item,x:before[id].x+dx*c+dz*s,z:before[id].z-dx*s+dz*c,rotation:(item.rotation+a)%(Math.PI*2)};
    }
    if(!placementClear(model,poses))return false;
    if(i===steps)restore3D(model,poses);
  }
  return true;
}
export function settle3D(model,id){
  if(!furniture3D(id).accessory)return true;
  const candidate=surfacePose(model,id,model.items[id]);
  if(!placementClear(model,{[id]:candidate}))return false;
  Object.assign(model.items[id],candidate);return true;
}
function findPlacement(model,id,against){
  const origin=snapshot3D(model,id),def=furniture3D(id);
  if(placementClear(model,origin,against))return true;
  const positions=[];
  if(def.wall){for(let x=-3.9;x<=3.9;x+=.16)for(let y=.3;y<=3.5-def.h;y+=.16)positions.push({x,y,z:origin[id].z});}
  else{for(let x=-4;x<=4;x+=.16)for(let z=-2.8;z<=2.8;z+=.16)positions.push({x,y:origin[id].y,z});}
  positions.sort((a,b)=>(a.x-origin[id].x)**2+(a.y-origin[id].y)**2+(a.z-origin[id].z)**2-((b.x-origin[id].x)**2+(b.y-origin[id].y)**2+(b.z-origin[id].z)**2));
  for(const point of positions){
    const poses=translated(id,origin,point.x-origin[id].x,point.y-origin[id].y,point.z-origin[id].z);
    if(def.accessory)poses[id]=surfacePose(model,id,poses[id]);
    if(placementClear(model,poses,against)){restore3D(model,poses);return true;}
  }
  return false;
}
function setVisibility(model,id,visible){
  const item=model.items[id];item.visible=visible;item.hiddenBy=null;
  for(const key of groupIds3D(model,id).slice(1)){
    const child=model.items[key];
    if(!visible&&child.visible){child.visible=false;child.hiddenBy=id;}
    else if(visible&&child.hiddenBy===id){child.visible=true;child.hiddenBy=null;}
  }
  if(visible&&item.parent&&!model.items[item.parent].visible){item.parent=null;item.y=0;}
}
export function visibility3D(model,id,visible){
  if(!model.items[id])return false;
  if(model.items[id].visible===visible)return true;
  const before=snapshot3D(model,id);setVisibility(model,id,visible);
  if(visible&&!findPlacement(model,id)){restore3D(model,before);return false;}
  return true;
}
export function repairLayout3D(model){
  // Keep larger anchors first. Only intersecting groups move to a nearby free
  // spot; if none exists they remain available in storage rather than disappear.
  const roots=roomFurniture3D(model).filter(d=>!d.accessory&&model.items[d.id]?.visible).sort((a,b)=>Number(!!b.wall)-Number(!!a.wall)||b.w*b.d*b.h-a.w*a.d*a.h);
  const accepted=new Set(),repairs={moved:[],stored:[]};
  for(const def of [...roots,...roomFurniture3D(model).filter(d=>d.accessory&&model.items[d.id]?.visible)]){
    const id=def.id;if(!model.items[id].visible)continue;
    const before=snapshot3D(model,id),item=model.items[id];
    if(def.accessory&&item.parent){
      const parent=model.items[item.parent],support=furniture3D(item.parent);
      if(!parent.visible||(!(fitsSurface(id,item,support,parent)&&validAttachmentHeight(support,parent,item))&&!matchesDropSurface(model,id,item)))Object.assign(item,surfacePose(model,id,item));
    }
    if(!findPlacement(model,id,accepted)){restore3D(model,before);setVisibility(model,id,false);repairs.stored.push(id);}
    else if(Object.keys(before).some(key=>['x','y','z','rotation'].some(axis=>before[key][axis]!==model.items[key][axis])))repairs.moved.push(id);
    for(const key of groupIds3D(model,id))if(model.items[key].visible)accepted.add(key);
  }
  return repairs;
}
