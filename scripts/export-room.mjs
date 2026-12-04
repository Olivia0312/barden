import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
try{
 const page=await browser.newPage();await page.goto('http://127.0.0.1:4173/scripts/room-export.html');await page.waitForFunction(()=>!!window.roomExport);
 await page.waitForTimeout(600);await mkdir('assets/room-furniture',{recursive:true});
 const catalog=await page.evaluate(()=>window.roomExport.catalog);
 for(const item of catalog)await writeFile(item.thumbnail,Buffer.from(await page.evaluate(id=>window.roomExport.render(id),item.id),'base64'));
 await writeFile('assets/room-home.png',Buffer.from(await page.evaluate(()=>window.roomExport.room()),'base64'));
 console.log('Rendered '+catalog.length+' original furniture thumbnails and room preview');
}finally{await browser.close();}
