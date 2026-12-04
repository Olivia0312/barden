import {ROOM_CATALOG,ROOM_BY_ID} from './room-catalog.js';
export const ROOM = Object.freeze({width:1902,height:827});
export const INITIAL_CAMERA = Object.freeze({x:900,y:ROOM.height/2,zoom:1});

export const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const numberOr=(value,fallback)=>typeof value==='number'&&Number.isFinite(value)?value:fallback;

export function normalizeRoom(value){
  const items={};
  for(const definition of ROOM_CATALOG){
    let item=value?.items?.[definition.id];
    if(!item&&definition.id==='vase'&&value?.vase){
      item={x:numberOr(value.vase.x,1592)-34,y:numberOr(value.vase.y,482)-150,visible:value.vase.visible};
    }
    const parent=item&&Object.hasOwn(item,'parent')?item.parent:definition.parent;
    items[definition.id]={
      x:clamp(numberOr(item?.x,definition.x),0,ROOM.width-definition.width),
      y:clamp(numberOr(item?.y,definition.y),0,ROOM.height-definition.height),
      visible:typeof item?.visible==='boolean'?item.visible:true,
      parent:parent===definition.parent?parent||null:null,
      hiddenBy:Object.hasOwn(ROOM_BY_ID,item?.hiddenBy)?item.hiddenBy:null
    };
  }
  const order=[...new Set((Array.isArray(value?.order)?value.order:[]).filter(id=>Object.hasOwn(ROOM_BY_ID,id)))];
  for(const definition of ROOM_CATALOG)if(!order.includes(definition.id))order.push(definition.id);
  return {version:2,items,order};
}

// Camera coordinates and furniture positions always use the original artwork's
// coordinates; zooming/resizing never changes the saved furniture positions.
export function cameraGeometry(camera,viewport){
  const width=Math.max(1,viewport.width),height=Math.max(1,viewport.height);
  const baseScale=height/ROOM.height;
  const minZoom=(width/ROOM.width)/baseScale,maxZoom=Math.max(2.5,minZoom);
  const zoom=clamp(numberOr(camera?.zoom,1),minZoom,maxZoom);
  const scale=baseScale*zoom,visibleWidth=width/scale,visibleHeight=height/scale;
  const x=visibleWidth>=ROOM.width?ROOM.width/2:clamp(numberOr(camera?.x,900),visibleWidth/2,ROOM.width-visibleWidth/2);
  const y=visibleHeight>=ROOM.height?ROOM.height/2:clamp(numberOr(camera?.y,ROOM.height/2),visibleHeight/2,ROOM.height-visibleHeight/2);
  const left=clamp(x-visibleWidth/2,0,ROOM.width),top=clamp(y-visibleHeight/2,0,ROOM.height);
  return {
    camera:{x,y,zoom},scale,minZoom,maxZoom,visibleWidth,visibleHeight,
    tx:width/2-x*scale,ty:height/2-y*scale,
    frame:{left,top,width:clamp(x+visibleWidth/2,0,ROOM.width)-left,height:clamp(y+visibleHeight/2,0,ROOM.height)-top}
  };
}

export function zoomAt(camera,viewport,newZoom,point){
  const old=cameraGeometry(camera,viewport);
  const worldX=(point.x-old.tx)/old.scale,worldY=(point.y-old.ty)/old.scale;
  const zoom=clamp(newZoom,old.minZoom,old.maxZoom),scale=viewport.height/ROOM.height*zoom;
  return cameraGeometry({x:worldX-(point.x-viewport.width/2)/scale,y:worldY-(point.y-viewport.height/2)/scale,zoom},viewport).camera;
}

export function layerGroup(model,id){
  const result=[id];
  for(let i=0;i<result.length;i++)for(const candidate of model.order){
    if(model.items[candidate].parent===result[i]&&!result.includes(candidate))result.push(candidate);
  }
  return result;
}

export function dragSnapshot(model,id){
  return Object.fromEntries(layerGroup(model,id).map(key=>[key,{...model.items[key]}]));
}

// A desk's attached accessories move with it. Moving an accessory on its own
// detaches that accessory, so every visible object remains independently movable.
export function moveLayer(model,id,origin,dx,dy,scale=1){
  if(!origin[id])return;
  const ids=Object.keys(origin);
  const left=Math.min(...ids.map(key=>origin[key].x)),top=Math.min(...ids.map(key=>origin[key].y));
  const right=Math.max(...ids.map(key=>origin[key].x+ROOM_BY_ID[key].width));
  const bottom=Math.max(...ids.map(key=>origin[key].y+ROOM_BY_ID[key].height));
  const x=clamp(dx/scale,-left,ROOM.width-right),y=clamp(dy/scale,-top,ROOM.height-bottom);
  for(const key of ids)Object.assign(model.items[key],{x:origin[key].x+x,y:origin[key].y+y});
  if(x||y)model.items[id].parent=null;
}

export function restoreDrag(model,origin){
  for(const [key,item] of Object.entries(origin))Object.assign(model.items[key],item);
}

export function reorderLayer(model,id,direction){
  const group=new Set(layerGroup(model,id)),selected=model.order.filter(key=>group.has(key)),other=model.order.filter(key=>!group.has(key));
  model.order=direction==='front'?[...other,...selected]:[...selected,...other];
}

export function setLayerVisible(model,id,visible){
  if(visible){
    model.items[id].visible=true;model.items[id].hiddenBy=null;
    for(const item of Object.values(model.items))if(item.hiddenBy===id){item.visible=true;item.hiddenBy=null;}
  }else{
    for(const key of layerGroup(model,id))if(model.items[key].visible){
      model.items[key].visible=false;model.items[key].hiddenBy=key===id?null:id;
    }
  }
}

export function layerIsHit(definition,item,x,y,mask){
  const u=(x-item.x)/definition.width,v=(y-item.y)/definition.height;
  if(u<0||u>=1||v<0||v>=1)return false;
  if(!mask)return true;
  const px=Math.min(mask.width-1,Math.floor(u*mask.width)),py=Math.min(mask.height-1,Math.floor(v*mask.height));
  return mask.alpha[py*mask.width+px]>24;
}
