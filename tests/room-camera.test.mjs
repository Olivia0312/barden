import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCamera,closeupCamera,overviewCamera,cameraFrustum} from '../src/room-camera.js';
test('Legacy automatic camera migrates to close-up; editing remains overview',()=>{
 assert.equal(normalizeCamera({position:[9,8.4,12],target:[0,1.1,0],zoom:1}).framing,'portrait');
 assert.deepEqual(normalizeCamera(null,{editing:true}).position,overviewCamera().position);
});
test('Saved fixed camera and independent bookmark round trip without aliases',()=>{
 const value={...closeupCamera(),version:2,zoom:1.4,locked:true,bookmark:{...closeupCamera(),zoom:1.2}};
 const normalized=normalizeCamera(value);assert.deepEqual(normalized,value);
 normalized.position[0]=90;normalized.bookmark.target[0]=90;
 assert.notEqual(value.position[0],90);assert.notEqual(value.bookmark.target[0],90);
 assert.equal(normalizeCamera(value,{editing:true}).locked,false);
});
test('Malformed saved cameras cannot break the renderer',()=>{
 for(const position of [[NaN,2,3],[1,Infinity,3],[1,2],[1e6,2,3],null]){
  assert.deepEqual(normalizeCamera({version:2,position,target:[0,0,0],zoom:1}).position,closeupCamera().position);
 }
 assert.equal(normalizeCamera({...closeupCamera(),version:2,zoom:Infinity}).zoom,1);
 assert.equal(normalizeCamera({...closeupCamera(),version:2,zoom:999}).zoom,3.8);
 assert.deepEqual(normalizeCamera({version:2,position:[0,0,0],target:[0,0,0]}).position,closeupCamera().position);
});
test('Close-up preserves vertical framing across phones; overview preserves room width',()=>{
 for(const [w,h] of [[320,740],[390,844],[430,932],[844,390]]){
  const frame=cameraFrustum(w,h,'portrait');assert.ok(frame.right>frame.left);assert.ok(frame.top>frame.bottom);
  assert.ok(Math.abs((frame.right-frame.left)/(frame.top-frame.bottom)-w/h)<1e-8);
  const all=cameraFrustum(w,h,'overview');assert.equal(all.right-all.left,11.4);
 }
});
