import {webDeployment,webVersion} from './deployment.js';
let registration,installPrompt,started=false;
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
export function webAppMarkup(){
  if(!webDeployment)return '';
  return `<section class="web-app-actions" aria-label="网页应用"><button type="button" data-web-action="install">${standalone()?'已添加到主屏幕':'添加到主屏幕'}</button><button type="button" data-web-action="update">检查更新</button><p class="web-app-status" role="status"></p></section>`;
}
export function initializeWebApp(){
  if(started||!webDeployment)return;started=true;
  const message=text=>{const node=document.querySelector('.web-app-status');if(node)node.textContent=text;};
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;});
  window.addEventListener('appinstalled',()=>{installPrompt=null;message('已添加到主屏幕。');});
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-web-action]');if(!button)return;
    if(button.dataset.webAction==='install'){
      if(standalone()){message('现在就在桌面版 Barden 中。');return;}
      if(installPrompt){const prompt=installPrompt;installPrompt=null;await prompt.prompt();return;}
      message(/iPhone|iPad|iPod/.test(navigator.userAgent)?'在 Safari 中轻点分享，选择「添加到主屏幕」，打开「作为网页 App 打开」。':'在浏览器菜单中选择「安装应用」或「添加到主屏幕」。');return;
    }
    if(!navigator.onLine){message('当前离线，联网后再检查更新。');return;}
    button.disabled=true;
    try{
      if(!registration)throw Error();
      // navigator.onLine can report true without connectivity. This URL is deliberately
      // absent from the offline shell, so an offline update check cannot claim success.
      const response=await fetch('/web-config.js?check='+Date.now(),{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error();
      await registration.update();
      message(registration.waiting||registration.installing?'新版正在准备或已就绪。保存后关闭所有 Barden 页面，再打开即可更新。':'当前版本 '+webVersion+'。未发现可用更新。');
    }catch{message('当前离线或暂时连不上网络，请稍后再检查更新。');}finally{button.disabled=false;}
  });
  if('serviceWorker' in navigator&&globalThis.isSecureContext){
    const register=()=>navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).then(result=>{registration=result;}).catch(()=>{});
    // Never block opening the room on caching or service-worker availability.
    if(document.readyState==='complete')register();else window.addEventListener('load',register,{once:true});
  }
}
