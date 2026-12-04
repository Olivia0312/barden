import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeShelf,shelfLayout,addShelfDecor,moveShelfDecor} from '../src/shelf-layout.js';
const books=Array.from({length:40},(_,i)=>({id:'b'+i}));
function noOverlap(layout){for(const a of layout.items)for(const b of layout.items)if(a!==b&&a.row===b.row)assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x,`${a.id} overlaps ${b.id}`);}
test('mixed covers, spines and decorations reflow without overlaps or losing book order',()=>{
 const shelf=normalizeShelf({},books);shelf.display.b0='cover';shelf.display.b6='cover';
 addShelfDecor(shelf,books,'globe','g');addShelfDecor(shelf,books,'oak-frame','f');
 assert.ok(moveShelfDecor(shelf,'g',0,0));noOverlap(shelfLayout(books,shelf));
 const layout=shelfLayout(books,shelf);assert.deepEqual(layout.items.filter(i=>i.type==='book').map(i=>i.id),books.map(b=>b.id));assert.equal(layout.items.find(i=>i.id==='b0').width,5);
 const before=structuredClone(shelf);assert.equal(moveShelfDecor(shelf,'f',0,1),false);assert.equal(moveShelfDecor(shelf,'f',-1,1),false);assert.equal(moveShelfDecor(shelf,'f',1,16),false);assert.deepEqual(shelf,before);
});
test('stored photo frames retain crop and identity when added back; stored objects reserve no space',()=>{
 const shelf=normalizeShelf({},books),frame=addShelfDecor(shelf,books,'oak-frame','photo');
 frame.photo={src:'data:image/png;base64,aGVsbG8=',x:.2,y:.7,zoom:1.4};frame.stored=true;
 assert.ok(!shelfLayout(books,shelf).items.some(i=>i.id==='photo'));
 const reloaded=normalizeShelf(shelf,books),restored=addShelfDecor(reloaded,books,'oak-frame','new-id');
 assert.equal(restored.id,'photo');assert.deepEqual(restored.photo,frame.photo);assert.equal(restored.stored,undefined);noOverlap(shelfLayout(books,reloaded));
});
test('normalizes absent and corrupt legacy shelf values without mutating input or existing books',()=>{
 assert.deepEqual(normalizeShelf(undefined,books),{version:1,display:{},decor:[]});
 const input={display:{b0:'cover',missing:'cover',b1:'bad'},decor:[{id:'a',kind:'globe',row:0,x:3},{id:'b',kind:'clock',row:0,x:4},{id:'a',kind:'plant'},{id:'evil',kind:'unknown'},null]};
 const copy=structuredClone(input),shelf=normalizeShelf(input,books);assert.deepEqual(input,copy);assert.deepEqual(shelf.display,{b0:'cover'});assert.equal(shelf.decor.length,2);noOverlap(shelfLayout(books,shelf));
});
test('book and ornament drags share a layout, retain free positions and swap without editing reading data',async()=>{
 const {moveShelfItem,setShelfBookDisplay}=await import('../src/shelf-layout.js');const source=structuredClone(books),shelf=normalizeShelf({},books);
 assert.ok(moveShelfItem(shelf,books,'book','b0',4,7));assert.deepEqual(shelf.positions.b0,{row:4,x:7});
 assert.ok(moveShelfItem(shelf,books,'book','b1',0,2));assert.deepEqual(shelf.positions.b1,{row:0,x:2});assert.deepEqual(shelf.positions.b2,{row:0,x:1});
 addShelfDecor(shelf,books,'globe','globe');assert.ok(moveShelfItem(shelf,books,'decor','globe',0,0));noOverlap(shelfLayout(books,shelf));
 const before=structuredClone(shelf);assert.equal(moveShelfItem(shelf,books,'book','b0',0,2),false);assert.deepEqual(shelf,before);
 setShelfBookDisplay(shelf,books,'b1','cover');noOverlap(shelfLayout(books,shelf));assert.equal(shelfLayout(books,shelf).items.find(i=>i.id==='b1').width,5);
 assert.deepEqual(normalizeShelf(shelf,books),shelf);assert.deepEqual(books,source);assert.deepEqual(shelf.positions.b0,{row:4,x:7});
});
test('actual cover proportions reserve enough room at each viewport without changing saved design',async()=>{
 const {shelfBookSize,setShelfBookDisplay,moveShelfItem}=await import('../src/shelf-layout.js');
 const books=[{id:'portrait',cover:'p'},{id:'square',cover:'s'},{id:'landscape',cover:'l'},{id:'spine'}];
 const shelf=normalizeShelf({display:{portrait:'cover',square:'cover',landscape:'cover'},positions:{portrait:{row:0,x:0},square:{row:0,x:5},landscape:{row:1,x:0}},decor:[{id:'frame',kind:'oak-frame',row:0,x:12}]},books),before=structuredClone(shelf);
 for(const rowWidth of [250,320,360]){
  const geometry={rowWidth,coverRatios:new Map([['p',.54],['s',1],['l',2.4]])},layout=shelfLayout(books,shelf,{geometry});noOverlap(layout);
  for(const item of layout.items.filter(d=>d.type==='book')){
   assert.ok(item.x+item.width<=16);assert.ok(item.pixels+1<=item.width*rowWidth/16+.001);
   assert.equal(shelfBookSize(books.find(b=>b.id===item.id),'spine',geometry).height,item.height);
   if(item.display==='cover')assert.ok(Math.abs((item.pixels-3)/item.height-geometry.coverRatios.get(books.find(b=>b.id===item.id).cover))<.0001);
  }
  assert.deepEqual(shelf,before,'Changing viewport only affects the view');
  const draft=structuredClone(shelf);setShelfBookDisplay(draft,books,'square','spine',geometry);setShelfBookDisplay(draft,books,'square','cover',geometry);
  assert.ok(moveShelfItem(draft,books,'book','square',4,0,geometry));noOverlap(shelfLayout(books,draft,{geometry}));
 }
});
