import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

// Exercise the real login UI and native bridge with controlled transport errors.
// No real account, QR token or music endpoint is used.
const root=process.cwd();
const server=createServer(async(req,res)=>{
  if(req.url==='/'){
    res.setHeader('Content-Type','text/html');
    res.end('<meta charset="utf-8"><div id="music"></div>');return;
  }
  const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
  try{res.setHeader('Content-Type','text/javascript');res.end(await readFile(file));}
  catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const page=await browser.newPage({viewport:{width:393,height:852}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(()=>{
  window.CapacitorCustomPlatform={name:'ios'};
  let hidden=false;
  Object.defineProperty(document,'hidden',{get:()=>hidden});
  window.visibility=value=>{hidden=value;document.dispatchEvent(new Event('visibilitychange'));};
  const state=window.fixture={qr:0,checks:0,lists:0,mode:'waiting',rejectCheck:null};
  const failure=()=>Object.assign(Error('手机暂时无法连接该服务，请检查网络后重试。'),{code:'source_network'});
  window.Capacitor={isNativePlatform:()=>true,
    PluginHeaders:[{name:'BardenSources',methods:['request','cancel','shareLoginQR'].map(name=>({name,rtype:'promise'}))}],
    async nativePromise(plugin,method,options){
      if(method==='cancel'||method==='shareLoginQR')return {};
      const {action}=options;
      if(action==='status')return {connected:false,user:null};
      if(action==='qr'){state.qr++;return {image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY9sAAAAASUVORK5CYII=',expiresIn:180};}
      if(action==='check'){
        state.checks++;
        if(state.mode==='deferred')return new Promise((_,reject)=>state.rejectCheck=()=>reject(failure()));
        if(state.mode==='network')throw failure();
        if(state.mode==='restricted')throw Object.assign(Error('网易云暂时限制了这次请求，请稍后再试。'),{code:'source_restricted'});
        if(state.mode==='connected')return {connected:true,user:{id:'fixture',name:'测试读者'}};
        return {status:state.mode};
      }
      if(action==='playlists'){
        state.lists++;
        if(state.listError)throw failure();
        return {items:[{id:'fixture',name:'测试歌单',count:1}],more:false};
      }
      throw Error('Unexpected action '+action);
    }
  };
});
const button=name=>page.getByRole('button',{name,exact:true});
async function fresh(mode='waiting'){
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(async mode=>{
    fixture.mode=mode;
    const {mountMusicLibrary,newMusicLibrary}=await import('/src/music-library.js');
    window.library=mountMusicLibrary(document.querySelector('#music'),{
      model:newMusicLibrary(),audio:{state:()=>({}),resetOnline(){},extendQueue(){}},onNotice(){}
    });
  },mode);
  await button('连接网易云音乐').click();await page.locator('.ncm-qr').waitFor();
}
try{
  await fresh('deferred');
  await page.waitForFunction(()=>fixture.rejectCheck);
  await page.evaluate(()=>{visibility(true);fixture.rejectCheck();});
  await page.waitForTimeout(100);
  await page.evaluate(()=>{fixture.mode='connected';visibility(false);});
  await page.locator('.ncm-playlist').waitFor({timeout:12000});
  assert.equal(await page.evaluate(()=>fixture.qr),1,'Returning from scanning must reuse the existing QR');
  console.log('PASS background interruption resumes the same login');

  await fresh();await page.evaluate(()=>visibility(true));
  await page.waitForTimeout(2800);
  assert.equal(await page.evaluate(()=>fixture.checks),0,'No login polling while backgrounded');
  await page.evaluate(()=>{fixture.mode='connected';visibility(false);});
  await page.locator('.ncm-playlist').waitFor();
  console.log('PASS hidden app pauses polling');

  await fresh('network');
  await button('重试连接').waitFor({timeout:20000});
  const attempts=await page.evaluate(()=>fixture.checks);
  assert.ok(attempts<=3,'Transport retries must be bounded');
  await page.waitForTimeout(3000);
  assert.equal(await page.evaluate(()=>fixture.checks),attempts,'Repeated failure stops automatic requests');
  await page.evaluate(()=>fixture.mode='connected');await button('重试连接').click();
  await page.locator('.ncm-playlist').waitFor();
  assert.equal(await page.evaluate(()=>fixture.qr),1,'Manual retry preserves confirmed QR');
  console.log('PASS bounded network recovery and manual retry without rescanning');

  await fresh('restricted');await page.getByRole('alert').waitFor();
  assert.equal(await page.evaluate(()=>fixture.checks),1,'Restrictions must not be retried automatically');
  await page.waitForTimeout(3000);
  assert.equal(await page.evaluate(()=>fixture.checks),1);
  console.log('PASS platform restriction does not cause a retry loop');

  await fresh('connected');await page.evaluate(()=>fixture.listError=true);
  await button('重试').waitFor();
  assert.equal(await page.locator('.ncm-qr').count(),0,'Playlist failure does not lose successful login');
  await page.evaluate(()=>fixture.listError=false);await button('重试').click();
  await page.locator('.ncm-playlist').waitFor();
  console.log('PASS playlist retry preserves authenticated state');

  await fresh('expired');await button('重新生成二维码').waitFor();
  assert.equal(await button('重试连接').count(),0,'Expired QR requires a new code');
  console.log('PASS expiry still requires a fresh QR');

  await fresh();await page.evaluate(()=>library.destroy());
  await page.waitForTimeout(2800);
  assert.equal(await page.evaluate(()=>fixture.checks),0);
  assert.deepEqual(errors,[]);
  console.log('PASS disposal stops polling and no browser errors');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
