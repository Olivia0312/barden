import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('barden-local-mode','yes');localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true}),shelf=()=>page.getByRole('heading',{name:'书架',exact:true}).waitFor();
async function fixture(count){
  // Covers and collection below are disposable fixtures in this isolated context.
  await page.evaluate(count=>new Promise(resolve=>{
    const request=indexedDB.open('reading-cottage-prototype',1);request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('data','readwrite'),store=tx.objectStore('data'),read=store.get('state');
      read.onsuccess=()=>{
        const state=read.result,original=state.books.find(b=>b.chapters)||{chapters:[{title:'第一章',text:'窗边的书页。'.repeat(100)}]},titles=['窗边来信','一间自己的小屋','雨停以后','灯下的纸页','缓慢的下午','留白练习','散步的人','海风与书'];
        const colors=[['#e7dfcb','#344c43'],['#344f55','#eee5cc'],['#e2d7b8','#7e503b'],['#b56349','#fff0d1'],['#d8dfca','#516348'],['#c4ccd0','#2e4656'],['#e9e0cc','#896a43'],['#665c53','#eee6d3']];
        state.books=Array.from({length:count},(_,i)=>{
          const title=titles[i%8],c=colors[i%8];
          const svg='<svg xmlns="http://www.w3.org/2000/svg" width="180" height="260"><rect width="180" height="260" fill="'+c[0]+'"/><circle cx="82" cy="204" r="64" fill="'+c[1]+'" opacity=".18"/><path d="M15 235 Q30 140 90 175 T180 150" fill="none" stroke="'+c[1]+'" opacity=".5"/><path d="M20 18H160M20 244H160" stroke="'+c[1]+'" opacity=".5"/><text x="92" y="38" font-family="serif" font-size="19" writing-mode="vertical-rl" fill="'+c[1]+'">'+title+'</text><text x="90" y="231" text-anchor="middle" font-family="serif" font-size="8" fill="'+c[1]+'">BARDEN</text></svg>';
          return {...original,id:'fixture-'+i,title,author:'Barden · 原创示例',cover:i%11===10?'':'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),color:i%8,lastRead:undefined,location:{chapter:0,offset:0}};
        });
        if(count){state.books[1].lastRead=Date.now();state.books[1].location={chapter:0,offset:120};state.settings.lastBook=state.books[1].id;state.room3d.items['closed-book'].bookId=state.books[0].id;}
        store.put(state,'state');
      };tx.oncomplete=()=>{db.close();resolve();};
    };
  }),count);
  await page.reload();await shelf();await page.locator('.spine-cover').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
}
async function capture(name){
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
  await page.waitForTimeout(200);
  await page.screenshot({path:'qa-v018/'+name+'.png',animations:'disabled'});
}
async function fits(){
  const geometry=await page.evaluate(()=>{
    const view=document.querySelector('.shelf-view'),scroller=document.querySelector('.shelf-scroll');
    return {overflow:document.documentElement.scrollWidth-innerWidth,view:view.scrollWidth-view.clientWidth,scroller:scroller.scrollWidth-scroller.clientWidth,
      small:[...view.querySelectorAll('button:not(.spine)')].filter(n=>{const r=n.getBoundingClientRect();return r.width<43.9||r.height<43.9;}).map(n=>n.textContent)};
  });
  assert.ok(geometry.overflow<=1&&geometry.view<=1&&geometry.scroller<=1,JSON.stringify(geometry));assert.deepEqual(geometry.small,[]);
}
try{
  await mkdir('qa-v018',{recursive:true});await page.goto((process.env.BARDEN_TEST_URL||'http://127.0.0.1:4173')+'/?view=shelf');await shelf();await fixture(36);
  for(const [width,height] of [[320,568],[390,844],[430,932],[1280,900]]){
    await page.setViewportSize({width,height});await fits();await page.locator('.shelf-scroll').evaluate(n=>n.scrollTop=0);
    const footer=await page.locator('.shelf-controls').boundingBox();assert.ok(footer.height<100,'Browsing tools stay compact');
    const rows=await page.locator('.shelf-controls button').evaluateAll(nodes=>nodes.map(n=>Math.round(n.getBoundingClientRect().y)));assert.equal(new Set(rows).size,1,'Browsing actions share one row');
    await capture('shelf-'+width);
    await button('管理').click();assert.equal(await page.locator('.shelf-controls,.shelf-resume,.manage-bar').count(),0);
    await page.locator('.spine').first().click();assert.equal(await button('封面').count(),0);assert.equal(await page.locator('.spine').first().getAttribute('aria-pressed'),'true');await fits();
    await capture('manage-'+width);await button('完成').click();
  }
  await page.setViewportSize({width:390,height:844});await button('进入笔记').click();await page.getByRole('heading',{name:'笔记',exact:true}).waitFor();await button('返回').click();await shelf();
  await button('继续阅读一间自己的小屋').click();await page.locator('[data-reader][data-ready=true]').waitFor();assert.equal(await page.locator('.reader-header h1').innerText(),'一间自己的小屋');await button('显示阅读工具').click();await button('返回').click();await shelf();
  await button('导入图书').click();await page.getByRole('heading',{name:'导入图书',exact:true}).waitFor();await button('关闭').click();
  await button('在线找书').click();await page.locator('[data-book-search]').waitFor();await button('返回').click();await shelf();
  await fixture(8);await capture('small-collection');
  await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,tx=db.transaction('data','readwrite'),store=tx.objectStore('data'),q=store.get('state');q.onsuccess=()=>{const s=q.result;s.books[1].title='很长的书名'.repeat(20);s.books[1].author='很长的作者名字'.repeat(15);store.put(s,'state');};tx.oncomplete=()=>{db.close();resolve();};};}));
  await page.reload();await shelf();await page.setViewportSize({width:320,height:568});await fits();await button('管理').click();await page.locator('.spine').nth(1).click();await fits();await capture('long-title-320');await button('完成').click();
  await fixture(0);assert.equal(await button('管理').isDisabled(),true);assert.equal(await button('设计书架').isEnabled(),true);assert.equal(await button('导入图书').isEnabled(),true);assert.equal(await button('在线找书').isEnabled(),true);assert.equal(await page.locator('.shelf-caption').count(),1);await fits();await capture('empty-320');
  assert.deepEqual(errors,[]);console.log('PASS compact shelf controls, cover and missing-cover fixtures, selected/taken books, resume and notes navigation, import/search entry, empty and long-title states, 320/390/430/1280 layouts');
}catch(error){await capture('failure');throw error;}finally{await browser.close();}
