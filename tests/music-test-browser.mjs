import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const tone=Buffer.alloc(44+8000*10*2);tone.write('RIFF');tone.writeUInt32LE(tone.length-8,4);tone.write('WAVEfmt ',8);tone.writeUInt32LE(16,16);tone.writeUInt16LE(1,20);tone.writeUInt16LE(1,22);tone.writeUInt32LE(8000,24);tone.writeUInt32LE(16000,28);tone.writeUInt16LE(2,32);tone.writeUInt16LE(16,34);tone.write('data',36);tone.writeUInt32LE(tone.length-44,40);
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/tone.wav'){res.setHeader('Content-Type','audio/wav');res.end(tone);return;}
  if(path==='/music-test.html'){res.setHeader('Content-Type','text/html');res.end(await readFile(new URL('../web/music-test.html',import.meta.url)));return;}
  if(/^\/src\/[a-z0-9-]+\.js$/.test(path)||/^\/[a-z-]+\.css$/.test(path)){
    res.setHeader('Content-Type',path.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL('..'+path,import.meta.url)));return;
  }
  res.writeHead(404);res.end();
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const page=await browser.newPage({viewport:{width:390,height:844}}),calls=[],errors=[];
let authorized=false,connected=false;const expiresAt=Date.now()+600000;
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/api/music-test/**',async route=>{
  const action=new URL(route.request().url()).pathname.split('/').at(-1);calls.push(action);
  let body={},status=200;
  if(action==='claim'){assert.deepEqual(route.request().postDataJSON(),{invite:'fixture-invite'});authorized=true;body={authorized,expiresAt};}
  else if(!authorized){status=401;body={error:'请使用专属测试链接进入。',code:'test_required'};}
  else if(action==='status')body={connected,user:connected?{id:'1',name:'测试读者'}:null};
  else if(action==='sms-send')body={sent:true,acknowledgement:'accepted',retryAfter:60};
  else if(action==='sms-login'){status=403;body={error:'请先完成账号安全验证。',code:'source_verification',verification:{kind:'account',url:'https://st.music.163.com/st/user-new/phoneReuse/index.html?fixture=1',expiresAt}};}
  else if(action==='resume-verification'){connected=true;body={connected:true,user:{id:'1',name:'测试读者'}};}
  else if(action==='playlists')body={items:[{id:'1',name:'测试歌单',count:1}]};
  else if(action==='tracks')body={items:[{id:'2',name:'测试歌曲',artist:'测试',duration:10}]};
  else if(action==='play')body={url:base+'/tone.wav'};
  else if(action==='leave'){authorized=false;connected=false;body={authorized:false};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
});
try{
  await page.goto(base+'/music-test.html#invite=fixture-invite');
  await page.getByRole('heading',{name:'手机号登录',exact:true}).waitFor();
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(calls.includes('sms-send'),false);
  assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage})), '{}');
  for(const width of [320,390,430]){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Fits '+width);}
  await page.setViewportSize({width:390,height:844});
  if(process.env.BARDEN_MUSIC_TEST_SCREENSHOT)await page.screenshot({path:process.env.BARDEN_MUSIC_TEST_SCREENSHOT,fullPage:true});
  await page.getByLabel('手机号',{exact:true}).fill('13800000000');await page.getByRole('button',{name:'获取验证码',exact:true}).click();
  await page.getByText('网易云已受理，请留意短信',{exact:true}).waitFor();
  await page.getByLabel('短信验证码',{exact:true}).fill('123456');await page.getByRole('button',{name:'登录并连接',exact:true}).click();
  await page.getByRole('heading',{name:'账号安全验证',exact:true}).waitFor();
  await page.getByRole('button',{name:'已完成，继续连接',exact:true}).click();
  await page.getByRole('button',{name:/测试歌单/}).click();await page.getByRole('button',{name:'播放 测试歌曲',exact:true}).click();
  await page.getByText('正在播放',{exact:true}).waitFor();
  await page.getByRole('button',{name:'暂停',exact:true}).click();
  await page.getByRole('button',{name:'播放',exact:true}).waitFor();
  assert.equal(calls.filter(c=>c==='sms-send').length,1);
  await page.getByRole('button',{name:'结束本次测试',exact:true}).click();await page.getByText('已断开音乐账号。',{exact:true}).waitFor();
  assert.equal(await page.locator('#test-library').isVisible(),false);assert.equal(authorized,false);assert.deepEqual(errors,[]);
  console.log('PASS invite fragment cleared; no storage; mobile layout; SMS verification; playlist and real media playback; test logout');
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
