import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
try{
 const context=await browser.newContext({viewport:{width:390,height:844}});await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});const page=await context.newPage();await page.goto('http://localhost:4173/?view=shelf');await page.locator('.spine').first().waitFor();
 const result={};result.tabs=await page.evaluate(async()=>{const {createStateStore}=await import('/src/state-store.js'),name='audit-tabs-'+Date.now(),a=createStateStore({name}),b=createStateStore({name});await a.save({books:['original']});await a.load();await b.load();await a.save({books:['original','new-book']});let rejected=false;try{await b.save({books:['original'],note:'from stale page'});}catch{rejected=true;}return {rejected,saved:await a.load()};});
 result.before=await page.locator('.spine').count();await page.getByRole('button',{name:'管理',exact:true}).click();await page.locator('.spine').first().click();await page.getByRole('button',{name:'移除所选图书',exact:true}).click();
 await page.evaluate(()=>{window.txOriginal=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(store,mode,...args){if(mode==='readwrite')throw new DOMException('fixture quota','QuotaExceededError');return window.txOriginal.call(this,store,mode,...args);};});
 await page.getByRole('button',{name:'移除',exact:true}).click();await page.waitForTimeout(200);result.notice=await page.locator('#toast').innerText();await page.getByRole('button',{name:'关闭',exact:true}).click();await page.getByRole('button',{name:'完成',exact:true}).click();result.afterFailedDelete=await page.locator('.spine').count();
 await writeFile('qa-audit-20261201/reproduced-storage.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close();}
