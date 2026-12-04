import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
const {version}=JSON.parse(await readFile('package.json','utf8'));
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
const page=await context.newPage(),errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/src/'))requests.push(r.url());});
const state=()=>page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open('reading-cottage-prototype',1);r.onsuccess=()=>{const db=r.result,q=db.transaction('data').objectStore('data').get('state');q.onsuccess=()=>{db.close();resolve(q.result);};};}));
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
try{
 await mkdir('qa-v0212',{recursive:true});
 // Reproduce a mismatched cached component without reading the user's browser data.
 let staleRequests=0;
 await context.route('**/src/room-atmosphere-ui.js',route=>{staleRequests++;return route.fulfill({contentType:'text/javascript',body:'export function atmosphereControls(){ return ""; }'});});
 const html=(await readFile('index.html','utf8')).replace(/<script type="importmap">.*?<\/script>/,'<script type="importmap">{"imports":{"three":"./vendor/three/three.module.min.js"}}</script>').replace(/<div id="app">.*?<\/div>/,'<div id="app"></div>').replace(/<script defer src="[^\"]+"><\/script>/,'<script type="module" src="./src/app.js"></script>');
 await context.route('**/?simulate-old=1',route=>route.fulfill({contentType:'text/html',body:html}));
 await page.goto('http://localhost:4173/?simulate-old=1');await page.waitForTimeout(250);assert.ok(errors.some(e=>e.includes('ambienceControls')),JSON.stringify(errors));assert.equal(await page.locator('#app').innerHTML(),'');await page.screenshot({path:'qa-v0212/reproduced-stale-component.png'});
 await context.unroute('**/?simulate-old=1');errors.length=0;requests.length=0;staleRequests=0;
 await page.goto('http://localhost:4173/?v='+version);await room();assert.equal(staleRequests,0,'All imports bypass the old unversioned component');assert.ok(requests.length>15);assert.ok(requests.every(url=>new URL(url).searchParams.get('v')===version));const before=await state();await page.screenshot({path:'qa-v0212/recovered.png'});
 const abort='**/src/room-atmosphere-ui.js?v='+version;await context.route(abort,route=>route.abort('failed'));await page.reload();await page.locator('html[data-boot=failed]').waitFor();assert.equal(await page.getByRole('button',{name:'重新打开',exact:true}).isVisible(),true);assert.doesNotMatch(await page.locator('#app').innerText(),/SyntaxError|export|ambienceControls/);await page.screenshot({path:'qa-v0212/retry.png'});
 await context.unroute(abort);await page.getByRole('button',{name:'重新打开',exact:true}).click();await room();const after=await state();assert.deepEqual(after.books,before.books);assert.deepEqual(after.notes,before.notes);assert.deepEqual(errors,[]);
 console.log('PASS reproduced stale-module blank page, versioned dependency graph recovery, caught load failure, visible retry, retained books and notes');
}finally{await browser.close();}
