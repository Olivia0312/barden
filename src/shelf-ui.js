import {SHELF_DECOR,SHELF_COLUMNS,shelfDecorDefinition,shelfLayout,previewShelfMove} from './shelf-layout.js';
import {bookPlacement} from './room-books.js';
import {paintPhoto} from './personal-room.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slotStyle=item=>'--slot:'+item.x+';--span:'+item.width+';';
const asset=kind=>'assets/shelf-decor/'+shelfDecorDefinition(kind).asset;
export function shelfRowsMarkup(state,{design,manage,selectedBook,selectedDecor,colors,geometry}){
  const layout=shelfLayout(state.books,state.shelf,{geometry}),byId=new Map(state.books.map(book=>[book.id,book]));
  const rows=Array.from({length:layout.rows+(design?1:0)},()=>[]);
  for(const item of layout.items){
    if(item.type==='decor'){
      const def=shelfDecorDefinition(item.kind),selected=design&&item.id===selectedDecor;
      rows[item.row].push('<button class="shelf-decoration '+(!def.legacy?'refined-decoration ':'')+(selected?'selected':'')+'" data-shelf-item="decor" data-decor-id="'+escape(item.id)+'" data-kind="'+item.kind+'" data-action="select-shelf-decor" data-id="'+escape(item.id)+'" aria-label="'+(design?'选择':'查看')+def.name+'" '+(design?'aria-pressed="'+selected+'"':'tabindex="-1"')+' style="'+slotStyle(item)+'"><img src="'+asset(item.kind)+'" alt="" draggable="false">'+(def.frame&&item.photo?'<canvas class="shelf-frame-photo" aria-label="自选照片"></canvas>':'')+'</button>');continue;
    }
    const book=byId.get(item.id),palette=colors[(book.color||0)%colors.length]||colors[0],chosen=(manage||design)&&selectedBook===item.id;
    const placement=bookPlacement(state.room3d,item.id),taken=placement.status!=='shelf';
    const {height,pixels}=item;
    rows[item.row].push('<button class="spine '+(book.cover?'has-cover ':'')+(taken?'is-taken ':'')+(chosen?'selected ':'')+(item.display==='cover'?'is-cover':'')+'" data-shelf-item="book" data-display="'+item.display+'" data-action="'+(manage||design?'select-book':'read')+'" data-id="'+escape(item.id)+'" draggable="false" '+(manage||design?'aria-pressed="'+chosen+'" ':'')+'title="'+escape(book.title)+'" aria-label="'+(manage||design?'选择':'阅读')+escape(book.title)+'" style="'+slotStyle(item)+'--spine:'+palette[0]+';--spine-ink:'+palette[1]+';--height:'+height+'px;--book-width:'+pixels+'px">'+
      '<span class="spine-volume" aria-hidden="true"><span class="spine-face">'+(book.cover?'<img class="spine-cover" src="'+escape(book.cover)+'" alt="" draggable="false">':item.display==='cover'?'<span class="shelf-cover-title">'+escape(book.title)+'</span><span class="shelf-cover-imprint">BARDEN</span>':'')+'</span><span class="spine-side"></span><span class="spine-cap"></span></span>'+(taken?'<small class="spine-location">'+(placement.status==='room'?'已取出':'随家具收纳')+'</small>':'')+'</button>');
  }
  return rows.map((items,index)=>'<div class="shelf-row" data-shelf-row="'+index+'" aria-label="第 '+(index+1)+' 层">'+items.join('')+'</div>').join('');
}
export function shelfDesignTools(state,{selectedBook,selectedDecor,catalogOpen,icon,geometry}){
  const shelf=state.shelf,layout=shelfLayout(state.books,shelf,{geometry});
  const item=layout.items.find(d=>d.type==='decor'?d.id===selectedDecor:d.id===selectedBook),book=item?.type==='book'?state.books.find(b=>b.id===item.id):null,def=shelfDecorDefinition(item?.kind);
  const button=(direction,label,svg)=>{const row=item.row+(direction==='up'?-1:direction==='down'?1:0),x=item.x+(direction==='left'?-1:direction==='right'?1:0);
    return '<button data-action="nudge-shelf-item" data-dir="'+direction+'" aria-label="'+label+'" '+(!previewShelfMove(shelf,state.books,item.type,item.id,row,x,geometry)?'disabled':'')+'>'+svg+'</button>';};
  const up='<svg class="icon" viewBox="0 0 24 24"><path d="m5 15 7-7 7 7"/></svg>',down='<svg class="icon" viewBox="0 0 24 24"><path d="m5 9 7 7 7-7"/></svg>';
  const display=book?'<div class="shelf-display-switch" role="group" aria-label="图书展示方式">'+[['spine','书脊'],['cover','封面']].map(([value,label])=>'<button data-action="shelf-book-display" data-value="'+value+'" aria-pressed="'+((shelf.display[book.id]||'spine')===value)+'">'+label+'</button>').join('')+'</div>':'';
  const selection=item&&!catalogOpen?'<div class="shelf-decor-selection"><div class="shelf-decor-heading"><strong>'+escape(book?book.title:def?.name)+'</strong>'+display+(def?.frame?'<button data-action="shelf-decor-photo">换照片</button>':'')+(!book?'<button data-action="remove-shelf-decor" aria-label="收起所选摆件"><svg class="icon" viewBox="0 0 24 24"><path d="M4 8h16v12H4zM3 4h18v4H3zM9 12h6"/></svg></button>':'')+'</div><div class="shelf-decor-arrows">'+button('left','向左移动',icon('arrowLeft'))+button('right','向右移动',icon('arrowRight'))+button('up','移到上一层',up)+button('down','移到下一层',down)+'</div></div>':'';
  const catalog=catalogOpen?'<div class="shelf-decor-catalog" id="shelf-decor-catalog" role="group" aria-label="书架摆件">'+SHELF_DECOR.filter(def=>!def.legacy||shelf.decor.some(item=>item.kind===def.kind&&item.stored)).map(def=>'<button data-action="add-shelf-decor" data-kind="'+def.kind+'" aria-label="添加'+def.name+'"><img src="'+asset(def.kind)+'" alt=""><span>'+def.name+'</span>'+(shelf.decor.some(d=>d.kind===def.kind&&d.stored)?'<small class="shelf-stored-label">已收纳</small>':'')+'</button>').join('')+'</div>':'';
  return '<div class="shelf-decor-dock">'+selection+catalog+'<div class="shelf-design-tabs"><button data-action="shelf-catalog" aria-expanded="'+catalogOpen+'"'+(catalogOpen?' aria-controls="shelf-decor-catalog"':'')+'>'+icon('scenes')+'<span>摆件</span></button></div></div>';
}

export function mountShelf(root,{shelf,books,editing,onMove,onNotice,geometry={},onGeometryChange}){
  let drag=null,frame=0,pending=null,disposed=false,busy=false,suppressUntil=0,measureFrame=0;
  const abort=new AbortController(),signal=abort.signal,scroller=root.querySelector('.shelf-scroll'),board=root.querySelector('.bookshelf');
  const nodes=new Map([...board.querySelectorAll('[data-shelf-item]')].map(node=>[node.dataset.shelfItem+':'+(node.dataset.decorId||node.dataset.id),node]));
  const rows=[...board.querySelectorAll('[data-shelf-row]')],original=shelfLayout(books,shelf,{geometry});
  // Measure intrinsic cover proportions once loaded, in both orientations. Refresh only
  // when geometry changes, and never interrupt a drag or write in progress.
  function measure(){
    measureFrame=0;if(disposed||drag||busy)return;
    let changed=false;const width=rows[0]?.getBoundingClientRect().width;
    if(width>0&&Math.abs(width-(geometry.rowWidth||320))>.1){geometry.rowWidth=width;changed=true;}
    const ratios=geometry.coverRatios||(geometry.coverRatios=new Map()),active=new Set(books.map(book=>book.cover));
    for(const src of ratios.keys())if(!active.has(src))ratios.delete(src);
    for(const image of board.querySelectorAll('.spine-cover'))if(image.naturalWidth&&image.naturalHeight){
      const src=image.getAttribute('src'),ratio=image.naturalWidth/image.naturalHeight;
      if(ratios.get(src)!==ratio){ratios.set(src,ratio);changed=true;}
    }
    if(changed)onGeometryChange?.();
  }
  const queueMeasure=()=>{if(!disposed&&!measureFrame)measureFrame=requestAnimationFrame(measure);};
  board.addEventListener('load',queueMeasure,{capture:true,signal});
  const observer=new ResizeObserver(queueMeasure);observer.observe(rows[0]);queueMeasure();
  function applyLayout(layout){for(const item of layout.items){const node=nodes.get(item.type+':'+item.id);if(!node||!rows[item.row]||drag?.moved&&node===drag.node)continue;if(node.parentElement!==rows[item.row])rows[item.row].append(node);node.style.setProperty('--slot',item.x);node.style.setProperty('--span',item.width);}}
  for(const item of shelf.decor){const canvas=nodes.get('decor:'+item.id)?.querySelector('canvas');if(!canvas||!item.photo)continue;
    const image=new Image();image.onload=()=>{if(disposed||!canvas.isConnected)return;const def=shelfDecorDefinition(item.kind);canvas.width=def.photoQuad?512:240;canvas.height=def.photoQuad?640:320;
      const ctx=canvas.getContext('2d');if(def.photoQuad){const photo=document.createElement('canvas');photo.width=430;photo.height=590;paintPhoto(photo.getContext('2d'),image,item.photo);const [a,b,c]=def.photoQuad;
        ctx.setTransform((b[0]-a[0])*canvas.width/photo.width,(b[1]-a[1])*canvas.height/photo.width,(c[0]-a[0])*canvas.width/photo.height,(c[1]-a[1])*canvas.height/photo.height,a[0]*canvas.width,a[1]*canvas.height);ctx.drawImage(photo,0,0);photo.width=photo.height=1;
      }else paintPhoto(ctx,image,item.photo);};image.src=item.photo.src;
  }
  function cleanup(){if(!drag)return;drag.node.classList.remove('is-dragging');drag.ghost?.remove();drag.target?.remove();root.classList.remove('is-moving-decor');delete root.dataset.dropValid;drag=null;pending=null;cancelAnimationFrame(frame);frame=0;queueMeasure();}
  function update(){
    frame=0;if(!drag||!pending||disposed)return;const event=pending,dx=event.clientX-drag.start.x,dy=event.clientY-drag.start.y;
    if(!drag.moved&&Math.hypot(dx,dy)<6)return;
    if(!drag.moved){
      drag.moved=true;suppressUntil=performance.now()+1000;root.classList.add('is-moving-decor');drag.node.classList.add('is-dragging');
      drag.ghost=drag.node.cloneNode(true);drag.ghost.removeAttribute('id');drag.ghost.classList.add('shelf-drag-ghost');drag.ghost.setAttribute('aria-hidden','true');drag.ghost.style.width=drag.rect.width+'px';drag.ghost.style.height=drag.rect.height+'px';
      document.body.append(drag.ghost);const source=drag.node.querySelector('canvas'),copy=drag.ghost.querySelector('canvas');if(source&&copy){copy.width=source.width;copy.height=source.height;copy.getContext('2d').drawImage(source,0,0);}
      drag.target=document.createElement('div');drag.target.className='shelf-drop-target';drag.target.setAttribute('aria-hidden','true');
    }
    drag.ghost.style.left=event.clientX-drag.offset.x+'px';drag.ghost.style.top=event.clientY-drag.offset.y+'px';
    const view=scroller.getBoundingClientRect(),inside=event.clientX>=view.left&&event.clientX<=view.right&&event.clientY>=view.top&&event.clientY<=view.bottom;
    const oldScroll=scroller.scrollTop;
    if(inside){if(event.clientY<view.top+38)scroller.scrollTop-=8;else if(event.clientY>view.bottom-38)scroller.scrollTop+=8;}
    const first=rows[0].getBoundingClientRect(),row=Math.max(0,Math.min(rows.length-1,Math.floor((event.clientY-first.top)/first.height))),width=drag.item.width;
    const x=Math.max(0,Math.min(SHELF_COLUMNS-width,Math.round((event.clientX-first.left-drag.offset.x)/first.width*SHELF_COLUMNS)));
    const preview=inside?previewShelfMove(shelf,books,drag.item.type,drag.item.id,row,x,geometry):null,valid=!!preview,key=[row,x,valid].join(':');root.dataset.dropValid=String(valid);
    if(drag.key!==key){drag.key=key;drag.candidate=valid?{row,x}:null;drag.target.style.cssText=slotStyle({x,width});drag.target.dataset.valid=String(valid);rows[row].append(drag.target);
      if(valid)applyLayout(shelfLayout(books,preview,{geometry}));else applyLayout(original);
    }
    if(scroller.scrollTop!==oldScroll)frame=requestAnimationFrame(update);
  }
  root.addEventListener('pointerdown',event=>{
    if(drag&&!event.isPrimary){end({pointerId:drag.pointer},true);return;}
    if(!editing||busy||drag||event.button!==0||!event.isPrimary)return;const node=event.target.closest('[data-shelf-item]');if(!node)return;
    const item=original.items.find(d=>d.type===node.dataset.shelfItem&&d.id===node.dataset.id);if(!item)return;
    const rect=node.getBoundingClientRect();drag={node,item,rect,pointer:event.pointerId,start:{x:event.clientX,y:event.clientY},offset:{x:event.clientX-rect.left,y:event.clientY-rect.top},moved:false,key:''};suppressUntil=0;node.setPointerCapture(event.pointerId);
  },{signal});
  root.addEventListener('pointermove',event=>{if(!drag||event.pointerId!==drag.pointer)return;event.preventDefault();pending={clientX:event.clientX,clientY:event.clientY};if(!frame)frame=requestAnimationFrame(update);},{signal});
  async function end(event,cancel=false){
    if(!drag||event.pointerId!==drag.pointer)return;
    if(!cancel){pending={clientX:event.clientX,clientY:event.clientY};cancelAnimationFrame(frame);update();}
    suppressUntil=cancel?0:drag.moved?performance.now()+500:0;
    const current=drag,candidate=!cancel&&current.moved&&current.candidate;cleanup();
    if(!candidate||candidate.row===current.item.row&&candidate.x===current.item.x){applyLayout(original);return;}
    busy=true;root.setAttribute('aria-busy','true');
    try{await onMove(current.item.type,current.item.id,candidate.row,candidate.x);}catch(error){if(!disposed)applyLayout(original);onNotice?.(error.message||'位置未保存，请重试');}
    finally{busy=false;if(!disposed){root.removeAttribute('aria-busy');queueMeasure();}}
  }
  root.addEventListener('pointerup',event=>end(event),{signal});
  root.addEventListener('pointercancel',event=>end(event,true),{signal});
  root.addEventListener('lostpointercapture',event=>end(event,true),{signal});
  root.addEventListener('click',event=>{if(performance.now()<suppressUntil&&event.target.closest('[data-shelf-item]')){event.preventDefault();event.stopImmediatePropagation();suppressUntil=0;}},{capture:true,signal});
  root.addEventListener('keydown',event=>{if(event.key==='Escape'&&drag){event.preventDefault();end({pointerId:drag.pointer},true);}},{signal});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&drag)end({pointerId:drag.pointer},true);},{signal});
  return {destroy(){disposed=true;cleanup();cancelAnimationFrame(measureFrame);observer.disconnect();abort.abort();}};
}
