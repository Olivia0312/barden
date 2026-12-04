import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true}),room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
const atmosphere=async()=>{await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));return page.locator('[data-room-3d]').evaluate(n=>JSON.parse(n.dataset.atmosphere));};
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const q=indexedDB.open('reading-cottage-prototype',1);q.onsuccess=()=>{const db=q.result,r=db.transaction('data').objectStore('data').get('state');r.onsuccess=()=>{resolve(r.result);db.close();};};}));
async function shot(name){await page.waitForTimeout(160);await page.screenshot({path:'qa-v021/'+name+'.png'});}
async function visiblePreview(){
 const canvas=await page.locator('.room3d canvas').boundingBox(),panel=await page.locator('.ambience-panel').boundingBox();
 assert.ok(canvas.height>=190,JSON.stringify(canvas));assert.ok(canvas.y+canvas.height<=panel.y+1,'Controls must never cover the room');
 assert.equal(await page.locator('.home-view').evaluate(n=>n.inert),false);assert.equal(await page.locator('.sheet-backdrop').count(),0);
 assert.equal(await page.locator('.room3d canvas').getAttribute('data-identity'),'original');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}
try{
 await mkdir('qa-v021',{recursive:true});await page.goto('http://127.0.0.1:4173/?v=0.21.0');await room();await page.locator('.room3d canvas').evaluate(n=>n.dataset.identity='original');
 await button('更多选项').click();assert.equal(await button('场景').count(),0);assert.equal(await button('窗外与灯光').count(),0);await button('关闭').click();await shot('home');
 await button('氛围').click();await visiblePreview();assert.equal(await page.locator('.home-ambience').getAttribute('aria-expanded'),'true');
 await button('使用雨夜').click();await visiblePreview();assert.equal((await atmosphere()).hour,22);assert.equal((await atmosphere()).weather,'rain');await shot('scenes');
 await button('窗外').click();assert.equal(await button('场景').getAttribute('aria-pressed'),'false');await button('午后').click();await button('晴天').click();assert.equal((await atmosphere()).hour,14);assert.ok((await atmosphere()).sunlight>0);const day=await page.locator('canvas').screenshot();
 await button('夜晚').click();await page.waitForTimeout(150);const night=await page.locator('canvas').screenshot();assert.notDeepEqual(day,night,'Live renderer pixels change without closing controls');assert.equal((await atmosphere()).sunlight,0);await visiblePreview();
 await button('跟随时间').click();assert.equal(await button('跟随时间').getAttribute('aria-pressed'),'true');await page.locator('#atmosphere-hour').fill('17.5');await page.waitForTimeout(100);assert.equal((await atmosphere()).hour,17.5);assert.equal(await button('跟随时间').getAttribute('aria-pressed'),'false');await button('跟随时间').click();assert.equal(await button('跟随时间').getAttribute('aria-pressed'),'true');await button('午后').click();await shot('window');
 await button('灯光').click();const lamp=page.getByRole('switch',{name:'桌上台灯',exact:true});const beforeLamp=await lamp.getAttribute('aria-checked');await lamp.click();assert.equal((await atmosphere()).lamps['desk-lamp'].on,beforeLamp!=='true');await page.locator('#ambience-light').fill('67');await page.waitForTimeout(100);assert.equal((await saved()).settings.light,67);await shot('lamps');
 await button('场景').click();const beforeEdit=(await saved()).settings;await button('＋ 保存当前组合').click();await page.locator('#scene-name').fill('窗前');await page.locator('#scene-light').fill('38');await button('夜晚').click();assert.equal((await atmosphere()).hour,22);await visiblePreview();assert.deepEqual((await saved()).settings,beforeEdit,'Preview does not persist an unfinished scene');await button('取消').click();assert.equal((await atmosphere()).hour,beforeEdit.atmosphere.hour);await visiblePreview();
 await button('＋ 保存当前组合').click();await page.locator('#scene-name').fill('晴日');await button('午后').click();await button('晴天').click();await button('保存并使用').click();await button('使用晴日').waitFor();await visiblePreview();assert.equal(await button('使用晴日').count(),1);assert.equal((await saved()).roomLife.scenes.length,3);
 for(const width of [320,390,430]){
  await page.setViewportSize({width,height:width===320?640:844});await button('窗外').click();await visiblePreview();await shot('window-'+width);await button('灯光').click();await visiblePreview();await shot('lamps-'+width);
 }
 await button('关闭').click();assert.equal(await page.locator('.ambience-panel').count(),0);assert.equal(await page.locator('.home-bottom').isVisible(),true);assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'氛围');
 await button('装修').click();await room();await button('打开家具库').click();const panel=page.locator('.furniture-panel'),nav=page.locator('.furniture-categories');
 await panel.evaluate(n=>n.scrollTop=900);await page.waitForTimeout(80);const bounds=await panel.boundingBox(),navBox=await nav.boundingBox();assert.ok(navBox.y>=bounds.y&&navBox.y+navBox.height<bounds.y+bounds.height);await shot('furniture-sticky');
 await nav.evaluate(n=>n.scrollLeft=n.scrollWidth);const horizontal=await nav.evaluate(n=>n.scrollLeft);await button('图书').click();assert.equal(await button('图书').getAttribute('aria-pressed'),'true');assert.ok(Math.abs(await nav.evaluate(n=>n.scrollLeft)-horizontal)<2);assert.ok(await page.locator('.room-book-row').count()>0);await shot('furniture-books');
 await button('关闭').click();await button('取消').click();await room();assert.deepEqual(errors,[]);console.log('PASS direct unified ambience, unobstructed live preview, visible day/night changes, clock/slider coherence, lamp/brightness persistence, scene preview cancellation/save, 320/390/430 layouts, sticky categories and horizontal filter retention');
}catch(error){await shot('failure');throw error;}finally{await browser.close();}
