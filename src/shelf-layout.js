import {normalizePhoto} from './personal-room.js';

export const SHELF_COLUMNS=16;
export const SHELF_DECOR=[
  {kind:'oak-frame',name:'胡桃木相框',width:4,asset:'refined/oak-frame.png',frame:{width:43,height:59},photoQuad:[[0.21889766557130502, 0.1906089612349397], [0.7582203007183228, 0.2028302413513829], [0.21889766557130502, 0.790427443915501]]},
  {kind:'globe',name:'地球仪',width:5,asset:'refined/globe.png'},
  {kind:'apollo-bust',name:'阿波罗雕像',width:5,asset:'refined/apollo-bust-v2.png'},
  // Existing personal decorations remain loadable and can be retrieved from storage.
  {kind:'brass-frame',name:'黄铜相框',width:4,asset:'brass-frame.svg',frame:{width:3,height:4},legacy:true},
  {kind:'vase',name:'陶瓷花瓶',width:3,asset:'vase.svg',legacy:true},
  {kind:'plant',name:'小盆栽',width:3,asset:'plant.svg',legacy:true},
  {kind:'clock',name:'座钟',width:4,asset:'clock.svg',legacy:true}
];
export const shelfDecorDefinition=kind=>SHELF_DECOR.find(item=>item.kind===kind);
const safeId=id=>typeof id==='string'&&id.length>0&&id.length<256&&!['__proto__','prototype','constructor'].includes(id);
const rowIndex=(value,max)=>Math.max(0,Math.min(max,Math.round(Number(value)||0)));
const overlaps=(a,b)=>a.row===b.row&&a.x<b.x+b.width&&b.x<a.x+a.width;
// Image measurements are view-local: resizing a shelf never rewrites saved positions.
export function shelfBookSize(book,display,geometry={}){
  const rowWidth=Math.max(1,geometry.rowWidth||320),ratio=geometry.coverRatios?.get(book.cover)||2/3;
  const shape=[...book.id].reduce((sum,c)=>sum+c.codePointAt(0),0);
  const height=Math.min(122+[0,17,7,30,22][shape%5],Math.max(1,rowWidth-4)/ratio);
  const pixels=display==='cover'?Math.min(rowWidth-1,height*ratio+3):rowWidth/SHELF_COLUMNS-1;
  return {height,pixels,width:display==='cover'?Math.min(SHELF_COLUMNS,Math.ceil((pixels+1)/rowWidth*SHELF_COLUMNS)):1};
}
export function normalizeShelf(value,books=[]){
  const display=Object.fromEntries(books.filter(b=>safeId(b.id)&&value?.display?.[b.id]==='cover').map(b=>[b.id,'cover']));
  const decor=[],seen=new Set(),maxRow=Math.ceil(books.length*5/SHELF_COLUMNS)+48;
  for(const raw of (Array.isArray(value?.decor)?value.decor:[]).slice(0,48)){
    const def=shelfDecorDefinition(raw?.kind);if(!def||!safeId(raw.id)||seen.has(raw.id))continue;seen.add(raw.id);
    let row=rowIndex(raw.row,maxRow),x=Math.max(0,Math.min(SHELF_COLUMNS-def.width,Math.round(Number(raw.x)||0)));
    while(!raw.stored&&decor.some(d=>!d.stored&&overlaps({...d,width:shelfDecorDefinition(d.kind).width},{row,x,width:def.width})))row=(row+1)%(maxRow+1);
    decor.push({id:raw.id,kind:def.kind,row,x,...(raw.stored?{stored:true}:{}),...(def.frame?{photo:normalizePhoto(raw.photo)}:{})});
  }
  const shelf={version:1,display,decor};
  const positions={};for(const book of books){const pos=value?.positions?.[book.id];
    if(safeId(book.id)&&pos&&Number.isFinite(pos.row)&&Number.isFinite(pos.x))positions[book.id]={row:rowIndex(pos.row,maxRow),x:Math.max(0,Math.min(SHELF_COLUMNS-1,Math.round(pos.x)))};
  }
  if(Object.keys(positions).length)shelf.positions=positions;
  return shelf;
}
// Explicit book positions belong to shelf design, not reading order or book content.
export function shelfLayout(books,shelf,{priorityBook='',geometry}={}){
  const occupancy=new Map(),items=[],placed=new Map();
  const cells=row=>{if(!occupancy.has(row))occupancy.set(row,new Array(SHELF_COLUMNS).fill(false));return occupancy.get(row);};
  const free=(row,x,width)=>row>=0&&x>=0&&x+width<=SHELF_COLUMNS&&!cells(row).slice(x,x+width).some(Boolean);
  const reserve=item=>{for(let x=item.x;x<item.x+item.width;x++)cells(item.row)[x]=true;};
  for(const decor of shelf.decor.filter(item=>!item.stored)){const item={...decor,type:'decor',width:shelfDecorDefinition(decor.kind).width};reserve(item);items.push(item);}
  const pinned=books.filter(book=>shelf.positions?.[book.id]);
  if(priorityBook)pinned.sort((a,b)=>(b.id===priorityBook?1:0)-(a.id===priorityBook?1:0));
  const pending=[];
  const size=book=>shelfBookSize(book,shelf.display[book.id],geometry);
  const place=(book,row,x)=>{const item={type:'book',id:book.id,row,x,...size(book),display:shelf.display[book.id]||'spine'};reserve(item);placed.set(book.id,item);};
  for(const book of pinned){const {row,x}=shelf.positions[book.id],{width}=size(book);if(free(row,x,width))place(book,row,x);else pending.push(book);}
  let cursor={row:0,x:0};
  for(const book of [...pending,...books.filter(book=>!shelf.positions?.[book.id])]){
    const {width}=size(book);let {row,x}=shelf.positions?.[book.id]||cursor;
    while(!free(row,x,width)){x++;if(x+width>SHELF_COLUMNS){row++;x=0;}}
    place(book,row,x);if(!shelf.positions?.[book.id])cursor={row,x:x+width};
  }
  for(const book of books)items.push(placed.get(book.id));
  return {items,rows:Math.max(3,...items.map(item=>item.row+1))};
}
const rememberBooks=layout=>Object.fromEntries(layout.items.filter(item=>item.type==='book').map(({id,row,x})=>[id,{row,x}]));
export function previewShelfMove(shelf,books,type,id,row,x,geometry){
  const layout=shelfLayout(books,shelf,{geometry}),item=layout.items.find(item=>item.type===type&&item.id===id);
  if(!item||!Number.isInteger(row)||row<0||row>10000||!Number.isInteger(x)||x<0||x+item.width>SHELF_COLUMNS)return null;
  if(type==='decor'&&!canMoveShelfDecor(shelf,id,row,x))return null;
  if(type==='book'&&layout.items.some(d=>d.type==='decor'&&overlaps(d,{row,x,width:item.width})))return null;
  const preview={...shelf,decor:shelf.decor.map(d=>({...d})),positions:rememberBooks(layout)};
  if(type==='decor')Object.assign(preview.decor.find(d=>d.id===id),{row,x});
  else{
    // Dropping an equal-width book onto another exchanges their places.
    const target=layout.items.find(d=>d.type==='book'&&d.id!==id&&d.row===row&&d.x===x&&d.width===item.width);
    if(target)preview.positions[target.id]={row:item.row,x:item.x};
    preview.positions[id]={row,x};
  }
  preview.positions=rememberBooks(shelfLayout(books,preview,{priorityBook:type==='book'?id:'',geometry}));return preview;
}
export function moveShelfItem(shelf,books,type,id,row,x,geometry){
  const preview=previewShelfMove(shelf,books,type,id,row,x,geometry);if(!preview)return false;
  shelf.decor=preview.decor;shelf.positions=preview.positions;return true;
}
export function setShelfBookDisplay(shelf,books,id,display,geometry){
  const current=shelfLayout(books,shelf,{geometry}).items.find(item=>item.type==='book'&&item.id===id);if(!current)return;
  shelf.positions=rememberBooks(shelfLayout(books,shelf,{geometry}));
  if(display==='cover')shelf.display[id]='cover';else delete shelf.display[id];
  shelf.positions[id].x=Math.min(current.x,SHELF_COLUMNS-shelfBookSize(books.find(book=>book.id===id),display,geometry).width);
  shelf.positions=rememberBooks(shelfLayout(books,shelf,{priorityBook:id,geometry}));
}
export function canMoveShelfDecor(shelf,id,row,x){
  const item=shelf.decor.find(d=>d.id===id),def=shelfDecorDefinition(item?.kind);
  return !!def&&Number.isInteger(row)&&row>=0&&row<=10000&&Number.isInteger(x)&&x>=0&&x+def.width<=SHELF_COLUMNS&&!shelf.decor.some(d=>d.id!==id&&!d.stored&&overlaps({...d,width:shelfDecorDefinition(d.kind).width},{row,x,width:def.width}));
}
export function moveShelfDecor(shelf,id,row,x){
  if(!canMoveShelfDecor(shelf,id,row,x))return false;Object.assign(shelf.decor.find(d=>d.id===id),{row,x});return true;
}
export function addShelfDecor(shelf,books,kind,id,geometry){
  const def=shelfDecorDefinition(kind),stored=shelf.decor.find(d=>d.kind===kind&&d.stored);if(!def||!safeId(id)||!stored&&shelf.decor.length>=48||shelf.decor.some(d=>d.id===id))return null;
  const layout=shelfLayout(books,shelf,{geometry});
  for(let row=0;row<=layout.rows;row++)for(let x=SHELF_COLUMNS-def.width;x>=0;x--){
    if(layout.items.some(item=>overlaps(item,{row,x,width:def.width})))continue;
    if(stored){Object.assign(stored,{row,x});delete stored.stored;return stored;}
    const item={id,kind,row,x,...(def.frame?{photo:null}:{})};shelf.decor.push(item);return item;
  }
  return null;
}
