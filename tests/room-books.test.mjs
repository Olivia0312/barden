import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRoom3D,collisionPairs3D,visibility3D,move3D,snapshot3D,dropSurfaces3D,surfaceDropPose3D,placeAccessory3D} from '../src/room-3d-model.js';
import {bookPlacement,reconcileRoomBooks,takeBook,returnBook,placedBooks} from '../src/room-books.js';
const fresh=()=>({room3d:normalizeRoom3D(),books:Array.from({length:8},(_,i)=>({id:'b'+i,title:'书 '+i,color:i,location:{chapter:2,offset:51},lastRead:100-i})),settings:{lastBook:'b0'},notes:[{id:'n',bookId:'b1',body:'保留'}]});
test('Upgrade binds the existing desk book once, preserving its pose and identity after another read',()=>{
 const s=fresh(),before={...s.room3d.items['closed-book']};reconcileRoomBooks(s);
 assert.deepEqual(s.room3d.items['closed-book'],{...before,bookId:'b0'});
 s.settings.lastBook='b1';reconcileRoomBooks(s);assert.equal(s.room3d.items['closed-book'].bookId,'b0');
 s.room3d=normalizeRoom3D(s.room3d);assert.equal(s.room3d.items['closed-book'].bookId,'b0');
});
test('Any imported book gets its own collision-safe physical instance; selecting again never duplicates it',()=>{
 const s=fresh();reconcileRoomBooks(s);
 for(const book of s.books){const r=takeBook(s.room3d,book);assert.equal(r.ok,true);assert.equal(s.room3d.items[r.id].bookId,book.id);assert.deepEqual(collisionPairs3D(s.room3d),[]);}
 assert.equal(placedBooks(s.room3d,s.books).length,8);
 const before=structuredClone(s.room3d);assert.equal(takeBook(s.room3d,s.books[4]).existing,true);assert.deepEqual(s.room3d,before);
 const restored=normalizeRoom3D(s.room3d);assert.deepEqual(collisionPairs3D(restored),[]);
 for(const book of s.books){const p=bookPlacement(restored,book.id);assert.equal(p.status,'room');assert.deepEqual(p.item,bookPlacement(s.room3d,book.id).item);}
});
test('Returning one book preserves its progress/notes and leaves every other book placed',()=>{
 const s=fresh();reconcileRoomBooks(s);takeBook(s.room3d,s.books[1]);takeBook(s.room3d,s.books[2]);
 const data=structuredClone({books:s.books,notes:s.notes}),other={...bookPlacement(s.room3d,'b2').item};
 returnBook(s.room3d,'b1');assert.equal(bookPlacement(s.room3d,'b1').status,'shelf');assert.deepEqual(bookPlacement(s.room3d,'b2').item,other);
 assert.deepEqual({books:s.books,notes:s.notes},data);assert.equal(takeBook(s.room3d,s.books[1]).ok,true);
 assert.equal(placedBooks(s.room3d,s.books).length,3);
});
test('Dynamic books use surface targets and travel with the parent, while a returned book stays on the shelf',()=>{
 const s=fresh();reconcileRoomBooks(s);const r=takeBook(s.room3d,s.books[1]);assert.equal(s.room3d.items[r.id].parent,'desk');
 const table=s.room3d.items['side-table'];visibility3D(s.room3d,'teacup',false);
 const target=dropSurfaces3D(s.room3d,r.id).find(t=>t.parent==='side-table');
 assert.equal(placeAccessory3D(s.room3d,r.id,surfaceDropPose3D(s.room3d,r.id,target,0,0)),true);
 const before={...s.room3d.items[r.id]},parent={...table};move3D(s.room3d,'side-table',snapshot3D(s.room3d,'side-table'),0,0,.1);
 assert.ok(Math.abs(s.room3d.items[r.id].z-before.z-(table.z-parent.z))<1e-8);
 visibility3D(s.room3d,'side-table',false);assert.equal(bookPlacement(s.room3d,'b1').status,'stored');
 returnBook(s.room3d,'b1');visibility3D(s.room3d,'side-table',true);assert.equal(bookPlacement(s.room3d,'b1').status,'shelf');
});
test('A decoration draft can be discarded without placing or returning a book in persisted state',()=>{
 const s=fresh();reconcileRoomBooks(s);const before=structuredClone(s),draft=structuredClone(s.room3d);
 takeBook(draft,s.books[1]);returnBook(draft,'b0');assert.deepEqual(s,before);
});
test('Removing a source cleans its room instance and never silently substitutes another book',()=>{
 const s=fresh();reconcileRoomBooks(s);takeBook(s.room3d,s.books[1]);const other=takeBook(s.room3d,s.books[2]).id;
 s.books=s.books.filter(b=>!['b0','b1'].includes(b.id));reconcileRoomBooks(s);
 assert.equal(s.room3d.items['closed-book'].visible,false);assert.equal(s.room3d.items['closed-book'].bookId,undefined);assert.equal(s.room3d.items['room-book:b1'],undefined);assert.equal(s.room3d.items[other].visible,true);
 s.settings.lastBook='b2';reconcileRoomBooks(s);assert.equal(s.room3d.items['closed-book'].visible,false);
});
test('An empty library migrates safely and a later import does not automatically appear in the room',()=>{
 const s=fresh();s.books=[];reconcileRoomBooks(s);s.books.push({id:'imported',title:'新书'});reconcileRoomBooks(s);
 assert.equal(bookPlacement(s.room3d,'imported').status,'shelf');assert.equal(s.room3d.items['closed-book'].visible,false);
 assert.equal(takeBook(s.room3d,s.books[0]).ok,true);assert.equal(bookPlacement(s.room3d,'imported').status,'room');
});
