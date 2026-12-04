import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatBrain,createCatNavigation} from '../src/room-cat-model.js';
import {normalizeRoom3D,FURNITURE_BY_ID} from '../src/room-3d-model.js';
const rng=(seed=42)=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function fixture(ids){const model=normalizeRoom3D();for(const [id,item] of Object.entries(model.items))item.visible=ids.includes(id);return model;}

test('Cat walks, runs, settles, sleeps in different reachable places and wakes without crossing furniture',()=>{
  const model=normalizeRoom3D(),before=structuredClone(model),cat=createCatBrain({random:rng()}),modes=new Set(),beds=[];cat.sync(model);
  let previous=cat.snapshot();
  for(let i=0;i<6000;i++){
    const now=cat.advance(.05);modes.add(now.mode);assert.ok(now.visible);assert.ok(cat.navigation().clear(now.x,now.z));assert.ok(cat.navigation().segment(previous,now));
    assert.ok(distance(previous,now)<=1.15*.05+.0001,'No jumps or tunnelling');
    if(previous.mode==='sleeping'&&now.mode==='sleeping')assert.equal(distance(previous,now),0);
    if(now.mode==='sleeping'&&previous.mode!=='sleeping')beds.push({x:now.x,z:now.z});previous=cat.snapshot();
  }
  assert.deepEqual([...modes].sort(),['idle','running','settling','sleeping','waking','walking']);assert.ok(beds.length>=3);assert.ok(beds.some(p=>distance(p,beds[0])>.5));assert.deepEqual(model,before);
});
test('Path search never chooses an unreachable destination across a wall of furniture',()=>{
  const model=fixture(['oak-desk']),def=FURNITURE_BY_ID['oak-desk'],old={...def};
  try{Object.assign(def,{w:8.4,d:.5,h:2});Object.assign(model.items['oak-desk'],{x:0,z:0,rotation:0});
    const nav=createCatNavigation(model),random=rng(7);assert.ok(nav.clear(0,2)&&nav.clear(0,-2));
    for(let i=0;i<20;i++){const path=nav.pathFrom({x:0,z:2},random);assert.ok(path.length);assert.ok(path.every(p=>p.z>.7));}
  }finally{Object.assign(def,old);}
});
test('Changed furniture invalidates routes and safely relocates a covered cat; a packed room never clips the cat',()=>{
  const model=fixture([]),cat=createCatBrain({random:rng(9)});cat.sync(model);cat.advance(.1);
  const old=cat.snapshot();Object.assign(model.items.armchair,{x:old.x,z:old.z,visible:true});cat.sync(model);assert.ok(cat.state.visible&&cat.navigation().clear(cat.state.x,cat.state.z));assert.ok(distance(cat.state,old)>.54);
  const def=FURNITURE_BY_ID['oak-desk'],backup={...def};
  try{Object.assign(def,{w:9,d:7,h:3});Object.assign(model.items['oak-desk'],{x:0,z:0,visible:true});cat.sync(model);assert.equal(cat.state.visible,false);cat.advance(100);assert.ok(Number.isFinite(cat.state.x));
    model.items['oak-desk'].visible=false;cat.sync(model);assert.ok(cat.state.visible&&cat.navigation().clear(cat.state.x,cat.state.z));
  }finally{Object.assign(def,backup);}
});
test('Pause and session restore retain sleep time and location without advancing a background clock',()=>{
  const model=normalizeRoom3D(),cat=createCatBrain({random:rng(4),initial:{x:.7,z:2,mode:'sleeping',remaining:20,sleep:1}});cat.sync(model);
  const before=cat.snapshot();cat.advance(300,false);assert.deepEqual(cat.snapshot(),before);
  const restored=createCatBrain({initial:before,random:rng(5)});restored.sync(model);assert.equal(restored.state.mode,'sleeping');assert.equal(restored.state.remaining,20);assert.equal(distance(restored.state,before),0);
  restored.advance(300);assert.ok(restored.state.remaining>=19.9,'Long frame delta is capped');
});
test('Rugs remain walkable while low accessories and rotated solid furniture block paths',()=>{
  const model=fixture(['rug','desk','teacup']);Object.assign(model.items.desk,{x:-2,z:0,rotation:Math.PI/4});Object.assign(model.items.teacup,{x:2,z:1,y:0,parent:null});
  const nav=createCatNavigation(model);assert.equal(nav.clear(0,1.5),true);assert.equal(nav.floor(0,1.5),.09);assert.equal(nav.clear(-2,0),false);assert.equal(nav.clear(2,1),false);
  model.items.teacup.y=1.33;assert.equal(createCatNavigation(model).clear(2,1),true);
});
