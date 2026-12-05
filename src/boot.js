// Keep a visible, recoverable page even when a module cannot be loaded.
(() => {
  const screen=document.querySelector('.boot-screen'),message=document.querySelector('[data-boot-message]'),retry=document.querySelector('[data-boot-retry]');
  const status=document.documentElement.dataset;
  status.boot='loading';
  retry.addEventListener('click',()=>{
    const url=new URL(location.href);url.searchParams.set('reload',Date.now().toString(36));location.replace(url.href);
  });
  const timer=setTimeout(()=>{
    if(screen.isConnected){status.boot='slow';message.textContent=globalThis.__BARDEN_WEB__?.mode==='connected'?'正在连接书房，首次打开可能需要稍等。':'加载时间有些长，请重新打开。';retry.hidden=false;}
  },10000);
  import(new URL('./src/app.js',document.baseURI).href).then(app=>app.ready).then(()=>{
    clearTimeout(timer);status.boot='ready';
  }).catch(error=>{
    clearTimeout(timer);status.boot='failed';console.error('Barden startup failed',error);
    if(!screen.isConnected)document.querySelector('#app').replaceChildren(screen);
    message.textContent='暂时无法打开小屋，请重试。';retry.hidden=false;
  });
})();
