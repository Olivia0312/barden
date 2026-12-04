const BASE=process.env.BARDEN_TEST_URL||'http://127.0.0.1:4173';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');const Original=window.Audio;window.testMedia=[];window.Audio=function(...args){const el=new Original(...args);window.testMedia.push(el);return el;};});
await context.route('**/api/auth/session',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({enabled:false,user:null})}));
const page=await context.newPage(),errors=[],plays=[];page.on('pageerror',e=>errors.push(e.message));
const tracks=['窗边的午后','雨后漫步','慢慢来','下一页的歌曲'].map((name,i)=>({id:String(i+1),name,artist:'测试音频',cover:''}));
const wav=Buffer.alloc(44+8000*2*30);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
await context.route('https://m7.music.126.net/**',route=>{
  const range=route.request().headers().range?.match(/bytes=(\d+)-(\d*)/),start=Number(range?.[1]||0),end=range?.[2]?Math.min(Number(range[2]),wav.length-1):wav.length-1;
  return route.fulfill({status:range?206:200,contentType:'audio/wav',headers:{'Accept-Ranges':'bytes','Content-Length':String(end-start+1),...(range?{'Content-Range':`bytes ${start}-${end}/${wav.length}`}:{})},body:wav.subarray(start,end+1)});
});
await context.route('http://127.0.0.1:4174/**',async route=>{
  const r=route.request(),action=new URL(r.url()).pathname.split('/').at(-1),data=r.postDataJSON()||{};
  const headers={'Access-Control-Allow-Origin':BASE,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type, X-Barden-Request','Access-Control-Allow-Methods':'GET, POST'};
  if(r.method()==='OPTIONS')return route.fulfill({status:204,headers});let body={};
  if(['status','verify'].includes(action))body={connected:true,user:{id:'test',name:'测试读者'}};
  if(action==='playlists')body={items:[{id:'p1',name:'午后的书房',count:4,cover:''}],more:false};
  if(action==='tracks')body={items:data.offset?tracks.slice(3):tracks.slice(0,3),more:!data.offset};
  if(action==='play'){plays.push(data.id);body={url:'https://m7.music.126.net/'+data.id+'.wav'};}
  await route.fulfill({headers,contentType:'application/json',body:JSON.stringify(body)});
});
const button=name=>page.getByRole('button',{name,exact:true});
const title=()=>page.locator('[data-now-track]').innerText();
const ready=()=>page.waitForFunction(()=>{const a=window.testMedia[0];return a&&!a.paused&&!a.ended&&a.readyState>=2;});
async function end(){await ready();await page.waitForFunction(()=>{const a=window.testMedia[0];return a.seekable.length&&a.seekable.end(a.seekable.length-1)>=a.duration-.1;});await page.evaluate(()=>{const a=window.testMedia[0];a.currentTime=a.duration-.05;});}
async function open(){await button('音乐').click();await button('网易云').click();await page.locator('.ncm-playlist').click();}
async function track(name){await button('播放 '+name).click();await ready();}
try{
  await mkdir('qa-v023',{recursive:true});await page.goto(BASE+'/');await page.locator('[data-room-3d][data-ready=true]').waitFor();await open();await track(tracks[0].name);
  await button('播放模式：顺序播放').waitFor();assert.equal(await button('上一首').isDisabled(),true);await end();await page.waitForFunction(()=>document.querySelector('[data-now-track]').textContent==='雨后漫步');await ready();assert.equal(plays.at(-1),'2');
  await button('下一首').click();await ready();assert.equal(await title(),tracks[2].name);assert.equal(await button('下一首').isDisabled(),true);
  await button('加载更多').click();await button('播放 下一页的歌曲').waitFor();assert.equal(await button('下一首').isEnabled(),true);await button('下一首').click();await ready();assert.equal(await title(),tracks[3].name);
  const endCount=plays.length;await end();await page.waitForFunction(()=>window.testMedia[0].ended);assert.equal(plays.length,endCount,'Sequence stops at the last song');
  await track(tracks[0].name);await button('播放模式：顺序播放').click();await button('播放模式：随机播放').waitFor();const history=[await title()];
  for(let i=0;i<3;i++){await button('下一首').click();await ready();history.push(await title());}assert.equal(new Set(history).size,4,'Shuffle visits every song before repeating');
  await button('上一首').click();await ready();assert.equal(await title(),history[2]);await button('下一首').click();await ready();assert.equal(await title(),history[3]);
  await button('播放模式：随机播放').click();await button('播放模式：单曲循环').waitFor();const repeatTitle=await title(),repeatCount=plays.length;await end();await page.waitForFunction(()=>window.testMedia[0].currentTime<3&&!window.testMedia[0].paused);assert.equal(await title(),repeatTitle);assert.equal(plays.length,repeatCount+1);
  await track(tracks[0].name);await button('下一首').click();await ready();assert.equal(await title(),tracks[1].name,'Manual next exits current track in repeat-one mode');
  for(const [width,height] of [[320,568],[390,844],[430,932]]){await page.setViewportSize({width,height});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.ok(await page.locator('.music-steps button').evaluateAll(ns=>ns.every(n=>{const r=n.getBoundingClientRect();return r.width>=44&&r.height>=44;})));await page.locator('.sheet-panel').evaluate(n=>n.scrollTop=0);await page.waitForTimeout(200);await page.screenshot({path:'qa-v023/music-mode-'+width+'.png'});}
  await button('关闭').click();await button('书架').click();assert.equal(await page.evaluate(()=>window.testMedia[0].paused),false);await button('返回').click();await button('音乐').click();await button('播放模式：单曲循环').waitFor();
  await page.reload();await page.locator('[data-room-3d][data-ready=true]').waitFor();assert.equal(await page.evaluate(()=>window.testMedia[0].paused),true);await open();await track(tracks[0].name);await button('播放模式：单曲循环').waitFor();await button('播放模式：单曲循环').click();await button('播放模式：顺序播放').waitFor();
  assert.deepEqual(errors,[]);console.log('PASS natural track end in sequence/repeat, shuffle bag/history, manual next, queue extension, persisted mode/no autoplay, navigation and 320/390/430 touch controls');
}catch(e){console.log({plays,errors,media:await page.evaluate(()=>window.testMedia.map(a=>({time:a.currentTime,duration:a.duration,paused:a.paused,ended:a.ended,ready:a.readyState,src:a.src})))});await page.screenshot({path:'qa-v023/music-mode-failure.png'});throw e;}finally{await browser.close();}
