import {localWeb} from './deployment.js';
import {isNativeApp} from './platform.js';
import {nativeSourceRequest} from './native-sources.js';
export async function musicRequest(action,data,signal){
  if(localWeb)throw Error('此站点暂未连接在线音乐，请使用环境音。');
  if(isNativeApp)return nativeSourceRequest('music',action,data??{},signal);
  if(globalThis.bardenAccountService){const {accountRequest}=await import('./account-client.js');return accountRequest('music/'+action,data);}
  if(!['localhost','127.0.0.1'].includes(location.hostname)||location.protocol!=='http:')throw Error('网易云连接目前在电脑本机预览中提供。');
  const controller=new AbortController(),abort=()=>controller.abort();
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();
  const timeout=setTimeout(abort,22000);
  try{
    const response=await fetch('http://'+location.hostname+':4174/api/music/'+action,{method:data===undefined?'GET':'POST',credentials:'include',cache:'no-store',signal:controller.signal,headers:data===undefined?{}:{'Content-Type':'application/json','X-Barden-Request':'1'},body:data===undefined?undefined:JSON.stringify(data)});
    const result=await response.json();if(!response.ok){const error=Error(result.error||'音乐连接暂时不可用。');error.code=result.code;error.pending=result.pending===true;error.verification=result.verification;error.retryAfter=Number(result.retryAfter)||0;throw error;}return result;
  }catch(error){if(signal?.aborted)throw error;if(error.name==='AbortError')throw Error('音乐连接超时，请重试。');if(error instanceof TypeError)throw Error('音乐服务尚未连接，请确认本机预览服务正在运行。');throw error;}
  finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
}
