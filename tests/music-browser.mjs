import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');const Original=window.Audio;window.testMedia=[];window.Audio=function(...args){const el=new Original(...args);window.testMedia.push(el);return el;};});
const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
let connected=false,polls=0,expired=false,blocked=false,playDelay=0,failList=false,expireSession=false;
const requests=[];const wav=Buffer.alloc(44+44100*2*12);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(44100,24);wav.writeUInt32LE(88200,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
for(let i=0;i<(wav.length-44)/2;i++)wav.writeInt16LE(Math.round(Math.sin(i/44100*Math.PI*2*220)*200),44+i*2);
await context.route('https://m7.music.126.net/**',route=>route.fulfill({status:200,contentType:'audio/wav',body:wav}));
await context.route('http://127.0.0.1:4174/**',async route=>{
  const request=route.request(),action=new URL(request.url()).pathname.split('/').at(-1),data=request.postDataJSON()||{};requests.push(action);
  const headers={'Access-Control-Allow-Origin':'http://127.0.0.1:4173','Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type, X-Barden-Request','Access-Control-Allow-Methods':'GET, POST'};
  let status=200,body={};const user={id:'1',name:'Barden 测试读者'};
  if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
  if(action==='status'||action==='verify')body={connected,user:connected?user:null};
  if(action==='verify'&&expireSession){status=401;body={code:'login_required',error:'网易云登录已过期，请重新连接。'};}
  if(action==='qr'){polls=0;body={image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY9sAAAAASUVORK5CYII=',status:'waiting'};}
  if(action==='check'){polls++;if(expired)body={status:'expired'};else if(polls<2)body={status:'confirm'};else{connected=true;body={connected:true,user};}}
  if(action==='playlists'){if(failList){status=502;body={error:'暂时无法读取歌单'};}else body={items:[{id:'1',name:'午后读书 · 爵士与钢琴',count:3,cover:''}],more:false};}
  if(action==='tracks')body={items:[{id:'2',name:'窗边的午后',artist:'测试作曲者',cover:''},{id:'3',name:'一间自己的书房 · 用于检查超长曲名换行',artist:'Barden 原创测试音频',cover:''},{id:'4',name:'仅限试听的歌曲',artist:'测试',cover:''}],more:true};
  if(action==='tracks'&&data.offset){assert.equal(data.offset,50,'Track page advances by source positions, even if deleted songs are absent');body={items:[{id:'5',name:'下一页的歌曲',artist:'测试',cover:''}],more:false};}
  if(action==='play'){if(playDelay)await new Promise(r=>setTimeout(r,playDelay));if(blocked||data.id==='4'){status=403;body={code:'preview_only',error:'这首歌目前只能试听，请在网易云中确认会员或购买状态。'};}else body={url:'https://m7.music.126.net/'+data.id+'.wav'};}
  if(action==='disconnect'){connected=false;body={connected:false};}
  await route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(body)}).catch(()=>{});
});
const button=name=>page.getByRole('button',{name,exact:true});
const open=async()=>{await button('音乐').click();await button('网易云').click();};
try{
  await mkdir('qa-v022',{recursive:true});await page.goto('http://127.0.0.1:4173/?v=0.22.0');await page.locator('[data-room-3d][data-ready=true]').waitFor();await open();await button('使用扫码登录').click();await button('连接网易云音乐').waitFor();
  await page.screenshot({path:'qa-v022/connect.png'});
  expired=true;await button('连接网易云音乐').click();await button('重新生成二维码').waitFor();
  expired=false;await button('重新生成二维码').click();await page.getByText('请在网易云中确认登录',{exact:true}).waitFor();await page.locator('.ncm-playlist').waitFor();
  await page.locator('.ncm-playlist').click();await button('加载更多').click();await button('播放 下一页的歌曲').waitFor();await button('播放 窗边的午后').click();await button('暂停').waitFor();assert.equal(await page.evaluate(()=>window.testMedia[0].paused),false);
  assert.equal(await page.locator('[data-room-3d]').getAttribute('data-music-playing'),'true');
  await button('下一首').click();await page.locator('[data-now-track]').filter({hasText:'一间自己的书房'}).waitFor();await button('暂停').waitFor();
  for(const [width,height] of [[320,568],[390,844],[430,932]]){await page.setViewportSize({width,height});const overflow=await page.evaluate(()=>{const p=document.querySelector('.sheet-panel');return Math.max(document.documentElement.scrollWidth-innerWidth,p.scrollWidth-p.clientWidth);});assert.ok(overflow<=1);await page.screenshot({path:'qa-v022/playlist-'+width+'.png'});}
  await page.setViewportSize({width:390,height:844});await button('暂停').click();assert.equal(await page.evaluate(()=>window.testMedia[0].paused),true);await button('播放').click();await button('暂停').waitFor();
  await page.getByRole('slider',{name:'音乐音量'}).fill('33');assert.equal(await page.evaluate(()=>window.testMedia[0].volume),.33);
  await button('关闭').click();assert.equal(await page.evaluate(()=>window.testMedia[0].paused),false);await button('书架').click();assert.equal(await page.evaluate(()=>window.testMedia[0].paused),false);await button('返回').click();await button('音乐').click();await button('暂停').waitFor();
  await button('播放 仅限试听的歌曲').click();await page.locator('.music-status').filter({hasText:'只能试听'}).waitFor();assert.equal(await page.evaluate(()=>window.testMedia[0].paused),true);
  playDelay=500;await button('播放 窗边的午后').click();await button('环境音').click();await button('雨落窗边').click();await page.waitForTimeout(700);assert.equal(await page.locator('[data-now-track]').innerText(),'雨落窗边');assert.equal(await page.evaluate(()=>window.testMedia[0].paused),true);playDelay=0;
  await button('网易云').click();await button('断开').waitFor();await button('断开').click();await button('连接网易云音乐').waitFor();assert.equal(connected,false);
  const count=requests.filter(s=>s==='check').length;await button('连接网易云音乐').click();await page.locator('.ncm-qr').waitFor();await button('关闭').click();await page.waitForTimeout(3000);assert.equal(requests.filter(s=>s==='check').length,count,'Closing panel stops QR polling');
  connected=true;await page.reload();await page.locator('[data-room-3d][data-ready=true]').waitFor();await open();await page.locator('.ncm-playlist').waitFor();assert.equal(await page.evaluate(()=>window.testMedia[0].paused),true,'Reload never auto-plays');
  failList=true;await button('刷新').click();await page.getByRole('alert').waitFor();failList=false;await button('重试').click();await page.locator('.ncm-playlist').waitFor();
  expireSession=true;await button('关闭').click();await button('音乐').click();await button('使用扫码登录').click();await button('连接网易云音乐').waitFor();assert.ok((await page.getByRole('alert').innerText()).includes('登录已过期'));
  assert.deepEqual(errors,[]);console.log('PASS QR expiry/confirmation, personal playlists, actual audio playback/queue/volume, room state, navigation, rights errors, stale-play cancellation, disconnect, polling cleanup, refresh session, no autoplay, 320/390/430 layouts');
}catch(e){await page.screenshot({path:'qa-v022/failure.png'});throw e;}finally{await browser.close();}
