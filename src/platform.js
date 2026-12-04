// Capacitor injects this bridge before the bundled page starts. The browser
// preview retains its existing account and server behavior.
export const isNativeApp=globalThis.Capacitor?.isNativePlatform?.()===true;
if(isNativeApp&&typeof document!=='undefined'){
  document.documentElement.classList.add('native-app');
  const fit=()=>document.documentElement.style.setProperty('--native-viewport-height',(window.visualViewport?.height||window.innerHeight)+'px');
  fit();window.visualViewport?.addEventListener('resize',fit);window.addEventListener('resize',fit);
}
