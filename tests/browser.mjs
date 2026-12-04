import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';

const dir=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,reducedMotion:'reduce'});
await context.addInitScript(()=>localStorage.setItem('barden-guide-seen','yes'));
const page=await context.newPage();
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
const clearToast=async()=>{
  await page.locator('#toast').evaluate(node=>node.classList.remove('show'));
  await page.waitForTimeout(250);
};
try{
  await page.goto('http://127.0.0.1:4173/');
  await page.getByRole('heading',{name:'Barden'}).waitFor();
  await page.screenshot({path:resolve(dir,'login-preview.png')});
  await page.locator('#login-id').fill('reader@example.test');
  await page.getByRole('button',{name:'获取验证码'}).click();
  assert.match(await page.locator('#toast').innerText(),/123456/);
  await page.locator('#login-code').fill('123456');
  await page.locator('#login-agree').check();
  await page.getByRole('button',{name:'进入小屋'}).click();
  await page.getByRole('button',{name:'装修'}).waitFor();
  await page.locator('[data-room-3d][data-ready="true"]').waitFor();
  await clearToast();
  await page.screenshot({path:resolve(dir,'home-preview.png')});

  await page.getByRole('button',{name:'音乐',exact:true}).click();
  await page.getByRole('heading',{name:'音乐',exact:true}).waitFor();
  await page.getByRole('button',{name:/雨落窗边/}).click();
  assert.ok(await page.getByRole('button',{name:/雨落窗边/}).evaluate(node=>node.classList.contains('active')));
  await page.getByRole('button',{name:/雨落窗边/}).click();
  assert.equal(await page.getByRole('button',{name:/雨落窗边/}).evaluate(node=>node.classList.contains('active')),false);
  await page.locator('.sheet-backdrop').click({position:{x:5,y:5}});

  await page.getByRole('button',{name:'书架',exact:true}).click();
  await page.getByRole('heading',{name:'书架'}).waitFor();
  await clearToast();
  await page.screenshot({path:resolve(dir,'shelf-preview.png')});
  await page.getByRole('button',{name:'导入图书'}).click();
  await page.locator('#book-file').setInputFiles({name:'测试.txt',mimeType:'text/plain',buffer:Buffer.from('第一章 窗边\n'+('窗边的书页，慢慢读下去。'.repeat(65))+'\n第二章 午后\n'+('把下午留给自己。'.repeat(70)))});
  await page.locator('#import-title').fill('我的测试书');
  await page.getByRole('button',{name:'放入书架'}).click();
  await page.getByRole('button',{name:'阅读我的测试书'}).waitFor();
  assert.ok((await page.locator('.spine').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')))).includes('阅读我的测试书'));
  await page.getByRole('button',{name:'管理'}).click();
  await page.getByRole('button',{name:'选择我的测试书'}).click();
  await page.getByRole('button',{name:'左移'}).click();
  await page.waitForFunction(()=>[...document.querySelectorAll('.spine')].at(-1)?.getAttribute('aria-label')==='选择海风与书');
  assert.equal((await page.locator('.spine').last().getAttribute('aria-label')),'选择海风与书');
  await page.getByRole('button',{name:'完成'}).click();
  await page.getByRole('button',{name:'阅读我的测试书'}).click();
  await page.locator('#reading-text').waitFor();
  assert.ok((await page.locator('#reading-text').innerText()).length>0);
  await clearToast();
  await page.screenshot({path:resolve(dir,'reader-preview.png')});
  await page.getByRole('button',{name:'显示阅读工具'}).click();await page.getByRole('button',{name:'目录'}).first().click();
  await page.getByRole('heading',{name:'目录'}).waitFor();
  await page.getByRole('button',{name:/第二章/}).click();
  assert.match(await page.locator('#reading-text').innerText(),/第二章/);

  await page.evaluate(()=>{
    const node=document.querySelector('#reading-text p');
    const range=document.createRange();range.selectNodeContents(node);
    const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
  });
  await page.waitForTimeout(250);
  await page.getByRole('button',{name:'写批注'}).click();
  await page.locator('#note-body').fill('这一段让我想起自己的小屋。');
  await page.getByRole('button',{name:'保存批注',exact:true}).last().click();
  await page.getByRole('button',{name:'笔记'}).click();
  await page.getByRole('button',{name:'全部笔记'}).click();
  await page.getByRole('button',{name:'读书笔记'}).waitFor();
  assert.match(await page.locator('.note-card').first().innerText(),/自己的小屋/);
  await clearToast();
  await page.screenshot({path:resolve(dir,'notes-preview.png')});
  await page.getByRole('button',{name:'随想',exact:true}).click();
  await page.getByRole('button',{name:'写随想'}).click();
  await page.locator('#note-title').fill('今天');
  await page.locator('#note-body').fill('把下午留给自己。');
  await page.getByRole('button',{name:'保存',exact:true}).last().click();
  assert.match(await page.locator('.note-card').first().innerText(),/把下午留给自己/);
  await page.setViewportSize({width:360,height:780});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.setViewportSize({width:1280,height:900});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log('PASS login, music, import, sorting, reader, TOC, annotation, notes, 360/390/1280 layout');
}finally{
  await browser.close();
}
