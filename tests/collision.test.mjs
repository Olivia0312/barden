import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRoom3D,collisionPairs3D,move3D,rotate3D,settle3D,visibility3D,snapshot3D,FURNITURE_3D,FURNITURE_BY_ID} from '../src/room-3d-model.js';
function fixture(ids){const m=normalizeRoom3D();for(const [id,item] of Object.entries(m.items)){item.visible=ids.includes(id);item.parent=null;item.hiddenBy=null;item.rotation=0;}return m;}
const clean=m=>assert.deepEqual(collisionPairs3D(m),[]);
test('Natural depth replaces legacy layers; valid placements and inventory survive normalization',()=>{
 const model=normalizeRoom3D(),old=structuredClone(model);old.version=4;old.occlusion='layers';old.order.reverse();
 const next=normalizeRoom3D(old);assert.equal(next.version,5);assert.equal(next.occlusion,'depth');assert.deepEqual(next.items,model.items);assert.deepEqual(next.order,old.order);clean(next);
 assert.deepEqual(normalizeRoom3D(next),next);
});
test('Legacy intersections relocate only conflicting groups; attachments stay with the furniture',()=>{
 const model=normalizeRoom3D(),bookshelf={...model.items.bookcase},desk={...model.items.desk};
 Object.assign(model.items['record-player'],{x:bookshelf.x,z:bookshelf.z});
 const repaired=normalizeRoom3D(model);clean(repaired);assert.deepEqual(repaired.items.bookcase,bookshelf);assert.deepEqual(repaired.items.desk,desk);
 assert.equal(repaired.items['record-player'].visible,true);assert.notDeepEqual(repaired.items['record-player'],model.items['record-player']);assert.deepEqual(normalizeRoom3D(repaired),repaired);
});
test('Fast drags stop before another solid rather than tunnelling to free space behind it',()=>{
 const m=fixture(['bookcase','record-player']);Object.assign(m.items.bookcase,{x:0,z:-.8});Object.assign(m.items['record-player'],{x:0,z:1.8});const origin=snapshot3D(m,'record-player');clean(m);
 assert.equal(move3D(m,'record-player',origin,0,0,-4),false);clean(m);assert.ok(m.items['record-player'].z > -.8+.37+.335);
 assert.equal(move3D(m,'record-player',snapshot3D(m,'record-player'),2,0,0),true);clean(m);
});
test('Rotation checks the swept corners, even if a half turn would finish in a clear pose',()=>{
 const m=fixture(['desk','drawer-unit']);Object.assign(m.items.desk,{x:0,z:0});Object.assign(m.items['drawer-unit'],{x:1,z:1});clean(m);
 const before=structuredClone(m.items);assert.equal(rotate3D(m,'desk',Math.PI),false);assert.deepEqual(m.items,before);
 m.items['drawer-unit'].visible=false;assert.equal(rotate3D(m,'desk',Math.PI),true);clean(m);
});
test('Accessories snap onto surfaces and follow their parent without blocking the surface',()=>{
 const m=fixture(['desk','vase','teacup']);Object.assign(m.items.desk,{x:0,z:0});Object.assign(m.items.vase,{x:.6,y:1.33,z:0});Object.assign(m.items.teacup,{x:-.6,y:1.33,z:0});
 assert.equal(settle3D(m,'vase'),true);assert.equal(settle3D(m,'teacup'),true);assert.equal(m.items.vase.parent,'desk');assert.equal(m.items.teacup.parent,'desk');clean(m);
 const original=snapshot3D(m,'desk');assert.equal(move3D(m,'desk',original,0,0,1),true);assert.equal(m.items.vase.z,1);clean(m);
 assert.equal(rotate3D(m,'desk',Math.PI/12),true);clean(m);
 const cup={...m.items.teacup};assert.equal(move3D(m,'teacup',snapshot3D(m,'teacup'),m.items.vase.x-cup.x,0,m.items.vase.z-cup.z),false);assert.deepEqual(m.items.teacup,cup);
});
test('Rugs can lie beneath furniture; bookcase shelf support respects available headroom',()=>{
 const m=fixture(['bookcase','teacup','rug']);Object.assign(m.items.bookcase,{x:0,z:0});Object.assign(m.items.teacup,{x:.3,z:0,y:.85});
 assert.equal(settle3D(m,'teacup'),true);assert.equal(m.items.teacup.parent,'bookcase');assert.equal(m.items.teacup.y,.85);clean(m);
});
test('A stored object finds an empty spot when its old position is occupied',()=>{
 const m=fixture(['armchair']);Object.assign(m.items.armchair,{x:0,z:0});Object.assign(m.items['record-player'],{x:0,z:0,visible:false});
 assert.equal(visibility3D(m,'record-player',true),true);assert.ok(m.items['record-player'].visible);clean(m);
 assert.ok(Math.hypot(m.items['record-player'].x,m.items['record-player'].z)>1);
});
test('A full room rejects placement atomically and keeps the item in storage',()=>{
 const m=fixture(['oak-desk']),def=FURNITURE_BY_ID['oak-desk'],original={...def};Object.assign(m.items['oak-desk'],{x:0,z:0});Object.assign(def,{w:8.3,d:5.9,h:3.6});
 const before=structuredClone(m);
 try{assert.equal(visibility3D(m,'record-player',true),false);assert.deepEqual(m,before);}finally{Object.assign(def,original);}
});
test('Sequential library additions either find clear positions or remain stored without damaging the room',()=>{
 const m=normalizeRoom3D();for(const def of FURNITURE_3D.filter(d=>d.library)){const before=snapshot3D(m,def.id),placed=visibility3D(m,def.id,true);clean(m);if(!placed)assert.deepEqual(snapshot3D(m,def.id),before);}
 assert.deepEqual(normalizeRoom3D(m),m);
});
