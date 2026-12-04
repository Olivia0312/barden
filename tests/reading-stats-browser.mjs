import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true});
async function saved(){return page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{resolve(q.result);db.close();};};}));}
const total=s=>Object.values(s.readingStats.days).flatMap(Object.values).reduce((a,b)=>a+b,0);
try{
  await mkdir('qa-v023',{recursive:true});await page.goto('http://127.0.0.1:4173/?view=profile&v=0.23.0');await page.locator('.profile-view').waitFor();
  assert.equal(await page.locator('[data-reading-total]').innerText(),'0 分钟');assert.equal(await page.locator('.reading-day.has-reading').count(),0);
  await button('藏书').click();await page.locator('.spine').first().click();await page.locator('[data-reader][data-ready=true]').waitFor();await page.bringToFront();
  await page.waitForTimeout(1200);await button('显示阅读工具').click();await button('目录').click();await page.locator('.reader-sheet').waitFor();
  const first=total(await saved());assert.ok(first>=1100&&first<6000,`foreground time ${first}`);
  await page.waitForTimeout(1200);await button('关闭').click();await button('目录').click();assert.ok(Math.abs(total(await saved())-first)<250,'TOC time excluded');await button('关闭').click();
  // Simulate background visibility on this isolated page only; real focus is used above.
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});const beforeHidden=total(await saved());
  await page.waitForTimeout(1000);await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForTimeout(600);await button('返回').click();await page.locator('.shelf-view').waitFor();let after=total(await saved());for(let i=0;i<20&&after===beforeHidden;i++){await page.waitForTimeout(50);after=total(await saved());}assert.ok(after-beforeHidden>=550&&after-beforeHidden<1450,`Background time excluded, foreground resumes: ${after-beforeHidden} ms`);
  await button('返回').click();await page.locator('.profile-view').waitFor();assert.equal(await page.locator('.reading-day.has-reading').count(),1);assert.equal(await page.locator('[data-reading-total]').innerText(),'不足 1 分钟');
  const beforeRoute=total(await saved());await page.waitForTimeout(600);assert.equal(total(await saved()),beforeRoute,'Profile is not reading time');await page.reload();await page.locator('.profile-view').waitFor();assert.ok(Math.abs(total(await saved())-beforeRoute)<1,'Reload retains actual time');
  // Calendar fixtures belong only to this fresh browser context, never user data.
  await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('data','readwrite'),store=t.objectStore('data'),q=store.get('state');q.onsuccess=()=>{
    const state=q.result,now=new Date(),prefix=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0'),today=now.getDate();
    const cover=(color,title)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="180"><rect width="120" height="180" fill="'+color+'"/><path d="M12 0v180" stroke="#ffffff30"/><circle cx="60" cy="72" r="27" fill="#f6e5b7"/><text x="60" y="134" text-anchor="middle" font-size="16" fill="#f9f2dc">'+title+'</text></svg>');
    state.books[0].title='窗边来信';state.books[0].cover=cover('#66806e','LETTERS');state.books[1].title='一间自己的小屋';state.books[1].cover=cover('#ad795f','A ROOM');
    state.profile.name='林间';state.profile.bio='读书，听雨，慢慢过日子。';state.readingStats={days:{},books:{}};
    const ids=state.books.slice(0,2).map(b=>b.id);for(const b of state.books.slice(0,2))state.readingStats.books[b.id]={title:b.title,cover:b.cover};
    for(const day of [2,4,5,8,9,12,13,16,19,20,23,26,28,today].filter((d,i,a)=>d<=today&&a.indexOf(d)===i)){state.readingStats.days[prefix+'-'+String(day).padStart(2,'0')]={[ids[day%2]]:((day%4+1)*12)*60000};}
    state.readingStats.days[prefix+'-'+String(today).padStart(2,'0')]={[ids[0]]:35*60000,[ids[1]]:5*60000};store.put(state,'state');
  };t.oncomplete=()=>{db.close();resolve();};};}));
  await page.reload();await page.locator('.profile-view').waitFor();assert.equal(await page.locator('[data-reading-today]').innerText(),'40 分钟');assert.match(await page.locator('.reading-day-detail').innerText(),/窗边来信/);assert.match(await page.locator('.reading-day-detail').innerText(),/2 本书/);
  assert.ok((await page.locator('.reading-day[aria-current=date] img').getAttribute('src')).includes('LETTERS'),'Top duration cover, not most recently added book');
  for(const [width,height] of [[320,568],[390,844],[430,932]]){
    await page.setViewportSize({width,height});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const small=await page.locator('.reading-calendar button').evaluateAll(nodes=>nodes.filter(n=>!n.disabled).filter(n=>{const r=n.getBoundingClientRect();return r.width<43.9||r.height<43.9;}).map(n=>[n.textContent,n.getBoundingClientRect().width]));assert.deepEqual(small,[]);
    await page.locator('.profile-scroll').evaluate(n=>n.scrollTop=0);await page.waitForTimeout(200);await page.screenshot({path:'qa-v023/profile-'+width+'.png'});
  }
  await page.setViewportSize({width:390,height:844});await page.locator('.reading-calendar').scrollIntoViewIfNeeded();await page.screenshot({path:'qa-v023/calendar.png'});
  const current=await page.locator('.reading-month-controls>span').innerText();assert.equal(await button('下个月').isDisabled(),true);await button('上个月').click();assert.notEqual(await page.locator('.reading-month-controls>span').innerText(),current);assert.equal(await page.locator('.reading-day.has-reading').count(),0);await button('下个月').click();assert.equal(await page.locator('.reading-month-controls>span').innerText(),current);
  await page.locator('.reading-day.has-reading').first().click();assert.equal(await page.locator('.reading-day.is-selected').count(),1);assert.ok((await page.locator('.reading-day-detail strong').innerText()).length>0);
  assert.deepEqual(errors,[]);console.log('PASS real foreground time, TOC/background/route exclusion, persistence, most-read cover, monthly calendar navigation, 320/390/430 layouts and touch targets');
}catch(e){await page.screenshot({path:'qa-v023/reading-failure.png'});throw e;}finally{await browser.close();}
