import {normalizeAtmosphere} from '../src/room-atmosphere.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRoomLife,normalizeScene,applyScene,sceneMatches,resumeBook,pinSource,pinView} from '../src/room-life.js';
const fresh=()=>({books:[{id:'a',title:'窗边',page:0,chapters:[{title:'第一章',text:'窗边有一束光。慢慢读。'}]}],notes:[{id:'n',bookId:'a',quote:'窗边有一束光。',body:'我的想法',title:'留白',page:0}],highlights:[],settings:{light:80,lastBook:'a',reader:{fontSize:25,font:'sans',theme:'paper'},ambient:{track:'',volume:.4}},roomLife:normalizeRoomLife()});
test('Scenes restore their sound, light and paper without changing typography or book position',()=>{
  const s=fresh();s.books[0].location={chapter:0,offset:8};const scene=s.roomLife.scenes[0];applyScene(s,scene);
  assert.equal(s.settings.light,35);assert.equal(s.settings.reader.theme,'night');assert.equal(s.settings.reader.fontSize,25);assert.equal(s.settings.reader.font,'sans');assert.deepEqual(s.books[0].location,{chapter:0,offset:8});assert.equal(sceneMatches(scene,s),true);s.settings.ambient.track='';assert.equal(sceneMatches(scene,s),false);
});
test('Pinning references the actual note, resolves its original text and reflects later edits',()=>{
  const s=fresh();assert.equal(pinSource(s,'note','n','pin-1').ok,true);const pin=s.roomLife.pins[0];let v=pinView(s,pin);assert.deepEqual(v.location,{chapter:0,offset:0});assert.equal(v.quote,'窗边有一束光。');
  s.notes[0].body='修改后的想法';v=pinView(s,pin);assert.equal(v.body,'修改后的想法');assert.equal(pinSource(s,'note','n','duplicate').existing,true);assert.equal(s.roomLife.pins.length,1);
});
test('Removing a source or its book preserves pinned paper without redirecting to another book',()=>{
  const s=fresh();pinSource(s,'note','n','pin-1');s.notes=[];assert.equal(pinView(s,s.roomLife.pins[0]).quote,'窗边有一束光。');s.books=[];
  const pin=pinView(s,s.roomLife.pins[0]);assert.equal(pin.location,null);assert.equal(pin.bookTitle,'窗边');assert.equal(pin.missingBook,true);
});
test('Thoughts have no invented text location; a full board rejects only the new paper',()=>{
  const s=fresh();s.notes=Array.from({length:7},(_,i)=>({id:'n'+i,title:'随想',body:'想法 '+i}));
  for(let i=0;i<6;i++)assert.equal(pinSource(s,'note','n'+i,'p'+i).ok,true);
  const before=structuredClone(s.roomLife.pins);assert.equal(pinSource(s,'note','n6','p6').ok,false);assert.deepEqual(s.roomLife.pins,before);assert.equal(pinView(s,before[0]).location,null);
});
test('Saved scenarios and pins survive normalization, including an intentionally empty collection',()=>{
  assert.deepEqual(normalizeRoomLife({scenes:[],pins:[]}).scenes,[]);const s=fresh();pinSource(s,'note','n','p');s.roomLife.activeSceneId='rainy-night';assert.deepEqual(normalizeRoomLife(s.roomLife),s.roomLife);
  assert.deepEqual(normalizeScene({id:'x',light:300,volume:-1,theme:'bogus',track:'unknown'}),{id:'x',name:'我的时光',light:100,volume:0,theme:'paper',track:'',atmosphere:normalizeAtmosphere()});
});
test('Resume book follows the last reading choice and handles a removed or empty library',()=>{
  const s=fresh();s.books.push({id:'b',lastRead:100});assert.equal(resumeBook(s).id,'a');s.settings.lastBook='b';assert.equal(resumeBook(s).id,'b');s.books.pop();assert.equal(resumeBook(s).id,'a');s.books=[];assert.equal(resumeBook(s),null);
});
