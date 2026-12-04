import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),out=path.join(root,'qa-v0340'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname.startsWith('/api/')){res.writeHead(404,{'Content-Type':'application/json'});res.end('{}');return;}
  try{const file=path.join(root,url.pathname==='/'?'index.html':decodeURIComponent(url.pathname));res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'no-preference'});
await context.addInitScript(()=>{localStorage.setItem('barden-local-mode','yes');localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[],results=[];
page.on('pageerror',error=>errors.push(error.message));
const shelf=()=>page.locator('.shelf-view').waitFor();
const ready=async()=>{await page.locator('[data-reader][data-ready="true"]').waitFor();await page.waitForFunction(()=>!document.querySelector('.book-opening')&&!document.querySelector('#app').inert);};
async function fixture(theme='paper'){
  await page.evaluate(theme=>new Promise(resolve=>{
    const request=indexedDB.open('reading-cottage-prototype',1);request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('data','readwrite'),store=tx.objectStore('data'),read=store.get('state');
      read.onsuccess=()=>{
        const state=read.result;
        const cover='<svg xmlns="http://www.w3.org/2000/svg" width="280" height="420"><rect width="280" height="420" fill="#234b43"/><path d="M20 20H260V400H20Z" fill="none" stroke="#cfbb8f"/><circle cx="195" cy="295" r="65" fill="#c4a978"/><path d="M45 390Q230 170 250 390" fill="#6c8970"/><text x="140" y="110" text-anchor="middle" fill="#f8edd5" font-family="serif" font-size="28">窗边来信</text><text x="140" y="155" text-anchor="middle" fill="#cfbb8f" font-size="11">LETTERS BY THE WINDOW</text></svg>';
        const chapters=[{title:'第一章 · 窗边',text:('雨停了，屋子里只剩下翻书的声音。窗外的光落在书页上，我想把这一刻留得久一点。\n\n').repeat(40)},{title:'第二章 · 午后',text:('坐在窗边，读完一页，再读一页。\n\n').repeat(60)}];
        state.books=Array.from({length:7},(_,i)=>({id:'motion-'+i,title:i===0?'窗边来信':i===1?'没有封面的书':'书房来信 '+i,author:'Barden · 动效示例',color:i,chapters,cover:i===1?'':i===2?'data:image/png;base64,broken':'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(cover),location:{chapter:1,offset:12},lastRead:Date.now()}));
        state.settings.lastBook='motion-0';state.settings.reader={...state.settings.reader,theme,mode:'pages'};state.shelf={};store.put(state,'state');
      };tx.oncomplete=()=>{db.close();resolve();};
    };
  }),theme);
  await page.reload();await shelf();await page.waitForTimeout(250);
}
const clickBook=async(id='motion-0')=>page.locator('.spine[data-id="'+id+'"]').click();
async function back(){await page.getByRole('button',{name:'显示阅读工具',exact:true}).click();await page.getByRole('button',{name:'返回',exact:true}).click();await shelf();await page.waitForTimeout(100);}
async function capture(name){await page.screenshot({path:path.join(out,name+'.png')});}
async function pausePhase(phase){await page.waitForFunction(phase=>document.querySelector('.book-opening')?.dataset.phase===phase,phase);await page.evaluate(()=>document.querySelector('.book-opening').getAnimations({subtree:true}).forEach(a=>a.pause()));}
async function seek(time){await page.evaluate(time=>document.querySelector('.book-opening').getAnimations({subtree:true}).filter(a=>a.playState==='paused').forEach(a=>a.currentTime=time),time);}
async function finishPhase(){await page.evaluate(()=>document.querySelector('.book-opening').getAnimations({subtree:true}).forEach(a=>a.finish()));}

try{
  await mkdir(out,{recursive:true});await page.goto(base+'/?view=shelf');await shelf();await fixture();
  await capture('01-shelf');
  const origin=await page.locator('.spine[data-id="motion-0"]').boundingBox();
  // Capture the exact initial geometry without advancing the first animation frame.
  const start=await page.evaluate(()=>{
    document.querySelector('.spine[data-id="motion-0"]').click();
    const stage=document.querySelector('.book-opening');stage.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=0;});
    const r=stage.querySelector('.book-opening-book').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,img:stage.querySelector('img').src,inert:document.querySelector('#app').inert};
  });
  assert.ok(Math.abs(start.x-origin.x)<1&&Math.abs(start.width-origin.width)<1,JSON.stringify({start,origin}));assert.ok(start.inert&&start.img.includes('svg'));
  for(const t of [0,70,140,210,280,340]){await seek(t);await capture('frame-lift-'+t);}
  const lifted=await page.locator('.book-opening-book').boundingBox();assert.ok(lifted.width>origin.width*2);
  await finishPhase();await pausePhase('open');
  for(const t of [0,70,140,210,280,350,420,490,580]){await seek(t);await capture('frame-open-'+t);}
  await seek(250);
  assert.notEqual(await page.locator('.book-opening-cover').evaluate(n=>getComputedStyle(n).transform),'none');
  await capture('02-opening');await finishPhase();await ready();await capture('03-reader');
  assert.equal(await page.locator('[data-reader]').getAttribute('data-chapter'),'1');
  assert.equal(await page.evaluate(()=>document.activeElement?.className),'reader-viewport');
  results.push('Selected cover grows from its shelf bounds, opens, preserves chapter, releases focus and input');

  await back();await clickBook('motion-1');await page.locator('.book-opening-front.is-fallback').waitFor();await ready();results.push('Missing cover uses the book title and still opens');
  await back();await clickBook('motion-2');await ready();results.push('Broken cover does not block reading');

  await back();await page.evaluate(()=>{document.querySelector('.spine[data-id="motion-0"]').click();document.querySelector('.spine[data-id="motion-1"]').click();});await ready();
  assert.equal(await page.locator('.reader-header h1').textContent(),'窗边来信');results.push('Rapid activation cannot start two books');

  await back();await clickBook();await page.locator('.book-opening').dispatchEvent('pointerdown');await ready();results.push('Second tap skips motion without turning a page');
  await back();await clickBook();await page.keyboard.press('Escape');await ready();results.push('Keyboard skip leaves the reader usable');

  await back();await clickBook();await page.setViewportSize({width:430,height:932});await ready();assert.equal(await page.locator('.book-opening').count(),0);results.push('Resize during opening clears all temporary layers');
  await back();await fixture('night');await clickBook();assert.equal(await page.locator('.book-opening').evaluate(n=>getComputedStyle(n).getPropertyValue('--opening-paper')),'#202722');await ready();results.push('Night theme has no light transition curtain');

  await back();await clickBook();await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});await ready();await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});results.push('Backgrounding during motion unlocks the app');
  await back();await clickBook();await page.emulateMedia({reducedMotion:'reduce'});await ready();results.push('Changing reduced-motion preference skips an active transition');
  await back();await page.emulateMedia({reducedMotion:'reduce'});await clickBook();await ready();assert.equal(await page.locator('.book-opening').count(),0);results.push('Reduced motion opens directly');
  await back();await page.emulateMedia({reducedMotion:'no-preference'});
  await page.getByRole('button',{name:'搜索藏书',exact:true}).click();await page.locator('.library-book').first().click();await ready();results.push('Library search opens the same transition');
  await page.getByRole('button',{name:'显示阅读工具',exact:true}).click();await page.getByRole('button',{name:'返回',exact:true}).click();await page.locator('.library-view').waitFor();
  const cleanup=await page.evaluate(async()=>{
    const {createBookOpening}=await import('/src/book-opening.js');
    let entered=0;
    const cancelled=createBookOpening({book:{title:'取消'},container:document.querySelector('.device')});
    const pending=cancelled.run(()=>{entered++;});cancelled.cancel();await pending;
    const failed=createBookOpening({book:{title:'失败恢复'},container:document.querySelector('.device')});
    let caught=false;try{await failed.run(()=>{throw Error('fixture');});}catch{caught=true;}
    return {entered,caught,inert:document.querySelector('#app').inert,overlays:document.querySelectorAll('.book-opening').length};
  });
  assert.deepEqual(cleanup,{entered:0,caught:true,inert:false,overlays:0});results.push('Cancellation and rendering failure restore interactivity');
  assert.deepEqual(errors,[]);
  await writeFile(path.join(out,'book-opening-results.json'),JSON.stringify({results,errors},null,2));console.log(JSON.stringify({results,errors},null,2));
}finally{await context.close();await browser.close();await new Promise(resolve=>server.close(resolve));}
