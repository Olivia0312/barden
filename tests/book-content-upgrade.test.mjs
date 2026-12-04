import test from 'node:test';
import assert from 'node:assert/strict';
import {upgradeBookContent} from '../src/book-content-upgrade.js';
import {migrateReading} from '../src/reader-model.js';
test('Reimporting the same EPUB restores structure while preserving book identity, annotations and reading position',()=>{
 const book={id:'mine',chapters:[{title:'第一章',text:'标题\n喜欢的句子。\n别的内容。'}],location:{chapter:0,offset:3},source:{id:'edition-one'}};
 const state={highlights:[{bookId:'mine',quote:'喜欢的句子。',anchor:{chapter:0,start:3,end:9}}],notes:[{id:'note1',bookId:'mine',quote:'喜欢的句子。',body:'我的想法',anchor:{chapter:0,start:3,end:9}}],bookmarks:[{bookId:'mine',quote:'喜欢的句子。',location:{chapter:0,offset:3}}]};
 const parsed={chapters:[{title:'第一章',text:'标题\n\ufffc\n喜欢的句子。\n别的内容。',content:[]}],epub:{version:1,images:{}}};
 assert.deepEqual(upgradeBookContent(state,book,parsed),{upgraded:true,unresolved:0});assert.equal(book.id,'mine');assert.equal(book.source.id,'edition-one');assert.equal(book.location.offset,5);assert.deepEqual(state.notes[0].anchor,{chapter:0,start:5,end:11});assert.equal(state.notes[0].body,'我的想法');assert.equal(state.bookmarks[0].location.offset,5);assert.equal(book.previousTextEdition.location.offset,3);
 assert.equal(upgradeBookContent(state,book,parsed).upgraded,false);
});
test('An unmatched old annotation stays readable and never acquires a guessed new anchor',()=>{
 const book={id:'mine',chapters:[{title:'一',text:'旧内容'}],location:{chapter:0,offset:0}},note={bookId:'mine',body:'这条笔记必须留下',quote:'旧内容',anchor:{chapter:0,start:0,end:3}},state={notes:[note],highlights:[],bookmarks:[]};
 const result=upgradeBookContent(state,book,{chapters:[{title:'一',text:'全新的文字',content:[]}],epub:{version:1}});assert.equal(result.unresolved,1);assert.equal(note.body,'这条笔记必须留下');assert.equal(note.anchor,undefined);assert.ok(note.previousAnchor);migrateReading(book,state.highlights,state.notes);assert.equal(note.anchor,undefined);
});
