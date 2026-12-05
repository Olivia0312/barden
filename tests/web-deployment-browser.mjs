import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {buildWeb} from '../scripts/build-web.mjs';
import {createWebPreview} from '../scripts/preview-web.mjs';
const temp=await mkdtemp(path.join(tmpdir(),'barden-web-browser-'));
const output=path.join(temp,'release');
const first=await buildWeb({destination:output,backend:''});
let backend='';
const server=createWebPreview({directory:first.staticDir,apiTarget:()=>backend});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const results=[],errors=[];let python;
async function context(){const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});await ctx.addInitScript(origin=>{if(location.origin===origin)localStorage.setItem('barden-guide-seen','yes');},base);ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));return ctx;}
async function localState(page){return page.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,t=db.transaction('data');const get=t.objectStore('data').get('state');get.onsuccess=()=>resolve(get.result);t.oncomplete=()=>db.close();};}));}
const room=page=>page.locator('.home-view').waitFor();
const readyWorker=page=>page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));});
try{
  const ctx=await context(),page=await ctx.newPage();let apiRequests=0;
  page.on('request',req=>{if(new URL(req.url()).pathname.startsWith('/api/'))apiRequests++;});
  await page.goto(base);await room(page);await readyWorker(page);
  assert.equal(apiRequests,0,'A static deployment must not probe or send credentials to absent services');
  await page.getByRole('button',{name:'音乐',exact:true}).click();assert.equal(await page.getByRole('button',{name:'网易云',exact:true}).count(),0);await page.getByRole('button',{name:'关闭',exact:true}).last().click();
  await page.getByRole('button',{name:'书架',exact:true}).click();await page.locator('.shelf-view').waitFor();assert.equal(await page.getByRole('button',{name:'在线找书',exact:true}).count(),0);
  await page.getByRole('button',{name:'导入图书',exact:true}).click();await page.locator('#book-file').setInputFiles({name:'离线阅读测试.txt',mimeType:'text/plain',buffer:Buffer.from('第一章 窗边\n'+('一本只属于这台设备的测试书。\n').repeat(40))});await page.getByRole('button',{name:'放入书架',exact:true}).click();
  await page.waitForFunction(()=>[...document.querySelectorAll('.spine')].some(n=>n.getAttribute('aria-label')?.includes('离线阅读测试')));
  const saved=await localState(page);assert.ok(saved.books.some(b=>b.title==='离线阅读测试'));
  results.push('Fresh static deployment opens directly, hides unavailable accounts/book sources/music, imports a real book');
  await page.goto(base+'/?view=profile');await page.getByRole('button',{name:'添加到主屏幕',exact:true}).click();assert.ok(await page.locator('.web-app-status').innerText());
  await page.screenshot({path:await mkdir('qa-web',{recursive:true}).then(()=>path.resolve('qa-web/profile.png'))});
  await page.goto(base+'/?view=account');await page.locator('[data-account]').waitFor();assert.equal(await page.locator('[name=password]').count(),0);assert.equal(await page.getByRole('button',{name:'备份书房',exact:true}).count(),1);
  results.push('Install guidance stays in Profile; direct account links show local backup instead of a broken login');
  await page.goto(base+'/?view=shelf');await page.locator('.shelf-view').waitFor();
  // HTTP cache must not conceal missing dependencies in the offline shell.
  const network=await ctx.newCDPSession(page);await network.send('Network.clearBrowserCache');await network.detach();
  await ctx.setOffline(true);await page.reload();await page.locator('.shelf-view').waitFor();
  const own=page.locator('.spine[aria-label*="离线阅读测试"]');await own.click();await page.locator('[data-reader][data-ready="true"]').waitFor();
  assert.match(await page.locator('[data-reader]').innerText(),/一本只属于这台设备/);
  await page.screenshot({path:path.resolve('qa-web/offline-reader.png')});
  await page.goto(base);await page.locator('[data-room-3d][data-ready="true"]').waitFor();
  await page.goto(base+'/?view=profile');await page.getByRole('button',{name:'检查更新',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.web-app-status')?.textContent.includes('离线'));
  assert.ok((await localState(page)).books.some(b=>b.id===saved.books.at(-1).id));
  await ctx.setOffline(false);results.push('Offline reopening and imported-book reading work without an API; local records survive reload');
  // Force a new shell revision, but keep the old document and all local data alive.
  const workerFile=path.join(first.staticDir,'sw.js');
  const worker=await readFile(workerFile,'utf8');await writeFile(workerFile,worker.replace(first.build,first.build+'-update'));
  const second=await ctx.newPage();await second.goto(base+'/?view=shelf');await second.locator('.shelf-view').waitFor();
  await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update();});
  await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
  await page.getByRole('button',{name:'检查更新',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.web-app-status')?.textContent.includes('关闭所有'));
  assert.ok((await page.evaluate(()=>caches.keys())).includes('barden-web-shell-'+first.build));
  assert.equal(await second.locator('.shelf-view').isVisible(),true);
  await page.close();await second.close();
  const reopened=await ctx.newPage();await reopened.goto(base+'/?view=shelf');await reopened.locator('.shelf-view').waitFor();
  await reopened.waitForFunction(async old=>!(await caches.keys()).includes('barden-web-shell-'+old),first.build);
  assert.ok((await reopened.evaluate(()=>caches.keys())).includes('barden-web-shell-'+first.build+'-update'));
  assert.ok((await localState(reopened)).books.some(b=>b.title==='离线阅读测试'));
  results.push('A new release waits while tabs are open; reopening preserves the personal library');
  const cached=await reopened.evaluate(async()=>{const urls=[];for(const key of await caches.keys())for(const request of await(await caches.open(key)).keys())urls.push(request.url);return urls;});
  assert.ok(cached.every(url=>!new URL(url).pathname.startsWith('/api/')));
  for(const url of ['/server/.data/accounts.sqlite3','/.env','/ios/App/App/Info.plist','/missing.js'])assert.equal((await fetch(base+url)).status,404,url);
  results.push('Private source paths remain inaccessible and API responses never enter the service-worker cache');
  await ctx.close();

  // Validate the connected build against the actual existing account service through a proxy.
  await buildWeb({destination:output,backend:'https://api.example.test'});
  const pythonPath=path.resolve(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python');
  python=spawn(pythonPath,['-B','-c',`import os\nfrom accounts import AccountServer\nfrom test_books import FixtureSource\ns=AccountServer(('127.0.0.1',0),os.environ['BARDEN_TEST_DB'],os.environ['BARDEN_TEST_ORIGIN'],factory=FixtureSource)\nprint(s.server_port,flush=True)\ns.serve_forever()`],{cwd:path.resolve('server'),env:{...process.env,BARDEN_TEST_DB:path.join(temp,'accounts.sqlite3'),BARDEN_TEST_ORIGIN:base},stdio:['ignore','pipe','inherit']});
  const port=await new Promise((resolve,reject)=>{python.stdout.once('data',bytes=>resolve(Number(String(bytes).trim())));python.once('error',reject);python.once('exit',code=>reject(Error('Account service exited '+code)));});
  backend='http://127.0.0.1:'+port;
  const a=await context(),b=await context();
  async function signIn(ctx,email,register){const p=await ctx.newPage();await p.goto(base);await p.locator('[data-account-form]').waitFor();if(register)await p.locator('[data-account-mode]').click();await p.locator('[name=email]').fill(email);await p.locator('[name=password]').fill('web-deploy-fixture-password');await p.locator('[data-account-submit]').click();await room(p);return p;}
  const alice=await signIn(a,'alice@web.example.test',true);await readyWorker(alice);
  await alice.goto(base+'/?view=shelf');await alice.locator('.shelf-view').waitFor();assert.equal(await alice.getByRole('button',{name:'在线找书',exact:true}).count(),1);
  await alice.getByRole('button',{name:'导入图书',exact:true}).click();await alice.locator('#book-file').setInputFiles({name:'Alice.txt',mimeType:'text/plain',buffer:Buffer.from('第一章\n独立账号的图书。')});await alice.getByRole('button',{name:'放入书架',exact:true}).click();await alice.locator('.spine').waitFor();
  const bob=await signIn(b,'bob@web.example.test',true);await bob.goto(base+'/?view=shelf');await bob.locator('.shelf-view').waitFor();assert.equal(await bob.locator('.spine').count(),0);
  const a2=await context(),alice2=await signIn(a2,'alice@web.example.test',false);await alice2.goto(base+'/?view=shelf');await alice2.locator('.spine').waitFor();assert.match(await alice2.locator('.spine').getAttribute('aria-label'),/Alice/);
  await alice2.getByRole('button',{name:'在线找书',exact:true}).click();
  await alice2.locator('[data-search-form="connect"]').waitFor();
  await alice2.locator('[name=email]').fill('reader@example.invalid');await alice2.locator('[name=password]').fill('fixture-only');
  await alice2.getByRole('button',{name:'连接书源',exact:true}).click();
  await alice2.getByRole('searchbox',{name:'书名或作者'}).fill('窗');await alice2.getByRole('button',{name:'搜索',exact:true}).click();
  for(const [key,format] of [['1:test1','epub'],['2:test2','txt']]){
    const card=alice2.locator(`[data-result-key="${key}"]`);
    const [download]=await Promise.all([
      alice2.waitForResponse(r=>new URL(r.url()).pathname==='/api/books/download'),
      card.getByRole('button',{name:'下载并加入书架',exact:true}).click()
    ]);
    assert.equal(download.status(),200);assert.equal(download.headers()['x-book-format'],format);
    assert.ok(Number(download.headers()['content-length'])>0);
    await card.getByRole('button',{name:'已在书架 · 阅读',exact:true}).waitFor();
  }
  await alice2.goto(base+'/?view=shelf');await alice2.locator('.shelf-view').waitFor();assert.equal(await alice2.locator('.spine').count(),3);
  await alice2.locator('.spine[aria-label*="窗边的测试书"]').click();await alice2.locator('[data-reader][data-ready="true"]').waitFor();
  assert.match(await alice2.locator('[data-reader]').innerText(),/这是 Barden 自行编写的流程测试文字/);
  await bob.reload();await bob.locator('.shelf-view').waitFor();assert.equal(await bob.locator('.spine').count(),0);
  results.push('Online search downloads valid EPUB and TXT through the proxy, preserves format/size, imports into the account shelf and opens the book');
  const apiCached=await alice.evaluate(async()=>{const urls=[];for(const key of await caches.keys())for(const request of await(await caches.open(key)).keys())if(new URL(request.url).pathname.startsWith('/api/'))urls.push(request.url);return urls;});assert.deepEqual(apiCached,[]);
  results.push('Connected release supports real registration, login, same-account sync and separate-user libraries through the proxy');
  assert.deepEqual(errors,[]);await writeFile('qa-web/results.json',JSON.stringify({results,errors},null,2));console.log(JSON.stringify({results,errors},null,2));
}finally{python?.kill('SIGTERM');await browser.close();await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
