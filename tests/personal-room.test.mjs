import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBilibili,bilibiliPage,bilibiliPlayer,normalizeCinema,normalizePhotos,photoCrop,PERSONAL_FURNITURE} from '../src/personal-room.js';
import {normalizeRoom3D,visibility3D,collisionPairs3D,move3D} from '../src/room-3d-model.js';
test('official video and episode links become safe player URLs, preserving part',()=>{
  for(const input of ['BV1B7411m7LV','https://www.bilibili.com/video/BV1B7411m7LV/?p=3&other=value','https://m.bilibili.com/bangumi/play/ep123','av123']){
    const v=parseBilibili(input),url=new URL(bilibiliPlayer(v));assert.equal(url.origin,'https://player.bilibili.com');assert.equal(url.searchParams.get('autoplay'),'0');assert.deepEqual(parseBilibili(bilibiliPage(v)),v);
  }
  assert.equal(parseBilibili('分享视频 https://www.bilibili.com/video/BV1B7411m7LV/?p=3 看看吧').part,3);
  assert.equal(parseBilibili('https://player.bilibili.com/player.html?bvid=BV1B7411m7LV&p=2').part,2);
});
test('reject untrusted URLs, short links, channels and malformed IDs',()=>{
  for(const input of ['https://evil.com/video/BV1B7411m7LV','https://bilibili.com.evil.com/video/BV1B7411m7LV','https://evil@www.bilibili.com/video/BV1B7411m7LV','https://www.bilibili.com:4433/video/BV1B7411m7LV','javascript:alert(1)','https://b23.tv/abc','BVbad','https://www.bilibili.com/bangumi/play/ss123','https://www.bilibili.com/video/BV1B7411m7LVextra'])assert.throws(()=>parseBilibili(input));
});
test('normalize watchlist deduplicates, bounds user titles and discards corrupt entries',()=>{
  const video=parseBilibili('BV1B7411m7LV');const list=normalizeCinema({lastOpened:'unknown',items:[{...video,title:'x'.repeat(100)},video,null,{bvid:'bad'}]});
  assert.equal(list.items.length,1);assert.equal(list.items[0].title.length,80);assert.equal(list.lastOpened,'');
});
test('photo crop remains within source for portrait/landscape and zoom extremes',()=>{
  for(const [w,h] of [[1600,900],[800,1200]])for(const ratio of [.70/.95,.48/.36])for(const zoom of [1,3])for(const x of [0,.5,1])for(const y of [0,.5,1]){
    const c=photoCrop(w,h,ratio,{zoom,x,y});assert.ok(c.x>=0&&c.y>=0&&c.x+c.w<=w+.001&&c.y+c.h<=h+.001);assert.ok(Math.abs(c.w/c.h-ratio)<.0001);
  }
  assert.deepEqual(normalizePhotos({'wall-art':{src:'https://evil/img.jpg'}}),{});
});
test('new furnishings stay stored on upgrade, can be placed and collected without collisions',()=>{
  const room=normalizeRoom3D();const original=structuredClone(room);
  for(const def of PERSONAL_FURNITURE){assert.equal(room.items[def.id].visible,false);assert.ok(visibility3D(room,def.id,true));assert.deepEqual(collisionPairs3D(room),[]);assert.ok(visibility3D(room,def.id,false));}
  for(const [id,item] of Object.entries(original.items))if(!PERSONAL_FURNITURE.some(d=>d.id===id))assert.deepEqual(room.items[id],item);
});
