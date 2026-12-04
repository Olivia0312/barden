import {isNativeApp} from './platform.js';

// Keep the Capacitor proxy inside a plain object: its dynamic `then` property
// must never be assimilated as a Promise while loading the native bridge.
let plugin;
async function sources(){
  if(!isNativeApp)throw Error('当前环境不支持手机连接。');
  if(!plugin)plugin=import('../vendor/capacitor/index.js').then(({registerPlugin})=>({bridge:registerPlugin('BardenSources')}));
  return plugin;
}
export async function nativeSourceRequest(provider,action,data={},signal){
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  const {bridge}=await sources();
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  const requestId=crypto.randomUUID();
  let abort;
  const cancelled=new Promise((_,reject)=>{
    abort=()=>{bridge.cancel({requestId}).catch(()=>{});reject(new DOMException('Aborted','AbortError'));};
    signal?.addEventListener('abort',abort,{once:true});
  });
  try{return await Promise.race([bridge.request({provider,action,data,requestId}),cancelled]);}
  catch(error){if(error.code==='cancelled'||signal?.aborted)throw new DOMException('Aborted','AbortError');throw error;}
  finally{signal?.removeEventListener('abort',abort);}
}
export async function bookFetch(url,options={}){
  if(!isNativeApp)return fetch(url,{...options,headers:{...options.headers,...(globalThis.bardenAccountId?{'X-Barden-Account':globalThis.bardenAccountId}:{})}});
  const target=new URL(url,'https://barden.invalid'),action=target.pathname.slice('/api/books/'.length);
  if(!target.pathname.startsWith('/api/books/'))throw Error('书源请求无效。');
  try{
    const result=await nativeSourceRequest('books',action,options.body?JSON.parse(options.body):Object.fromEntries(target.searchParams),options.signal);
    if(result.base64){
      const bytes=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));
      return new Response(bytes,{headers:{'Content-Type':result.mime,'Content-Length':String(bytes.length),...(result.extension?{'X-Book-Format':result.extension}:{})}});
    }
    return Response.json(result);
  }catch(error){
    if(error.name==='AbortError')throw error;
    return Response.json({error:error.message||'书源暂时不可用。',code:error.code||'source_unavailable'},{status:['source_auth','login_required'].includes(error.code)?401:502});
  }
}
export async function shareMusicLoginQR(){return (await sources()).bridge.shareLoginQR();}
export async function shareStudyBackup(text){return (await sources()).bridge.shareBackup({text});}

export async function nativeAccountRequest(path,data,identity=''){return (await sources()).bridge.accountRequest({path,...(data===undefined?{}:{data}),identity});}
