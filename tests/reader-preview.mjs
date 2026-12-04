import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
  const page=await context.newPage();await page.goto('http://127.0.0.1:4173/?view=reader');await page.locator('[data-reader][data-ready=true]').waitFor();await page.waitForTimeout(200);
  await page.screenshot({path:'barden-v010-reading.png'});
  await page.getByRole('button',{name:'显示阅读工具'}).click();await page.getByRole('button',{name:'排版',exact:true}).click();await page.screenshot({path:'barden-v010-reading-settings.png'});await page.getByRole('button',{name:'关闭',exact:true}).click();
  await page.getByRole('button',{name:'返回',exact:true}).click();await page.getByRole('button',{name:'继续阅读窗边来信'}).waitFor();await page.screenshot({path:'barden-v010-continue.png'});
  // A long novel chapter is laid out on demand, without rendering every chapter.
  await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('data','readwrite'),s=t.objectStore('data'),q=s.get('state');q.onsuccess=()=>{const state=q.result;state.books[0].chapters=[{title:'长章节',text:Array.from({length:1600},(_,i)=>'第'+i+'段：'+('安静的午后，翻开书读一会。'.repeat(8))).join('\n')}];delete state.books[0].location;s.put(state,'state');};t.oncomplete=()=>{db.close();resolve();};};}));
  const start=Date.now();await page.reload();await page.locator('[data-reader][data-ready=true]').waitFor({timeout:15000});
  const count=Number(await page.locator('[data-reader]').getAttribute('data-page-count'));assert.ok(count>300);await page.getByRole('button',{name:'显示阅读工具'}).click();await page.getByRole('button',{name:'下一页',exact:true}).click();assert.equal(await page.locator('[data-reader]').getAttribute('data-page'),'1');
  console.log('PASS direct reader link, shelf resume, long chapter',JSON.stringify({characters:await page.locator('#reading-text').evaluate(n=>n.textContent.length),pages:count,loadMs:Date.now()-start}));
}finally{await browser.close();}
