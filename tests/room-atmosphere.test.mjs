import test from 'node:test';
import assert from 'node:assert/strict';
import {ROOM_LAMPS,normalizeAtmosphere,atmosphereAt,sameAtmosphere} from '../src/room-atmosphere.js';
import {normalizeRoomLife,currentSceneValues,applyScene,sceneMatches} from '../src/room-life.js';
test('Every lamp has its own switch; old saves default to clock time without sharing state',()=>{
 assert.equal(ROOM_LAMPS.length,4);const a=normalizeAtmosphere(),b=normalizeAtmosphere();a.lamps['desk-lamp']=false;assert.equal(b.lamps['desk-lamp'],true);
 assert.deepEqual(Object.keys(a.lamps),ROOM_LAMPS.map(l=>l.id));assert.equal(a.mode,'clock');
 assert.equal(normalizeAtmosphere({lamps:{'desk-lamp':false}}).lamps['desk-lamp'],false);
});
test('Clock mode follows local time across midnight; manual time stays frozen',()=>{
 const clock=normalizeAtmosphere(),before=atmosphereAt(clock,new Date(2026,10,23,23,59)),after=atmosphereAt(clock,new Date(2026,10,24,0,1));
 assert.equal(before.time,'23:59');assert.equal(after.time,'00:01');
 assert.equal(atmosphereAt({mode:'manual',hour:14},new Date(2026,10,24,0,1)).hour,14);
});
test('Sunlight direction and warmth vary; night and rain have no direct sun',()=>{
 const morning=atmosphereAt({mode:'manual',hour:7.5}),noon=atmosphereAt({mode:'manual',hour:12.5}),evening=atmosphereAt({mode:'manual',hour:17.5});
 assert.ok(morning.sunlight>0&&noon.sunlight>morning.sunlight);assert.ok(morning.sunX<evening.sunX);assert.ok(evening.warmth>noon.warmth);
 assert.equal(atmosphereAt({mode:'manual',hour:22}).sunlight,0);assert.equal(atmosphereAt({mode:'manual',hour:14,weather:'rain'}).sunlight,0);
 for(let hour=0;hour<24;hour+=.25){const v=atmosphereAt({mode:'manual',hour});assert.ok(v.daylight>=0&&v.daylight<=1&&Number.isFinite(v.warmth));}
});
test('New settings normalize invalid data while preserving switches and motion preference',()=>{
 const a=normalizeAtmosphere({hour:Infinity,weather:'snow',mode:'invalid',motion:false,lamps:{'floor-lamp':false,'desk-lamp':'yes',unknown:false}});
 assert.equal(a.hour,14);assert.equal(a.weather,'clear');assert.equal(a.mode,'clock');assert.equal(a.motion,false);assert.equal(a.lamps['floor-lamp'],false);assert.equal(a.lamps['desk-lamp'],true);assert.equal(a.lamps.unknown,undefined);
 assert.ok(sameAtmosphere(a,structuredClone(a)));
});
test('Personal scenes retain every lamp, weather, time and motion without aliasing live state',()=>{
 const state={settings:{light:70,atmosphere:normalizeAtmosphere({mode:'manual',hour:17.5,weather:'rain',motion:false,lamps:{'desk-lamp':false}})},roomLife:normalizeRoomLife()};
 const scene={...currentSceneValues(state),id:'personal',name:'窗前'};state.settings.atmosphere.lamps['desk-lamp']=true;
 assert.equal(scene.atmosphere.lamps['desk-lamp'],false);applyScene(state,scene);assert.equal(sceneMatches(scene,state),true);
 state.settings.atmosphere.weather='clear';assert.equal(sceneMatches(scene,state),false);assert.equal(scene.atmosphere.weather,'rain');
});
test('Built-in night/day scenes migrate once while custom saved atmosphere choices win',()=>{
 const life=normalizeRoomLife();assert.equal(life.scenes[0].atmosphere.hour,22);assert.equal(life.scenes[0].atmosphere.weather,'rain');assert.equal(life.scenes[1].atmosphere.hour,14);
 life.scenes[0].atmosphere.hour=20;life.scenes[0].atmosphere.lamps['task-lamp']=false;
 assert.deepEqual(normalizeRoomLife(life),life);
});
