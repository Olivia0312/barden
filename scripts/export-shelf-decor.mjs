import {createServer} from 'node:http';
import {chromium} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url),folder=new URL('assets/shelf-decor/refined/',root);await mkdir(folder,{recursive:true});
const server=createServer(async(req,res)=>{const name=new URL(req.url,'http://localhost').pathname;try{if(!/^\/(src|vendor)\//.test(name)&&name!=='/scripts/shelf-decor-export.html')throw Error();res.setHeader('Content-Type',name.endsWith('.html')?'text/html':'text/javascript');res.end(await readFile(new URL('.'+name,root)));}catch{res.writeHead(404);res.end();}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
 await page.goto(base+'/scripts/shelf-decor-export.html');await page.waitForFunction(()=>!!window.shelfExport);
 const manifest={version:1,renderer:'Barden orthographic miniatures',items:[]};
 for(const kind of ['oak-frame','globe']){const {png,glb,...stats}=await page.evaluate(kind=>shelfExport.render(kind),kind);await writeFile(new URL(kind+'.png',folder),Buffer.from(png,'base64'));await writeFile(new URL(kind+'.glb',folder),Buffer.from(glb,'base64'));manifest.items.push({kind,...stats});console.log(kind,stats);}
 manifest.items.push({kind:'apollo-bust',asset:'apollo-bust-v2.png',tool:'imagegen',metadata:'imagegen-apollo.json'});if(errors.length)throw Error(errors.join('\n'));await writeFile(new URL('manifest.json',folder),JSON.stringify(manifest,null,2)+'\n');
}finally{await browser.close();await new Promise(r=>server.close(r));}
