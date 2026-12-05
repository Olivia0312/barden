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
async function capture(name){await page.waitForFunction(()=>[...document.querySelectorAll('.shelf-frame-photo')].every(c=>c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3]>0));await page.screenshot({path:'qa-v0331/'+name+'.png',animations:'disabled'});}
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
 await mkdir('qa-v0331',{recursive:true});await page.goto(base+'/?view=shelf');await shelf();await fixture(4);
 await page.evaluate(()=>new Promise(resolve=>{
  const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,tx=db.transaction('data','readwrite'),store=tx.objectStore('data'),q=store.get('state');q.onsuccess=()=>{
   const state=q.result;
   state.books.forEach((b,i)=>{const w=[140,190,338,200][i],h=260,fill=['#c3b17f','#6d8d88','#c28d75','#ddd6c0'][i];
    b.cover='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${fill}"/><rect x="2" y="2" width="${w-4}" height="256" fill="none" stroke="#eee9d5" stroke-width="4"/><circle cx="${w/2}" cy="105" r="43" fill="#e8e0c3"/><text x="${w/2}" y="195" text-anchor="middle" fill="#2c4c40" font-size="24">${b.title}</text></svg>`);
   });
   state.books[3].cover='';delete state.room3d.items['closed-book'].bookId;
   state.shelf={version:1,display:{'fixture-0':'cover','fixture-1':'cover','fixture-2':'cover','fixture-3':'cover'},positions:{'fixture-0':{row:0,x:0},'fixture-1':{row:0,x:6},'fixture-2':{row:1,x:0},'fixture-3':{row:2,x:0}},decor:[{id:'frame-test',kind:'oak-frame',row:0,x:12}]};
   store.put(state,'state');};tx.oncomplete=()=>{db.close();resolve();};};
 }));await page.reload();await shelf();const baseline=await saved();
 async function fitted(){
  await page.waitForFunction(()=>[...document.querySelectorAll('.spine.is-cover.has-cover')].every(n=>{
   const img=n.querySelector('img'),face=n.querySelector('.spine-face').getBoundingClientRect();
   return img.naturalHeight&&Math.abs(face.width/face.height-img.naturalWidth/img.naturalHeight)<.002;
  }));
  // ResizeObserver schedules shelf reflow on the next animation frame. Intrinsic
  // image ratios alone can be ready while positions still reflect the old width.
  await page.waitForFunction(()=>{
   const boxes=[...document.querySelectorAll('[data-shelf-item]')].map(n=>({row:n.closest('[data-shelf-row]').dataset.shelfRow,box:n.getBoundingClientRect(),rail:n.parentElement.getBoundingClientRect()}));
   return boxes.every((a,i)=>a.box.left>=a.rail.left-.1&&a.box.right<=a.rail.right+.1&&!boxes.slice(i+1).some(b=>a.row===b.row&&a.box.left<b.box.right-.1&&b.box.left<a.box.right-.1));
  });
  const result=await page.evaluate(()=>{
   const boxes=[...document.querySelectorAll('[data-shelf-item]')].map(n=>({id:n.dataset.id,row:n.closest('[data-shelf-row]').dataset.shelfRow,box:n.getBoundingClientRect(),rail:n.parentElement.getBoundingClientRect()}));
   return {outside:boxes.filter(n=>n.box.left<n.rail.left-.1||n.box.right>n.rail.right+.1).map(n=>n.id),overlaps:boxes.flatMap((a,i)=>boxes.slice(i+1).filter(b=>a.row===b.row&&a.box.left<b.box.right-.1&&b.box.left<a.box.right-.1).map(b=>[a.id,b.id])),count:document.querySelector('.shelf-count').innerText,
    covers:[...document.querySelectorAll('.spine.is-cover.has-cover')].map(n=>{const a=n.querySelector('img').getBoundingClientRect(),b=n.querySelector('.spine-face').getBoundingClientRect();return Math.abs(a.width-b.width)+Math.abs(a.height-b.height)+Math.abs(a.x-b.x)+Math.abs(a.y-b.y);})};
  });assert.deepEqual(result.outside,[]);assert.deepEqual(result.overlaps,[]);assert.ok(!result.count.includes('摆件'));assert.ok(result.covers.every(n=>n<.1));
 }
 for(const [width,height] of [[320,780],[390,844],[430,932]]){
  await page.setViewportSize({width,height});await fitted();await fit();await capture('cover-fit-'+width);
  await button('设计书架').click();const cover=page.locator('.spine[data-id="fixture-1"]');await cover.click();const h=(await cover.boundingBox()).height;
  await button('书脊').click();await waitSaved(s=>!s.shelf.display['fixture-1']);assert.equal((await cover.boundingBox()).height,h);
  await button('封面').click();await waitSaved(s=>s.shelf.display['fixture-1']==='cover');await fitted();assert.equal((await cover.boundingBox()).height,h);
  await button('完成').click();
 }
 const design=(await saved()).shelf;await page.reload();await shelf();await fitted();assert.deepEqual((await saved()).shelf,design);assert.deepEqual((await saved()).books,baseline.books);
 await page.setViewportSize({width:390,height:844});await fitted();await button('设计书架').click();await page.locator('.spine[data-id="fixture-1"]').click();await fitted();await capture('cover-selected');
 assert.deepEqual(errors,[]);console.log('PASS cover-to-book edge fit, portrait/landscape/fallback, no ornament count, no overlaps, same orientation height, responsive sizes and preserved data');
}catch(error){await capture('cover-failure');throw error;}finally{await browser.close();await new Promise(r=>server.close(r));}
