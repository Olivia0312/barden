import {localWeb,webDeployment} from './deployment.js';
import {isNativeApp} from './platform.js';
import {nativeAccountRequest} from './native-sources.js';
export const account={enabled:false,user:null,error:'',server:'',local:false};
export async function accountRequest(path,data,{identity=account.user?.id||''}={}){
  if(isNativeApp)return nativeAccountRequest(path,data,identity);
  if(localWeb){const error=Error('此站点使用本机书房，暂未连接账号服务。');error.code='service-unavailable';throw error;}
  let response;
  try{response=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{'X-Barden-Request':'1','X-Barden-Account':identity,...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(webDeployment&&path==='auth/session'?100000:30000)});}catch{const error=Error('暂时连不上账号服务，本次更改尚未同步。');error.code='network';throw error;}
  let result;try{result=await response.json();}catch{const error=Error('账号服务返回的内容无效，请重试。');error.status=response.status;throw error;}
  if(!response.ok){const error=Error(result.error||'暂时无法完成请求。');error.code=result.code;error.status=response.status;error.pending=result.pending===true;error.verification=result.verification;error.retryAfter=Number(result.retryAfter)||0;throw error;}return result;
}
export async function initializeAccount(){
  if(localWeb){Object.assign(account,{enabled:false,user:null,error:'',server:'',local:true});globalThis.bardenAccountId='';globalThis.bardenAccountService=false;return account;}
  try{const result=await accountRequest('auth/session');Object.assign(account,{enabled:result.enabled===true,user:result.user||null,server:result.server||'',error:''});}
  catch(error){if(error.status===404&&!webDeployment){account.enabled=false;}else{account.enabled=true;account.error=error.message;}}
  account.local=localStorage.getItem('barden-local-mode')==='yes';
  globalThis.bardenAccountId=account.local?'':account.user?.id||'';
  globalThis.bardenAccountService=account.enabled;
  return account;
}
export function createAccountStore({user,onConflict}){
  let revision=null,latest=0,committed=0,queue=Promise.resolve(),conflict=false,heavy=new Map();
  async function request(path,data){try{return await accountRequest(path,data,{identity:user.id});}catch(error){if(['storage-conflict','account-changed','auth-required'].includes(error.code)&&!conflict){conflict=true;onConflict?.(error);}throw error;}}
  // Chapter trees and EPUB payloads are immutable after parsing; edits replace
  // them. Send changed reading metadata without uploading entire books again.
  function save(value,restore=false){
    const references=new Map(value.books.map(book=>[book.id,[book.chapters,book.epub,book.cover]])),snapshot=structuredClone(value),ticket=++latest;
    const job=queue.catch(()=>{}).then(async()=>{if(conflict){const error=Error('账号或书房已更新，请重新打开后再保存。');error.code='storage-conflict';throw error;}if(!restore)for(const book of snapshot.books){const a=heavy.get(book.id),b=references.get(book.id);if(a&&a.every((v,i)=>v===b[i])){delete book.chapters;delete book.epub;delete book.cover;book._contentUnchanged=true;}}const result=await request(restore?'study/restore':'study/save',{revision,state:snapshot});revision=result.revision;heavy=references;committed=ticket;});queue=job;return job;
  }
  return {async load(){const result=await request('study');revision=result.revision;heavy=new Map((result.state?.books||[]).map(book=>[book.id,[book.chapters,book.epub,book.cover]]));return result.state;},save,restore:value=>save(value,true),async loadRestorePoint(){return (await request('study/previous')).previous;},get hasPendingChanges(){return latest>committed;},get hasConflict(){return conflict;}};
}
