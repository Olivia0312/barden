import test from 'node:test';
import assert from 'node:assert/strict';
import {MusicOrder} from '../src/music-order.js';
const items=['a','b','c','d'].map(id=>({id}));
test('sequence stops at end; repeat replays naturally but lets manual navigation pass',()=>{
  const order=new MusicOrder('invalid');order.reset(items,'a');assert.equal(order.mode,'sequence');assert.equal(order.canPrevious,false);
  assert.equal(order.move(1,{ended:true}).id,'b');order.setMode('repeat');assert.equal(order.move(1,{ended:true}).id,'b');assert.equal(order.move(1).id,'c');
  order.move(1);assert.equal(order.canNext,false);assert.equal(order.move(1),null);assert.equal(order.move(1,{ended:true}).id,'d');order.setMode('sequence');assert.equal(order.move(1,{ended:true}),null);
});
test('shuffle does not repeat before covering other songs; previous follows actual playback history',()=>{
  const order=new MusicOrder('shuffle',()=>0);order.reset(items,'a');const heard=[order.move(1).id,order.move(1).id,order.move(1).id];assert.deepEqual(heard,['b','c','d']);
  assert.equal(order.move(-1).id,'c');assert.equal(order.move(1).id,'d');assert.notEqual(order.move(1).id,'d');
  order.reset(items.slice(0,1),'a');assert.equal(order.canNext,false);assert.equal(order.move(1),null);
});
test('queue extension includes new tracks and keeps navigation and index; empty and duplicate lists safe',()=>{
  const order=new MusicOrder('shuffle',()=>0);order.reset([...items,items[0]],'a');assert.equal(order.items.length,4);order.move(1);order.extend([{id:'e'}]);
  assert.equal(order.move(1).id,'c');assert.equal(order.move(1).id,'d');assert.equal(order.move(1).id,'e');
  order.reset([],'a');assert.equal(order.move(1),null);assert.equal(order.canPrevious,false);assert.equal(order.canNext,false);
});
