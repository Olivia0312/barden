import test from 'node:test';
import assert from 'node:assert/strict';
import {paginate} from '../src/core.js';
import {readingChapters,legacyLocations,migrateReading,searchReading,progressLocation,locationProgress,markedSegments,readerSettings} from '../src/reader-model.js';

test('Legacy pages migrate to exact chapter and text positions, including repeated chapter titles',()=>{
  const book={id:'a',page:2,chapters:[{title:'相同章节名',text:'甲'.repeat(700)+'\n乙'.repeat(30)},{title:'相同章节名',text:'丙'.repeat(1000)}]};
  const chapters=readingChapters(book),locations=legacyLocations(chapters),old=paginate(book.chapters,550);
  assert.equal(locations.length,old.length);
  for(let i=0;i<old.length;i++)assert.ok(chapters[locations[i].chapter].text.slice(locations[i].offset).startsWith(old[i].paragraphs[0]));
  migrateReading(book);assert.deepEqual(book.location,locations[2]);
});
test('Existing quotes and notes survive migration without attaching missing quotes elsewhere',()=>{
  const book={id:'a',page:1,chapters:[{title:'一',text:'甲'.repeat(550)+'需要保留的句子。'},{title:'二',text:'另一个章节'}]},marks=[{bookId:'a',page:1,quote:'需要保留的句子。'},{bookId:'a',page:0,quote:'另一个章节'}],notes=[{bookId:'a',page:1,quote:'',body:'我的笔记'}];
  migrateReading(book,marks,notes);
  assert.deepEqual(marks[0].anchor,{chapter:0,start:550,end:558});assert.equal(marks[1].anchor,undefined);assert.equal(notes[0].anchor.start,550);assert.equal(notes[0].body,'我的笔记');
});
test('Progress round trips across chapters and respects surrogate pairs',()=>{
  const chapters=readingChapters({chapters:[{title:'一',text:'甲乙丙丁'},{title:'二',text:'🌿一个下午'}]});
  for(const loc of [{chapter:0,offset:2},{chapter:1,offset:2},{chapter:1,offset:6}])assert.deepEqual(progressLocation(chapters,locationProgress(chapters,loc)),loc);
  assert.deepEqual(progressLocation(chapters,1),{chapter:1,offset:6});assert.notEqual(progressLocation(chapters,.5).offset,1);
});
test('Search treats punctuation literally, returns exact anchors and limits large result sets',()=>{
  const chapters=readingChapters({chapters:[{title:'一',text:'A+b [窗] 🌿 A+B'},{title:'二',text:'窗'.repeat(220)}]});
  assert.deepEqual(searchReading(chapters,'a+b').matches,[{chapter:0,start:0,end:3},{chapter:0,start:11,end:14}]);
  assert.equal(searchReading(chapters,'[窗]').matches.length,1);assert.equal(searchReading(chapters,'窗').matches.length,200);assert.equal(searchReading(chapters,'窗').truncated,true);
});
test('Overlapping and repeated highlights preserve every character without nested string replacement',()=>{
  const p={start:0,end:8,text:'窗边窗边下午午后'},segments=markedSegments(p,[{start:2,end:6,id:'a'},{start:4,end:8,id:'b'}]);
  assert.equal(segments.map(s=>s.text).join(''),p.text);assert.equal(segments[0].marks.length,0);assert.deepEqual(segments.find(s=>s.text==='下午').marks.map(m=>m.id),['a','b']);
});
test('Invalid saved settings normalize into supported, readable values',()=>{
  const settings=readerSettings({fontSize:200,theme:'unknown',mode:'broken',margin:-5});assert.equal(settings.fontSize,30);assert.equal(settings.theme,'paper');assert.equal(settings.mode,'pages');assert.equal(settings.margin,24);
});
