import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),assets=resolve(root,'assets/nordic-furniture');
await mkdir(resolve(assets,'models'),{recursive:true});await mkdir(resolve(assets,'thumbnails'),{recursive:true});
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4173/scripts/furniture-export.html');await page.waitForFunction(()=>!!window.furnitureExport);
  const catalog=await page.evaluate(()=>window.furnitureExport.catalog),manifest=[];
  for(const item of catalog){
    const result=await page.evaluate(id=>window.furnitureExport.render(id),item.id);
    await writeFile(resolve(root,item.thumbnail),Buffer.from(result.png,'base64'));
    await writeFile(resolve(root,item.model),Buffer.from(result.glb,'base64'));
    manifest.push({...item,modelFile:`models/${item.id}.glb`,thumbnailFile:`thumbnails/${item.id}.png`,...result.stats});console.log(`${item.id}: ${result.stats.meshes} meshes, ${Math.round(result.stats.bytes/1024)} KB`);
  }
  if(errors.length)throw new Error(errors.join('\n'));
  await writeFile(resolve(assets,'manifest.json'),JSON.stringify({version:1,created:'2026-11-22',count:manifest.length,units:'Barden scene units; not retail dimensions',items:manifest},null,2)+'\n');
}finally{await browser.close();}
