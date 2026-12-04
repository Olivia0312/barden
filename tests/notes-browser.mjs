import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true});
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
async function seed(empty=false){
  // This context has its own IndexedDB; never touch the user's open browser.
  await page.evaluate(empty=>new Promise(resolve=>{
    const request=indexedDB.open('reading-cottage-prototype',1);
    request.onsuccess=()=>{const db=request.result,tx=db.transaction('data','readwrite'),store=tx.objectStore('data'),read=store.get('state');
      read.onsuccess=()=>{const state=read.result,now=Date.now();
        state.books[0].title='窗边来信';
        const note=(id,title,body,quote,bookId,age)=>({id,title,body,quote,bookId,page:0,created:now-age*86400000,updated:now-age*86400000});
        state.notes=empty?[]:[
          note('book-1','给生活留一点空白','不必急着把每一个空隙填满。今天只读了几页，也很喜欢这段安静的时间。','书就在手边，她终于不必等到一个完整的下午。','demo-0',0),
          note('book-2','缓慢，也是一种节奏','把这句话留下，等下次着急的时候再读。','读到一句喜欢的话时，她没有急着把它变成道理，只是轻轻记下来。','demo-1',2),
          note('book-3','窗外的树影','原来熟悉的地方，也值得慢慢看。','','demo-0',4),
          note('thought-1','一个没有计划的下午','泡一杯茶，挪到窗边。\n阳光刚好落在翻开的那一页上。','','',0),
          note('thought-2','雨声里的小事','雨停了以后，楼下的树好像比昨天更绿了一些。想给书桌添一个小花瓶。','','',1),
          note('thought-3','想记住的颜色','旧书的米白、杯里的浅褐，还有傍晚的灰蓝。','','',3),
          {...note('edge-note','很长的笔记标题'.repeat(12),'LongTextWithoutSpaces'.repeat(80),'长摘录'.repeat(200),'deleted:old',5),bookTitle:'已经移除的书名'.repeat(30)},
          note('quote-only','一段摘录','','Room for REST and reading.','demo-0',6)
        ];store.put(state,'state');};tx.oncomplete=()=>{db.close();resolve();};};
  }),empty);
  await page.reload();await room();await button('笔记').click();
}
async function fits(){
  const layout=await page.evaluate(()=>{
    const view=document.querySelector('.notes-view'),list=document.querySelector('.notes-list');
    return {overflow:document.documentElement.scrollWidth-innerWidth,view:view.scrollWidth-view.clientWidth,list:list.scrollWidth-list.clientWidth,
      small:[...view.querySelectorAll('button')].filter(n=>{const r=n.getBoundingClientRect();return r.width<44||r.height<44;}).map(n=>n.textContent)};
  });
  assert.ok(layout.overflow<=1&&layout.view<=1&&layout.list<=1,JSON.stringify(layout));assert.deepEqual(layout.small,[]);
}
try{
  await mkdir('qa-v0173',{recursive:true});await page.goto('http://127.0.0.1:4173/?v=0.17.3');await room();await seed();
  assert.equal(await button('写随想').count(),0,'Book notes must not expose thought creation');
  for(const [width,height] of [[320,568],[390,844],[430,932]]){
    await page.setViewportSize({width,height});await button('读书笔记').click();await fits();
    await page.screenshot({path:'qa-v0173/book-notes-'+width+'.png'});
    const toolbarY=(await page.locator('.notes-toolbar').boundingBox()).y;
    await page.locator('.notes-list').evaluate(n=>n.scrollTop=n.scrollHeight);
    assert.equal((await page.locator('.notes-toolbar').boundingBox()).y,toolbarY,'Controls stay in place while notes scroll');await fits();
    if(width===320)await page.screenshot({path:'qa-v0173/long-note-320.png'});
    await button('随想').click();assert.equal(await button('写随想').count(),1);
    assert.equal(await page.locator('.notes-view .page-header [data-action="new-thought"]').count(),0);
    await fits();await page.screenshot({path:'qa-v0173/thoughts-'+width+'.png'});
  }
  await page.setViewportSize({width:390,height:844});await button('读书笔记').click();
  const input=page.locator('#note-search');await input.evaluate(n=>n.dataset.identity='search-stays-mounted');
  await input.fill('  窗边来信  ');assert.equal(await page.locator('.note-card').count(),3,'Search includes source book names');
  await input.fill('rest');assert.equal(await page.locator('.note-card').count(),1,'Search ignores case');
  assert.equal(await page.locator('.note-card p').count(),0,'Quote-only notes have no empty body block');
  await input.focus();await input.evaluate(n=>{
    n.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:''}));n.value='给生活';
    n.dispatchEvent(new InputEvent('input',{bubbles:true,data:'给生活',isComposing:true}));
    n.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'给生活'}));
  });
  assert.equal(await input.getAttribute('data-identity'),'search-stays-mounted');assert.equal(await input.evaluate(n=>document.activeElement===n),true);
  assert.equal(await page.locator('.note-card').count(),1);
  await input.fill('不存在的条目');await button('清除搜索').waitFor();await page.screenshot({path:'qa-v0173/search-empty.png'});
  await button('随想').click();await button('写随想').click();await page.locator('#note-title').fill('刚刚想到的');await page.locator('#note-body').fill('这张纸片应该回到随想里。');
  await page.screenshot({path:'qa-v0173/editor.png'});await button('保存').click();await page.locator('.notes-view').waitFor();
  assert.equal(await page.locator('.note-tabs .active').innerText(),'随想');assert.equal(await input.inputValue(),'');assert.match(await page.locator('.note-card').first().innerText(),/刚刚想到的/);
  await button('读书笔记').click();assert.equal(await button('写随想').count(),0);await button('随想').click();
  await page.locator('.note-card').first().click();assert.equal(await page.locator('#note-body').inputValue(),'这张纸片应该回到随想里。');await button('返回').click();
  await button('我的纸片墙').click();await page.getByRole('heading',{name:'我的纸片墙',exact:true}).waitFor();await button('关闭').click();assert.equal(await page.locator('.note-tabs .active').innerText(),'随想');
  await page.reload();await room();await button('笔记').click();await button('随想').click();assert.match(await page.locator('.note-card').first().innerText(),/刚刚想到的/);
  await seed(true);assert.match(await page.locator('.empty-state').innerText(),/还没有读书笔记/);assert.equal(await button('写随想').count(),0);
  await page.screenshot({path:'qa-v0173/empty-book-notes.png'});await button('随想').click();await fits();assert.equal(await button('写随想').count(),1);await page.screenshot({path:'qa-v0173/empty-thoughts.png'});
  assert.deepEqual(errors,[]);
  console.log('PASS category-scoped creation, save/edit/reload, board return, source/case/Chinese input search, empty and long notes, quote-only cards, 320/390/430 px layouts and touch targets');
}catch(error){await page.screenshot({path:'qa-v0173/failure.png'});throw error;}finally{await browser.close();}
