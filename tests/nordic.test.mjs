import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {NORDIC_CATALOG,NORDIC_CATEGORIES} from '../src/nordic-catalog.js';
import {normalizeRoom3D,visibility3D,snapshot3D,move3D,settle3D} from '../src/room-3d-model.js';

test('Exactly 20 distinct additions ship with self-contained GLB models and transparent PNG previews',()=>{
  assert.equal(NORDIC_CATALOG.length,20);assert.equal(new Set(NORDIC_CATALOG.map(item=>item.id)).size,20);
  for(const item of NORDIC_CATALOG){
    assert.ok(NORDIC_CATEGORIES.includes(item.category));
    const glb=readFileSync(new URL('../'+item.model,import.meta.url));
    assert.equal(glb.toString('utf8',0,4),'glTF');assert.equal(glb.readUInt32LE(4),2);assert.equal(glb.readUInt32LE(8),glb.length);
    const length=glb.readUInt32LE(12),json=JSON.parse(glb.toString('utf8',20,20+length));
    assert.ok(json.meshes.length>0&&json.nodes.length>1);assert.equal(json.buffers.length,1);assert.equal(json.buffers[0].uri,undefined);
    assert.ok(!json.images?.length,'Models must not require external image textures');
    const png=readFileSync(new URL('../'+item.thumbnail,import.meta.url));
    assert.equal(png.toString('ascii',1,4),'PNG');assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),512);assert.equal(png[25],6,'RGBA preview');
    assert.ok(png.length>4000,'Rendered preview must not be empty');
  }
});
test('Existing 3D layouts gain hidden library items while retaining every valid saved original transform',()=>{
  const before=normalizeRoom3D();for(const item of NORDIC_CATALOG)delete before.items[item.id];
  before.version=1;before.items.desk.x=2.1;before.items.armchair.rotation=-.1;before.items.vase.visible=false;
  const next=normalizeRoom3D(before);assert.equal(next.version,5);assert.equal(Object.keys(next.items).length,43);
  for(const id of Object.keys(before.items))assert.deepEqual(next.items[id],before.items[id]);
  for(const item of NORDIC_CATALOG)assert.equal(next.items[item.id].visible,false);
  assert.deepEqual(normalizeRoom3D(next),next,'Roundtrip must not re-add or move furniture');
});
test('New surfaces can support existing small objects and carry them when moved',()=>{
  const room=normalizeRoom3D();visibility3D(room,'oak-desk',true);
  Object.assign(room.items.vase,{x:room.items['oak-desk'].x,z:room.items['oak-desk'].z,y:1.28});settle3D(room,'vase');
  assert.equal(room.items.vase.parent,'oak-desk');assert.equal(room.items.vase.y,1.28);
  const original={...room.items.vase};move3D(room,'oak-desk',snapshot3D(room,'oak-desk'),-.2,0,0);
  assert.ok(Math.abs(room.items.vase.x-original.x+.2)<1e-8);
  visibility3D(room,'oak-desk',false);assert.equal(room.items.vase.visible,false);
  visibility3D(room,'oak-desk',true);assert.equal(room.items.vase.visible,true);
});
