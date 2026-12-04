import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReadingStats,addReadingTime,dayReading,localDay,readingSummary,readingDuration,shiftMonth,monthDays,createReadingClock} from '../src/reading-stats.js';
test('real intervals split at local midnight and choose longest-read book, not latest opened',()=>{
  const stats=normalizeReadingStats(),start=new Date(2026,10,30,23,58).getTime();
  addReadingTime(stats,{id:'a',title:'A',cover:'a.jpg'},start,start+5*60000);
  addReadingTime(stats,{id:'b',title:'B',cover:'b.jpg'},start+5*60000,start+6*60000);
  assert.deepEqual(stats.days,{'2026-11-30':{a:120000},'2026-12-01':{a:180000,b:60000}});
  assert.equal(dayReading(stats,'2026-12-01').bookId,'a');assert.equal(dayReading(stats,'2026-12-01').total,240000);
  assert.deepEqual(readingSummary(stats,'2026-12-01'),{total:360000,days:2,today:240000});
  // A removed book retains its historical cover/title in stats.
  assert.deepEqual(normalizeReadingStats(JSON.parse(JSON.stringify(stats))),stats);
  assert.equal(stats.books.a.cover,'a.jpg');
});
test('clock excludes inactive panels/background and suspended intervals, resumes without double count',()=>{
  let wall=100000,mono=0,total=0;const clock=createReadingClock({record:(a,b)=>total+=b-a,now:()=>wall,monotonic:()=>mono});
  const advance=ms=>{wall+=ms;mono+=ms;};
  advance(1000);clock.setActive(true);advance(2200);clock.setActive(false);assert.equal(total,2200);
  advance(5000);clock.checkpoint();assert.equal(total,2200);clock.setActive(true);
  advance(3000);clock.checkpoint();advance(2000);clock.stop();clock.stop();assert.equal(total,7200);
  clock.setActive(true);advance(60000);clock.checkpoint();assert.equal(total,7200);
  advance(1000);clock.checkpoint();assert.equal(total,8200);
  wall+=60000;mono+=1000;clock.checkpoint();assert.equal(total,8200,'wall-clock jump ignored');
});
test('calendar handles leap years, Monday offset and year navigation; no invented history',()=>{
  assert.equal(monthDays('2024-02').days.length,29);assert.equal(monthDays('2026-02').days.length,28);
  assert.equal(monthDays('2026-11').offset,6);assert.equal(shiftMonth('2026-12',1),'2027-01');assert.equal(shiftMonth('2027-01',-1),'2026-12');
  assert.equal(localDay(new Date(2026,10,30,0,0)),'2026-11-30');
  assert.equal(readingDuration(0),'0 分钟');assert.equal(readingDuration(1000),'不足 1 分钟');assert.equal(readingDuration(3660000),'1 小时 1 分钟');
  const stats=normalizeReadingStats({days:{'2026-02-30':{a:20},'2026-11-30':{a:-2,b:NaN}},books:{}});
  assert.deepEqual(stats,{days:{},books:{}});assert.equal(readingSummary(stats).total,0);
});
