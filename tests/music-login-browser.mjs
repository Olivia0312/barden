import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// Isolate the connection UI from the 3D scene and from real music accounts.
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(/^\/src\/[a-z0-9-]+\.js$/.test(pathname)){
    res.setHeader('Content-Type','text/javascript');res.end(await readFile(new URL('..'+pathname,import.meta.url)));return;
  }
  res.setHeader('Content-Type','text/html');res.end('<main id="music"></main>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const page=await browser.newPage({viewport:{width:390,height:844}}),calls=[],errors=[];
let pending=false,connected=false,blocked=true,phase='confirm';
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/api/music/**',async route=>{
  const action=new URL(route.request().url()).pathname.split('/').at(-1);calls.push(action);
  let status=200,body={};const user={id:'1',name:'测试读者'};
  if(action==='status')body={connected,pending,user:connected?user:null};
  if(action==='qr')body={image:'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',status:'waiting'};
  if(action==='check'){
    if(blocked){pending=phase==='profile';status=phase==='verification'?403:429;body={pending,code:phase==='verification'?'source_verification':'source_restricted',error:phase==='verification'?'网易云要求额外安全验证，当前网页暂不支持完成该验证。可先使用环境音。':'网易云暂时限制了这次请求，请稍后再试。'};}
    else{pending=false;connected=true;body={connected:true,user};}
  }
  if(action==='playlists')body={items:[{id:'1',name:'自己的歌单',count:1}],more:false};
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
});
try{
  await page.goto(base);
  await page.evaluate(async()=>{
    globalThis.__BARDEN_WEB__={mode:'connected',version:'test'};
    const {mountMusicLibrary,newMusicLibrary}=await import('/src/music-library.js');
    globalThis.bardenAccountService=true;
    window.mount=()=>window.library=mountMusicLibrary(document.querySelector('#music'),{model:newMusicLibrary(),audio:{state:()=>({}),resetOnline(){},extendQueue(){}},onNotice(){}});
    window.mount();
  });
  await page.getByRole('button',{name:'连接网易云音乐',exact:true}).click();
  await page.getByRole('heading',{name:'暂时无法连接',exact:true}).waitFor();
  assert.equal(await page.locator('.ncm-qr').count(),0,'A restricted status endpoint must not continue asking the user to scan');
  assert.match(await page.getByRole('alert').innerText(),/当前网页/);
  phase='profile';await page.getByRole('button',{name:'重试连接',exact:true}).click();
  await page.getByRole('heading',{name:'扫码已确认',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'重新生成二维码',exact:true}).count(),0);
  const polls=calls.filter(c=>c==='check').length;
  await page.waitForTimeout(3000);
  assert.equal(calls.filter(c=>c==='check').length,polls,'Restrictions stop automatic polling');
  await page.evaluate(()=>{window.library.destroy();window.mount();});
  await page.getByRole('button',{name:'继续连接',exact:true}).waitFor();
  blocked=false;
  await page.getByRole('button',{name:'继续连接',exact:true}).click();
  await page.getByRole('button',{name:/自己的歌单/}).waitFor();
  assert.equal(calls.filter(c=>c==='qr').length,1,'Profile recovery keeps the original authorization');
  connected=false;pending=false;blocked=true;phase='verification';
  await page.evaluate(()=>{window.library.destroy();window.mount();});
  await page.getByRole('button',{name:'连接网易云音乐',exact:true}).click();
  await page.getByRole('heading',{name:'需要安全验证',exact:true}).waitFor();
  assert.equal(await page.locator('.ncm-qr').count(),0);
  assert.match(await page.getByRole('alert').innerText(),/暂不支持完成该验证/);
  assert.equal(await page.getByRole('button',{name:'重试连接',exact:true}).count(),0);
  const verificationPolls=calls.filter(c=>c==='check').length;
  await page.waitForTimeout(3000);
  assert.equal(calls.filter(c=>c==='check').length,verificationPolls,'Verification must not silently poll or ask users to retry an unsupported challenge');
  assert.deepEqual(errors,[]);
  console.log('PASS a restricted QR stops requesting scans; confirmed login survives profile failure and panel reopening; retry does not generate a new QR or auto-loop');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
