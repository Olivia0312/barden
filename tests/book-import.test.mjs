import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareBookFile,existingSourceBook,MAX_BOOK_BYTES} from '../src/book-import.js';
test('Network HTML, binary and unsupported formats never become a readable book',async()=>{
  for(const [name,text] of [['book.txt','<html>Login required</html>'],['book.txt','%PDF-1.7'],['book.txt','\0binary'],['book.pdf','content']]){
    await assert.rejects(prepareBookFile(new File([text],name)));
  }
});
test('UTF-8 and legacy Chinese text import correctly and content identity survives file renaming',async()=>{
  const a=await prepareBookFile(new File(['第一章 窗边\n原创测试文字'],'one.txt'));
  const b=await prepareBookFile(new File(['第一章 窗边\n原创测试文字'],'two.txt'));
  assert.equal(a.fingerprint,b.fingerprint);assert.equal(a.fingerprint.length,64);
  const legacy=await prepareBookFile(new File([new Uint8Array([0xd6,0xd0,0xce,0xc4])],'legacy.txt'));
  assert.equal(legacy.chapters[0].text,'中文');
});
test('Duplicate detection uses edition identity or bytes, not a matching title',()=>{
  const books=[{id:'a',title:'相同书名',source:{id:'source:edition:1'},fingerprint:'abc'}];
  assert.equal(existingSourceBook(books,'source:edition:1')?.id,'a');
  assert.equal(existingSourceBook(books,'source:edition:2','abc')?.id,'a');
  assert.equal(existingSourceBook(books,'source:edition:2','def'),undefined);
});
test('Oversized files are rejected before loading bytes',async()=>{
  let read=false;
  await assert.rejects(prepareBookFile({size:MAX_BOOK_BYTES+1,name:'large.txt',arrayBuffer(){read=true;}}));
  assert.equal(read,false);
});
