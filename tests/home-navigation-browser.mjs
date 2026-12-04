import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true}),heading=name=>page.getByRole('heading',{name,exact:true});
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
const camera=()=>page.locator('[data-room-3d]').evaluate(n=>JSON.parse(n.dataset.camera));
const close=()=>button('关闭').click(),more=()=>button('更多选项').click();
async function fit(){
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const undersized=await page.locator('button:visible').evaluateAll(ns=>ns.filter(n=>!n.disabled&&!n.closest('[inert]')&&!n.classList.contains('spine')).map(n=>({name:n.getAttribute('aria-label')||n.textContent,r:n.getBoundingClientRect()})).filter(({r})=>r.width<43.9||r.height<43.9));assert.deepEqual(undersized,[]);
}
try{
  await mkdir('qa-v0211',{recursive:true});await page.goto('http://127.0.0.1:4173/?v=0.21.2');await room();
  assert.equal(await page.locator('.home-view .room3d button').count(),4);assert.equal(await page.locator('.home-view .page-header button').count(),3);assert.equal(await button('个人主页').count(),1);assert.equal(await page.locator('.home-bottom button').count(),4);
  assert.doesNotMatch(await page.locator('.home-view').innerText(),/我的书房|点灯开关|家具|场景/);
  const font=await page.locator('.nav-tile>span:last-child').first().evaluate(n=>({family:getComputedStyle(n).fontFamily,size:getComputedStyle(n).fontSize}));assert.match(font.family,/sans-serif/);assert.equal(font.size,'11.5px');
  await page.locator('canvas').evaluate(n=>n.dataset.identity='original');await more();await heading('书房选项').waitFor();await fit();
  assert.equal(await page.locator('.home-more').getAttribute('aria-expanded'),'true');
  await close();await button('氛围').click();await button('窗外').click();await button('午后').click();await button('晴天').click();await close();
  const before=(await camera()).zoom;await button('放大房间').click();await page.waitForFunction(z=>JSON.parse(document.querySelector('[data-room-3d]').dataset.camera).zoom>z,before);
  await button('放大房间').click();await page.screenshot({path:'qa-v0211/camera.png'});
  assert.equal(await page.locator('.home-more').getAttribute('aria-expanded'),'false');assert.equal(await page.locator('canvas').getAttribute('data-identity'),'original');
  await page.screenshot({path:'qa-v0211/home.png'});
  await more();await button('设置').click();await button('使用引导').click();await close();await heading('书房设置').waitFor();await close();await heading('书房选项').waitFor();await close();
  await button('氛围').click();await button('查看房间全貌').click();assert.equal(await page.locator('.ambience-panel').isVisible(),true);await page.screenshot({path:'qa-v0211/camera-with-ambience.png'});await close();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.camera).zoom===1);
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'氛围');
  for(let i=0;i<12&&!await button('放大房间').isDisabled();i++)await button('放大房间').click();
  assert.equal(await page.locator('[data-camera-zoom]').innerText(),'380%');assert.equal(await button('放大房间').isDisabled(),true);
  for(let i=0;i<16&&!await button('缩小房间').isDisabled();i++)await button('缩小房间').click();
  assert.equal(await page.locator('[data-camera-zoom]').innerText(),'65%');assert.equal(await button('缩小房间').isDisabled(),true);
  const rect=await page.locator('canvas').boundingBox();await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.wheel(0,-160);
  await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-room-3d]').dataset.camera).zoom>.65);assert.equal(await button('缩小房间').isDisabled(),false);
  await button('返回近景').click();await button('查看房间全貌').click();await page.waitForTimeout(200);await page.reload();await room();assert.equal((await camera()).zoom,1);
  await button('装修').click();await room();await button('打开家具库').click();await page.getByRole('button',{name:'放入折臂工作灯',exact:true}).click();await room();assert.equal(await page.locator('[data-room-3d]').getAttribute('data-selected-id'),'task-lamp');
  await button('取消').click();await button('放弃修改').click();await room();assert.equal(await page.locator('.room3d button').count(),4);
  await button('音乐').click();await button('雨落窗边').click();await close();assert.equal(await page.locator('.home-bottom [data-action="open-music"]').getAttribute('data-playing'),'true');
  for(const name of ['书架','笔记']){await button(name).click();await button('返回').click();await room();}
  for(const width of [320,390,430]){
    await page.setViewportSize({width,height:740});await room();await fit();await page.screenshot({path:'qa-v0211/home-'+width+'.png'});await more();assert.equal(await page.locator('.sheet-panel [data-3d-action]').count(),0);await fit();await close();await button('装修').click();await room();await fit();await page.screenshot({path:'qa-v0211/decorate-'+width+'.png'});await button('取消').click();await room();
  }
  assert.deepEqual(errors,[]);console.log('PASS quiet home, redesigned nav/font, more-menu hierarchy, camera controls/persistence, scene/settings access, edit-only furniture tools, direct tabs, 320/390/430 touch targets');
}catch(e){await page.screenshot({path:'qa-v0211/failure.png'});throw e;}finally{await browser.close();}
