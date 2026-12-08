import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),out=path.join(root,'qa-reader-layout');
const index=await readFile(path.join(root,'index.html'),'utf8');
const styles=[...index.matchAll(/<link rel="stylesheet"[^>]+>/g)].map(m=>m[0]).join('');
const fixture=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">${styles}</head><body><div id="app"><main class="device device-reader"><div class="statusbar"></div><section class="view reader-view" data-reader></section><div class="sheet-host"></div></main></div><script type="module">
import {mountReader} from '/src/reader.js';
window.startReader=options=>{
 window.reader?.destroy();
 const prose=('窗外的光落在书页上，她坐下来，继续读着昨天没有读完的故事。'.repeat(12));
 window.book={id:'layout',title:'窗边来信',author:'Barden',chapters:[{title:'第一章',text:Array.from({length:24},()=>prose+'\\n\\n“请稍等。”\\n\\n“谢谢。”').join('\\n\\n')}],location:{chapter:0,offset:900}};
 window.state={settings:{reader:{fontSize:20,font:'sans',mode:'pages',...options}},notes:[],highlights:[],bookmarks:[]};
 window.reader=mountReader(document.querySelector('[data-reader]'),{book,state,onSave:()=>{}});
};startReader();</script></body></html>`;
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end(fixture);return;}
  const file=path.join(root,url.pathname),ext=path.extname(file);
  res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css'})[ext]||'application/octet-stream');
  let data=await readFile(file);
  // Desktop headless engines have zero safe-area insets. Exercise iPhone's
  // layout using the same CSS expressions with controlled inset values.
  if(ext==='.css')data=data.toString().replaceAll('env(safe-area-inset-top)','var(--test-safe-top,0px)').replaceAll('env(safe-area-inset-bottom)','var(--test-safe-bottom,0px)');
  res.end(data);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const page=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
const errors=[];page.on('pageerror',error=>errors.push(error.message));
const ready=async()=>{await page.locator('[data-reader][data-ready=true]').waitFor();await page.waitForTimeout(160);};
const location=()=>page.evaluate(()=>({...book.location}));
const metrics=()=>page.evaluate(()=>{
 const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height,left:r.left,right:r.right};};
 const footer=document.querySelector('[data-reader]').dataset.chrome==='true'?'.reader-bottom':'.reader-quiet-footer';
 return {device:rect('.device'),reader:rect('[data-reader]'),viewport:rect('.reader-viewport'),footer:rect(footer),height:innerHeight,pages:Number(document.querySelector('[data-reader]').dataset.pageCount)};
});
async function toggle(){await page.locator('[data-reader]').evaluate(root=>{root.querySelector(root.dataset.chrome==='true'?'.reader-viewport':'.reader-quiet-footer').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:innerWidth/2,clientY:250}));});await ready();}
async function checkGeometry(){
 const m=await metrics();
 assert.ok(m.viewport.bottom<=m.footer.top-4,'The footer must not overlap the reading viewport');
 assert.ok(m.footer.top-m.viewport.bottom<=8,'Do not reserve unused space above the footer');
 assert.ok(m.viewport.height>=100,'The page must retain usable reading space');
 assert.ok(m.footer.bottom<=m.reader.bottom,'The footer must stay inside the reader');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
 const clipped=await page.locator('.reader-text').evaluate(text=>{
  const v=text.parentElement.getBoundingClientRect(),walker=document.createTreeWalker(text,NodeFilter.SHOW_TEXT);let node;
  while(node=walker.nextNode()){
   const range=document.createRange();range.selectNodeContents(node);
   for(const r of range.getClientRects()){
    if(r.left>=v.left-.5&&r.right<=v.right+.5&&r.top<v.bottom&&r.bottom>v.top&&r.bottom>v.bottom+.5)return true;
   }
  }return false;
 });
 // Scroll mode can intentionally show a partial line at the scrolling edge.
 if(await page.locator('[data-reader]').getAttribute('data-mode')==='pages')assert.equal(clipped,false,'Paged text must not cut off the final line');
 return m;
}
try{
 await mkdir(out,{recursive:true});
 await page.goto('http://127.0.0.1:'+server.address().port);await ready();
 await page.evaluate(()=>{document.documentElement.style.setProperty('--test-safe-top','59px');document.documentElement.style.setProperty('--test-safe-bottom','34px');});await ready();
 const before=await location(),quiet=await metrics();
 await page.screenshot({path:path.join(out,'quiet.png')});
 await toggle();const tools=await metrics();await page.screenshot({path:path.join(out,'tools.png')});
 assert.ok(tools.viewport.bottom<=tools.footer.top-4,'Expanded tools must not cover the reading viewport');
 assert.deepEqual(await location(),before,'Opening tools must preserve the canonical reading position');
 await toggle();assert.deepEqual(await location(),before);assert.equal((await metrics()).pages,quiet.pages);
 console.log('PASS reader tools reserve their own space and retain the reading position');
 // Reproduce a native bridge retaining a shorter visual viewport after a
 // keyboard resize. The reader's background must still cover the full screen.
 await page.evaluate(()=>{document.documentElement.classList.add('native-app');document.documentElement.style.setProperty('--native-viewport-height','828px');});await ready();
 const native=await checkGeometry();assert.equal(native.device.bottom,native.height);assert.equal(native.reader.bottom,native.height);
 await page.screenshot({path:path.join(out,'native-full-height.png')});
 console.log('PASS native reading canvas fills the screen despite a shorter cached visual viewport');
 for(const size of [{width:320,height:568},{width:393,height:852},{width:430,height:932},{width:852,height:393},{width:768,height:1024}]){
  await page.setViewportSize(size);
  await page.evaluate(({height})=>{document.documentElement.style.setProperty('--test-safe-top',height<600?'0px':'59px');document.documentElement.style.setProperty('--test-safe-bottom',height<600?'21px':'34px');},size);
  for(const mode of ['pages','scroll'])for(const fontSize of [20,30]){
   await page.evaluate(options=>startReader(options),{mode,fontSize});await ready();
   const initial=await location();await checkGeometry();
   await toggle();await checkGeometry();
   if(mode==='pages')assert.deepEqual(await location(),initial);
   await toggle();await checkGeometry();
   if(mode==='pages')assert.deepEqual(await location(),initial);
   if(mode==='scroll'){
    // Read to the end with controls visible, then ensure the final paragraph
    // and completion button can actually be scrolled above the tools.
    await toggle();await page.locator('.reader-viewport').evaluate(v=>v.scrollTop=v.scrollHeight);await page.waitForTimeout(100);
    const end=await page.locator('.reader-chapter-flow').evaluate(n=>({bottom:n.getBoundingClientRect().bottom,viewBottom:n.parentElement.getBoundingClientRect().bottom}));
    assert.ok(end.bottom<=end.viewBottom+1);await checkGeometry();
   }
  }
 }
 console.log('PASS portrait, landscape, tablet, large type, pagination and scroll-to-end with tools visible');
 await page.setViewportSize({width:393,height:852});
 await page.evaluate(()=>startReader({mode:'pages'}));await ready();await toggle();
 const offset=await location();await page.getByRole('button',{name:'下一页',exact:true}).click();await ready();
 const next=await location();assert.ok(next.offset>offset.offset);
 await toggle();assert.deepEqual(await location(),next);await toggle();assert.deepEqual(await location(),next);
 await page.getByRole('button',{name:'排版',exact:true}).click();await page.getByRole('button',{name:'增大字号',exact:true}).click();await ready();
 await page.getByRole('button',{name:'关闭',exact:true}).click();await ready();assert.deepEqual(await location(),next);await checkGeometry();
 await page.getByRole('button',{name:'添加书签',exact:true}).click();assert.deepEqual(await page.evaluate(()=>state.bookmarks[0].location),next);
 assert.deepEqual(errors,[]);
 console.log('PASS paging, type settings and bookmarks preserve the text anchor after reflow');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
