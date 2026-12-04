import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRoom3D,dropSurfaces3D,surfaceDropPose3D,canPlaceAccessory3D,placeAccessory3D,collisionPairs3D} from '../src/room-3d-model.js';
function scene(){const m=normalizeRoom3D();for(const [id,item] of Object.entries(m.items)){item.visible=['bookcase','desk','teacup'].includes(id);item.parent=null;item.rotation=0;}Object.assign(m.items.teacup,{x:0,y:0,z:1.7});return m;}
test('A floor object can target a specific shelf directly, without first moving below it',()=>{
 const m=scene(),before=structuredClone(m),target=dropSurfaces3D(m,'teacup').find(t=>t.key==='bookcase:2');
 const pose=surfaceDropPose3D(m,'teacup',target,0,0);assert.equal(pose.y,1.53);assert.deepEqual(m,before,'Preview is not a model mutation');
 assert.equal(placeAccessory3D(m,'teacup',pose),true);assert.equal(m.items.teacup.parent,'bookcase');assert.equal(m.items.teacup.y,1.53);assert.deepEqual(collisionPairs3D(m),[]);
});
test('Visible top caps above three metres survive save normalization',()=>{
 const m=scene(),target=dropSurfaces3D(m,'teacup').find(t=>t.key==='bookcase:4'),pose=surfaceDropPose3D(m,'teacup',target,.3,target.maxZ);
 assert.equal(pose.y,3.02);assert.equal(placeAccessory3D(m,'teacup',pose),true);assert.deepEqual(normalizeRoom3D(m).items.teacup,m.items.teacup);
});
test('Rotated surfaces transform local placement into world coordinates and keep the entire object inside',()=>{
 const m=scene();m.items.desk.rotation=Math.PI/3;const target=dropSurfaces3D(m,'teacup').find(t=>t.parent==='desk');
 const pose=surfaceDropPose3D(m,'teacup',target,99,99),p=m.items.desk,dx=pose.x-p.x,dz=pose.z-p.z;
 assert.ok(Math.abs(dx*Math.cos(p.rotation)-dz*Math.sin(p.rotation)-target.maxX)<1e-8);
 assert.ok(Math.abs(dx*Math.sin(p.rotation)+dz*Math.cos(p.rotation)-target.maxZ)<1e-8);assert.equal(canPlaceAccessory3D(m,'teacup',pose),true);
});
test('Occupied targets reject the drop atomically; floor placement detaches the old parent',()=>{
 const m=scene();m.items.vase.visible=true;const target=dropSurfaces3D(m,'teacup').find(t=>t.parent==='desk');
 const pose=surfaceDropPose3D(m,'teacup',target,.5,0);Object.assign(m.items.vase,{x:pose.x,y:pose.y,z:pose.z,parent:'desk'});
 const before=structuredClone(m.items.teacup);assert.equal(placeAccessory3D(m,'teacup',pose),false);assert.deepEqual(m.items.teacup,before);
 Object.assign(m.items.teacup,{...pose,x:pose.x-.6});assert.equal(placeAccessory3D(m,'teacup',{...m.items.teacup,x:0,y:0,z:2,parent:null}),true);assert.equal(m.items.teacup.parent,null);
});
test('Hidden supports and low shelf clearances are not offered as drop targets',()=>{
 const m=scene();m.items.desk.visible=false;assert.equal(dropSurfaces3D(m,'teacup').some(t=>t.parent==='desk'),false);
 m.items.vase.visible=true;const shelves=dropSurfaces3D(m,'vase').filter(t=>t.parent==='bookcase');assert.deepEqual(shelves.map(t=>t.index),[],'The tall vase fits neither inner shelves nor the space below the ceiling');
});
