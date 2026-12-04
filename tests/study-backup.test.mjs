import test from 'node:test';
import assert from 'node:assert/strict';
import {makeStudyBackup,parseStudyBackup} from '../src/study-backup.js';
import {normalizeRoom3D} from '../src/room-3d-model.js';
import {normalizeRoomLife} from '../src/room-life.js';
const image='data:image/png;base64,aGVsbG8=';
const fixture=()=>({version:9,books:[{id:'book',title:'我的书',author:'作者',chapters:[{title:'第一章',text:'内容',content:[{tag:'p',children:[{tag:'text',text:'内容',start:0,end:2}]}]}],epub:{version:1,images:{cover:image},targets:{'c#':{chapter:0,offset:0}},notes:{},toc:[{title:'目录',chapter:0,offset:0,depth:0}]},location:{chapter:0,offset:1},cover:image}],notes:[{id:'note',title:'保留的笔记',body:'删书后仍保留',bookId:'deleted:old',quote:''}],highlights:[],bookmarks:[],settings:{light:65,roomView:'3d',lastBook:'book',reader:{theme:'night'},ambient:{track:'雨落窗边',volume:.25},password:'never-export',cookie:'secret'},profile:{name:'读者',bio:'',avatar:''},room3d:normalizeRoom3D(),roomLife:normalizeRoomLife(),roomBooksVersion:1,readingStats:{days:{'2026-12-01':{book:60000}},books:{book:{title:'我的书',cover:image}}},photos:{'wall-art':{src:image,x:.2,y:.7,zoom:1.3}},cinema:{items:[],lastOpened:''},token:'secret'});
test('portable backup preserves text, EPUB layout/images, orphan notes, photos, reading history and preferences but not credentials',()=>{
 const state=fixture(),backup=makeStudyBackup(state),restored=parseStudyBackup(backup.text).data;
 assert.deepEqual(restored.books,state.books);assert.deepEqual(restored.notes,state.notes);assert.deepEqual(restored.photos,state.photos);assert.deepEqual(restored.readingStats,state.readingStats);assert.equal(restored.settings.ambient.volume,.25);assert.equal(restored.settings.reader.theme,'night');assert(!backup.text.includes('never-export'));assert(!backup.text.includes('secret'));assert(!('token' in restored));
});
test('reject malformed, duplicate, future, prototype-polluting and invalid EPUB backups before replacement',()=>{
 const valid=JSON.parse(makeStudyBackup(fixture()).text);for(const corrupt of [f=>f.formatVersion=2,f=>f.data.version=999,f=>f.data.books.push(structuredClone(f.data.books[0])),f=>f.data.books[0].chapters=[],f=>f.data.books[0].location=null,f=>f.data.books[0].epub.toc=[null],f=>f.data.books[0].chapters[0].content=[{tag:'p',children:{}}]]){const file=structuredClone(valid);corrupt(file);assert.throws(()=>parseStudyBackup(JSON.stringify(file)));}
 assert.throws(()=>parseStudyBackup('{broken'));assert.throws(()=>parseStudyBackup(JSON.stringify(valid).replace('"version":9','"__proto__":{"polluted":true},"version":9')));assert.equal({}.polluted,undefined);
});
test('does not silently omit binary values in a JSON export',()=>{const state=fixture();state.books[0].unexpectedFile=new Blob(['book']);assert.throws(()=>makeStudyBackup(state),/不支持/);});
test('shelf display, placement and stored photos travel with a backup; pre-shelf archives still restore',()=>{
 const state=fixture();state.shelf={version:1,display:{book:'cover'},positions:{book:{row:2,x:8}},decor:[{id:'frame',kind:'oak-frame',row:1,x:3,stored:true,photo:{src:image,x:.3,y:.6,zoom:1.8}}]};
 const restored=parseStudyBackup(makeStudyBackup(state).text).data;assert.deepEqual(restored.shelf,state.shelf);assert.deepEqual(restored.room3d,parseStudyBackup(makeStudyBackup(fixture()).text).data.room3d);assert.deepEqual(restored.books,state.books);
 delete state.shelf;assert.deepEqual(parseStudyBackup(makeStudyBackup(state).text).data.shelf,{version:1,display:{},decor:[]});
});
