import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{
  localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');
  const open=IDBFactory.prototype.open,transaction=IDBDatabase.prototype.transaction;
  window.storageFixture={connections:[],failWrites:false,writeAttempts:0};
  IDBFactory.prototype.open=function(...args){const request=open.apply(this,args);request.addEventListener('success',()=>{if(args[0]==='reading-cottage-prototype')storageFixture.connections.push(request.result);});return request;};
  IDBDatabase.prototype.transaction=function(...args){
    if(this.name==='reading-cottage-prototype'&&args[1]==='readwrite'){
      storageFixture.writeAttempts++;if(storageFixture.failWrites)throw new DOMException("Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.",'InvalidStateError');
    }
    return transaction.apply(this,args);
  };
});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const ready=()=>page.locator('[data-reader][data-ready=true]').waitFor();
const button=name=>page.getByRole('button',{name,exact:true});
const saved=()=>page.evaluate(()=>new Promise((resolve,reject)=>{const request=indexedDB.open('reading-cottage-prototype',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,t=db.transaction('data'),q=t.objectStore('data').get('state');t.oncomplete=()=>{db.close();resolve(q.result);};};}));
async function chapter(index){
  if(await page.locator('[data-reader]').getAttribute('data-chrome')==='false')await button('显示阅读工具').click();
  await button('目录').click();await page.locator('[data-reader-action=chapter]').nth(index).click();await ready();
}
try{
  await mkdir('qa-v0261',{recursive:true});
  await page.goto('http://localhost:4173/?view=shelf&v=0.26.1');await page.locator('.spine').first().waitFor();
  const moduleChecks=await page.evaluate(async()=>{
    const {createStateStore}=await import('/src/state-store.js');
    let opens=0,fail='',attempts=0;const connections=[],factory={open(...args){
      opens++;const request=indexedDB.open(...args);request.addEventListener('success',()=>{
        const db=request.result,transaction=db.transaction.bind(db);connections.push(db);
        db.transaction=(...params)=>{
          if(params[1]==='readwrite'){
            attempts++;
            if(fail==='quota')throw new DOMException('Storage full','QuotaExceededError');
            if(fail==='lost'){fail='';throw new DOMException('Connection to Indexed Database server lost','UnknownError');}
            const tx=transaction(...params);
            if(fail==='abort'){fail='';tx.abort();}
            else if(fail==='after-put'){
              fail='';const objectStore=tx.objectStore.bind(tx);tx.objectStore=(...p)=>{const s=objectStore(...p),put=s.put.bind(s);s.put=(...v)=>{const q=put(...v);q.addEventListener('success',()=>tx.abort());return q;};return s;};
            }
            return tx;
          }
          return transaction(...params);
        };
      });return request;
    }};
    const store=createStateStore({factory,name:'storage-fixture-'+Date.now(),retryDelays:[5,10]});
    const data={books:[{id:'fixture',text:'A book that must survive',cover:new Blob(['cover'])}],notes:[{body:'Keep this note'}],location:0};
    await Promise.all([store.load(),store.load()]);if(opens!==1)throw Error('Concurrent open was not shared');
    await store.save(data);connections.at(-1).close();await store.save({...data,location:1});
    if((await store.load()).location!==1||opens!==2)throw Error('Closed connection recovery failed');
    fail='lost';await store.save({...data,location:2});
    fail='abort';await store.save({...data,location:3});
    fail='after-put';await store.save({...data,location:4});
    if((await store.load()).location!==4)throw Error('Aborted successful request was not retried');
    connections.at(-1).close();await Promise.all([store.save({...data,location:5}),store.save({...data,location:6}),store.save({...data,location:7})]);
    if((await store.load()).location!==7)throw Error('Older snapshot overwrote latest location');
    fail='quota';const prior=attempts;let failure;
    try{await store.save({...data,location:8});}catch(e){failure=e;}
    if(failure?.code!=='storage-full'||attempts-prior!==1||!store.hasPendingChanges)throw Error('Quota error retried or falsely acknowledged');
    if((await store.load()).location!==7)throw Error('Failed write replaced committed data');
    fail='';await store.save({...data,location:9});const retained=await store.load();
    if(retained.location!==9||retained.notes[0].body!==data.notes[0].body||await retained.books[0].cover.text()!=='cover'||store.hasPendingChanges)throw Error('Data did not survive recovery');
    let failures=0;const readFailure=createStateStore({name:'storage-fixture-fail',factory:{open(){failures++;throw new DOMException('Connection to Indexed Database server lost','UnknownError');}},retryDelays:[5,10]});
    let readError;try{await readFailure.load();}catch(e){readError=e;}
    if(failures!==3||readError?.code!=='storage-unavailable')throw Error('Failed load was mistaken for an empty library');
    return {opens,attempts,checks:['single shared open','closed handle','lost connection','aborted transaction','abort after put success','ordered writes','quota no retry','Blob and notes retained','failed read never becomes empty data']};
  });
  console.log('PASS storage',JSON.stringify(moduleChecks));
  await page.locator('.spine').first().click();await ready();await page.waitForTimeout(900);const initial=await saved();
  const oldOpenCount=await page.evaluate(()=>storageFixture.connections.length);
  await page.evaluate(()=>storageFixture.connections.forEach(db=>db.close()));await chapter(1);await page.waitForTimeout(1100);
  const recovered=await saved(),id=recovered.settings.lastBook;
  assert.equal(recovered.books.find(b=>b.id===id).location.chapter,1);assert.ok(await page.evaluate(n=>storageFixture.connections.length>n,oldOpenCount));
  assert.doesNotMatch(await page.locator('#toast').innerText(),/IDBDatabase|transaction|connection|未完成/);
  await page.evaluate(()=>{storageFixture.failWrites=true;storageFixture.writeAttempts=0;});await chapter(0);
  await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('本次保存未完成'));
  await page.screenshot({path:'qa-v0261/save-unavailable.png'});
  assert.equal((await saved()).books.find(b=>b.id===id).location.chapter,1,'Failed save must keep last committed position');
  assert.doesNotMatch(await page.locator('#toast').innerText(),/IDBDatabase|transaction|connection|Failed/);
  await page.evaluate(()=>{
    storageFixture.failWrites=false;
    Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(1100);
  const resumed=await saved();assert.equal(resumed.books.find(b=>b.id===id).location.chapter,0);assert.deepEqual(resumed.notes,initial.notes);assert.equal(resumed.books.length,initial.books.length);
  await page.reload();await page.locator('.spine').first().waitFor();await page.locator('.spine').first().click();await ready();assert.equal(await page.locator('[data-reader]').getAttribute('data-chapter'),'0');
  assert.deepEqual((await saved()).books.map(b=>[b.id,b.chapters]),initial.books.map(b=>[b.id,b.chapters]));assert.deepEqual(errors,[]);
  await page.screenshot({path:'qa-v0261/recovered-reader.png'});
  console.log('PASS reader auto-reopen, failed write keeps committed progress, Chinese error, foreground retry, reload, books/notes retained, no uncaught errors');
}finally{await browser.close();}
