import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const server=spawn('.venv/bin/python',['-B','tests/book-source-fixture.py'],{stdio:['ignore','pipe','pipe']});
let serverErrors='';server.stderr.on('data',data=>serverErrors+=data);
const port=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Fixture server did not start: '+serverErrors)),10000);
  server.stdout.once('data',data=>{clearTimeout(timer);resolve(Number(String(data).trim()));});
  server.once('exit',code=>{clearTimeout(timer);reject(new Error('Fixture server exited: '+code+' '+serverErrors));});
});
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];
page.on('pageerror',error=>errors.push(error.message));
const base='http://127.0.0.1:'+port;
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,g=db.transaction('data').objectStore('data').get('state');g.onsuccess=()=>{resolve(g.result);db.close();};};}));
const shelf=async()=>{await page.getByRole('button',{name:'书架',exact:true}).click();};
const find=async()=>{await page.getByRole('button',{name:'在线找书',exact:true}).click();await page.locator('.source-status, [data-search-action="disconnect"]').waitFor();};
const search=async(query='窗')=>{
  await page.getByRole('searchbox',{name:'书名或作者'}).fill(query);
  await page.getByRole('button',{name:'搜索',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.book-search-results')?.getAttribute('aria-busy')==='false');
};
const card=key=>page.locator(`[data-result-key="${key}"]`);
async function fit(){
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.ok(await page.locator('.book-search').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Inner scroll pane must not clip horizontal overflow');
  const field=page.locator('.book-search-field input');
  if(await field.count())assert.ok(await field.evaluate(n=>parseFloat(getComputedStyle(n).fontSize)>=16),'Prevent iPhone focus auto-zoom');
  const bad=await page.locator('.book-search button:visible').evaluateAll(nodes=>nodes.filter(n=>!n.disabled).map(n=>({text:n.textContent,r:n.getBoundingClientRect()})).filter(({r})=>r.height<43.9||r.width<43.9).map(({text,r})=>({text,w:r.width,h:r.height})));
  assert.deepEqual(bad,[]);
}
try{
  await page.goto(base);await page.locator('[data-room-3d][data-ready="true"]').waitFor();
  const initial=await saved();await shelf();await find();
  await page.getByRole('button',{name:'连接书源',exact:true}).waitFor();await fit();
  assert.equal(await page.locator('.discover-view .page-header h1').innerText(),'连接书源');
  assert.equal(await page.locator('.book-search-form,.book-search-results,.book-search-pagination,.book-search-footnote').count(),0,'Search UI must not appear before connecting');
  for(const width of [320,390,430]){await page.setViewportSize({width,height:844});await fit();}
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:'barden-v0151-connect.png'});
  await page.locator('[name="email"]').fill('reader@example.invalid');await page.locator('[name="password"]').fill('incorrect');
  await page.getByRole('button',{name:'连接书源',exact:true}).click();await page.getByRole('alert').waitFor();
  assert.equal(await page.locator('[name="password"]').inputValue(),'');
  assert.equal(await page.locator('.book-search-form').count(),0,'Failed connection stays on the connection screen');
  await page.locator('[name="email"]').fill('reader@example.invalid');await page.locator('[name="password"]').fill('test-only');
  await page.getByRole('button',{name:'连接书源',exact:true}).click();await page.getByRole('button',{name:'断开',exact:true}).waitFor();
  assert.equal(await page.locator('.book-source-connect').count(),0);assert.equal(await page.locator('.discover-view .page-header h1').innerText(),'在线找书');
  assert.equal(await page.locator('[data-book-search]').evaluate(n=>n.scrollTop),0);
  await page.screenshot({path:'barden-v0151-find.png'});
  await search();assert.equal(await page.locator('.book-search-card').count(),6);
  assert.equal(await page.locator('.book-result-info img').count(),0,'untrusted metadata is text');
  await page.waitForFunction(()=>document.querySelector('[data-result-key="1:test1"] .book-result-cover img')?.naturalWidth===32);
  assert.equal(await card('1:test1').locator('.book-result-cover img').evaluate(n=>getComputedStyle(n).objectFit),'contain');
  assert.equal(await card('2:test2').locator('.book-result-cover img').count(),0,'A failed cover keeps the title placeholder');
  assert.equal(await card('5:test5').locator('img').count(),0,'Book metadata cannot introduce image HTML');
  await page.screenshot({path:'barden-v0152-covers.png'});
  await page.screenshot({path:'barden-v014-book-search.png'});
  for(const width of [320,390,430]){await page.setViewportSize({width,height:844});await fit();}
  await page.setViewportSize({width:390,height:844});
  const longTitle='侯大利刑侦笔记7：并案侦破（刑侦、痕迹学、社会学、尸体解剖学、犯罪心理学的长篇书名）'.repeat(4);
  const titleToggle=card('2:test2').locator('.book-title-toggle');
  const previousTitle=await titleToggle.locator('span').textContent();
  await titleToggle.locator('span').evaluate((n,text)=>n.textContent=text,longTitle);
  const collapsed=await titleToggle.boundingBox();assert.ok(collapsed.height<56,'Long titles stay within two lines by default');
  await titleToggle.click();assert.equal(await titleToggle.getAttribute('aria-expanded'),'true');
  assert.ok((await titleToggle.boundingBox()).height>collapsed.height,'Full title is available on tap');
  await titleToggle.click();assert.equal(await titleToggle.getAttribute('aria-expanded'),'false');
  await fit();await titleToggle.locator('span').evaluate((n,text)=>n.textContent=text,previousTitle);
  console.log('PASS account form, safe metadata, search and mobile touch targets');

  await page.locator('[name="format"]').selectOption('txt');await search();assert.equal(await page.locator('.book-search-card').count(),3);
  await page.getByRole('button',{name:'下一页',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.book-result-heading')?.textContent.includes('第 2 页'));
  assert.equal(await page.getByRole('button',{name:'下一页',exact:true}).isDisabled(),true);
  await page.locator('[name="format"]').selectOption('');await search('无结果');assert.match(await page.locator('.book-search-empty').innerText(),/暂时没有找到/);
  await search('超时');assert.match(await page.getByRole('alert').innerText(),/超时/);
  await search();
  await card('4:test4').getByRole('button',{name:'下载并加入书架'}).click();await page.getByRole('alert').waitFor();assert.match(await page.getByRole('alert').innerText(),/额度/);assert.equal((await saved()).books.length,initial.books.length);
  await card('3:test3').getByRole('button',{name:'下载并加入书架'}).click();await page.getByRole('alert').waitFor();assert.equal((await saved()).books.length,initial.books.length);
  await card('6:test6').getByRole('button',{name:'下载并加入书架'}).click();await page.getByRole('button',{name:'取消导入'}).click();await page.waitForTimeout(1800);assert.equal((await saved()).books.length,initial.books.length);
  console.log('PASS filters, pagination, empty/error distinction, quota/corrupt downloads and cancellation without partial books');

  let downloads=0;page.on('request',r=>{if(r.url().endsWith('/api/books/download'))downloads++;});
  await card('1:test1').getByRole('button',{name:'下载并加入书架'}).click();
  await card('1:test1').getByRole('button',{name:'已在书架 · 阅读'}).waitFor();
  let state=await saved();assert.equal(state.books.length,initial.books.length+1);assert.ok(state.books.at(-1).chapters[0].text.includes('自行编写'));
  const savedCover=state.books.at(-1).cover;assert.ok(savedCover.startsWith('data:image/png;base64,'),'Imported cover is saved locally');
  assert.equal(state.books.at(-1).source.id,'zlibrary:1:test1');assert.equal(state.books.at(-1).fingerprint.length,64);
  await card('1:test1').getByRole('button',{name:'已在书架 · 阅读'}).click();await page.locator('[data-reader][data-ready="true"]').waitFor();
  assert.match(await page.locator('#reading-text').innerText(),/自行编写/);
  await page.getByRole('button',{name:'显示阅读工具'}).click();await page.locator('[data-reader-action="exit"]').click();await page.getByRole('button',{name:'断开',exact:true}).waitFor();
  assert.equal(downloads,1);
  await card('2:test2').getByRole('button',{name:'下载并加入书架'}).click();await card('2:test2').getByRole('button',{name:'已在书架 · 阅读'}).waitFor();
  assert.equal((await saved()).books.length,initial.books.length+2);
  console.log('PASS real HTTP download to EPUB/TXT parsing, IndexedDB import, reader opening and duplicate prevention');

  await page.reload();await page.locator('[data-room-3d][data-ready="true"]').waitFor();await shelf();
  await page.getByRole('button',{name:'阅读窗边的测试书',exact:true}).waitFor();
  await page.getByRole('button',{name:'摆放图书',exact:true}).click();
  const imported=(await saved()).books.find(b=>b.title==='窗边的测试书');
  assert.equal(imported.cover,savedCover);assert.equal(await page.locator(`[data-book-id="${imported.id}"] .room-book-cover img`).getAttribute('src'),savedCover);
  await page.locator(`[data-book-id="${imported.id}"]`).getByRole('button',{name:'放入书房：窗边的测试书'}).click();
  await page.locator('[data-room-3d][data-ready="true"]').waitFor();await page.getByRole('button',{name:'保存布置',exact:true}).click();
  await page.locator('[data-room-3d][data-ready="true"]').waitFor();
  state=await saved();assert.ok(Object.values(state.room3d.items).some(item=>item.bookId===imported.id&&item.visible));
  const roomCover=await page.evaluate(async()=>{const {placedBooks}=await import('/src/room-books.js');return new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{resolve(placedBooks(q.result.room3d,q.result.books).find(b=>b.title==='窗边的测试书').cover);db.close();};};});});assert.equal(roomCover,savedCover);
  const pixels=await page.evaluate(async({state,id})=>{const {createRoomScene}=await import('/src/room-3d-scene.js'),{placedBooks}=await import('/src/room-books.js'),world=createRoomScene(),books=placedBooks(state.room3d,state.books);world.sync(state.room3d);world.setLife({roomBooks:books,pins:[],audio:{}});const canvas=world.objects.get(books.find(b=>b.id===id).itemId).getObjectByName('book-cover').material.map.image;for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,30));const top=Array.from(canvas.getContext('2d').getImageData(256,60,1,1).data);if(top[0]===68){const bottom=Array.from(canvas.getContext('2d').getImageData(256,330,1,1).data);world.dispose();return {top,bottom};}}world.dispose();return null;},{state,id:imported.id});assert.deepEqual(pixels,{top:[68,106,83,255],bottom:[236,218,174,255]},'The 3D cover shows the image without a Barden title overlay');
  console.log('PASS source covers retain proportions, failed covers fall back, and imported covers persist for shelf and 3D placement');
  await shelf();await find();await page.getByRole('button',{name:'断开',exact:true}).waitFor();
  // Older source imports can fetch their original edition again to restore layout.
  await page.evaluate(id=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('data','readwrite'),s=t.objectStore('data'),q=s.get('state');q.onsuccess=()=>{const state=q.result,b=state.books.find(b=>b.id===id);delete b.epub;b.chapters=b.chapters.map(c=>({title:c.title,text:c.text}));s.put(state,'state');};t.oncomplete=()=>{db.close();resolve();};};}),imported.id);
  await page.reload();await page.locator('[data-room-3d][data-ready="true"]').waitFor();await shelf();await find();await page.getByRole('button',{name:'断开',exact:true}).waitFor();await search();
  await card('1:test1').getByRole('button',{name:'更新图文排版',exact:true}).click();await card('1:test1').getByRole('button',{name:'已在书架 · 阅读'}).waitFor();
  state=await saved();assert.equal(state.books.length,initial.books.length+2);assert.ok(state.books.find(b=>b.id===imported.id).epub);assert.ok(state.books.find(b=>b.id===imported.id).previousTextEdition);assert.ok(Object.values(state.room3d.items).some(item=>item.bookId===imported.id&&item.visible));
  console.log('PASS source layout-update action restores an old EPUB without duplicating its book or losing its 3D placement');
  const storage=await page.evaluate(()=>JSON.stringify(localStorage));assert.ok(!storage.includes('test-only'));
  assert.ok(!JSON.stringify(state).includes('test-only'));
  // An expired session returns to the prerequisite screen without leaking stale results.
  await page.route('**/api/books/search',route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({code:'login_required',error:'连接已失效，请重新连接书源。'})}),{times:1});
  await page.getByRole('searchbox',{name:'书名或作者'}).fill('失效后保留关键词');await page.getByRole('button',{name:'搜索',exact:true}).click();await page.getByRole('button',{name:'连接书源',exact:true}).waitFor();
  assert.equal(await page.locator('.book-search-form,.book-search-results,.book-search-card').count(),0);assert.equal(await page.locator('.discover-view .page-header h1').innerText(),'连接书源');
  await page.locator('[name="email"]').fill('reader@example.invalid');await page.locator('[name="password"]').fill('test-only');await page.getByRole('button',{name:'连接书源',exact:true}).click();await page.getByRole('button',{name:'断开',exact:true}).waitFor();
  assert.equal(await page.getByRole('searchbox',{name:'书名或作者'}).inputValue(),'失效后保留关键词');assert.equal(await page.locator('.book-source-connect').count(),0);
  await page.getByRole('button',{name:'断开',exact:true}).click();await page.getByRole('button',{name:'连接书源',exact:true}).waitFor();
  assert.equal(await page.locator('.book-search-form,.book-search-results').count(),0);
  await page.getByRole('button',{name:'返回',exact:true}).click();await page.getByRole('button',{name:'在线找书',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS separate connection and search screens, failed/expired sessions, retained query on reconnect, disconnect and return to shelf');
  console.log('PASS refresh persistence, downloaded book placement in 3D room, memory-session reconnect and disconnect');
}catch(error){await page.screenshot({path:'book-search-test-failure.png'});console.error(errors);throw error;}
finally{await browser.close();server.kill('SIGTERM');}
