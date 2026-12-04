import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const ready=async()=>{await page.locator('[data-reader][data-ready="true"]').waitFor();await page.waitForTimeout(150);};
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,g=db.transaction('data').objectStore('data').get('state');g.onsuccess=()=>{resolve(g.result);db.close();};};}));
const settled=async()=>{await page.waitForTimeout(850);return saved();};
const close=()=>page.getByRole('button',{name:'关闭',exact:true}).click();
const tools=async()=>{if(await page.locator('[data-reader]').getAttribute('data-chrome')==='false')await page.getByRole('button',{name:'显示阅读工具'}).click();};
const open=async name=>{await tools();await page.getByRole('button',{name,exact:true}).click();await page.locator('.reader-sheet').waitFor();if(name==='排版')await page.getByRole('tab',{name:'文字',exact:true}).click();};
const choose=async label=>{await page.getByRole('tab',{name:['夜读','暖纸','素白','浅绿','上下滚动','左右翻页'].includes(label)?'页面':'文字',exact:true}).click();await page.getByRole('button',{name:label,exact:true}).click();};
const bookOf=s=>s.books.find(b=>b.title==='阅读器测试书');
async function chapter(index){await open('目录');await page.locator('[data-reader-action="chapter"]').nth(index).click();await ready();}
async function selectText(start,end,pIndex=0){
  await page.evaluate(({start,end,pIndex})=>{
    const p=document.querySelectorAll('#reading-text p[data-start]')[pIndex],walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);let n,at=0,a,b;
    while(n=walker.nextNode()){if(!a&&start<at+n.length)a={node:n,offset:start-at};if(end<=at+n.length){b={node:n,offset:end-at};break;}at+=n.length;}
    const range=document.createRange();range.setStart(a.node,a.offset);range.setEnd(b.node,b.offset);getSelection().removeAllRanges();getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));
  },{start,end,pIndex});
  await page.locator('.reader-selection:not([hidden])').waitFor();
}
async function controlsFit(){
  const invalid=await page.locator('[data-reader] button:visible').evaluateAll(nodes=>nodes.filter(n=>!n.disabled).map(n=>({label:n.getAttribute('aria-label'),r:n.getBoundingClientRect()})).filter(({r})=>r.width<43.9||r.height<43.9).map(({label,r})=>({label,w:r.width,h:r.height})));
  assert.deepEqual(invalid,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}
try{
  await page.goto('http://127.0.0.1:4173/');await page.locator('[data-room-3d][data-ready="true"]').waitFor();const initial=await saved();
  await page.getByRole('button',{name:'书架',exact:true}).click();await page.getByRole('button',{name:'导入图书'}).click();
  const paragraph='窗边的光。窗边的光。她把手机放远，翻开手边的一本书。生活不必总是被填满，也可以留下一点安静。🌿';
  const source='第一章 窗边\n'+Array.from({length:55},(_,i)=>paragraph+'这是第'+i+'段。').join('\n')+'\n第二章 午后\n'+('关于 [窗边] 与 A+B 的笔记。阳光穿过树叶。\n'.repeat(35))+'\n第三章 夜色\n'+('读到这里，可以休息一会。\n'.repeat(10));
  await page.locator('#book-file').setInputFiles({name:'阅读器测试书.txt',mimeType:'text/plain',buffer:Buffer.from(source)});await page.getByRole('button',{name:'放入书架'}).click();
  await page.getByRole('button',{name:'阅读阅读器测试书',exact:true}).click();await ready();await tools();await controlsFit();
  assert.ok(Number(await page.locator('[data-reader]').getAttribute('data-page-count'))>5);
  const bounds=await page.evaluate(()=>{
    const viewport=document.querySelector('.reader-viewport').getBoundingClientRect(),nodes=[...document.querySelectorAll('#reading-text p')],range=document.createRange();let outside=0;
    for(const p of nodes){range.selectNodeContents(p);for(const r of range.getClientRects())if(r.bottom>viewport.bottom+2||r.top<viewport.top-2)outside++;}
    return {outside,content:nodes.map(p=>p.textContent).join('\n')};
  });assert.equal(bounds.outside,0,'Page lines must fit vertically');assert.ok(bounds.content.includes('这是第54段。'));
  await page.screenshot({path:'barden-v010-reader.png'});
  await page.getByRole('button',{name:'下一页',exact:true}).click();assert.equal(await page.locator('[data-reader]').getAttribute('data-page'),'1');
  const beforeSettings=bookOf(await settled()).location;
  await open('排版');await page.getByRole('button',{name:'增大字号'}).click();await choose('夜读');await choose('舒展');await controlsFit();await close();await ready();
  const configured=await settled();assert.deepEqual(bookOf(configured).location,beforeSettings);assert.equal(configured.settings.reader.fontSize,21);assert.equal(await page.locator('[data-reader]').getAttribute('data-theme'),'night');
  await page.screenshot({path:'barden-v010-night.png'});
  await open('排版');await choose('暖纸');await close();await ready();
  await page.locator('.reader-viewport').click({position:{x:160,y:150}});await ready();assert.equal(await page.locator('.reader-header').isVisible(),false);await controlsFit();await page.screenshot({path:'barden-v010-immersive.png'});await page.getByRole('button',{name:'显示阅读工具'}).click();await ready();
  console.log('PASS actual viewport pagination, no text clipping, typography/night mode and immersive controls');

  await open('目录');assert.equal(await page.locator('.reader-toc-list [aria-current="location"]').count(),1);await page.getByRole('searchbox',{name:'搜索章节'}).fill('午后');assert.equal(await page.locator('[data-reader-action="chapter"]').count(),1);await page.locator('[data-reader-action="chapter"]').click();await ready();assert.equal(await page.locator('[data-reader]').getAttribute('data-chapter'),'1');
  await page.getByRole('button',{name:'添加书签',exact:true}).click();let bookmarked=await saved();assert.equal(bookmarked.bookmarks.length,1);
  await open('搜索');await page.getByRole('searchbox',{name:'搜索书中内容'}).fill('[窗边]');await page.locator('.reader-search-result').first().waitFor();assert.equal(await page.locator('.reader-search-result').count(),35);await page.locator('.reader-search-result').nth(20).click();await ready();assert.ok(await page.locator('.reader-search-hit').count());assert.ok(bookOf(await settled()).location.offset>200);
  await page.getByRole('button',{name:'返回跳转前',exact:true}).click();await ready();assert.deepEqual(bookOf(await settled()).location,{chapter:1,offset:0});
  console.log('PASS filtered TOC with one current chapter, literal search and jump-back');

  await open('目录');await page.getByRole('searchbox',{name:'搜索章节'}).fill('');await page.locator('[data-reader-action="chapter"]').first().click();await ready();
  await selectText(5,10);await page.getByRole('button',{name:'划线',exact:true}).click();await ready();
  let state=await settled(),mark=state.highlights.find(h=>h.bookId===bookOf(state).id);assert.deepEqual(mark.anchor,{chapter:0,start:5,end:10});assert.equal(mark.quote,'窗边的光。');
  assert.equal(await page.locator('#reading-text mark[data-highlight]').count(),1);assert.equal(await page.locator('#reading-text p').first().evaluate(p=>p.firstChild.textContent),'窗边的光。');
  await selectText(10,24);await page.getByRole('button',{name:'写批注',exact:true}).click();await page.locator('#note-body').fill('这是一条精确定位到原文的批注。');await page.getByRole('button',{name:'保存批注',exact:true}).last().click();await ready();
  state=await settled();const note=state.notes.find(n=>n.body==='这是一条精确定位到原文的批注。');assert.deepEqual(note.anchor,{chapter:0,start:10,end:24});
  await open('笔记');await page.getByRole('tab',{name:'批注',exact:true}).click();assert.match(await page.locator('.reader-record').first().innerText(),/精确定位/);await page.getByRole('button',{name:'编辑批注'}).click();await page.locator('#note-body').fill('修改后的批注');await page.getByRole('button',{name:'保存批注',exact:true}).last().click();await ready();
  await open('笔记');await page.getByRole('tab',{name:'划线',exact:true}).click();assert.equal(await page.locator('.reader-record').count(),2);await page.getByRole('button',{name:'移除划线'}).first().click();assert.equal(await page.locator('.reader-record').count(),1);await close();await ready();assert.equal((await saved()).notes.find(n=>n.id===note.id).body,'修改后的批注');
  console.log('PASS exact repeated-quote anchors, annotations/editing and independent highlight removal');

  await open('笔记');await page.getByRole('tab',{name:'书签',exact:true}).click();await page.locator('[data-reader-action="record-jump"]').first().click();await ready();assert.equal(await page.locator('[data-reader]').getAttribute('data-chapter'),'1');
  const originalBookmark=(await saved()).bookmarks[0];await open('排版');await choose('上下滚动');await close();await ready();
  await page.locator('.reader-viewport').evaluate(n=>n.scrollTop=350);await page.waitForTimeout(200);const scrollLocation=bookOf(await settled()).location;assert.ok(scrollLocation.offset>0);
  await open('排版');await choose('左右翻页');await close();await ready();assert.deepEqual(bookOf(await settled()).location,scrollLocation);
  await page.reload();await page.locator('[data-room-3d][data-ready="true"]').waitFor();await page.getByRole('button',{name:'书架',exact:true}).click();await page.getByRole('button',{name:'阅读阅读器测试书',exact:true}).click();await ready();await tools();assert.deepEqual(bookOf(await saved()).location,scrollLocation);assert.deepEqual((await saved()).bookmarks[0],originalBookmark);
  for(const width of [320,430,768]){await page.setViewportSize({width,height:844});await ready();await controlsFit();assert.deepEqual(bookOf(await settled()).location,scrollLocation);await open('排版');await controlsFit();await close();}
  await page.setViewportSize({width:390,height:844});await ready();
  const beforeTouch=await page.locator('[data-reader]').getAttribute('data-page'),rect=await page.locator('.reader-viewport').boundingBox(),cdp=await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:rect.x+rect.width-30,y:rect.y+200}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:rect.x+40,y:rect.y+200}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await ready();assert.notEqual(await page.locator('[data-reader]').getAttribute('data-page'),beforeTouch);
  const final=await settled();assert.deepEqual(final.room3d,initial.room3d);assert.deepEqual(errors,[]);console.log('PASS scroll/pages switch, resume after reload, bookmarks, responsive reflow and real touch swipe; no JS errors');

  // Cross-paragraph selection records canonical offsets, including the newline.
  await chapter(0);await page.evaluate(()=>{
    const ps=document.querySelectorAll('#reading-text p[data-start]'),a=ps[0],b=ps[1],wa=document.createTreeWalker(a,NodeFilter.SHOW_TEXT),wb=document.createTreeWalker(b,NodeFilter.SHOW_TEXT);let n,last;
    while(n=wa.nextNode())last=n;const first=wb.nextNode(),range=document.createRange();range.setStart(last,last.length-4);range.setEnd(first,5);getSelection().removeAllRanges();getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));
  });await page.locator('.reader-selection:not([hidden])').waitFor();await page.getByRole('button',{name:'划线',exact:true}).click();await ready();
  const crossState=await settled(),cross=crossState.highlights.at(-1);assert.match(cross.quote,/\n/);assert.equal(await page.locator('[data-highlight="'+cross.id+'"]').count(),2);
  // A focused progress slider must keep its native keyboard behavior.
  await page.locator('#reader-progress').focus();await page.keyboard.press('End');await ready();assert.equal(await page.locator('[data-reader]').getAttribute('data-chapter'),'2');assert.equal(await page.getByRole('button',{name:'下一页',exact:true}).isDisabled(),true);
  await page.locator('#reader-progress').focus();await page.keyboard.press('Home');await ready();assert.equal(await page.locator('[data-reader]').getAttribute('data-chapter'),'0');assert.equal(await page.getByRole('button',{name:'上一页',exact:true}).isDisabled(),true);
  await open('排版');await page.locator('.reader-font-range').fill('30');await page.locator('.reader-font-range').dispatchEvent('change');await choose('宽');await page.screenshot({path:'barden-v010-settings.png'});await close();await ready();
  for(const size of [{width:320,height:640},{width:844,height:390}]){
    await page.setViewportSize(size);await ready();await controlsFit();
    const clipped=await page.evaluate(()=>{const viewport=document.querySelector('.reader-viewport').getBoundingClientRect(),range=document.createRange();let clipped=0;for(const p of document.querySelectorAll('#reading-text p')){range.selectNodeContents(p);for(const r of range.getClientRects())if(r.bottom>viewport.bottom+2||r.top<viewport.top-2)clipped++;}return clipped;});assert.equal(clipped,0,'Large type must fit short and landscape pages');
  }
  await page.setViewportSize({width:390,height:844});await ready();await open('排版');await page.getByRole('button',{name:'恢复默认排版'}).click();await close();await ready();
  // Visit every actual page; no repeated first-page offsets or skipped chapters.
  const seen=[];
  for(let i=0;i<100;i++){
    seen.push([Number(await page.locator('[data-reader]').getAttribute('data-chapter')),Number(await page.locator('[data-reader]').getAttribute('data-page'))]);
    if(await page.getByRole('button',{name:'下一页',exact:true}).isDisabled())break;
    await page.getByRole('button',{name:'下一页',exact:true}).click();await ready();
  }
  assert.equal(new Set(seen.map(x=>x.join(':'))).size,seen.length);assert.equal(seen.at(-1)[0],2);assert.ok(seen.length>15);assert.deepEqual(errors,[]);
  console.log('PASS multi-paragraph anchors, keyboard scrubbing, maximum type in landscape and sequential reading through the end');
}catch(e){await page.screenshot({path:'reader-test-failure.png'});console.log('ERRORS',errors);throw e;}finally{await browser.close();}
