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
  if(['/style.css','/mobile.css','/music.css'].includes(pathname)){res.setHeader('Content-Type','text/css');res.end(await readFile(new URL('..'+pathname,import.meta.url)));return;}
  res.setHeader('Content-Type','text/html');res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/mobile.css"><link rel="stylesheet" href="/music.css"><main id="music" style="width:100%;max-width:390px;box-sizing:border-box;padding:20px;margin:auto"></main>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const page=await browser.newPage({viewport:{width:390,height:844}}),calls=[],errors=[];
let pending=false,connected=false,blocked=true,phase='confirm',verification=null;
const challenge={url:'https://st.music.163.com/encrypt-pages?verifyToken=fixture',image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',expiresAt:Date.now()+600000};
if(process.env.BARDEN_MUSIC_SCREENSHOT){const {default:qr}=await import('../server/music/node_modules/qrcode/lib/index.js');challenge.image=await qr.toDataURL(challenge.url,{width:280,margin:2});}
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/api/music/**',async route=>{
  const action=new URL(route.request().url()).pathname.split('/').at(-1);calls.push(action);
  let status=200,body={};const user={id:'1',name:'测试读者'};
  if(action==='status')body={connected,pending,verification,user:connected?user:null};
  if(action==='qr')body={image:'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',status:'waiting'};
  if(action==='check'){
    if(blocked){pending=phase==='profile';status=phase==='verification'?403:429;if(phase==='verification')verification=challenge;body={pending,verification,code:phase==='verification'?'source_verification':'source_restricted',error:phase==='verification'?'请先完成网易云安全验证，再回来继续连接。':'网易云暂时限制了这次请求，请稍后再试。'};}
    else{pending=false;connected=true;body={connected:true,user};}
  }
  if(action==='resume-verification'){
    if(blocked){status=403;body={code:'source_verification',verification,error:'请先完成网易云安全验证，再回来继续连接。'};}
    else{verification=null;connected=true;body={connected:true,user};}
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
  await page.getByRole('heading',{name:'安全验证',exact:true}).waitFor();
  await page.getByRole('img',{name:'网易云安全验证二维码'}).waitFor();
  assert.equal(await page.getByRole('link',{name:'打开网易云验证页 ↗'}).getAttribute('href'),challenge.url);
  assert.equal(await page.getByRole('link',{name:'打开网易云验证页 ↗'}).getAttribute('rel'),'noopener noreferrer');
  assert.ok(await page.getByRole('button',{name:'已完成，继续连接',exact:true}).evaluate(el=>el.getBoundingClientRect().height>=44));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'No horizontal overflow on a phone');
  if(process.env.BARDEN_MUSIC_SCREENSHOT)await page.screenshot({path:process.env.BARDEN_MUSIC_SCREENSHOT,fullPage:true});
  assert.equal(await page.getByRole('button',{name:'重试连接',exact:true}).count(),0);
  const verificationPolls=calls.filter(c=>c==='check').length;
  await page.waitForTimeout(3000);
  assert.equal(calls.filter(c=>c==='check').length,verificationPolls,'Verification must not silently poll');
  await page.evaluate(()=>{window.library.destroy();window.mount();});
  await page.getByRole('button',{name:'已完成，继续连接',exact:true}).click();
  await page.getByRole('alert').waitFor();
  assert.equal(connected,false,'Clicking completed must not authorize without provider acceptance');
  await page.getByRole('img',{name:'网易云安全验证二维码'}).waitFor();
  blocked=false;
  await page.getByRole('button',{name:'已完成，继续连接',exact:true}).click();
  await page.getByRole('button',{name:/自己的歌单/}).waitFor();
  assert.equal(calls.filter(c=>c==='qr').length,2,'Verification retains the second original login session');
  assert.equal(await page.locator('.ncm-qr').count(),0);
  connected=false;verification={expired:true};
  await page.evaluate(()=>{window.library.destroy();window.mount();});
  await page.getByRole('heading',{name:'验证已过期',exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'打开网易云验证页 ↗'}).count(),0);
  await page.getByRole('button',{name:'重新连接',exact:true}).waitFor();
  verification={...challenge,url:'https://evil.invalid/steal'};
  await page.evaluate(()=>{window.library.destroy();window.mount();});
  await page.getByRole('button',{name:'连接网易云音乐',exact:true}).waitFor();
  assert.equal(await page.locator('a[href*="evil.invalid"]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS restricted polling pauses; profile recovery and verification survive reopening; completion is checked upstream; expired and untrusted verification links are not exposed');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
