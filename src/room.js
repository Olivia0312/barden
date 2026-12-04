import {ROOM,INITIAL_CAMERA,clamp,cameraGeometry,zoomAt,dragSnapshot,moveLayer,restoreDrag,reorderLayer,setLayerVisible,layerIsHit} from './room-geometry.js';
import {ROOM_CATALOG,ROOM_BY_ID} from './room-catalog.js';
import {ROOM_ASSETS} from './room-assets.js';

const background='assets/room-layers/empty-room.webp';
const masks=new Map();

export function layerImageMarkup(id){
  const asset=ROOM_ASSETS[ROOM_BY_ID[id].asset],b=asset.bounds;
  return `<img src="${asset.src}" alt="" draggable="false" style="width:${asset.width/b.width*100}%;height:${asset.height/b.height*100}%;left:${-b.x/b.width*100}%;top:${-b.y/b.height*100}%">`;
}
export function roomMarkup(editing=false){
  const layers=ROOM_CATALOG.map(item=>`<button type="button" class="room-layer${item.id==='vase'?' room-object':''}" data-layer-id="${item.id}" aria-label="${item.name}" ${editing?'':'disabled'}>${layerImageMarkup(item.id)}</button>`).join('');
  const mini=ROOM_CATALOG.map(item=>`<span class="room-mini-layer" data-mini-id="${item.id}">${layerImageMarkup(item.id)}</span>`).join('');
  return `<div class="wide-room${editing?' is-editing':''}" data-wide-room>
    <div class="room-scene room-viewport" tabindex="0" role="group" aria-label="连续书房，拖动家具或空白处，双指缩放视野">
      <div class="room-world"><img class="room-art" src="${background}" width="1902" height="827" alt="书房的桃色墙面与奶油色地面" draggable="false">${layers}</div>
      ${editing?`<div class="room-item-tools" hidden><strong></strong><button type="button" data-room-action="front">置前</button><button type="button" data-room-action="back">置后</button><button type="button" data-room-action="remove">收起</button></div>
      <span class="room-object-hint" hidden>拖动摆放</span><button class="room-pan-toggle" type="button" data-room-action="pan-tool" aria-pressed="false">移动家具</button>`:''}
      <div class="room-minimap" aria-label="房间全景定位图，点击切换位置"><img src="${background}" width="1902" height="827" alt="" draggable="false">${mini}<span class="room-map-frame" aria-hidden="true"></span></div>
    </div>
    <div class="room-position"><button type="button" class="room-pan" data-room-action="left" aria-label="向左移动视角">‹</button><span class="room-location">窗边阅读区</span><button type="button" class="room-pan" data-room-action="right" aria-label="向右移动视角">›</button></div>
    ${editing?`<div class="room-edit-controls"><div class="room-presets" role="group" aria-label="视角选择">
      <button type="button" data-room-action="overview" aria-pressed="true">全景</button><button type="button" data-room-action="daily" aria-pressed="false">日常视角</button><button type="button" data-room-action="detail" aria-pressed="false">选中细节</button>
      </div><div class="room-zoom-row"><label for="room-zoom">缩放</label><input id="room-zoom" type="range" min="20" max="250" value="100" aria-label="房间缩放"><output for="room-zoom">100%</output></div></div>`:'<p class="room-gesture-hint">左右拖动，逛逛小屋</p>'}
    <span class="room-announcement" role="status" aria-live="polite"></span></div>`;
}

export function mountRoom(root,{model,editing=false,camera:initialCamera,selection='',onCameraChange=()=>{},onSelect=()=>{},onChange=()=>{}}){
  const $=selector=>root.querySelector(selector),viewport=$('.room-viewport'),world=$('.room-world');
  const nodes=new Map([...root.querySelectorAll('[data-layer-id]')].map(node=>[node.dataset.layerId,node]));
  const miniNodes=new Map([...root.querySelectorAll('[data-mini-id]')].map(node=>[node.dataset.miniId,node]));
  const minimap=$('.room-minimap'),mapFrame=$('.room-map-frame'),location=$('.room-location');
  const slider=$('#room-zoom'),zoomOutput=$('output'),itemTools=$('.room-item-tools'),objectHint=$('.room-object-hint'),panToggle=$('.room-pan-toggle');
  const abort=new AbortController(),signal=abort.signal,pointers=new Map();
  let size={width:1,height:1},camera={...INITIAL_CAMERA,...initialCamera},geometry,gesture=null,mapPointer=null;
  let raf=0,wheelTimer=0,disposed=false,selected=model.items[selection]?.visible?selection:'',panTool=false;
  let fitOverview=editing&&(initialCamera?.overview??!initialCamera);
  const on=(node,event,handler,options={})=>node?.addEventListener(event,handler,{...options,signal});
  const stopAnimation=()=>{cancelAnimationFrame(raf);raf=0;};
  const fullView=()=>camera.zoom<=geometry.minZoom+.015;
  const areaName=()=>camera.x<620?'书架收藏区':camera.x<1200?'窗边阅读区':'书桌与笔记墙';
  const select=id=>{selected=id;onSelect(id);};

  function render(){
    if(disposed)return;
    geometry=cameraGeometry(camera,size);camera=geometry.camera;
    world.style.transform=`translate(${geometry.tx}px,${geometry.ty}px) scale(${geometry.scale})`;
    model.order.forEach((id,index)=>{
      const item=model.items[id],definition=ROOM_BY_ID[id],node=nodes.get(id),mini=miniNodes.get(id);
      node.hidden=mini.hidden=!item.visible;
      Object.assign(node.style,{left:item.x+'px',top:item.y+'px',width:definition.width+'px',height:definition.height+'px',zIndex:index+1});
      node.classList.toggle('is-selected',editing&&selected===id);
      node.setAttribute('aria-pressed',String(editing&&selected===id));
      node.style.setProperty('--selection-width',(1.5/geometry.scale)+'px');
      Object.assign(mini.style,{left:item.x/ROOM.width*100+'%',top:item.y/ROOM.height*100+'%',width:definition.width/ROOM.width*100+'%',height:definition.height/ROOM.height*100+'%',zIndex:index+1});
    });
    const f=geometry.frame;
    Object.assign(mapFrame.style,{left:f.left/ROOM.width*100+'%',top:f.top/ROOM.height*100+'%',width:f.width/ROOM.width*100+'%',height:f.height/ROOM.height*100+'%'});
    minimap.hidden=fullView();location.textContent=fullView()?'整间书房':areaName();
    root.dataset.selectedId=selected;root.dataset.tool=panTool?'pan':'arrange';
    if(!slider)return;
    slider.min=Math.floor(geometry.minZoom*100);slider.max=Math.round(geometry.maxZoom*100);slider.value=Math.round(camera.zoom*100);zoomOutput.textContent=Math.round(camera.zoom*100)+'%';
    const active=fullView()?'overview':Math.abs(camera.zoom-1)<.015?'daily':selected?'detail':'';
    root.querySelectorAll('.room-presets button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.roomAction===active)));
    itemTools.hidden=!selected;objectHint.hidden=true;
    panToggle.setAttribute('aria-pressed',String(panTool));panToggle.textContent=panTool?'拖动画面':'移动家具';
    if(selected){
      itemTools.querySelector('strong').textContent=ROOM_BY_ID[selected].name;
      const item=model.items[selected],definition=ROOM_BY_ID[selected];
      const x=(item.x+definition.width/2)*geometry.scale+geometry.tx,y=item.y*geometry.scale+geometry.ty-8;
      objectHint.hidden=panTool||camera.zoom<.65||x<42||x>size.width-42||y<62||y>size.height-30;
      objectHint.style.left=x+'px';objectHint.style.top=y+'px';
    }
  }
  function finish(){
    if(disposed)return;render();onCameraChange({...camera,overview:fitOverview});
    $('.room-announcement').textContent=(selected?ROOM_BY_ID[selected].name+'，':'')+location.textContent+'，缩放'+Math.round(camera.zoom*100)+'%';
  }
  function animate(target){
    stopAnimation();target=cameraGeometry(target,size).camera;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){camera=target;finish();return;}
    const from={...camera},start=performance.now();
    const tick=now=>{
      if(disposed)return;
      const t=clamp((now-start)/350,0,1),e=1-(1-t)**3;
      for(const key of ['x','y','zoom'])camera[key]=from[key]+(target[key]-from[key])*e;
      render();if(t<1)raf=requestAnimationFrame(tick);else{raf=0;finish();}
    };raf=requestAnimationFrame(tick);
  }
  function focusItem(id){
    if(!model.items[id]?.visible)return;
    select(id);panTool=false;fitOverview=false;
    const item=model.items[id],definition=ROOM_BY_ID[id];
    const scale=Math.min((size.width-50)/definition.width,(size.height-120)/definition.height);
    const zoom=Math.min(2.1,scale/(size.height/ROOM.height));
    animate({x:item.x+definition.width/2,y:item.y+definition.height/2,zoom});
  }
  function preset(name){
    fitOverview=name==='overview';
    if(name==='overview')animate({x:ROOM.width/2,y:ROOM.height/2,zoom:geometry.minZoom});
    else if(name==='daily')animate(INITIAL_CAMERA);
    else focusItem(selected||'vase');
  }
  function mutate(action){
    if(!selected||!editing)return;
    if(action==='remove'){setLayerVisible(model,selected,false);select('');}
    else reorderLayer(model,selected,action);
    render();onChange();
  }
  on(root,'click',event=>{
    const action=event.target.closest('[data-room-action]')?.dataset.roomAction;
    if(action){
      if(['daily','overview','detail'].includes(action))preset(action);
      if(action==='left'||action==='right'){
        fitOverview=false;
        animate(fullView()?{x:action==='left'?330:1510,y:ROOM.height/2,zoom:1}:{...camera,x:camera.x+(action==='left'?-1:1)*geometry.visibleWidth*.65});
      }
      if(['remove','front','back'].includes(action))mutate(action);
      if(action==='pan-tool'){panTool=!panTool;render();}
      return;
    }
    // Native keyboard activation has detail 0; pointer selection uses alpha hit testing.
    const node=event.target.closest('[data-layer-id]');
    if(editing&&node&&event.detail===0){select(node.dataset.layerId);render();}
  });
  on(slider,'input',()=>{stopAnimation();camera.zoom=Number(slider.value)/100;fitOverview=camera.zoom<=geometry.minZoom+.015;render();});
  on(slider,'change',finish);

  for(const [id,node] of nodes){
    const asset=ROOM_ASSETS[ROOM_BY_ID[id].asset];
    if(masks.has(asset.src))continue;
    const img=node.querySelector('img');
    img.decode().then(()=>{
      if(masks.has(asset.src))return;
      const b=asset.bounds,ratio=Math.min(1,384/Math.max(b.width,b.height));
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(b.width*ratio));canvas.height=Math.max(1,Math.round(b.height*ratio));
      const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,b.x,b.y,b.width,b.height,0,0,canvas.width,canvas.height);
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data,alpha=new Uint8Array(canvas.width*canvas.height);
      for(let i=0;i<alpha.length;i++)alpha[i]=pixels[i*4+3];
      masks.set(asset.src,{width:canvas.width,height:canvas.height,alpha});
    }).catch(()=>{if(!disposed)$('.room-announcement').textContent='部分家具素材未加载，请刷新重试';});
  }
  const point=event=>{const r=viewport.getBoundingClientRect();return{x:event.clientX-r.left,y:event.clientY-r.top};};
  function pick(p){
    if(!editing||panTool)return '';
    const x=(p.x-geometry.tx)/geometry.scale,y=(p.y-geometry.ty)/geometry.scale;
    const ids=[...(selected?[selected]:[]),...model.order.toReversed().filter(id=>id!==selected)];
    return ids.find(id=>model.items[id].visible&&layerIsHit(ROOM_BY_ID[id],model.items[id],x,y,masks.get(ROOM_ASSETS[ROOM_BY_ID[id].asset].src)))||'';
  }
  function startGesture(id=''){
    if(pointers.size>=2){
      if(gesture?.kind==='object'){restoreDrag(model,gesture.origin);render();}
      const[a,b]=[...pointers.values()],mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      gesture={kind:'pinch',distance:Math.hypot(a.x-b.x,a.y-b.y),zoom:camera.zoom,worldX:(mid.x-geometry.tx)/geometry.scale,worldY:(mid.y-geometry.ty)/geometry.scale};
    }else if(pointers.size===1){
      const p=[...pointers.values()][0];
      gesture={kind:id?'object':'pan',id,point:p,camera:{...camera},scale:geometry.scale,origin:id?dragSnapshot(model,id):null,moved:false};
      if(id){select(id);render();}
    }
  }
  on(viewport,'pointerdown',event=>{
    if(event.pointerType==='mouse'&&event.button!==0)return;
    if(event.target.closest('.room-minimap,.room-item-tools,.room-pan-toggle')||pointers.size>=2)return;
    stopAnimation();fitOverview=false;const p=point(event);pointers.set(event.pointerId,p);
    viewport.focus({preventScroll:true});
    viewport.setPointerCapture(event.pointerId);startGesture(pointers.size===1?pick(p):'');viewport.classList.add('is-panning');
  });
  on(viewport,'pointermove',event=>{
    if(!pointers.has(event.pointerId)||!gesture)return;
    const p=point(event);pointers.set(event.pointerId,p);
    if(gesture.kind==='pinch'&&pointers.size>=2){
      const[a,b]=[...pointers.values()],mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
      const zoom=clamp(gesture.zoom*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,gesture.distance),geometry.minZoom,geometry.maxZoom),scale=size.height/ROOM.height*zoom;
      camera={x:gesture.worldX-(mx-size.width/2)/scale,y:gesture.worldY-(my-size.height/2)/scale,zoom};
    }else{
      const dx=p.x-gesture.point.x,dy=p.y-gesture.point.y;
      if(Math.hypot(dx,dy)>3)gesture.moved=true;
      if(gesture.kind==='object'&&gesture.moved)moveLayer(model,gesture.id,gesture.origin,dx,dy,gesture.scale);
      else if(gesture.kind==='pan')camera={...gesture.camera,x:gesture.camera.x-dx/gesture.scale,y:gesture.camera.y-dy/gesture.scale};
    }render();
  });
  function endGesture(event){
    if(!pointers.has(event.pointerId))return;pointers.delete(event.pointerId);
    if(pointers.size){startGesture();return;}
    if(gesture?.kind==='object'&&gesture.moved)onChange();
    if(gesture?.kind==='pan'&&!gesture.moved&&!panTool)select('');
    gesture=null;viewport.classList.remove('is-panning');finish();
  }
  on(viewport,'pointerup',endGesture);on(viewport,'pointercancel',endGesture);on(viewport,'lostpointercapture',endGesture);
  on(viewport,'wheel',event=>{
    if(event.target.closest('.room-item-tools'))return;event.preventDefault();stopAnimation();fitOverview=false;
    if(Math.abs(event.deltaX)>Math.abs(event.deltaY)&&!event.ctrlKey)camera.x+=event.deltaX/geometry.scale;
    else camera=zoomAt(camera,size,camera.zoom*Math.exp(-event.deltaY*.002),point(event));
    render();clearTimeout(wheelTimer);wheelTimer=setTimeout(finish,180);
  },{passive:false});
  on(root,'keydown',event=>{
    const node=event.target.closest('[data-layer-id]');if(!editing||(!node&&event.target!==viewport))return;
    const id=node?.dataset.layerId||selected;if(!id)return;
    const delta=event.shiftKey?20:6;
    const offsets={ArrowLeft:[-delta,0],ArrowRight:[delta,0],ArrowUp:[0,-delta],ArrowDown:[0,delta]},offset=offsets[event.key];
    if(offset){event.preventDefault();select(id);moveLayer(model,id,dragSnapshot(model,id),...offset);render();onChange();}
    if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();select(id);mutate('remove');}
    if(event.key==='Escape'){select('');render();}
  });
  on(root,'focusin',event=>{
    const node=event.target.closest('[data-layer-id]');
    if(editing&&node&&!gesture){viewport.scrollLeft=0;viewport.scrollTop=0;focusItem(node.dataset.layerId);}
  });
  function moveFromMap(event){
    const r=minimap.getBoundingClientRect();fitOverview=false;
    camera={x:(event.clientX-r.left)/r.width*ROOM.width,y:(event.clientY-r.top)/r.height*ROOM.height,zoom:Math.max(camera.zoom,1)};render();
  }
  on(minimap,'pointerdown',event=>{if(event.pointerType==='mouse'&&event.button!==0)return;event.stopPropagation();stopAnimation();mapPointer=event.pointerId;minimap.setPointerCapture(event.pointerId);moveFromMap(event);});
  on(minimap,'pointermove',event=>{if(mapPointer===event.pointerId)moveFromMap(event);});
  const endMap=event=>{if(mapPointer===event.pointerId){mapPointer=null;finish();}};
  on(minimap,'pointerup',endMap);on(minimap,'pointercancel',endMap);on(minimap,'lostpointercapture',endMap);
  const observer=new ResizeObserver(()=>{
    const next={width:viewport.clientWidth,height:viewport.clientHeight};if(next.width===size.width&&next.height===size.height)return;
    stopAnimation();size=next;if(fitOverview)camera.zoom=cameraGeometry(camera,size).minZoom;render();
  });
  size={width:viewport.clientWidth,height:viewport.clientHeight};if(fitOverview)camera.zoom=cameraGeometry(camera,size).minZoom;render();observer.observe(viewport);
  return {
    getCamera:()=>({...camera,overview:fitOverview}),getSelection:()=>selected,focusItem,
    setLight:value=>viewport.style.setProperty('--room-dim',(100-value)/300),
    destroy(){disposed=true;stopAnimation();clearTimeout(wheelTimer);observer.disconnect();abort.abort();pointers.clear();}
  };
}
