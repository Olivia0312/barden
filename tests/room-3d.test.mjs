import test from 'node:test';
import assert from 'node:assert/strict';
import {FURNITURE_3D,FURNITURE_BY_ID,normalizeRoom3D,snapshot3D,restore3D,move3D,rotate3D,settle3D,visibility3D,footprint} from '../src/room-3d-model.js';

test('3D layout validates all 43 independent objects without mutating 2D data',()=>{
  const old={version:2,items:{desk:{x:1400,y:450}}},before=structuredClone(old),room=normalizeRoom3D();
  assert.equal(Object.keys(room.items).length,43);
  for(const def of FURNITURE_3D)assert.ok([room.items[def.id].x,room.items[def.id].y,room.items[def.id].z].every(Number.isFinite));
  assert.deepEqual(old,before);
  const broken=normalizeRoom3D({items:{desk:{x:Infinity,y:NaN,z:200,rotation:NaN,parent:'vase'},window:{rotation:90,z:4,y:90}}});
  assert.ok(Number.isFinite(broken.items.desk.x));assert.ok(broken.items.desk.z<3);
  assert.equal(broken.items.window.rotation,0);assert.equal(broken.items.window.z,-2.86);
});
test('Moving and rotating a desk carries its accessories; interrupted drags restore every transform',()=>{
  const room=normalizeRoom3D();for(const [id,item] of Object.entries(room.items))item.visible=['desk','vase','closed-book','desk-lamp'].includes(id);
  const original=structuredClone(room),snap=snapshot3D(room,'desk');
  move3D(room,'desk',snap,-.5,0,1);
  for(const id of ['desk','vase','closed-book','desk-lamp']){
    assert.ok(Math.abs(room.items[id].x-original.items[id].x+.5)<1e-8);
    assert.ok(Math.abs(room.items[id].z-original.items[id].z-1)<1e-8);
  }
  const distance=Math.hypot(room.items.vase.x-room.items.desk.x,room.items.vase.z-room.items.desk.z);
  rotate3D(room,'desk',Math.PI/2);
  assert.ok(Math.abs(Math.hypot(room.items.vase.x-room.items.desk.x,room.items.vase.z-room.items.desk.z)-distance)<1e-8);
  restore3D(room,snap);assert.deepEqual(room,original);
});
test('Small objects snap to real surfaces and detach when placed on the floor',()=>{
  const room=normalizeRoom3D(),vase=room.items.vase;visibility3D(room,'teacup',false);
  vase.x=room.items['side-table'].x;vase.z=room.items['side-table'].z;settle3D(room,'vase');
  assert.equal(vase.parent,'side-table');assert.equal(vase.y,.82);
  vase.x=.1;vase.z=2.4;settle3D(room,'vase');assert.equal(vase.parent,null);assert.equal(vase.y,0);
  const pos={...vase};move3D(room,'desk',snapshot3D(room,'desk'),-.5,0,0);assert.deepEqual(vase,pos);
});
test('Walls constrain hanging art; floors constrain rotated furniture and attached objects',()=>{
  for(const def of FURNITURE_3D){
    const room=normalizeRoom3D();for(const [id,item] of Object.entries(room.items))item.visible=id===def.id||item.parent===def.id;
    move3D(room,def.id,snapshot3D(room,def.id),100,100,100);rotate3D(room,def.id,Math.PI/2);
    const item=room.items[def.id],extent=footprint(def.id,item.rotation);
    assert.ok(item.x+extent.x<=4.2+.00001);assert.ok(item.z+extent.z<=3.00001);
    if(def.wall){assert.equal(item.z,-2.86);assert.ok(item.y+def.h<3.65);}
  }
});
test('Hiding furniture restores only attached objects that were previously visible',()=>{
  const room=normalizeRoom3D();visibility3D(room,'vase',false);visibility3D(room,'desk',false);
  assert.equal(room.items['desk-lamp'].visible,false);
  visibility3D(room,'desk',true);assert.equal(room.items['desk-lamp'].visible,true);assert.equal(room.items.vase.visible,false);
  visibility3D(room,'desk',false);visibility3D(room,'desk-lamp',true);
  assert.equal(room.items['desk-lamp'].parent,null);assert.equal(room.items['desk-lamp'].y,0);
});
