import test from 'node:test';
import assert from 'node:assert/strict';
import {createStateWrites} from '../src/state-writes.js';
test('failed edit rolls back owned fields before any background save can copy them',async()=>{
  const state={books:['old'],settings:{lastBook:'old',volume:1}},writes=[];let release;
  const gate=new Promise(r=>release=r);let first=true;
  const controller=createStateWrites({getState:()=>state,save:async value=>{if(first){first=false;await gate;throw Error('disk full');}writes.push(structuredClone(value));}});
  const edit=controller.change(['books','settings.lastBook'],()=>{state.books=[];state.settings.lastBook='';});
  await Promise.resolve();state.settings.volume=.5;const automatic=controller.persist();release();
  await assert.rejects(edit,/disk full/);await automatic;assert.deepEqual(writes,[{books:['old'],settings:{lastBook:'old',volume:.5}}]);assert.equal(controller.busy,false);
});
test('queued edits start after rollback and preserve unrelated state',async()=>{
  const state={notes:[],books:['old']};let calls=0;
  const controller=createStateWrites({getState:()=>state,save:async()=>{if(++calls===1)throw Error('failed');}});
  const first=controller.change(['notes'],()=>state.notes.push('failed'));
  const second=controller.change(['notes'],()=>state.notes.push('saved'));
  await assert.rejects(first);await second;assert.deepEqual(state,{notes:['saved'],books:['old']});
});
