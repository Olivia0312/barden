import {localWeb} from './deployment.js';
import {prepareBookFile,MAX_BOOK_BYTES,existingSourceBook} from './book-import.js';
import {isNativeApp} from './platform.js';
import {bookFetch} from './native-sources.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const newBookSearch=()=>({query:'',format:'',language:'',books:[],page:1,hasMore:false,searched:false});
export function bookSearchMarkup(){return '<div class="book-search" data-book-search></div>';}

export function mountBookSearch(root,{model,getBooks,onImport,onRead,onShelf,onStageChange,onCover}){
  if(localWeb){root.innerHTML='<div class="book-search-empty"><p>此站点暂未连接在线书源，请在书架导入自己的图书。</p></div>';return {destroy(){}};}
  let disposed=false,status='checking',error='',loading=false,connecting=false,tokenMode=false;
  let task=null,controller=null,canConnect=true,committing=false,sourceHost='';
  const lifetime=new AbortController();
  const covers=new Map(),expandedTitles=new Set();
  function loadCover(book){
    if(book.coverData)return Promise.resolve(book.coverData);
    const url='/api/books/cover?key='+encodeURIComponent(book.key);
    if(book.cover!==url)return Promise.resolve('');
    if(!covers.has(url))covers.set(url,(async()=>{
      const controller=new AbortController(),cancel=()=>controller.abort(),timer=setTimeout(cancel,20000);
      lifetime.signal.addEventListener('abort',cancel,{once:true});
      try{
        const response=await bookFetch(url,{credentials:'same-origin',signal:controller.signal});
        if(!response.ok||!/^image\/(png|jpeg|webp|gif)$/.test(response.headers.get('content-type')||''))return '';
        const blob=await response.blob();if(!blob.size||blob.size>2*1024*1024)return '';
        const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
        const img=new Image();img.src=data;await img.decode();if(disposed)return '';
        book.coverData=data;return data;
      }catch{return '';}
      finally{clearTimeout(timer);lifetime.signal.removeEventListener('abort',cancel);}
    })());
    const pending=covers.get(url);while(covers.size>24)covers.delete(covers.keys().next().value);return pending.then(data=>{if(data)book.coverData=data;else covers.delete(url);return data;});
  }
  function showCovers(){
    for(const book of model.books)loadCover(book).then(data=>{
      if(disposed)return;
      const card=[...root.querySelectorAll('[data-result-key]')].find(n=>n.dataset.resultKey===book.key),cover=card?.querySelector('.book-result-cover');
      if(!data){const label=cover?.querySelector('i');if(label)label.textContent='暂无封面';return;}
      if(cover&&!cover.querySelector('img')){const img=new Image();img.alt='';img.src=data;cover.append(img);cover.classList.add('has-image');}
      onCover?.(book.sourceId,data);
    });
  }
  async function api(path,data,signal=lifetime.signal){
    let response;
    try{response=await bookFetch('/api/books/'+path,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',signal,
      ...(data?{headers:{'Content-Type':'application/json','X-Barden-Request':'1'},body:JSON.stringify(data)}:{})});}
    catch(e){if(e.name==='AbortError')throw e;throw new Error('连接中断，请检查网络后重试。');}
    if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('搜书服务尚未启动，请重新启动新版 Barden 预览服务。');
    const result=await response.json();
    if(!response.ok){if(result.code==='login_required'||result.code==='source_auth')status='disconnected';throw new Error(result.error||'暂时无法完成，请重试。');}
    return result;
  }
  function draw(){
    if(disposed)return;
    const active=loading||connecting||!!task,stage=status==='connected'?'search':status==='checking'?'checking':'connect';
    if(root.dataset.stage!==stage){root.dataset.stage=stage;root.scrollTop=0;onStageChange?.(stage);}
    const sourceBar=`
      <div class="book-source-bar"><span><i class="source-dot ${status==='connected'?'online':''}"></i>Z-Library ${status==='connected'?'<small>已连接</small>':''}</span>
        ${status==='connected'?'<button type="button" data-search-action="disconnect" '+(active?'disabled':'')+'>断开</button>':'<span class="source-status">'+(status==='checking'?'正在确认连接…':'未连接')+'</span>'}</div>`;
    const feedback=error?`<div class="book-search-error" role="alert">${esc(error)}${status==='error'?'<button data-search-action="status">重新连接</button>':''}</div>`:'';
    // Connection is a prerequisite screen, not another section of the results page.
    if(stage!=='search'){
      root.innerHTML=sourceBar+feedback+(status==='disconnected'?connectionForm():status==='checking'?'<div class="book-search-empty" role="status"><span class="search-spinner" aria-hidden="true"></span><p>正在确认书源连接…</p></div>':'');
      return;
    }
    root.innerHTML=sourceBar+feedback+`
      <form class="book-search-form" data-search-form="search">
        <div class="book-search-query"><label class="book-search-field"><span class="sr-only">书名或作者</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input name="query" type="search" maxlength="200" placeholder="书名或作者" value="${esc(model.query)}" ${active?'disabled':''}></label>
        <button class="book-search-submit" type="submit" aria-label="搜索" ${active||status!=='connected'?'disabled':''}>${loading?'…':'搜索'}</button></div>
        <div class="book-search-filters"><label><span>格式</span><select aria-label="格式" name="format" ${active?'disabled':''}><option value="">TXT / EPUB</option><option value="epub" ${model.format==='epub'?'selected':''}>EPUB</option><option value="txt" ${model.format==='txt'?'selected':''}>TXT</option></select></label>
        <label><span>语言</span><select aria-label="语言" name="language" ${active?'disabled':''}><option value="">全部语言</option><option value="chinese" ${model.language==='chinese'?'selected':''}>中文</option><option value="english" ${model.language==='english'?'selected':''}>英文</option></select></label></div>
      </form>
      <div class="book-search-results" aria-live="polite" aria-busy="${loading}">
        ${loading?'<div class="book-search-empty"><span class="search-spinner"></span><p>在书页之间寻找…</p></div>':model.books.length?`<div class="book-result-heading"><span>搜索结果</span><small>第 ${model.page} 页</small></div>${model.books.map(card).join('')}`:
        `<div class="book-search-empty"><div class="empty-book-art" aria-hidden="true">B</div><h2>${model.searched?'暂时没有找到':'下一本，读什么？'}</h2><p>${model.searched?'换个关键词或放宽筛选条件试试。':'找到喜欢的书，放进自己的书房。'}</p></div>`}
      </div>
      ${model.searched&&!loading?`<nav class="book-search-pagination" aria-label="搜索结果翻页"><button data-search-action="previous" ${model.page<=1||active?'disabled':''}>上一页</button><span>${model.page}</span><button data-search-action="next" ${!model.hasMore||active?'disabled':''}>下一页</button></nav>`:''}
      <p class="book-search-footnote">支持 15 MB 以内的 TXT 和无 DRM 的 EPUB。请仅下载你有权获取的图书。</p>`;
    if(!loading)showCovers();
    if(stage==='search'&&model.restoreScroll){root.scrollTop=model.scroll||0;model.restoreScroll=false;}
  }
  function connectionForm(){return `<form class="book-source-connect" data-search-form="connect"><h2>连接你的书源</h2><p>使用 Z-Library 账号连接。${isNativeApp?'登录凭据保存在这台 iPhone 的钥匙串中。':'登录状态仅保留在本次预览服务中。'}</p><p class="book-source-host">当前连接：${esc(sourceHost||'正在读取…')}</p>
    ${!canConnect?'<p class="book-search-error">手机的 HTTP 预览暂不支持账号连接，需配置 HTTPS 服务后使用。</p>':''}
    ${tokenMode?'<label>用户 ID<input name="userId" inputmode="numeric" autocomplete="off" required maxlength="512"></label><label>登录密钥<input name="userKey" type="password" autocomplete="off" required maxlength="512"></label>':'<label>邮箱<input name="email" type="email" autocomplete="username" required maxlength="512"></label><label>密码<input name="password" type="password" autocomplete="current-password" required maxlength="512"></label>'}
    <div class="source-connect-actions"><button class="pill-btn strong" type="submit" ${connecting||!canConnect?'disabled':''}>${connecting?'连接中…':'连接书源'}</button><button type="button" data-search-action="login-mode" ${connecting?'disabled':''}>${tokenMode?'使用邮箱密码':'使用登录凭证'}</button></div></form>`;}
  function card(book,index){
    const found=existingSourceBook(getBooks(),book.sourceId),upgrade=found&&book.extension==='epub'&&!found.epub?.version,current=task?.key===book.key;
    return `<article class="book-search-card" data-result-key="${esc(book.key)}">
      <div class="book-result-cover cover-${index%4}" aria-hidden="true"><span>${esc(book.title||'未命名')}</span><i>${book.cover?'载入封面':'暂无封面'}</i></div>
      <div class="book-result-info"><h2><button type="button" class="book-title-toggle" data-search-action="title" data-key="${esc(book.key)}" aria-expanded="${expandedTitles.has(book.key)}"><span>${esc(book.title||'未命名')}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button></h2>${book.author?`<p>${esc(book.author)}</p>`:''}${[book.publisher,book.year].filter(v=>v&&v!=='0').length?`<small>${esc([book.publisher,book.year].filter(v=>v&&v!=='0').join(' · '))}</small>`:''}
      <div class="book-result-tags"><span>${esc(book.extension.toUpperCase())}</span>${[({chinese:'中文',english:'英文',japanese:'日文',korean:'韩文'})[book.language?.toLowerCase()]||book.language,book.filesizeString].filter(Boolean).map(v=>`<span>${esc(v)}</span>`).join('')}</div>
      ${current?`<div class="book-download-state" role="status"><span data-download-label>${task.label}</span><progress max="100" ${task.percent===null?'':`value="${task.percent}"`} aria-label="下载进度"></progress>${!committing?'<button data-search-action="cancel">取消导入</button>':''}</div>`:
      `<button class="book-result-add ${found?'already-imported':''}" data-search-action="${found&&!upgrade?'read':'download'}" data-key="${esc(book.key)}" aria-label="${upgrade?'更新图文排版':found?'已在书架 · 阅读':'下载并加入书架'}" ${task?'disabled':''}><svg viewBox="0 0 20 20" aria-hidden="true">${found&&!upgrade?'<path d="m5 10 3 3 7-7"/>':'<path d="M10 3v9m-4-4 4 4 4-4M4 13v4h12v-4"/>'}</svg><span>${upgrade?'更新排版':found?'开始阅读':'加入书架'}</span></button>`}</div></article>`;
  }
  async function checkStatus(){
    status='checking';error='';draw();
    try{const result=await api('status');status=result.connected?'connected':'disconnected';canConnect=result.canConnect!==false;sourceHost=result.host||'';}
    catch(e){if(e.name==='AbortError')return;status='error';error=e.message;}
    model.restoreScroll=status==='connected';draw();
  }
  async function connect(form){
    if(connecting)return;
    const data=Object.fromEntries(new FormData(form));data.mode=tokenMode?'token':'password';
    connecting=true;error='';form.reset();draw();
    try{await api('connect',data);status='connected';Object.assign(model,{books:[],searched:false,page:1,hasMore:false});}
    catch(e){if(e.name!=='AbortError')error=e.message;}
    finally{for(const key of Object.keys(data))data[key]='';connecting=false;draw();}
  }
  async function search(page=1){
    if(status!=='connected'||loading||task)return;
    if(!model.query.trim()){error='先写下书名或作者。';draw();root.querySelector('[name="query"]')?.focus();return;}
    loading=true;error='';model.scroll=0;root.scrollTop=0;draw();
    try{const data=await api('search',{query:model.query.trim(),format:model.format,language:model.language,page});
      if(disposed)return;Object.assign(model,{books:data.books,page:data.page,hasMore:data.hasMore,searched:true});
    }catch(e){if(e.name!=='AbortError')error=e.message;}
    finally{loading=false;draw();}
  }
  function progress(label,percent=null){
    if(!task||disposed)return;task.label=label;task.percent=percent;
    const text=root.querySelector('[data-download-label]'),bar=root.querySelector('progress');
    if(text)text.textContent=label;if(bar){if(percent===null)bar.removeAttribute('value');else bar.value=percent;}
  }
  async function download(book){
    if(status!=='connected'||task||loading)return;
    const existing=existingSourceBook(getBooks(),book.sourceId);if(existing&&!(book.extension==='epub'&&!existing.epub?.version)){onRead(existing.id);return;}
    controller=new AbortController();const signal=controller.signal;
    task={key:book.key,label:'正在向书源请求文件…',percent:null};error='';draw();
    try{
      const response=await bookFetch('/api/books/download',{method:'POST',credentials:'same-origin',cache:'no-store',signal,
        headers:{'Content-Type':'application/json','X-Barden-Request':'1'},body:JSON.stringify({key:book.key})});
      if(!response.ok){const data=await response.json();if(data.code==='login_required'||data.code==='source_auth')status='disconnected';throw new Error(data.error||'下载失败，请重试。');}
      const extension=response.headers.get('X-Book-Format');
      if(!['epub','txt'].includes(extension))throw new Error('书源没有返回支持的图书文件。');
      const total=Number(response.headers.get('content-length')),reader=response.body.getReader(),chunks=[];let size=0;
      if(total>MAX_BOOK_BYTES){await reader.cancel();throw new Error('单本书不能超过 15 MB');}
      while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;
        if(size>MAX_BOOK_BYTES){await reader.cancel();throw new Error('单本书不能超过 15 MB');}chunks.push(value);
        progress('正在下载'+(total?' · '+Math.min(100,Math.round(size/total*100))+'%':'…'),total?Math.min(100,size/total*100):null);
      }
      if(signal.aborted||disposed)return;
      progress('正在整理书页…');
      const file=new File(chunks,(book.title||'图书')+'.'+extension,{type:extension==='epub'?'application/epub+zip':'text/plain'});
      const parsed=await prepareBookFile(file);
      if(signal.aborted||disposed)return;
      committing=true;task.label='正在放入书架…';draw();
      // Cover loading is independent: a slow image must not delay the book import.
      // showCovers fills a missing saved cover later if the request is still pending.
      const cover=book.coverData||'';
      if(signal.aborted||disposed)return;
      await onImport({...parsed,cover},book);
    }catch(e){if(e.name!=='AbortError'&&!signal.aborted)error=e instanceof TypeError?'连接中断，请重试下载。':e.message;}
    finally{task=null;controller=null;committing=false;draw();}
  }
  const onInput=event=>{if(['query','format','language'].includes(event.target.name))model[event.target.name]=event.target.value;};
  const onSubmit=event=>{event.preventDefault();if(event.target.dataset.searchForm==='connect')connect(event.target);else if(event.target.dataset.searchForm==='search')search();};
  const onClick=async event=>{
    const button=event.target.closest('[data-search-action]');if(!button||button.disabled)return;
    const action=button.dataset.searchAction;
    if(action==='title'){const expanded=button.getAttribute('aria-expanded')!=='true';button.setAttribute('aria-expanded',String(expanded));if(expanded)expandedTitles.add(button.dataset.key);else expandedTitles.delete(button.dataset.key);return;}
    if(action==='status')checkStatus();
    if(action==='login-mode'){tokenMode=!tokenMode;draw();}
    if(action==='cancel'&&!committing){controller?.abort();progress('正在取消导入…');}
    if(action==='previous'||action==='next')search(model.page+(action==='next'?1:-1));
    if(action==='download')download(model.books.find(b=>b.key===button.dataset.key));
    if(action==='read'){const candidate=model.books.find(b=>b.key===button.dataset.key),book=existingSourceBook(getBooks(),candidate?.sourceId);if(book)onRead(book.id,button.closest('[data-result-key]')||button);else onShelf();}
    if(action==='disconnect'){
      try{await api('disconnect',{});status='disconnected';model.books=[];model.searched=false;error='';}
      catch(e){if(e.name!=='AbortError')error=e.message;}draw();
    }
  };
  root.addEventListener('input',onInput);root.addEventListener('change',onInput);root.addEventListener('submit',onSubmit);root.addEventListener('click',onClick);
  checkStatus();
  return {destroy(){model.scroll=root.scrollTop;disposed=true;lifetime.abort();controller?.abort();root.removeEventListener('input',onInput);root.removeEventListener('change',onInput);root.removeEventListener('submit',onSubmit);root.removeEventListener('click',onClick);}};
}
