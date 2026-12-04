import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.glb':'model/gltf-binary','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/unused-harness'){res.setHeader('Content-Type','text/html');res.end('<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/room-3d.css"><style>body{margin:0;background:#faf6eb}#host{height:760px;display:flex}.room3d{--ink:#345940}</style><script type="importmap">{"imports":{"three":"/vendor/three/three.module.min.js"}}</script><main id="host"></main>');return;}
  if(pathname.startsWith('/api/')){res.writeHead(404,{'Content-Type':'application/json'});res.end('{}');return;}
  try{const file=path.join(root,pathname==='/'?'index.html':decodeURIComponent(pathname));res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});

const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('barden-local-mode','yes');localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true}),shelf=()=>page.locator('.shelf-view').waitFor();
const saved=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{resolve(q.result);db.close();};};}));
async function waitSaved(predicate){for(let i=0;i<80;i++){const s=await saved();if(predicate(s))return s;await page.waitForTimeout(50);}throw Error('State was not persisted');}
async function capture(name){await page.waitForFunction(()=>[...document.querySelectorAll('.shelf-frame-photo')].every(c=>c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3]>0));await page.screenshot({path:'qa-v033/'+name+'.png',animations:'disabled'});}
async function fit(){const result=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,view:document.querySelector('.shelf-view').scrollWidth-document.querySelector('.shelf-view').clientWidth,small:[...document.querySelectorAll('.shelf-view button:not(.spine)')].filter(n=>{const r=n.getBoundingClientRect();return r.width&&r.height&&(r.width<43.5||r.height<43.5);}).map(n=>[n.textContent,n.getBoundingClientRect().width,n.getBoundingClientRect().height])}));assert.ok(result.overflow<=1&&result.view<=1,JSON.stringify(result));assert.deepEqual(result.small,[]);}
async function fixture(count){
  // Covers and collection below are disposable fixtures in this isolated context.
  await page.evaluate(count=>new Promise(resolve=>{
    const request=indexedDB.open('reading-cottage-prototype',1);request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('data','readwrite'),store=tx.objectStore('data'),read=store.get('state');
      read.onsuccess=()=>{
        const state=read.result,original=state.books.find(b=>b.chapters)||{chapters:[{title:'第一章',text:'窗边的书页。'.repeat(100)}]},titles=['窗边来信','一间自己的小屋','雨停以后','灯下的纸页','缓慢的下午','留白练习','散步的人','海风与书'];
        const colors=[['#e7dfcb','#344c43'],['#344f55','#eee5cc'],['#e2d7b8','#7e503b'],['#b56349','#fff0d1'],['#d8dfca','#516348'],['#c4ccd0','#2e4656'],['#e9e0cc','#896a43'],['#665c53','#eee6d3']];
        state.books=Array.from({length:count},(_,i)=>{
          const title=titles[i%8],c=colors[i%8];
          const svg='<svg xmlns="http://www.w3.org/2000/svg" width="180" height="260"><rect width="180" height="260" fill="'+c[0]+'"/><circle cx="82" cy="204" r="64" fill="'+c[1]+'" opacity=".18"/><path d="M15 235 Q30 140 90 175 T180 150" fill="none" stroke="'+c[1]+'" opacity=".5"/><path d="M20 18H160M20 244H160" stroke="'+c[1]+'" opacity=".5"/><text x="92" y="38" font-family="serif" font-size="19" writing-mode="vertical-rl" fill="'+c[1]+'">'+title+'</text><text x="90" y="231" text-anchor="middle" font-family="serif" font-size="8" fill="'+c[1]+'">BARDEN</text></svg>';
          return {...original,id:'fixture-'+i,title,author:'Barden · 原创示例',cover:i%11===10?'':'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),color:i%8,lastRead:undefined,location:{chapter:0,offset:0}};
        });
        if(count){state.books[1].lastRead=Date.now();state.books[1].location={chapter:0,offset:120};state.settings.lastBook=state.books[1].id;state.room3d.items['closed-book'].bookId=state.books[0].id;}
        store.put(state,'state');
      };tx.oncomplete=()=>{db.close();resolve();};
    };
  }),count);
  await page.reload();await shelf();await page.locator('.spine-cover').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
}

try{
 await mkdir('qa-v033',{recursive:true});await page.goto(base+'/?view=shelf');await shelf();await fixture(8);const baseline=await saved();
 await button('设计书架').click();await page.locator('.spine').nth(2).click();await button('封面').click();await waitSaved(s=>s.shelf.display['fixture-2']==='cover');assert.equal(await page.locator('.spine.is-cover').count(),1);await button('完成').click();
 await button('设计书架').click();assert.equal(await button('在线找书').count(),0);assert.equal(await page.locator('.spine:disabled').count(),0);assert.equal(await page.locator('.shelf-tabs,.shelf-controls,.shelf-resume').count(),0);
 assert.equal(await page.locator('.shelf-decor-catalog button').count(),3);await button('添加地球仪').click();const globe=(await waitSaved(s=>s.shelf.decor.length===1)).shelf.decor[0];
 await button('摆件').click();await button('添加胡桃木相框').click();let frame=(await waitSaved(s=>s.shelf.decor.length===2)).shelf.decor.find(d=>d.kind==='oak-frame');
 await button('换照片').click();await page.locator('.photo-editor').waitFor();
 const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=400;const x=c.getContext('2d');x.fillStyle='#ddab7a';x.fillRect(0,0,300,400);x.fillStyle='#486a57';x.beginPath();x.arc(180,200,140,0,Math.PI*2);x.fill();x.fillStyle='#f5ebd1';x.fillRect(100,250,90,140);return c.toDataURL('image/png').split(',')[1];});
 await page.locator('.photo-editor input[type=file]').setInputFiles({name:'my-photo.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
 await page.waitForFunction(()=>!document.querySelector('[data-photo-action="save"]').disabled);await page.locator('[data-photo-action="save"]').click();await page.locator('.photo-editor').waitFor({state:'detached'});
 frame=(await waitSaved(s=>s.shelf.decor.find(d=>d.id===frame.id)?.photo)).shelf.decor.find(d=>d.id===frame.id);assert.ok(frame.photo.src.startsWith('data:image/jpeg'));
 await button('收起所选摆件').click();await waitSaved(s=>s.shelf.decor.find(d=>d.id===frame.id).stored);assert.equal(await page.locator('[data-decor-id="'+frame.id+'"]').count(),0);
 await button('摆件').click();await button('添加胡桃木相框').click();await waitSaved(s=>!s.shelf.decor.find(d=>d.id===frame.id).stored);assert.equal((await saved()).shelf.decor.length,2);assert.deepEqual((await saved()).shelf.decor.find(d=>d.id===frame.id).photo,frame.photo);
 // Touch drag a globe into the first row: books must move out of its way.
 await page.locator('[data-decor-id="'+globe.id+'"]').scrollIntoViewIfNeeded();const p=await page.locator('[data-decor-id="'+globe.id+'"]').boundingBox();const row=await page.locator('[data-shelf-row="0"]').boundingBox();const cdp=await context.newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:p.x+p.width/2,y:p.y+p.height/2}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:row.x+p.width/2+2,y:row.y+row.height-60}]});await page.waitForTimeout(80);assert.equal(await page.locator('.shelf-drag-ghost').count(),1);await capture('drag-preview');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await waitSaved(s=>s.shelf.decor.find(d=>d.id===globe.id).row===0&&s.shelf.decor.find(d=>d.id===globe.id).x===0);

 // Books use the same touch interaction, including a freely chosen shelf/slot.
 const sourceBook=page.locator('.spine[data-id="fixture-4"]');await sourceBook.scrollIntoViewIfNeeded();const bp=await sourceBook.boundingBox(),br=await page.locator('[data-shelf-row="1"]').boundingBox();
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:bp.x+bp.width/2,y:bp.y+bp.height/2}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:br.x+br.width*6/16+bp.width/2,y:br.y+br.height-60}]});await page.waitForTimeout(80);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await waitSaved(s=>s.shelf.positions['fixture-4'].row===1&&s.shelf.positions['fixture-4'].x===6);assert.equal(await page.locator('[data-reader]').count(),0);
 await sourceBook.click();const spineHeight=(await sourceBook.boundingBox()).height;assert.equal(await button('封面').isVisible(),true);await button('封面').click();assert.equal((await sourceBook.boundingBox()).height,spineHeight,'Switching orientation retains book height');await waitSaved(s=>s.shelf.display['fixture-4']==='cover');await button('书脊').click();await waitSaved(s=>!s.shelf.display['fixture-4']);
 await page.locator('[data-decor-id="'+globe.id+'"]').scrollIntoViewIfNeeded();
 // Cancelled drag must not commit or swallow the next toolbar click.
 let committed=(await saved()).shelf;const placed=await page.locator('[data-decor-id="'+globe.id+'"]').boundingBox();await page.mouse.move(placed.x+placed.width/2,placed.y+placed.height/2);await page.mouse.down();await page.mouse.move(placed.x+placed.width/2+20,placed.y+placed.height/2+40);await page.keyboard.press('Escape');await page.mouse.up();assert.deepEqual((await saved()).shelf,committed);

 // Storage failure rolls the drag back, then a fresh interaction can save normally.
 await page.evaluate(()=>{window.originalTransaction=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(stores,mode,...args){if(mode==='readwrite')throw new DOMException('quota','QuotaExceededError');return originalTransaction.call(this,stores,mode,...args);};});
 const failedStart=await page.locator('[data-decor-id="'+globe.id+'"]').boundingBox();await page.mouse.move(failedStart.x+30,failedStart.y+40);await page.mouse.down();await page.mouse.move(failedStart.x+30,failedStart.y+210,{steps:4});await page.mouse.up();await page.waitForTimeout(300);
 assert.deepEqual((await saved()).shelf,committed,'Failed placement does not replace the saved shelf');
 await page.evaluate(()=>{IDBDatabase.prototype.transaction=originalTransaction;});
 await page.locator('[data-decor-id="'+globe.id+'"]').click();await button('移到下一层').click();await waitSaved(s=>s.shelf.decor.find(d=>d.id===globe.id).row===1);await button('移到上一层').click();await waitSaved(s=>s.shelf.decor.find(d=>d.id===globe.id).row===0);committed=(await saved()).shelf;
 await button('完成').click();await button('设计书架').waitFor();assert.equal(await page.locator('.shelf-tabs,.shelf-decor-dock').count(),0);
 await page.waitForFunction(()=>!document.querySelector('#toast.show'));
 for(const [width,height] of [[320,568],[390,844],[430,932]]){await page.setViewportSize({width,height});await fit();await capture('shelf-'+width);await button('设计书架').click();assert.equal(await page.locator('.shelf-scroll').evaluate(n=>n.scrollTop),0);await fit();await capture('catalog-'+width);await page.locator('.spine[data-id="fixture-4"]').click();await fit();await capture('book-design-'+width);await page.locator('[data-decor-id="'+frame.id+'"]').click();await fit();await capture('decor-'+width);await button('退出设计').click();assert.equal(await button('在线找书').isVisible(),true);assert.equal(await page.locator('.shelf-scroll').evaluate(n=>n.scrollTop),0);}
 await page.setViewportSize({width:390,height:844});await page.reload();await shelf();assert.deepEqual((await saved()).shelf,committed);assert.equal(await page.locator('.shelf-frame-photo').count(),1);assert.equal(await page.locator('.spine.is-cover').count(),1);assert.deepEqual((await saved()).books,baseline.books);assert.deepEqual((await saved()).room3d,baseline.room3d);
 await page.locator('.spine.is-cover').click();await page.locator('[data-reader][data-ready=true]').waitFor();assert.equal(await page.locator('.reader-header h1').innerText(),'雨停以后');await page.goto(base);await page.locator('[data-room-3d][data-ready=true]').waitFor();
 await button('固定当前视角').click();await page.locator('[data-camera-locked=true]').waitFor();assert.ok((await page.locator('.room3d-camera').boundingBox()).width<=56);assert.equal(await button('放大房间').isVisible(),false);await capture('camera-locked');
 await button('解锁视角').click();assert.equal(await button('放大房间').isVisible(),true);assert.ok((await page.locator('.room3d-camera').boundingBox()).width>150);
 await page.goto(base+'/?view=shelf');await shelf();await button('设计书架').click();await button('添加阿波罗雕像').click();await waitSaved(s=>s.shelf.decor.some(d=>d.kind==='apollo-bust'));await button('完成').click();await capture('three-ornaments');
 const board=await context.newPage();await board.setViewportSize({width:1080,height:560});await board.setContent(`<style>body{margin:0;background:#f4f0e5;color:#385443;font-family:Georgia,"Songti SC",serif}main{padding:48px 60px}header{font-size:24px;letter-spacing:3px}section{display:flex;gap:30px;padding-top:24px}.item{flex:1;text-align:center}.item img{width:100%;height:310px;object-fit:contain;display:block}.rail{height:9px;background:linear-gradient(#d8c3a2,#ad8f68);margin:0 -15px;box-shadow:0 6px 10px #4f533017}.item p{font-size:17px;margin-top:25px;letter-spacing:2px}</style><main><header>Barden · 书架摆件</header><section>${[['oak-frame.png','胡桃木相框'],['globe.png','复古地球仪'],['apollo-bust-v2.png','阿波罗石膏像']].map(([file,label])=>`<div class="item"><img src="${base}/assets/shelf-decor/refined/${file}"><div class="rail"></div><p>${label}</p></div>`).join('')}</section></main>`);await board.locator('img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));await board.screenshot({path:'qa-v033/three-samples.png'});await board.close();
 assert.deepEqual(errors,[]);console.log('PASS mixed book displays, shelf-only ornaments, own photos/storage/restore, touch placement, cancel, responsive mobile layouts, preserved records, compact camera lock');
}catch(error){await capture('failure');throw error;}finally{await browser.close();await new Promise(r=>server.close(r));}
