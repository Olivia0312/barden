import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTxt,paginate} from '../src/core.js';

test('TXT 章节后的普通句子不会被误作下一章',()=>{
  const text='第一章 风\n风吹过窗边。\n第二章 雨\n第二章内容。';
  const parsed=parseTxt(text,'小屋.txt');
  assert.equal(parsed.chapters.length,2);
  assert.equal(parsed.chapters[1].title,'第二章 雨');
  assert.equal(parsed.chapters[1].text,'第二章内容。');
});

test('分页后仍能读到每一章的全部文字',()=>{
  const chapters=[{title:'第一章',text:'甲'.repeat(620)},{title:'第二章',text:'乙'.repeat(700)}];
  const pages=paginate(chapters,550);
  assert.equal(pages.filter(page=>page.chapter==='第一章').flatMap(page=>page.paragraphs).join(''),'甲'.repeat(620));
  assert.equal(pages.filter(page=>page.chapter==='第二章').flatMap(page=>page.paragraphs).join(''),'乙'.repeat(700));
});
