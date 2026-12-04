import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true}),heading=name=>page.getByRole('heading',{name,exact:true}).waitFor();
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
async function saved(){return page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{resolve(q.result);db.close();};};}));}
async function capture(name){await page.locator('#toast').evaluate(n=>n.classList.remove('show'));await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await page.waitForTimeout(150);await page.screenshot({path:'qa-v019/'+name+'.png'});}
async function fits(){
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const small=await page.locator('button:visible').evaluateAll(nodes=>nodes.filter(n=>!n.disabled&&!n.closest('[inert]')&&!n.classList.contains('spine')).filter(n=>{const r=n.getBoundingClientRect();return r.width<43.9||r.height<43.9;}).map(n=>n.textContent));assert.deepEqual(small,[]);
}
try{
  await mkdir('qa-v019',{recursive:true});await page.goto('http://127.0.0.1:4173/?v=0.19.0');await room();
  const avatar=await button('个人主页').boundingBox(),title=await page.locator('.home-view h1').boundingBox();assert.ok(avatar.x+avatar.width<title.x);assert.ok(Math.abs(avatar.y+avatar.height/2-title.y-title.height/2)<5);
  await capture('home');await button('个人主页').click();await heading('个人');await fits();assert.equal(await page.locator('.profile-identity-copy strong').innerText(),'读者');assert.equal((await saved()).profile.name,'读者');assert.equal(await page.locator('.profile-recent-book').count(),0);await capture('empty-profile');
  await button('编辑个人资料').click();await heading('编辑资料');await page.locator('#profile-name').fill('');await button('保存').click();assert.equal(await page.locator('.profile-editor').count(),1);assert.equal(await page.locator('#profile-name').evaluate(n=>n===document.activeElement),true);
  await page.locator('#profile-name').fill('林间');await page.locator('#profile-bio').fill('读书，听雨，慢慢过日子。');
  await page.locator('#profile-avatar-file').setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('not an image')});await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('无法读取'));assert.equal(await button('保存').isEnabled(),true);
  const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=96;const c=canvas.getContext('2d');c.fillStyle='#ccd9bf';c.fillRect(0,0,96,96);c.fillStyle='#66815c';c.beginPath();c.arc(48,36,14,0,Math.PI*2);c.fill();c.beginPath();c.arc(48,93,33,Math.PI,0);c.fill();return canvas.toDataURL().split(',')[1];});
  await page.locator('#profile-avatar-file').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await page.locator('.profile-avatar-upload img').waitFor();await fits();await capture('edit-profile');
  await button('保存').click();await page.locator('.sheet-panel').waitFor({state:'hidden'});assert.equal(await page.locator('.profile-identity-copy strong').innerText(),'林间');assert.equal((await saved()).profile.bio,'读书，听雨，慢慢过日子。');assert.match((await saved()).profile.avatar,/^data:image\/jpeg;base64,/);
  await button('编辑个人资料').click();await button('移除头像').click();await page.locator('#profile-name').fill('不保存');await button('关闭').click();await heading('放弃资料修改？');await button('继续编辑').click();assert.equal(await page.locator('#profile-name').inputValue(),'不保存');await button('关闭').click();await button('放弃修改').click();assert.equal((await saved()).profile.name,'林间');assert.equal(await page.locator('.profile-identity img').count(),1);
  await button('返回').click();await room();assert.equal(await page.locator('.home-profile img').count(),1);await page.reload();await room();assert.equal(await page.locator('.home-profile img').count(),1);await button('个人主页').click();assert.equal(await page.locator('.profile-identity-copy strong').innerText(),'林间');
  const before=await saved();assert.deepEqual(await page.locator('.profile-stats strong').allTextContents(),[String(before.books.length),String(before.notes.length),String(before.roomLife.pins.length)]);
  await button('藏书').click();await heading('书架');await page.locator('.spine').nth(1).click();await page.locator('[data-reader][data-ready=true]').waitFor();await button('显示阅读工具').click();await button('返回').click();await heading('书架');await button('返回').click();await heading('个人');assert.equal(await page.locator('.profile-recent-book').count(),1);
  await page.locator('.profile-recent-book').click();await page.locator('[data-reader][data-ready=true]').waitFor();await button('显示阅读工具').click();await button('返回').click();await heading('个人');
  await button('笔记').click();await heading('笔记');await button('返回').click();await heading('个人');await button('纸片墙').click();await heading('我的纸片墙');await button('关闭').click();await heading('个人');
  await button('设置').click();await button('使用引导').click();await button('关闭').click();await heading('书房设置');await button('关闭').click();await heading('个人');await button('我的时光').click();await heading('我的时光');await button('关闭').click();await heading('个人');
  // Populate only this context with recent reads to check density and long identities.
  await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('data','readwrite'),s=t.objectStore('data'),q=s.get('state');q.onsuccess=()=>{const v=q.result;v.books.slice(0,3).forEach((b,i)=>{b.lastRead=Date.now()-i*86400000;b.location={chapter:0,offset:30+i*20};});s.put(v,'state');};t.oncomplete=()=>{db.close();resolve();};};}));
  await page.goto('http://127.0.0.1:4173/?view=profile&v=0.19.0');await heading('个人');
  for(const [width,height] of [[320,568],[390,844],[430,932]]){await page.setViewportSize({width,height});await fits();await capture('profile-'+width);await button('编辑个人资料').click();await fits();await capture('editor-'+width);await button('关闭').click();}
  await page.setViewportSize({width:320,height:568});await button('编辑个人资料').click();await page.locator('#profile-name').fill('很长的昵称'.repeat(4));await page.locator('#profile-bio').fill('这是一段很长的个人简介。'.repeat(5));await button('保存').click();await page.locator('.sheet-panel').waitFor({state:'hidden'});await fits();await capture('long-profile');
  assert.deepEqual(errors,[]);console.log('PASS top-left entry, local profile migration/save/reload, invalid and valid avatars, draft cancel, actual counts and recent reading, profile → shelf/reader/notes/board/settings return paths, 320/390/430 layouts');
}catch(error){await capture('failure');throw error;}finally{await browser.close();}
