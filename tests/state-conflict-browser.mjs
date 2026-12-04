import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
 const a=await context.newPage();await a.goto('http://localhost:4173/?view=shelf');await a.locator('.spine').first().waitFor();
 const b=await context.newPage();await b.goto('http://localhost:4173/?view=shelf');await b.locator('.spine').first().waitFor();
 await a.getByRole('button',{name:'管理',exact:true}).click();await a.locator('.spine').first().click();await a.getByRole('button',{name:'移除所选图书',exact:true}).click();await a.getByRole('button',{name:'移除',exact:true}).click();await a.locator('.sheet-panel').waitFor({state:'detached'});assert.equal(await a.locator('.spine').count(),7);
 await b.locator('.spine').first().click();await b.locator('.storage-conflict').waitFor();assert.match(await b.locator('.storage-conflict').textContent(),/另一个页面/);
 await b.locator('.storage-conflict button').click();await b.locator('.spine').first().waitFor();assert.equal(await b.locator('.spine').count(),7);assert.equal(await b.locator('.storage-conflict').count(),0);
 await b.getByRole('button',{name:'管理',exact:true}).click();await b.locator('.spine').first().click();await b.getByRole('button',{name:'移除所选图书',exact:true}).click();
 await b.evaluate(()=>{window.original=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(store,mode,...args){if(mode==='readwrite')throw new DOMException('quota','QuotaExceededError');return window.original.call(this,store,mode,...args);};});
 await b.getByRole('button',{name:'移除',exact:true}).click();await b.waitForTimeout(250);assert.match(await b.locator('#toast').innerText(),/不足/);await b.getByRole('button',{name:'关闭',exact:true}).click();await b.getByRole('button',{name:'完成',exact:true}).click();assert.equal(await b.locator('.spine').count(),7);
 await b.evaluate(()=>{IDBDatabase.prototype.transaction=window.original;});await b.locator('.spine').first().click();await b.locator('[data-reader][data-ready=true]').waitFor();await b.reload();await b.locator('.spine').first().waitFor();assert.equal(await b.locator('.spine').count(),7);
 const atomic=await b.evaluate(async()=>{
   const {createStateStore}=await import('./src/state-store.js'),store=createStateStore({name:'barden-restore-atomic-test'});
   await store.save({value:1});await store.restore({value:2});
   const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,key){if(key==='state')throw new DOMException('Full disk after restore point was queued','QuotaExceededError');return put.call(this,value,key);};
   let rejected=false;try{await store.restore({value:3});}catch{rejected=true;}finally{IDBObjectStore.prototype.put=put;}
   const current=await store.load(),previous=await store.loadRestorePoint();await store.restore({value:4});
   return {rejected,current:current.value,previous:previous.state.value,next:(await store.load()).value,nextPrevious:(await store.loadRestorePoint()).state.value};
 });
 assert.deepEqual(atomic,{rejected:true,current:2,previous:1,next:4,nextPrevious:2});
 console.log('PASS two real pages cannot overwrite newer data; reload recovers; failed deletion retains books even after later autosave; interrupted restore preserves BOTH the current study and its previous safety copy.');
}finally{await browser.close();}
