// Reopen a lost WebKit storage connection without deleting or recreating data.
// A save resolves only after the transaction commits, never at request success.
export function storageErrorMessage(error){
  if(error?.code==='storage-full'||error?.name==='QuotaExceededError')return '本机存储空间不足，暂时无法保存。';
  if(error?.code==='storage-blocked')return '本地存储正在更新，请关闭其他 Barden 页面后重试。';
  if(error?.code==='storage-conflict')return '书房已在另一个页面更新，请重新打开后继续保存。';
  return '本次保存未完成，请稍后重试；退出前请记下当前阅读位置。';
}
function storageError(cause){
  if(cause?.name==='BardenStorageError')return cause;
  const error=new Error('',{cause});error.name='BardenStorageError';
  error.code=cause?.name==='QuotaExceededError'?'storage-full':cause?.name==='BlockedError'?'storage-blocked':cause?.name==='ConflictError'?'storage-conflict':'storage-unavailable';
  error.message=storageErrorMessage(error);return error;
}
function reconnectable(error){
  return ['InvalidStateError','AbortError','TimeoutError'].includes(error?.name)||
    error?.name==='UnknownError'&&/connection|database.*(?:clos|server)|indexed.*server/i.test(error.message||'');
}
export function createStateStore({factory=globalThis.indexedDB,name='reading-cottage-prototype',openTimeout=5000,retryDelays=[80,240],onConflict}={}){
  let database=null,opening=null,queue=Promise.resolve(),revision=0,committed=0,loadedRevision=null,conflicted=false;
  function invalidate(connection){
    if(database===connection)database=null;
    try{connection?.close();}catch{/* A disconnected WebKit handle may already be closed. */}
  }
  function open(){
    if(database)return Promise.resolve(database);
    if(opening)return opening;
    const promise=new Promise((resolve,reject)=>{
      let done=false,timer,request;
      const fail=error=>{if(done)return;done=true;clearTimeout(timer);reject(error);};
      try{request=factory.open(name,1);}catch(error){fail(error);return;}
      timer=setTimeout(()=>fail(new DOMException('Opening local storage timed out','TimeoutError')),openTimeout);
      request.onupgradeneeded=()=>{
        // A timed-out request must not create a fresh store later behind the UI.
        if(done){request.transaction.abort();return;}
        if(!request.result.objectStoreNames.contains('data'))request.result.createObjectStore('data');
      };
      request.onblocked=()=>fail(new DOMException('Another page is updating local storage','BlockedError'));
      request.onerror=()=>fail(request.error);
      request.onsuccess=()=>{
        const connection=request.result;
        if(done){connection.close();return;}
        done=true;clearTimeout(timer);database=connection;
        connection.onclose=()=>{if(database===connection)database=null;};
        connection.onversionchange=()=>invalidate(connection);
        resolve(connection);
      };
    });
    opening=promise;
    const clear=()=>{if(opening===promise)opening=null;};promise.then(clear,clear);
    return promise;
  }
  async function connected(operation){
    for(let attempt=0;;attempt++){
      let connection;
      try{connection=await open();return await operation(connection);}
      catch(error){
        if(error?.name==='ConflictError'&&!conflicted){conflicted=true;onConflict?.();}
        if(!reconnectable(error))throw storageError(error);
        invalidate(connection);
        if(attempt>=retryDelays.length)throw storageError(error);
        await new Promise(resolve=>setTimeout(resolve,retryDelays[attempt]));
      }
    }
  }
  function transaction(connection,mode,value,restore=false){
    return new Promise((resolve,reject)=>{
      let tx,request,result,requestError,nextRevision;
      try{
        tx=connection.transaction('data',mode);
        tx.oncomplete=()=>{loadedRevision=nextRevision;resolve(result);};
        tx.onerror=event=>{requestError=event.target?.error||tx.error||requestError;};
        tx.onabort=()=>reject(requestError||tx.error||new DOMException('Local storage transaction aborted','AbortError'));
        const store=tx.objectStore('data'),version=store.get('stateRevision');
        version.onsuccess=()=>{
          try{
          const current=Number.isSafeInteger(version.result)?version.result:0;
          if(mode==='readonly'){nextRevision=current;return;}
          // Compare and write within the same transaction: two pages cannot both
          // commit snapshots derived from the same old state.
          if(conflicted||loadedRevision!==null&&current!==loadedRevision){requestError=new DOMException('The study changed in another page','ConflictError');tx.abort();return;}
          nextRevision=current+1;
          const write=()=>{request=store.put(value,'state');store.put(nextRevision,'stateRevision');request.onsuccess=()=>{result=request.result;};};
          if(restore){const previous=store.get('state');previous.onsuccess=()=>{try{store.put({createdAt:new Date().toISOString(),state:previous.result},'restorePoint');write();}catch(error){requestError=error;tx.abort();}};}else write();
          }catch(error){requestError=error;try{tx.abort();}catch{reject(error);}}
        };
        if(mode==='readonly'){request=store.get('state');request.onsuccess=()=>{result=request.result;};}
      }catch(error){
        try{tx?.abort();}catch{/* No active transaction to abort. */}
        reject(error);
      }
    });
  }
  function save(value,restore=false){
      let snapshot;try{snapshot=structuredClone(value);}catch(error){return Promise.reject(storageError(error));}
      const current=++revision;
      const saved=queue.catch(()=>{}).then(()=>connected(connection=>transaction(connection,'readwrite',snapshot,restore))).then(()=>{committed=current;});
      queue=saved;return saved;
  }
  return {
    load:()=>connected(connection=>transaction(connection,'readonly')),
    save,
    restore:value=>save(value,true),
    loadRestorePoint:()=>connected(connection=>new Promise((resolve,reject)=>{let value;const tx=connection.transaction('data','readonly'),request=tx.objectStore('data').get('restorePoint');request.onsuccess=()=>{value=request.result;};tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(tx.error||new DOMException('Restore point unavailable','AbortError'));})),
    // Resume saves the live app state, not a stale snapshot whose operation may
    // have been rolled back by an editor after a failed import/note/save.
    get hasPendingChanges(){return revision>committed;},
    get hasConflict(){return conflicted;}
  };
}
