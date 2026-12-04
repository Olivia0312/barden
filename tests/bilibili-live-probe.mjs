import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await context.addInitScript(()=>{localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');});
 const page=await context.newPage(),network=[],responses=[],pending=[];page.on('response',r=>{if(r.url().startsWith('https://api.bilibili.com/'))pending.push((async()=>{try{const data=await r.json();responses.push({path:new URL(r.url()).pathname,status:r.status(),code:data.code,message:data.message});}catch{}})());});page.on('requestfailed',r=>{if(/bilibili|bilivideo/.test(r.url()))network.push({origin:new URL(r.url()).origin,failure:r.failure()?.errorText});});
 await page.goto('http://localhost:4173/?view=cinema');await page.getByRole('button',{name:'＋ 添加视频',exact:true}).click();await page.locator('#cinema-link').fill(process.env.BARDEN_PROBE_VIDEO||'BV1B7411m7LV');await page.locator('#cinema-name').fill('B 站官方播放器示例');await page.getByRole('button',{name:'加入片单',exact:true}).click();await page.locator('.cinema-form').waitFor({state:'hidden'});await page.getByRole('button',{name:'观看B 站官方播放器示例',exact:true}).click();await page.waitForTimeout(12000);
 const frame=page.frames().find(f=>f.url().startsWith('https://player.bilibili.com/player.html'));
 const result={video:process.env.BARDEN_PROBE_VIDEO||'BV1B7411m7LV',responses,frameOpened:!!frame,body:frame?await frame.locator('body').innerText({timeout:5000}).catch(()=>'<unavailable>'):'',network};
 if(frame){const video=frame.locator('video');if(await video.count()){result.beforePlay=await video.first().evaluate(v=>({currentTime:v.currentTime,paused:v.paused}));await video.first().evaluate(v=>v.play().catch(()=>{}));await page.waitForTimeout(4000);result.media=await video.first().evaluate(v=>({currentTime:v.currentTime,readyState:v.readyState,paused:v.paused,error:v.error?.message||'',width:v.videoWidth,duration:v.duration,sourceHost:v.currentSrc?new URL(v.currentSrc).hostname:''}));}}
 await Promise.allSettled(pending);await mkdir('qa-v027',{recursive:true});await page.screenshot({path:'qa-v027/cinema-live.png'});await writeFile('qa-v027/bilibili-live.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close();}
