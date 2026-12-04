import {ROOM_BOOK_PREFIX,visibility3D,dropSurfaces3D,surfaceDropPose3D,canPlaceAccessory3D} from './room-3d-model.js';
import {resumeBook} from './room-life.js';

export function bookRoomId(model,bookId){return Object.keys(model.items).find(id=>model.items[id].bookId===bookId)||ROOM_BOOK_PREFIX+bookId;}
export function bookPlacement(model,bookId){
  const id=bookRoomId(model,bookId),item=model.items[id];return {id,item,status:item?.visible?'room':item?.hiddenBy?'stored':'shelf'};
}
export function reconcileRoomBooks(state){
  // Bind the old desk prop once. Later reading never changes that book's identity.
  const old=state.room3d.items['closed-book'];
  if(!state.roomBooksVersion){const book=resumeBook(state);if(book)old.bookId=book.id;else old.visible=false;state.roomBooksVersion=1;}
  const ids=new Set(state.books.map(b=>b.id)),seen=new Set();
  for(const [id,item] of Object.entries(state.room3d.items)){
    if(id!=='closed-book'&&!id.startsWith(ROOM_BOOK_PREFIX))continue;
    if(!ids.has(item.bookId)||seen.has(item.bookId)){
      if(id==='closed-book'){item.visible=false;item.hiddenBy=null;delete item.bookId;}
      else delete state.room3d.items[id];
    }else seen.add(item.bookId);
  }
  state.room3d.order=state.room3d.order.filter(id=>state.room3d.items[id]);
}
export function takeBook(model,book){
  const id=bookRoomId(model,book.id),old=model.items[id]?{...model.items[id]}:null;
  if(old?.visible)return {ok:true,id,existing:true};
  model.items[id]={...(old||{x:0,y:0,z:1.8,rotation:0,parent:null}),bookId:book.id,visible:true,hiddenBy:null};
  // Prefer open table/cabinet tops. Shelf interiors remain an explicit drag
  // target because their actual built-in books are checked by the drag preview.
  const tops=dropSurfaces3D(model,id).filter(s=>['desk','oak-desk','trestle-desk','side-table','drawer-unit'].includes(s.parent));
  for(const target of tops){
    const candidates=[];
    for(let x=target.minX;x<=target.maxX+.001;x+=.12)for(let z=target.minZ;z<=target.maxZ+.001;z+=.12)candidates.push({x,z});
    candidates.sort((a,b)=>a.x*a.x+a.z*a.z-b.x*b.x-b.z*b.z);
    for(const p of candidates){const pose=surfaceDropPose3D(model,id,target,p.x,p.z);if(canPlaceAccessory3D(model,id,pose)){Object.assign(model.items[id],pose);if(!model.order.includes(id))model.order.push(id);return {ok:true,id};}}
  }
  Object.assign(model.items[id],{x:old?.x||0,y:0,z:old?.z||1.8,parent:null,visible:false});
  if(visibility3D(model,id,true)){if(!model.order.includes(id))model.order.push(id);return {ok:true,id};}
  if(old)model.items[id]=old;else delete model.items[id];return {ok:false,message:'房间暂时放不下这本书，请先腾出一些空间'};
}
export function returnBook(model,bookId){
  const {item}=bookPlacement(model,bookId);if(!item)return;
  item.visible=false;item.hiddenBy=null;
}
export function placedBooks(model,books){
  return books.flatMap(book=>{const {id,item}=bookPlacement(model,book.id);return item?[{itemId:id,id:book.id,title:book.title,cover:book.cover||'',color:book.color||0}]:[];});
}
