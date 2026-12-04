import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,stat,mkdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {structuredEpub} from './epub-fixture.mjs';
import {installNativeFixture} from './native-bridge-fixture.mjs';

// Serve only the resources actually copied into the app, without either backend.
// This is a packaging/browser smoke test, not a substitute for a real iPhone run.
const root=path.resolve('ios/App/App/public'),missing=[],apiCalls=[],errors=[];
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.glb':'model/gltf-binary'};
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname.startsWith('/api/'))apiCalls.push(pathname);
  const file=path.resolve(root,'.'+decodeURIComponent(pathname==='/'?'/index.html':pathname));
  try{
    assert.ok(file.startsWith(root+path.sep));
    assert.ok((await stat(file)).isFile());
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(await readFile(file));
  }catch{if(pathname!=='/favicon.ico')missing.push(pathname);res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
await context.addInitScript(installNativeFixture,{epub:structuredEpub().toString('base64')});
const wav=Buffer.alloc(44+44100*2*12);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(44100,24);wav.writeUInt32LE(88200,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
await context.route('https://m7.music.126.net/**',route=>route.fulfill({status:200,contentType:'audio/wav',body:wav}));
context.on('request',request=>{if(new URL(request.url()).port==='4174')apiCalls.push(request.url());});
const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
const button=name=>page.getByRole('button',{name,exact:true});
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
const state=()=>page.evaluate(()=>new Promise(resolve=>{
  const request=indexedDB.open('reading-cottage-prototype',1);
  request.onsuccess=()=>{const db=request.result,get=db.transaction('data').objectStore('data').get('state');get.onsuccess=()=>{resolve(get.result);db.close();};};
}));
try{
  await mkdir('native-build/qa',{recursive:true});
  await page.goto(url);await room();
  assert.equal(await page.locator('#login-id').count(),0,'Personal build opens without demo authentication');
  await button('跳过').click();await room();
  await page.screenshot({path:'native-build/qa/home.png'});
  await button('书架').click();await button('导入图书').click();
  await page.locator('#book-file').setInputFiles({name:'随身阅读测试.txt',mimeType:'text/plain',buffer:Buffer.from('第一章 窗边\n'+('这是放在手机里的书，离线也可以继续阅读。\n'.repeat(80)))});
  await button('放入书架').click();await page.locator('.spine').last().click();
  await page.locator('[data-reader][data-ready=true]').waitFor();await page.bringToFront();
  await page.waitForTimeout(1200);await button('显示阅读工具').click();await button('返回').click();
  await page.waitForTimeout(200);
  const saved=await state();assert.ok(saved.books.some(book=>book.title==='随身阅读测试'));
  assert.ok(Object.values(saved.readingStats.days).flatMap(Object.values).some(ms=>ms>=1000),'Native entry retains reading-time logic');
  await button('导入图书').click();
  await page.locator('#book-file').setInputFiles({name:'图文阅读样本.epub',mimeType:'application/epub+zip',buffer:structuredEpub()});
  await button('放入书架').click();await page.locator('.spine').last().click();await page.locator('[data-reader][data-ready=true]').waitFor();
  assert.ok((await state()).books.some(book=>book.title==='图文阅读样本'&&book.epub?.version));
  await button('显示阅读工具').click();await button('返回').click();
  await button('在线找书').click();await page.getByRole('heading',{name:'连接你的书源'}).waitFor();
  await page.locator('[name=email]').fill('fixture@example.org');await page.locator('[name=password]').fill('fixture-only');await button('连接书源').click();
  await page.locator('[name=query]').fill('手机');await button('搜索').click();
  await page.locator('.book-result-cover.has-image').waitFor();
  await page.locator('.book-search-card').first().getByRole('button',{name:'下载并加入书架'}).click();
  await button('已在书架 · 阅读').waitFor();
  const imported=(await state()).books.find(book=>book.source?.id==='zlibrary:123:abc');
  assert.ok(imported?.epub?.version,'Native online EPUB is parsed and imported');assert.ok(imported.cover?.startsWith('data:image/'),'Native source cover retained');
  await page.evaluate(()=>nativeFixture.delayDownload=true);
  await page.locator('.book-search-card').last().getByRole('button',{name:'下载并加入书架'}).click();
  await button('取消导入').click();await page.waitForTimeout(900);
  assert.ok(!(await state()).books.some(book=>book.source?.id==='zlibrary:456:def'),'Cancelled download never enters shelf');
  assert.ok(await page.evaluate(()=>nativeFixture.cancelled.length>0),'Native transfer cancellation called');
  await page.evaluate(()=>nativeFixture.expireBook=true);await button('搜索').click();await page.getByRole('heading',{name:'连接你的书源'}).waitFor();
  await button('返回').click();await button('返回').click();await room();
  await button('音乐').click();assert.equal(await page.locator('.music-tabs button').first().innerText(),'网易云');assert.equal(await button('网易云').getAttribute('aria-pressed'),'true');await button('连接网易云音乐').click();
  await button('保存登录二维码').click();assert.equal(await page.evaluate(()=>nativeFixture.shared),1);
  await page.locator('.ncm-playlist').waitFor();await page.locator('.ncm-playlist').click();
  await button('播放 手机测试曲').click();await button('暂停').waitFor();
  assert.equal(await page.evaluate(()=>testMedia[0].paused),false,'Native URL plays through actual audio element');
  await page.screenshot({path:'native-build/qa/native-music.png'});
  await button('环境音').click();await page.locator('[data-action=music-track]').first().click();await button('暂停').waitFor();await button('暂停').click();await button('关闭').click();
  await button('更多选项').click();await button('设置').click();
  assert.match(await page.locator('.sheet-panel').innerText(),/保存在这台 iPhone/);
  assert.equal(await button('退出演示登录').count(),0);
  await page.reload();await room();
  assert.equal(await page.locator('.guide-panel').count(),0);
  assert.ok((await state()).books.some(book=>book.title==='随身阅读测试'),'Local content survives app-page restart');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(apiCalls,[]);assert.deepEqual(missing,[]);assert.deepEqual(errors,[]);
  console.log('PASS bundled startup/3D assets, personal entry, once-only guide, TXT/EPUB import, reading-time persistence, ambient playback, native book connection/search/cover/import/cancellation, native music QR/share/playback without Mac backends');
}catch(error){await page.screenshot({path:'native-build/qa/failure.png'});throw error;}
finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
