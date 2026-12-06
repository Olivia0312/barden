import {mountMusicLibrary,newMusicLibrary} from './music-library.js';
import {createMusicAudio} from './music-audio.js';

// Invitation fragments never go to the HTTP server, a referrer or app storage.
let invite=new URLSearchParams(location.hash.slice(1)).get('invite')||'';
if(location.hash)history.replaceState(null,'',location.pathname+location.search);
const gate=document.querySelector('#test-gate'),status=document.querySelector('#test-status'),form=document.querySelector('#test-invite'),root=document.querySelector('#test-library'),player=document.querySelector('#test-player');
let library,audio,expiryTimer;
async function request(action,data,signal){
  let response;
  try{response=await fetch('/api/music-test/'+action,{method:data===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{'X-Barden-Request':'1',...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000)});}
  catch{throw Error('音乐测试服务暂时没有响应，请稍后刷新。');}
  let body;try{body=await response.json();}catch{throw Error('音乐测试服务尚未就绪，请稍后刷新。');}
  if(!response.ok){const error=Error(body.error||'暂时无法完成请求。');Object.assign(error,{code:body.code,verification:body.verification,pending:body.pending,retryAfter:body.retryAfter});throw error;}
  return body;
}
function close(){clearTimeout(expiryTimer);library?.destroy();audio?.destroy();library=null;audio=null;root.hidden=true;root.replaceChildren();player.hidden=true;gate.hidden=false;}
function showError(error){status.textContent=error.message;form.hidden=error.code==='test_expired';}
function open(expiresAt){
  form.hidden=true;gate.hidden=true;root.hidden=false;player.hidden=false;
  const notice=document.querySelector('#test-notice');
  audio=createMusicAudio({volume:.4},sound=>{
    document.querySelector('#test-track').textContent=sound.source==='netease'?[sound.track,sound.artist].filter(Boolean).join(' · '):'选择一首歌开始听';
    document.querySelector('#test-toggle').textContent=sound.loading?'加载中…':sound.playing?'暂停':'播放';
    document.querySelector('#test-toggle').disabled=sound.source!=='netease';
    document.querySelector('#test-previous').disabled=!sound.canPrevious;document.querySelector('#test-next').disabled=!sound.canNext;
    if(sound.error)notice.textContent=sound.error;else if(sound.playing)notice.textContent='正在播放';
    library?.sync();
  },message=>notice.textContent=message,{request});
  library=mountMusicLibrary(root,{model:newMusicLibrary(),audio,onNotice:message=>notice.textContent=message,request});
  document.querySelector('#test-toggle').disabled=true;document.querySelector('#test-previous').disabled=true;document.querySelector('#test-next').disabled=true;
  expiryTimer=setTimeout(()=>{close();status.textContent='音乐测试已结束。';form.hidden=true;},Math.max(0,expiresAt-Date.now()));
}
form.addEventListener('submit',async event=>{
  event.preventDefault();const button=form.querySelector('button');button.disabled=true;
  const input=form.elements.invite;const value=input.value;input.value='';
  try{const result=await request('claim',{invite:value});open(result.expiresAt);}catch(error){showError(error);}finally{button.disabled=false;}
});
document.querySelector('#test-toggle').addEventListener('click',()=>audio?.toggle());
document.querySelector('#test-previous').addEventListener('click',()=>audio?.step(-1));
document.querySelector('#test-next').addEventListener('click',()=>audio?.step(1));
document.querySelector('#test-volume').addEventListener('input',event=>audio?.setVolume(Number(event.target.value)));
document.querySelector('#test-leave').addEventListener('click',async()=>{try{await request('leave',{});close();status.textContent='已断开音乐账号。';form.hidden=false;}catch(error){document.querySelector('#test-notice').textContent=error.message;}});
try{
  const result=invite?await request('claim',{invite}):await request('session');invite='';
  if(result.authorized)open(result.expiresAt);else{status.textContent='请使用专属测试链接或口令进入。';form.hidden=false;}
}catch(error){invite='';showError(error);}
