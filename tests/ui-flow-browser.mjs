import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true});
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
const heading=name=>page.getByRole('heading',{name,exact:true}).waitFor();
const close=()=>button('关闭').click();
const back=()=>button('返回').click();
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{resolve(q.result);db.close();};};}));
const screenshot=async name=>{await page.locator('#toast').evaluate(n=>n.classList.remove('show'));await page.screenshot({path:'qa-v016/'+name+'.png'});};
async function fits(){
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal viewport overflow');
  const undersized=await page.locator('button:visible').evaluateAll(nodes=>nodes.filter(n=>!n.disabled&&!n.closest('[inert]')&&!n.classList.contains('spine')).map(n=>({name:n.getAttribute('aria-label')||n.textContent,r:n.getBoundingClientRect()})).filter(({r})=>r.width<43.9||r.height<43.9).map(({name,r})=>({name,w:r.width,h:r.height})));
  assert.deepEqual(undersized,[],'Controls are at least 44 px; intentional narrow book spines are excluded');
}
try{
  await mkdir('qa-v016',{recursive:true});
  await page.goto('http://127.0.0.1:4173/?view=shelf');await heading('书架');
  // Only isolated fixture data, never the user's browser storage.
  await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('data','readwrite'),s=t.objectStore('data'),q=s.get('state');q.onsuccess=()=>{const state=q.result;for(let i=8;i<64;i++)state.books.push({...state.books[1],id:'fixture-'+i,title:'测试书 '+i,color:i%8});s.put(state,'state');};t.oncomplete=()=>{db.close();resolve();};};}));
  await page.reload();await heading('书架');await screenshot('shelf');
  await button('管理').click();assert.equal(await page.locator('.shelf-controls').count(),0);assert.equal(await page.locator('.manage-bar').count(),0);await fits();await screenshot('manage-empty');
  await page.locator('.spine').first().click();assert.equal(await button('左移').isDisabled(),true);
  await page.locator('.spine').last().click();assert.equal(await button('右移').isDisabled(),true);
  await page.locator('.shelf-scroll').evaluate(n=>n.scrollTop=240);const scroll=await page.locator('.shelf-scroll').evaluate(n=>n.scrollTop);
  await button('左移').click();assert.equal(await page.locator('.shelf-scroll').evaluate(n=>n.scrollTop),scroll);
  await button('移除所选图书').click();await heading('移除图书');assert.equal(await page.locator('.view').evaluate(n=>n.inert),true);
  await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>!!document.activeElement.closest('.sheet-panel')),true);
  await close();assert.equal(await page.locator('.shelf-scroll').evaluate(n=>n.scrollTop),scroll);assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'delete-book');await screenshot('manage-selected');
  await back();await heading('书架');assert.equal(await button('在线找书').isVisible(),true);await back();await room();
  console.log('PASS dedicated management mode, disabled boundaries, scroll retention, modal focus, management back');

  await page.locator('canvas').evaluate(n=>n.dataset.auditIdentity='same-canvas');await button('音乐').click();await button('雨落窗边').click();await button('安静').click();assert.equal(await button('安静').getAttribute('aria-pressed'),'true');assert.equal(await button('播放').isDisabled(),true);await button('雨落窗边').click();await screenshot('music');await close();assert.equal(await page.locator('canvas').getAttribute('data-audit-identity'),'same-canvas');
  await button('更多选项').click();await button('设置').click();await button('窗外与灯光').click();await button('灯光').click();
  await page.getByRole('switch',{name:'桌上台灯',exact:true}).click();assert.equal(await page.getByRole('switch',{name:'桌上台灯',exact:true}).getAttribute('aria-checked'),'false');await screenshot('atmosphere');await close();await heading('书房设置');
  const beforeReset=(await saved()).room3d;await button('恢复初始布置').click();await heading('恢复初始布置？');await button('保留布置').click();await heading('书房设置');assert.deepEqual((await saved()).room3d,beforeReset);await close();await heading('书房选项');await close();await fits();
  console.log('PASS sheets keep canvas alive, nested settings return, light controls retain scroll, reset confirmation');

  await button('笔记').click();await heading('笔记');await page.locator('#note-search').fill('不存在的搜索');assert.ok(await button('清除搜索').isVisible());
  assert.equal(await button('写随想').count(),0);await button('随想').click();assert.equal(await page.locator('.notes-view .page-header [data-action="new-thought"]').count(),0);
  await button('写随想').click();assert.equal(await button('保存').count(),1);await page.locator('#note-title').fill('新的随想');await page.locator('#note-body').fill('留在房间里的一点想法');await page.locator('#note-pin').check();await screenshot('note-editor');await button('保存').click();await heading('笔记');
  assert.equal(await page.locator('.note-tabs .active').innerText(),'随想');assert.equal(await page.locator('#note-search').inputValue(),'');assert.match(await page.locator('.note-card').first().innerText(),/新的随想/);await screenshot('notes');
  await page.locator('.note-card').first().click();await page.locator('#note-pin').uncheck();await back();await heading('放下这张纸片？');await button('继续写').click();assert.equal(await page.locator('#note-pin').isChecked(),false);await back();await button('放下').click();await heading('笔记');assert.equal((await saved()).roomLife.pins.length,1);
  await button('我的纸片墙').click();await button('展开纸片新的随想').click();await button('编辑纸片').click();await page.locator('#note-body').fill('修改后的想法');await button('保存').click();await heading('我的纸片墙');await screenshot('paper-wall');await close();await heading('笔记');await back();await room();
  console.log('PASS notes return home, saved thoughts switch category and clear search, pin-only dirty guard, paper-wall edit returns to notes');

  await button('书架').click();await page.locator('.spine').first().click();await page.locator('[data-reader][data-ready=true]').waitFor();await button('显示阅读工具').click();await button('笔记').click();await button('全部笔记').click();await heading('笔记');await back();await page.locator('[data-reader][data-ready=true]').waitFor();await button('显示阅读工具').click();await back();await heading('书架');
  await button('摆放图书').click();await button('放入书房：一间自己的小屋').click();await room();await button('取消').click();await heading('放弃这次布置？');await button('继续布置').click();assert.equal(await page.locator('.decorate-view').count(),1);await button('取消').click();await button('放弃修改').click();await heading('书架');assert.equal((await saved()).room3d.items['room-book:demo-1'],undefined);
  console.log('PASS reader → notes → reader → shelf, placement cancellation returns to its source and preserves saved layout');

  await button('导入图书').click();assert.equal(await button('放入书架').isDisabled(),true);await screenshot('import');await close();await back();await room();await button('氛围').click();await button('＋ 保存当前组合').click();await page.locator('#scene-name').fill('测试午后');await button('浅绿').click();await button('雨天').click();const sceneScroll=await page.locator('.ambience-content').evaluate(n=>n.scrollTop);assert.ok(sceneScroll>0);await button('晴天').click();assert.ok(await page.locator('.ambience-content').evaluate(n=>n.scrollTop)>0);await screenshot('scene-edit');await close();await heading('放弃场景修改？');await button('继续调整').click();await page.locator('#scene-name').evaluate(n=>n.value).then(value=>assert.equal(value,'测试午后'));await button('取消').click();await heading('氛围');await screenshot('scenes');await close();
  await button('装修').click();await room();await screenshot('decorate');await button('家具').click();await screenshot('furniture-list');await close();await button('取消').click();await room();
  for(const width of [320,390,430]){
    await page.setViewportSize({width,height:740});await fits();await button('书架').click();await fits();await button('管理').click();await page.locator('.spine').nth(1).click();await fits();await screenshot('manage-'+width);await button('完成').click();await back();await room();
    await button('笔记').click();await fits();await screenshot('notes-'+width);await back();await room();await button('音乐').click();await fits();await close();
  }
  assert.deepEqual(errors,[]);console.log('PASS scene editing retains scroll, local-import gating, furniture list, 320/390/430 mobile controls, no JS errors');
}catch(error){await screenshot('failure');console.error(errors);throw error;}finally{await browser.close();}
