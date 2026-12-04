import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
const button=name=>page.getByRole('button',{name,exact:true});
const heading=name=>page.getByRole('heading',{name,exact:true}).waitFor();
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
async function fit(){
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const invalid=await page.locator('.guide-panel button').evaluateAll(nodes=>nodes.map(n=>({name:n.textContent,r:n.getBoundingClientRect()})).filter(({r})=>r.width<44||r.height<44||r.x<0||r.right>innerWidth||r.bottom>innerHeight));
  assert.deepEqual(invalid,[]);
}
try{
  await mkdir('qa-v0161',{recursive:true});await page.goto('http://127.0.0.1:4173/');
  await page.locator('#login-id').fill('test@example.com');await page.locator('#login-code').fill('123456');await page.locator('#login-agree').check();await button('进入小屋').click();
  await heading('认识 Barden');await room();assert.equal(await page.locator('.home-view').evaluate(n=>n.inert),true);
  await page.locator('.guide-art img').evaluate(n=>n.decode());await fit();await page.screenshot({path:'qa-v0161/guide-first.png'});
  await button('下一步').click();await heading('按你的心意摆放');await button('上一步').click();await heading('房间里的东西，都能轻点');
  await button('下一步').click();await button('下一步').click();await heading('把阅读留在这里');await button('开始使用').click();
  assert.equal(await page.locator('.guide-panel').count(),0);assert.equal(await page.locator('.home-view').evaluate(n=>n.inert),false);
  assert.equal(await page.locator('.room3d-hint').count(),0);const geometry=await page.evaluate(()=>({room:document.querySelector('.room3d').getBoundingClientRect().bottom,nav:document.querySelector('.home-bottom').getBoundingClientRect().top}));assert.ok(geometry.room>=geometry.nav,'The close-up room extends behind its floating navigation without a tutorial gap');
  await page.screenshot({path:'qa-v0161/home.png'});await page.reload();await room();assert.equal(await page.locator('.guide-panel').count(),0);
  await button('更多选项').click();await button('设置').click();await button('使用引导').click();await heading('房间里的东西，都能轻点');
  for(const width of [320,390,430]){
    await page.setViewportSize({width,height:568});await fit();await button('下一步').click();await fit();await button('下一步').click();await fit();await page.locator('.guide-art img').evaluate(n=>n.decode());await page.screenshot({path:'qa-v0161/guide-'+width+'.png'});
    await button('完成').click();await heading('书房设置');await button('使用引导').click();
  }
  await button('关闭').click();await heading('书房设置');await button('关闭').click();await heading('书房选项');await button('关闭').click();await room();
  await button('书架').click();assert.equal(await page.locator('.shelf-caption').count(),0);await button('管理').click();assert.equal(await page.locator('.manage-empty').count(),0);await button('完成').click();await button('返回').click();
  await button('氛围').click();assert.equal(await page.locator('.sheet-panel').innerText().then(t=>/灯光、声音和纸张|也可以调整组合/.test(t)),false);await button('关闭').click();
  await button('更多选项').click();await button('设置').click();await button('窗外与灯光').click();assert.equal(await page.locator('.sheet-panel .sheet-hint').count(),0);
  console.log('PASS first-login guide, back/next/completion, once-only after reload, replay returns to settings, 320/390/430 short screens, removed teaching captions and no footer gap');

  // Deep links do not interrupt reading or finding a book; first home visit offers the guide.
  const fresh=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await fresh.addInitScript(()=>localStorage.setItem('reading-cottage-login','yes'));
  const first=await fresh.newPage();await first.goto('http://127.0.0.1:4173/?view=shelf');await first.getByRole('heading',{name:'书架'}).waitFor();assert.equal(await first.locator('.guide-panel').count(),0);
  await first.getByRole('button',{name:'返回',exact:true}).click();await first.getByRole('heading',{name:'认识 Barden'}).waitFor();await first.getByRole('button',{name:'跳过',exact:true}).click();
  await first.goto('http://127.0.0.1:4173/');await first.locator('[data-room-3d][data-ready=true]').waitFor();assert.equal(await first.locator('.guide-panel').count(),0);
  await first.getByRole('button',{name:'更多选项',exact:true}).click();await first.getByRole('button',{name:'设置',exact:true}).click();await first.getByRole('button',{name:'使用引导',exact:true}).click();await first.keyboard.press('Escape');await first.getByRole('heading',{name:'书房设置'}).waitFor();
  assert.deepEqual(errors,[]);console.log('PASS direct shelf entry, skip persists, keyboard close returns to parent, no JS errors');
}catch(error){await page.screenshot({path:'qa-v0161/failure.png'});throw error;}finally{await browser.close();}
