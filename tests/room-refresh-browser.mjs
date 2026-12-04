import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const refresh='refresh(){sync();select(model.items[selected]?.visible?selected:\'\');},';
async function fixture(mode){
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
  await context.route(/\/src\/room-3d\.js(?:\?.*)?$/,async route=>{
    const response=await route.fetch(),source=await response.text();assert.ok(source.includes(refresh));
    await route.fulfill({response,body:source.replace(refresh,mode==='legacy'?'':'refresh(){throw new TypeError("roomController?.refresh is not a function");},')});
  });
  const page=await context.newPage();await page.goto('http://127.0.0.1:4173/?v=0.17.1');return {page,context};
}
try{
  await mkdir('qa-v0171',{recursive:true});const {page}=await fixture('legacy'),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const button=name=>page.getByRole('button',{name,exact:true}),room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
  const camera=()=>page.locator('[data-room-3d]').evaluate(n=>{const {position,target,zoom}=JSON.parse(n.dataset.camera);return {position,target,zoom};});
  const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await room();await button('氛围').click();await button('窗外').click();await button('午后').click();await button('晴天').click();await button('关闭').click();await room();
  const before=await camera();await button('音乐').click();await button('关闭').click();await room();const after=await camera();assert.equal(after.zoom,before.zoom);for(const key of ['position','target'])after[key].forEach((value,index)=>assert.ok(Math.abs(value-before[key][index])<1e-9,'Camera remains unchanged within floating-point precision'));assert.equal(await page.locator('#toast').innerText(),'');
  await button('装修').click();await room();await frame();const withChair=await page.locator('canvas').screenshot({path:'qa-v0171/before-store.png'});
  await button('家具').click();await page.locator('[data-action="toggle-room-item"][data-id="armchair"]').click();
  assert.match(await page.locator('[data-layer-row-id="armchair"]').innerText(),/已收纳/);await button('关闭').click();await room();await frame();
  const withoutChair=await page.locator('canvas').screenshot({path:'qa-v0171/after-store.png'});assert.ok(!withChair.equals(withoutChair),'Legacy fallback must redraw the furniture, not just suppress the error');
  await button('打开家具库').click();await button('已收纳').click();await page.locator('[data-action="add-furniture"][data-id="armchair"]').click();await room();assert.equal(await page.locator('[data-room-3d]').getAttribute('data-selected-id'),'armchair');await button('保存布置').click();await room();
  await button('书架').click();await button('导入图书').click();await page.locator('#book-file').setInputFiles({name:'empty.txt',mimeType:'text/plain',buffer:Buffer.from('')});await page.waitForFunction(()=>/没有可阅读/.test(document.querySelector('#toast').textContent));
  // The intentional invalid-file feedback is still actionable Chinese text.
  assert.doesNotMatch(await page.locator('#toast').innerText(),/TypeError|is not a function/);assert.equal(errors.filter(e=>!e.includes('没有可阅读')).length,0,JSON.stringify(errors));
  console.log('PASS older controller without refresh: close dialogs, preserve camera, redraw stored furniture, restore/select/save, retain actionable import errors');

  const failing=await fixture('fault');await failing.page.locator('[data-room-3d][data-ready=true]').waitFor();
  await failing.page.getByRole('button',{name:'音乐',exact:true}).click();await failing.page.getByRole('button',{name:'关闭',exact:true}).click();
  assert.equal(await failing.page.locator('#toast').innerText(),'这次操作未完成，请重试。');assert.equal(await failing.page.locator('.sheet-panel').count(),0);
  console.log('PASS internal runtime errors never expose raw method names or JavaScript messages in the toast');
}finally{await browser.close();}
