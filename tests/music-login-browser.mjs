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
let smsInvalid=true,smsRestricted=false;
let pending=false,connected=false,blocked=true,phase='confirm',verification=null;
const challenge={url:'https://st.music.163.com/encrypt-pages?verifyToken=fixture',image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',expiresAt:Date.now()+600000};
if(process.env.BARDEN_MUSIC_SCREENSHOT){const {default:qr}=await import('../server/music/node_modules/qrcode/lib/index.js');challenge.image=await qr.toDataURL(challenge.url,{width:280,margin:2});}
const accountChallenge={...challenge,kind:'account',url:'https://st.music.163.com/st/user-new/phoneReuse/index.html?sign=fixture%2bsign'};
if(process.env.BARDEN_ACCOUNT_VERIFICATION_SCREENSHOT){const {default:qr}=await import('../server/music/node_modules/qrcode/lib/index.js');accountChallenge.image=await qr.toDataURL(accountChallenge.url,{width:280,margin:2});}
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/api/music/**',async route=>{
  const action=new URL(route.request().url()).pathname.split('/').at(-1);calls.push(action);
  let status=200,body={};const user={id:'1',name:'测试读者'};
  if(action==='disconnect'){connected=false;pending=false;verification=null;}
  if(action==='sms-send')body={sent:true,acknowledgement:'accepted',retryAfter:60};
  if(action==='sms-login'){if(smsRestricted==='missing'){status=403;verification=null;body={code:'source_login_restricted',verification,error:'网易云拒绝了这次验证码登录（10004），且未提供可用的验证入口。'};}else if(smsRestricted){status=403;verification=smsRestricted==='account'?accountChallenge:challenge;body={code:'source_verification',verification,error:'请先完成网易云安全验证，再回来继续连接。'};}else if(smsInvalid){status=400;body={code:'sms_invalid',error:'验证码不正确或已失效，请检查后重试。'};}else{connected=true;body={connected:true,user};}}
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
  await page.getByRole('heading',{name:'手机号登录',exact:true}).waitFor();
  assert.equal(calls.includes('sms-send'),false,'Opening the screen must not send SMS');
  await page.getByLabel('手机号',{exact:true}).fill('123');
  await page.getByRole('button',{name:'获取验证码',exact:true}).click();
  assert.match(await page.getByRole('alert').innerText(),/正确/);
  assert.equal(calls.includes('sms-send'),false);
  await page.getByLabel('手机号',{exact:true}).fill('13800000000');
  await page.getByRole('button',{name:'获取验证码',exact:true}).click();
  await page.getByText('网易云已受理，请留意短信',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-music-action="sms-send"]').isDisabled(),true);
  await page.getByLabel('短信验证码',{exact:true}).fill('123456');
  await page.getByRole('button',{name:'登录并连接',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'验证码不正确'}).waitFor();
  assert.equal(await page.getByLabel('短信验证码',{exact:true}).inputValue(),'');
  assert.equal(await page.getByLabel('手机号',{exact:true}).inputValue(),'13800000000');
  for(const width of [320,390,430]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'SMS screen fits '+width);
    for(const name of ['登录并连接','使用扫码登录'])assert.ok(await page.getByRole('button',{name,exact:true}).evaluate(el=>el.getBoundingClientRect().height>=44));
  }
  await page.setViewportSize({width:390,height:844});
  if(process.env.BARDEN_SMS_SCREENSHOT)await page.screenshot({path:process.env.BARDEN_SMS_SCREENSHOT,fullPage:true});
  smsInvalid=false;
  await page.getByLabel('短信验证码',{exact:true}).fill('654321');
  await page.getByRole('button',{name:'登录并连接',exact:true}).click();
  await page.getByRole('button',{name:/自己的歌单/}).waitFor();
  assert.equal(calls.filter(c=>c==='sms-send').length,1);
  assert.equal(await page.locator('input').count(),0,'Code fields disappear after login');
  connected=false;
  await page.evaluate(()=>{window.library.destroy();window.mount();});
  await page.getByRole('button',{name:'使用扫码登录',exact:true}).click();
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
  await page.getByRole('button',{name:'使用扫码登录',exact:true}).click();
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
  await page.getByRole('heading',{name:'手机号登录',exact:true}).waitFor();
  assert.equal(await page.locator('a[href*="evil.invalid"]').count(),0);
  verification=null;connected=false;smsRestricted=true;blocked=false;
  await page.evaluate(()=>{window.library.destroy();window.mount();});
  await page.getByLabel('手机号',{exact:true}).fill('13800000000');
  await page.getByRole('button',{name:'获取验证码',exact:true}).click();
  await page.getByText('网易云已受理，请留意短信',{exact:true}).waitFor();
  await page.getByLabel('短信验证码',{exact:true}).fill('123456');
  await page.getByRole('button',{name:'登录并连接',exact:true}).click();
  await page.getByRole('heading',{name:'安全验证',exact:true}).waitFor();
  await page.getByRole('button',{name:'已完成，继续连接',exact:true}).click();
  await page.getByRole('button',{name:/自己的歌单/}).waitFor();
  assert.equal(calls.filter(c=>c==='sms-send').length,2,'Verification resumes without resending');
  connected=false;verification=null;smsRestricted='account';
  await page.evaluate(()=>{window.library.destroy();window.mount();});
  await page.getByLabel('手机号',{exact:true}).fill('13800000000');
  await page.getByRole('button',{name:'获取验证码',exact:true}).click();
  await page.getByText('网易云已受理，请留意短信',{exact:true}).waitFor();
  await page.getByLabel('短信验证码',{exact:true}).fill('123456');
  await page.getByRole('button',{name:'登录并连接',exact:true}).click();
  await page.getByRole('heading',{name:'账号安全验证',exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'打开网易云验证页 ↗'}).getAttribute('href'),accountChallenge.url);
  assert.equal(await page.locator('input').count(),0,'Do not ask for another code while verification is pending');
  await page.evaluate(()=>{window.library.destroy();window.mount();});
  await page.getByRole('heading',{name:'账号安全验证',exact:true}).waitFor();
  for(const width of [320,390,430]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Account verification fits '+width);
  }
  await page.setViewportSize({width:390,height:844});
  if(process.env.BARDEN_ACCOUNT_VERIFICATION_SCREENSHOT)await page.screenshot({path:process.env.BARDEN_ACCOUNT_VERIFICATION_SCREENSHOT,fullPage:true});
  await page.getByRole('button',{name:'已完成，继续连接',exact:true}).click();
  await page.getByRole('button',{name:/自己的歌单/}).waitFor();
  assert.equal(calls.filter(c=>c==='sms-send').length,3,'Account verification resumes without resending');
  connected=false;verification=null;smsRestricted='missing';
  await page.evaluate(()=>{window.library.destroy();window.mount();});
  await page.getByLabel('手机号',{exact:true}).fill('13800000000');
  await page.getByRole('button',{name:'获取验证码',exact:true}).click();
  await page.getByText('网易云已受理，请留意短信',{exact:true}).waitFor();
  await page.getByLabel('短信验证码',{exact:true}).fill('123456');
  await page.getByRole('button',{name:'登录并连接',exact:true}).click();
  await page.getByRole('heading',{name:'暂时无法登录',exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'打开网易云验证页 ↗'}).count(),0);
  assert.equal(await page.getByRole('button',{name:'登录并连接',exact:true}).count(),0);
  await page.getByRole('button',{name:'返回登录',exact:true}).click();
  await page.getByRole('heading',{name:'手机号登录',exact:true}).waitFor();
  assert.equal(calls.filter(c=>c==='sms-send').length,4,'Returning to login never sends an SMS');
  assert.deepEqual(errors,[]);
  console.log('PASS restricted polling pauses; profile recovery and verification survive reopening; completion is checked upstream; expired and untrusted verification links are not exposed');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
