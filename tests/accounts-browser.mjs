import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root=process.cwd();
const temp=await mkdtemp(join(tmpdir(),'barden-account-test-'));
await mkdir(root+'/qa-accounts',{recursive:true});
const server=spawn(root+(process.platform==='win32'?'/.venv/Scripts/python.exe':'/.venv/bin/python'),['-B','-c',`from accounts import AccountServer\ns=AccountServer(('127.0.0.1',0),'${temp}/db.sqlite3')\nprint(s.server_port,flush=True)\ns.serve_forever()`],{cwd:root+'/server',stdio:['ignore','pipe','inherit']});
const port=await new Promise((resolve,reject)=>{server.stdout.once('data',chunk=>resolve(Number(String(chunk).trim())));server.once('exit',code=>reject(Error('server exit '+code)));});
const base='http://127.0.0.1:'+port;
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const errors=[];
const context=async()=>{const c=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});await c.addInitScript(()=>localStorage.setItem('barden-guide-seen','yes'));return c;};
const open=async c=>{const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base);await p.locator('[data-account]').waitFor();return p;};
async function login(p,email,{register=false}={}){if(register)await p.locator('[data-account-mode]').click();await p.locator('[name=email]').fill(email);await p.locator('[name=password]').fill('fixture-password-2026');await p.locator('[data-account-submit]').click();await p.locator('.home-view').waitFor();}
try{
 const a=await context(),page=await open(a);await page.screenshot({path:root+'/qa-accounts/login.png'});await login(page,'alice@example.test',{register:true});
 await page.getByRole('button',{name:'书架',exact:true}).click();assert.equal(await page.locator('.spine').count(),0);
 await page.getByRole('button',{name:'导入图书',exact:true}).click();await page.locator('#book-file').setInputFiles({name:'Alice-private.txt',mimeType:'text/plain',buffer:Buffer.from('第一章 私人的书\n这是 Alice 独有的书房。')});await page.getByRole('button',{name:'放入书架',exact:true}).click();await page.locator('.spine').waitFor();
 const second=await context(),other=await open(second);await login(other,'alice@example.test');await other.getByRole('button',{name:'书架',exact:true}).click();await other.locator('.spine').waitFor();assert.match(await other.locator('.spine').getAttribute('aria-label'),/Alice-private/);
 const old=await a.newPage();old.on('pageerror',e=>errors.push(e.message));await old.goto(base+'/?view=profile');await old.getByRole('button',{name:'编辑个人资料'}).click();await old.locator('#profile-name').fill('stale Alice');
 await page.goto(base+'/?view=account');await page.locator('[data-account-logout]').click();await page.locator('[data-account-form]').waitFor();await login(page,'bob@example.test',{register:true});await page.getByRole('button',{name:'书架',exact:true}).click();assert.equal(await page.locator('.spine').count(),0);
 await old.locator('.storage-conflict').waitFor();assert.equal(await old.locator('#app').evaluate(n=>getComputedStyle(n).visibility),'hidden');
 await page.goto(base+'/?view=profile');assert.equal(await page.getByText('stale Alice',{exact:true}).count(),0);
 await other.goto(base+'/?view=shelf');await other.locator('.spine').waitFor();assert.match(await other.locator('.spine').getAttribute('aria-label'),/Alice-private/);
 await page.goto(base+'/?view=account');await page.locator('[data-account-logout]').waitFor();await page.screenshot({path:root+'/qa-accounts/account.png'});await page.locator('[data-account-logout]').click();await page.locator('[data-account-local]').click();await page.locator('.home-view').waitFor();await page.getByRole('button',{name:'书架',exact:true}).click();assert.equal(await page.locator('.spine').count(),8);
 await page.goto(base+'/?view=account');await login(page,'bob@example.test');await page.goto(base+'/?view=account');await page.locator('[data-account-import]').click();await page.locator('[data-account-confirm]').click();await page.locator('.home-view').waitFor();await page.getByRole('button',{name:'书架',exact:true}).click();assert.equal(await page.locator('.spine').count(),8);
 await page.goto(base+'/?view=account');await page.locator('[data-account-logout]').click();await page.locator('[data-account-local]').click();await page.locator('.home-view').waitFor();await page.getByRole('button',{name:'书架',exact:true}).click();assert.equal(await page.locator('.spine').count(),8);
 assert.deepEqual(errors,[]);console.log('PASS real register/login, separate users, same account on two browser devices, stale-tab identity guard, logout, explicit local import and preserved local original.');
}finally{await browser.close();server.kill('SIGTERM');}
