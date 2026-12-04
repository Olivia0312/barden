import {readingChapters,locationProgress} from './reader-model.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalized=value=>String(value||'').normalize('NFKC').toLocaleLowerCase().trim();
export function bookReadingState(book){return book.finishedAt?'finished':book.lastRead?'reading':'unread';}
export function searchLibrary(books,{query='',filter='all',sort='added'}={}){
  const terms=normalized(query).split(/\s+/).filter(Boolean);
  return books.filter(book=>(filter==='all'||bookReadingState(book)===filter)&&terms.every(term=>normalized(book.title+' '+book.author).includes(term))).sort((a,b)=>
    sort==='title'?a.title.localeCompare(b.title,'zh-Hans-CN'):sort==='read'?(b.lastRead||0)-(a.lastRead||0)||(b.created||0)-(a.created||0):(b.created||0)-(a.created||0));
}
export function libraryMarkup(){return `<div class="library-browser" data-library>
  <div class="library-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg><input type="search" aria-label="搜索藏书" placeholder="搜索书名或作者" autocomplete="off"><button type="button" data-library-clear aria-label="清除搜索" hidden>×</button></div>
  <nav class="library-filters" aria-label="阅读状态">${[['all','全部'],['reading','在读'],['unread','未读'],['finished','已读']].map(([key,label])=>`<button type="button" data-library-filter="${key}">${label}</button>`).join('')}</nav>
  <div class="library-result-heading"><span data-library-count aria-live="polite"></span><label><span class="sr-only">藏书排序</span><select aria-label="藏书排序"><option value="added">最近添加</option><option value="read">最近阅读</option><option value="title">书名</option></select></label></div>
  <div class="library-results"></div></div>`;}
export function mountLibrary(root,{books,model,onRead}){
  const input=root.querySelector('input'),select=root.querySelector('select'),list=root.querySelector('.library-results');
  input.value=model.query;select.value=model.sort;
  function draw(){
    const results=searchLibrary(books,model);root.querySelector('[data-library-count]').textContent=results.length+' 本';root.querySelector('[data-library-clear]').hidden=!model.query;
    root.querySelectorAll('[data-library-filter]').forEach(b=>b.setAttribute('aria-pressed',String(model.filter===b.dataset.libraryFilter)));
    list.innerHTML=results.slice(0,model.limit).map(book=>{
      const state=bookReadingState(book),progress=Math.round(locationProgress(readingChapters(book),book.location)*100);
      return `<button class="library-book" data-library-read="${esc(book.id)}"><span class="library-cover">${book.cover?`<img src="${esc(book.cover)}" alt="" loading="lazy">`:`<span>${esc(book.title.slice(0,16))}</span>`}</span><span class="library-book-copy"><strong>${esc(book.title)}</strong><span>${esc(book.author||'作者未标注')}</span><small>${state==='finished'?'已读':state==='reading'?'已读 '+progress+'%':'尚未开始'}</small></span><span class="library-chevron" aria-hidden="true">›</span></button>`;
    }).join('')+(results.length>model.limit?'<button class="library-more" type="button" data-library-more>显示更多</button>':'')+(results.length?'':'<div class="library-empty"><p>'+(books.length?'没有符合条件的藏书':'书架还是空的')+'</p>'+(books.length?'<button type="button" data-library-reset>查看全部藏书</button>':'<button type="button" data-action="go" data-target="shelf">去添加图书</button>')+'</div>');
  }
  function search(){model.query=input.value;model.limit=24;model.scroll=0;root.scrollTop=0;draw();}
  function sort(){model.sort=select.value;model.limit=24;model.scroll=0;root.scrollTop=0;draw();}
  function click(event){const node=event.target.closest('button');if(!node)return;
    if(node.dataset.libraryRead){model.scroll=root.scrollTop;onRead(node.dataset.libraryRead,node);return;}
    if(node.dataset.libraryFilter){model.filter=node.dataset.libraryFilter;model.limit=24;root.scrollTop=0;draw();return;}
    if(node.hasAttribute('data-library-clear')){input.value='';search();input.focus();}
    if(node.hasAttribute('data-library-more')){model.limit+=24;draw();}
    if(node.hasAttribute('data-library-reset')){model.query='';model.filter='all';model.limit=24;input.value='';draw();}
  }
  root.addEventListener('click',click);input.addEventListener('input',search);select.addEventListener('change',sort);draw();root.scrollTop=model.scroll||0;
  return {destroy(){model.scroll=root.scrollTop;root.removeEventListener('click',click);input.removeEventListener('input',search);select.removeEventListener('change',sort);}};
}
