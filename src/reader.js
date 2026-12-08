import {uid} from './core.js';
import {storageErrorMessage} from './state-store.js';
import {normalizeReadingStats,addReadingTime,createReadingClock} from './reading-stats.js';
import {READER_DEFAULTS,readerSettings,clampLocation,locationProgress,progressLocation,migrateReading,searchReading,sameLocation,markedSegments} from './reader-model.js';
import {renderBookContent} from './epub-content.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={back:'M15 5 8 12l7 7',next:'m9 5 7 7-7 7',close:'m6 6 12 12M18 6 6 18',bookmark:'M6 3h12v19l-6-4-6 4z',search:'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14m5-2 6 6',menu:'M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1',note:'m15 3 6 6-12 12H3v-6zM12 6l6 6',type:'M3 19 9 4l6 15M5 14h8M17 10h5m-2-2v11'};
const icon=name=>'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
const action=(name,label,body,extra='')=>'<button type="button" data-reader-action="'+name+'" aria-label="'+esc(label)+'" '+extra+'>'+body+'</button>';
export const readerMarkup=()=>'<section class="view reader-view" data-reader></section>';

export function mountReader(root,{book,state,onSave,onCommit,onExit,onAnnotate,onEditNote,onNotes,onNotice,onPin,onUnpin,isPinned=()=>false,initialAnchor=null,audio={},onToggleAudio,initiallyPresented=true}){
  const chapters=migrateReading(book,state.highlights,state.notes);
  book.lastRead=Date.now();
  state.bookmarks ||= [];state.settings.reader=readerSettings(state.settings.reader);
  let settings=state.settings.reader,location={...book.location},page=0,pageCount=1,stride=1,chrome=false,drawer='',recordsTab='bookmarks',query='',tocQuery='',searchHit=initialAnchor,sound=audio;
  let selection=null,selectedHighlight='',lastFocus=null,destroyed=false,restoring=false,saveTimer,resizeTimer,searchTimer,selectionTimer,scrollFrame,gesture=null,ignoreClickUntil=0;
  let settingsTab='type',noteDraft=null,noteOriginal='',noteBusy=false,discardPrompt=false,footnote=null,scrollGesture=null,lastChapterTurn=0;
  state.readingStats ||= normalizeReadingStats();
  let readingDirty=false,lastReadingSave=performance.now(),presented=initiallyPresented;
  const readingClock=createReadingClock({record:(start,end)=>{addReadingTime(state.readingStats,book,start,end);readingDirty=true;}});
  const syncReading=()=>readingClock.setActive(presented&&!destroyed&&!drawer&&!document.hidden&&document.hasFocus()&&root.dataset.ready==='true');
  const saveReading=()=>{if(readingDirty){readingDirty=false;lastReadingSave=performance.now();flush();}};
  const readingInterval=setInterval(()=>{syncReading();if(performance.now()-lastReadingSave>=15000)saveReading();},5000);
  const toc=Array.isArray(book.epub?.toc)&&book.epub.toc.length?book.epub.toc:chapters.map((c,chapter)=>({title:c.title,chapter,offset:0,depth:0}));
  let previousSize='',layoutTicket=0;const history=[],pageStarts=new Map(),abort=new AbortController(),signal=abort.signal;
  root.innerHTML='<header class="reader-header">'+action('exit','返回',icon('back'))+'<div><h1>'+esc(book.title)+'</h1><span>'+esc(book.author)+'</span></div>'+action('bookmark','添加书签',icon('bookmark'),'class="reader-bookmark" aria-pressed="false"')+'</header>'+
    '<div class="reader-running-title" aria-hidden="true"></div><div class="reader-viewport" tabindex="0" aria-label="书籍正文"><article class="reader-text" id="reading-text"></article><div class="reader-chapter-flow"></div></div>'+
    '<footer class="reader-bottom"><div class="reader-position"><span class="reader-chapter-name"></span><button data-reader-action="back-jump" hidden>返回跳转前</button></div>'+
    '<div class="reader-progress">'+action('previous','上一页',icon('back'))+'<input id="reader-progress" type="range" min="0" max="1000" step="1" aria-label="全书阅读进度"><output></output>'+action('next','下一页',icon('next'))+'</div>'+
    '<nav class="reader-actions" aria-label="阅读工具">'+[['toc','目录','menu'],['search','搜索','search'],['records','笔记','note'],['settings','排版','type']].map(([a,t,i])=>action(a,t,icon(i)+'<span>'+t+'</span>')).join('')+'</nav></footer>'+
    action('chrome','显示阅读工具','<span class="reader-quiet-chapter"></span><span class="reader-quiet-progress"></span><span class="reader-tool-hint" aria-hidden="true">···</span>','class="reader-quiet-footer" hidden')+
    '<div class="reader-finish" hidden></div>'+
    '<div class="reader-selection" id="selection-actions" role="toolbar" aria-label="选中文字操作" hidden></div><div class="reader-modal-host"></div><p class="reader-announcement" role="status" aria-live="polite"></p>';
  const $=s=>root.querySelector(s),viewport=$('.reader-viewport'),text=$('.reader-text');
  const say=message=>{const announcement=$('.reader-announcement');if(announcement)announcement.textContent=message;onNotice?.(message);};
  const current=()=>chapters[location.chapter];
  let lastSaveError='',lastSaveErrorAt=-Infinity;
  function saveNow(){
    Promise.resolve().then(onSave).then(()=>{lastSaveError='';}).catch(error=>{
      const message=storageErrorMessage(error),now=performance.now();
      if(message!==lastSaveError||now-lastSaveErrorAt>30000){lastSaveError=message;lastSaveErrorAt=now;say(message);}
    });
  }
  function scheduleSave(){clearTimeout(saveTimer);saveTimer=setTimeout(saveNow,700);}
  function flush(){clearTimeout(saveTimer);saveNow();}
  function setLocation(value){location=clampLocation(chapters,value);book.location={...location};book.lastRead=Date.now();scheduleSave();updateChrome();}
  function applySettings(){
    root.dataset.theme=settings.theme;root.dataset.mode=settings.mode;root.dataset.font=settings.font;root.dataset.chrome=String(chrome);
    root.style.setProperty('--reading-size',settings.fontSize+'px');root.style.setProperty('--reading-line',settings.lineHeight);root.style.setProperty('--reading-margin',settings.margin+'px');
    $('.reader-header').hidden=!chrome;$('.reader-bottom').hidden=!chrome;$('.reader-quiet-footer').hidden=chrome;
  }
  function chapterMarks(){return state.highlights.filter(h=>h.bookId===book.id&&h.anchor?.chapter===location.chapter).map(h=>({...h.anchor,id:h.id,color:['gold','sage','rose'].includes(h.color)?h.color:'gold'}));}
  function renderText(){
    const c=current(),marks=chapterMarks();if(searchHit?.chapter===location.chapter)marks.push({...searchHit,search:true});
    text.innerHTML=Array.isArray(c.content)?renderBookContent(c.content,{images:book.epub?.images,marks,escape:esc,segments:markedSegments}):(c.paragraphs[0]?.text===c.title?'':'<h2>'+esc(c.title)+'</h2>')+c.paragraphs.map((p,i)=>'<p data-start="'+p.start+'" data-end="'+p.end+'"'+(i===0&&p.text===c.title?' class="chapter-heading"':'')+'>'+markedSegments(p,marks).map(s=>{
      const h=s.marks.find(m=>m.id),search=s.marks.some(m=>m.search),value=esc(s.text);
      return h||search?'<mark class="'+(search?'reader-search-hit ':'')+(h?'mark-'+h.color:'')+'"'+(h?' data-highlight="'+esc(h.id)+'"':'')+'>'+value+'</mark>':value;
    }).join('')+'</p>').join('')+(c.text?'':'<p class="reader-empty-chapter">本章没有正文</p>');
    $('.reader-running-title').textContent=c.title;
    $('.reader-chapter-flow').innerHTML=location.chapter<chapters.length-1?'<small>本章读完了</small>'+action('next-chapter','阅读下一章','<span>下一章</span><strong>'+esc(chapters[location.chapter+1].title)+'</strong>'+icon('next'))+'<small>也可以继续向上滑动</small>':finishMarkup();
  }
  const finishMarkup=()=>book.finishedAt?'<span>全书读完了</span>':action('finish','标记读完','标记读完 '+icon('bookmark'));
  function scrollAtEnd(){return viewport.scrollTop+viewport.clientHeight>=viewport.scrollHeight-3;}
  function atBookEnd(){return location.chapter===chapters.length-1&&(settings.mode==='pages'?page>=pageCount-1:scrollAtEnd());}
  function textPoint(offset){
    const atom=[...text.querySelectorAll('[data-atom-start]')].find(n=>Number(n.dataset.atomStart)===offset);if(atom)return {element:atom};
    const ps=[...text.querySelectorAll('[data-start]')];if(!ps.length)return text.querySelector('[data-atom-start]')?{element:text.querySelector('[data-atom-start]')}:null;
    const p=ps.find(p=>offset<Number(p.dataset.end))||ps.at(-1);
    let left=Math.max(0,Math.min(Number(p.dataset.end)-Number(p.dataset.start),offset-Number(p.dataset.start)));
    const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);let node,last;
    while(node=walker.nextNode()){last=node;if(left<node.length)return {node,offset:left};left-=node.length;}
    return last?{node:last,offset:last.length}:null;
  }
  function charRect(offset){
    const point=textPoint(Math.min(offset,Math.max(0,current().text.length-1)));if(!point)return null;
    if(point.element)return point.element.getBoundingClientRect();
    const range=document.createRange();range.setStart(point.node,Math.min(point.offset,point.node.length-1));range.setEnd(point.node,Math.min(point.node.length,point.offset+1));
    return range.getBoundingClientRect();
  }
  function columnAt(offset){const rect=charRect(offset);return rect?Math.max(0,Math.min(pageCount-1,Math.floor((rect.left-text.getBoundingClientRect().left+.5)/stride))):0;}
  function pageStart(index){
    if(index===0)return 0;if(pageStarts.has(index))return pageStarts.get(index);
    let lo=0,hi=current().text.length;
    while(lo<hi){const mid=Math.floor((lo+hi)/2);if(columnAt(mid)<index)lo=mid+1;else hi=mid;}
    const result=clampLocation(chapters,{chapter:location.chapter,offset:lo}).offset;pageStarts.set(index,result);return result;
  }
  function showPage(index){page=Math.max(0,Math.min(pageCount-1,index));text.style.transform='translateX('+(-page*stride)+'px)';root.dataset.page=page;root.dataset.pageCount=pageCount;}
  function captureScroll(){
    if(settings.mode!=='scroll'||restoring)return;
    const top=viewport.getBoundingClientRect().top+2;let lo=0,hi=current().text.length;
    while(lo<hi){const mid=Math.floor((lo+hi)/2),rect=charRect(mid);if(rect&&rect.bottom<=top)lo=mid+1;else hi=mid;}
    setLocation({chapter:location.chapter,offset:scrollAtEnd()?current().text.length:lo});
  }
  async function layout(){
    const ticket=++layoutTicket;restoring=true;root.dataset.ready='false';syncReading();
    clearTimeout(resizeTimer);previousSize=Math.round(viewport.clientWidth)+':'+Math.round(viewport.clientHeight);
    text.style.transform='';text.style.columnWidth='';text.style.height='';viewport.scrollTop=0;viewport.scrollLeft=0;
    root.style.setProperty('--reading-page-height',viewport.clientHeight+'px');
    await Promise.all([...text.querySelectorAll('img')].map(img=>img.decode?.().catch(()=>{})||Promise.resolve()));
    await new Promise(resolve=>requestAnimationFrame(resolve));if(destroyed||ticket!==layoutTicket)return;
    pageStarts.clear();
    if(settings.mode==='pages'){
      const w=viewport.clientWidth,h=viewport.clientHeight;stride=w+48;
      text.style.columnWidth=w+'px';text.style.height=h+'px';
      pageCount=Math.max(1,Math.round((text.scrollWidth+48)/stride));showPage(columnAt(location.offset));
    }else{
      pageCount=1;page=0;root.dataset.page='0';root.dataset.pageCount='1';
      const rect=charRect(location.offset);if(rect&&location.offset)viewport.scrollTop=Math.max(0,rect.top-viewport.getBoundingClientRect().top);
    }
    root.dataset.chapter=location.chapter;root.dataset.ready='true';syncReading();updateChrome();
    requestAnimationFrame(()=>{if(ticket===layoutTicket)restoring=false;});
  }
  function updateChrome(){
    if(!root.isConnected)return;
    const end=atBookEnd(),progress=end?1:locationProgress(chapters,location),percent=Math.min(100,Math.round(progress*1000)/10);
    $('.reader-chapter-name').textContent=current().title;
    $('.reader-progress output').textContent=percent+'%';$('#reader-progress').value=Math.round(progress*1000);
    $('#reader-progress').setAttribute('aria-valuetext',percent+'% · '+current().title);
    $('.reader-quiet-chapter').textContent=current().title;
    $('.reader-quiet-progress').textContent=end?'全书末页 · 100%':settings.mode==='pages'?(page+1)+' / '+pageCount+' · '+percent+'%':percent+'%';
    $('.reader-position').dataset.pages=settings.mode==='pages'?'本章 '+(page+1)+' / '+pageCount:'上下滑动阅读';
    $('[data-reader-action="previous"]').disabled=location.chapter===0&&(settings.mode==='pages'?page===0:viewport.scrollTop<2);
    $('[data-reader-action="next"]').disabled=location.chapter===chapters.length-1&&(settings.mode==='pages'?page>=pageCount-1:viewport.scrollTop+viewport.clientHeight>=viewport.scrollHeight-2);
    const bookmark=state.bookmarks.find(b=>b.bookId===book.id&&sameLocation(b.location,location));
    $('.reader-bookmark').setAttribute('aria-pressed',String(!!bookmark));$('.reader-bookmark').setAttribute('aria-label',bookmark?'移除书签':'添加书签');
    $('[data-reader-action="back-jump"]').hidden=!history.length;
    $('.reader-finish').hidden=!end||settings.mode!=='pages'||chrome;
    $('.reader-finish').innerHTML=finishMarkup();
  }
  function clearSelection(){selection=null;selectedHighlight='';$('#selection-actions').hidden=true;getSelection()?.removeAllRanges();}
  async function navigate(value,{remember=false,hit=null}={}){
    captureScroll();if(remember&&!sameLocation(value,location)){history.push({...location});if(history.length>12)history.shift();}
    clearSelection();searchHit=hit;setLocation(value);renderText();await layout();
  }
  function turn(direction){
    if(drawer||selection)return;
    if(settings.mode==='scroll'){
      const next=viewport.scrollTop+direction*viewport.clientHeight*.88;
      if(direction>0&&viewport.scrollTop+viewport.clientHeight>=viewport.scrollHeight-2){if(location.chapter<chapters.length-1)navigate({chapter:location.chapter+1,offset:0});else say('已到全书末尾');}
      else if(direction<0&&viewport.scrollTop<2){if(location.chapter>0)navigate({chapter:location.chapter-1,offset:chapters[location.chapter-1].text.length});else say('已到全书开头');}
      else viewport.scrollTop=next;
      return;
    }
    if(page+direction>=0&&page+direction<pageCount){showPage(page+direction);setLocation({chapter:location.chapter,offset:pageStart(page)});}
    else if(direction>0&&location.chapter<chapters.length-1)navigate({chapter:location.chapter+1,offset:0});
    else if(direction<0&&location.chapter>0)navigate({chapter:location.chapter-1,offset:chapters[location.chapter-1].text.length});
    else say(direction>0?'已到全书末尾':'已到全书开头');
  }
  function toggleChrome(){captureScroll();chrome=!chrome;applySettings();layout();}
  function toggleBookmark(){
    captureScroll();const index=state.bookmarks.findIndex(b=>b.bookId===book.id&&sameLocation(b.location,location));
    if(index>=0){state.bookmarks.splice(index,1);say('已移除书签');}
    else{state.bookmarks.push({id:uid(),bookId:book.id,location:{...location},quote:current().text.slice(location.offset,location.offset+70),created:Date.now()});say('已夹好书签');}
    updateChrome();flush();
  }
  function endpoint(node,offset){
    const element=node.nodeType===Node.ELEMENT_NODE?node:node.parentElement,p=element.closest('[data-start]');if(!p||!text.contains(p))return null;
    const range=document.createRange();range.selectNodeContents(p);try{range.setEnd(node,offset);}catch{return null;}
    return Number(p.dataset.start)+range.toString().length;
  }
  function selectionChanged(){
    if(drawer||destroyed)return;
    const s=getSelection();if(!s?.rangeCount||s.isCollapsed){if(!selectedHighlight){selection=null;$('#selection-actions').hidden=true;}return;}
    const range=s.getRangeAt(0),start=endpoint(range.startContainer,range.startOffset),end=endpoint(range.endContainer,range.endOffset);
    if(start===null||end===null||start===end)return;
    selection={chapter:location.chapter,start:Math.min(start,end),end:Math.max(start,end)};selectedHighlight='';showSelection();
  }
  function showSelection(){
    const menu=$('#selection-actions');menu.innerHTML=action('highlight','划线','划线')+action('annotate','写批注','写批注')+(onPin?action('pin-selection','贴到书房','贴到书房'):'')+action('copy','复制摘录','复制')+(selectedHighlight?action('remove-highlight','删除划线','删除'):action('clear-selection','取消选中','取消'));menu.hidden=false;
  }
  function saveHighlight(){
    if(!selection)return null;
    let h=state.highlights.find(h=>h.bookId===book.id&&h.anchor?.chapter===selection.chapter&&h.anchor.start===selection.start&&h.anchor.end===selection.end);
    if(!h){h={id:uid(),bookId:book.id,anchor:{...selection},quote:chapters[selection.chapter].text.slice(selection.start,selection.end),color:'gold',created:Date.now()};state.highlights.push(h);}
    flush();return h;
  }
  function records(){
    const list=recordsTab==='bookmarks'?state.bookmarks.filter(b=>b.bookId===book.id):recordsTab==='highlights'?state.highlights.filter(h=>h.bookId===book.id):state.notes.filter(n=>n.bookId===book.id);
    return '<div class="reader-record-tabs" role="tablist">'+[['bookmarks','书签'],['highlights','划线'],['notes','批注']].map(([id,title])=>action('record-tab',title,title,'role="tab" aria-selected="'+(recordsTab===id)+'" data-value="'+id+'"')).join('')+'</div><div class="reader-record-list">'+(list.length?[...list].reverse().map(item=>{
      const loc=item.location||(item.anchor?{chapter:item.anchor.chapter,offset:item.anchor.start}:null),title=loc?chapters[loc.chapter]?.title:'旧版摘录';
      return '<div class="reader-record">'+action('record-jump',title+' · '+(item.quote||item.title||'书签'),'<small>'+esc(title)+'</small><p>'+esc(item.quote||item.title||'从这里继续')+'</p>'+(recordsTab==='notes'?'<span>'+esc(item.body.slice(0,120))+'</span>':''),'data-id="'+esc(item.id)+'" '+(loc?'':'disabled'))+
        '<div class="reader-record-actions">'+(onPin&&recordsTab!=='bookmarks'?action('pin-record',isPinned(recordsTab==='notes'?'note':'highlight',item.id)?'从墙上取下':'贴到书房',isPinned(recordsTab==='notes'?'note':'highlight',item.id)?'从墙上取下':'贴到书房','data-id="'+esc(item.id)+'"'):'')+(recordsTab==='notes'?action('edit-note','编辑批注','编辑','data-id="'+esc(item.id)+'"'):action('remove-record','移除'+(recordsTab==='bookmarks'?'书签':'划线'),'移除','data-id="'+esc(item.id)+'"'))+'</div></div>';
    }).join(''):'<p class="reader-empty">'+({bookmarks:'还没有书签',highlights:'还没有摘录',notes:'还没有批注'}[recordsTab])+'</p>')+'</div>'+action('all-notes','全部笔记','查看全部纸片笔记','class="reader-wide"');
  }
  function settingsHTML(){
    const group=(label,key,options)=>'<fieldset><legend>'+label+'</legend><div class="reader-options">'+options.map(([value,title])=>action('setting',title,title,'data-key="'+key+'" data-value="'+value+'" aria-pressed="'+(settings[key]===value)+'"')).join('')+'</div></fieldset>';
    const type='<div class="reader-size-row"><span>字号</span>'+action('font-down','减小字号','A−',(settings.fontSize<=16?'disabled':''))+'<output>'+settings.fontSize+'</output>'+action('font-up','增大字号','A＋',(settings.fontSize>=30?'disabled':''))+'</div><input class="reader-font-range" type="range" min="16" max="30" step="1" value="'+settings.fontSize+'" aria-label="正文字号">'+
      group('字体','font',[['serif','宋体'],['sans','黑体']])+group('行距','lineHeight',[[1.6,'紧凑'],[1.85,'适中'],[2.1,'舒展']])+group('页边距','margin',[[16,'窄'],[24,'标准'],[32,'宽']])+
      action('reset-settings','恢复默认排版','恢复默认排版','class="reader-wide"');
    const appearance='<fieldset><legend>纸张</legend><div class="reader-options reader-themes">'+[['paper','暖纸'],['white','素白'],['sage','浅绿'],['night','夜读']].map(([value,title])=>action('setting',title,'<i></i><span>'+title+'</span>','data-key="theme" data-value="'+value+'" aria-pressed="'+(settings.theme===value)+'"')).join('')+'</div></fieldset>'+
      group('阅读方式','mode',[['pages','左右翻页'],['scroll','上下滚动']])+(sound.track?'<div class="reader-music-bar"><span>'+esc(sound.track)+'<small data-reader-audio-status>'+(sound.playing?'正在播放':'已暂停')+'</small></span>'+action('toggle-audio',sound.playing?'暂停环境音':'播放环境音',sound.playing?'暂停':'播放')+'</div>':'');
    return settingsTab==='type'?type:appearance;
  }
  function tocResults(){
    let active=-1;toc.forEach((item,i)=>{if(item.chapter<location.chapter||item.chapter===location.chapter&&item.offset<=location.offset)active=i;});
    const items=toc.map((item,i)=>({...item,i})).filter(item=>String(item.title).toLocaleLowerCase().includes(tocQuery.trim().toLocaleLowerCase()));
    $('.reader-toc-list').innerHTML=items.length?items.map(item=>action('chapter',item.title,'<span>'+esc(item.title)+'</span><small>'+(item.i===active?'正在阅读':'')+'</small>','class="reader-row '+(item.i===active?'active':'')+'" style="--toc-depth:'+Math.max(0,Math.min(6,Number(item.depth)||0))+'" data-index="'+item.chapter+'" data-offset="'+item.offset+'"'+(item.i===active?' aria-current="location"':''))).join(''):'<p class="reader-empty">没有找到这个章节</p>';
  }
  function searchResults(){
    const host=$('.reader-search-results');if(!host)return;
    if(!query.trim()){host.innerHTML='<p class="reader-empty">搜索书中的词句</p>';return;}
    const result=searchReading(chapters,query);
    host.innerHTML='<p class="reader-result-count" role="status">'+(result.matches.length?'找到 '+result.matches.length+' 处'+(result.truncated?'，请缩小关键词范围':''):'没有找到相关内容')+'</p>'+result.matches.map(hit=>{
      const c=chapters[hit.chapter],from=Math.max(0,hit.start-24),to=Math.min(c.text.length,hit.end+45);
      return action('search-jump','在'+c.title+'中查看匹配内容','<small>'+esc(c.title)+'</small><p>'+esc(c.text.slice(from,hit.start))+'<mark>'+esc(c.text.slice(hit.start,hit.end))+'</mark>'+esc(c.text.slice(hit.end,to))+'</p>','class="reader-search-result" data-chapter="'+hit.chapter+'" data-start="'+hit.start+'" data-end="'+hit.end+'"');
    }).join('');
  }
  function drawDrawer(){
    const titles={toc:'目录',search:'书中搜索',records:'读书记录',settings:'阅读设置',annotation:noteDraft?.editing?'编辑批注':'写批注',footnote:'注释'};
    let fixed='',content='';
    if(drawer==='toc'){fixed='<div class="reader-sheet-fixed"><p class="reader-book-meta">'+esc(book.author)+' · '+toc.length+' 个目录条目</p><input class="reader-input" id="reader-toc-search" type="search" aria-label="搜索章节" placeholder="搜索章节" value="'+esc(tocQuery)+'"></div>';content='<div class="reader-toc-list"></div>';}
    else if(drawer==='search'){fixed='<div class="reader-sheet-fixed"><input class="reader-input" id="reader-search" type="search" maxlength="100" aria-label="搜索书中内容" placeholder="输入想找的词句" value="'+esc(query)+'"></div>';content='<div class="reader-search-results"></div>';}
    else if(drawer==='records')content=records();
    else if(drawer==='settings'){
      fixed='<div class="reader-settings-preview" aria-label="排版预览">'+esc(current().text.slice(location.offset,location.offset+100).replace(/\ufffc/g,'')||'把时间留给自己，慢慢读一页。')+'</div><div class="reader-settings-tabs" role="tablist">'+[['type','文字'],['page','页面']].map(([id,title])=>action('settings-tab',title,title,'role="tab" data-value="'+id+'" aria-selected="'+(settingsTab===id)+'"')).join('')+'</div>';content=settingsHTML();
    }else if(drawer==='annotation'){
      content='<blockquote class="reader-note-quote">'+esc(noteDraft.quote)+'</blockquote><label class="sr-only" for="note-title">批注标题</label><input class="reader-input reader-note-title" id="note-title" maxlength="80" value="'+esc(noteDraft.title)+'" placeholder="标题（可选）"><label class="sr-only" for="note-body">批注内容</label><textarea id="note-body" maxlength="20000" placeholder="记下此刻的想法…">'+esc(noteDraft.body)+'</textarea><label class="reader-note-pin"><input type="checkbox" id="reader-note-pin" '+(noteDraft.pin?'checked':'')+'>贴到书房的纸片墙</label>'+(discardPrompt?'<div class="reader-discard" role="alert"><p>这条批注还没有保存。</p>'+action('continue-note','继续写','继续写')+action('discard-note','放弃批注','放弃批注')+'</div>':'');
    }else if(drawer==='footnote')content='<div class="reader-footnote-content">'+renderBookContent(footnote?.content,{images:book.epub?.images,marks:[],escape:esc,segments:markedSegments,interactive:false})+'</div>';
    $('.reader-modal-host').innerHTML='<div class="reader-backdrop" data-reader-action="close"></div><section class="reader-sheet" data-kind="'+drawer+'" role="dialog" aria-modal="true" aria-labelledby="reader-dialog-title"><div class="reader-sheet-heading"><h2 id="reader-dialog-title">'+titles[drawer]+'</h2><div>'+(drawer==='annotation'?action('save-note','保存批注',noteBusy?'保存中…':'保存',noteBusy?'disabled':''):'')+action('close','关闭',icon('close'))+'</div></div>'+fixed+'<div class="reader-sheet-content">'+content+'</div></section>';
    if(drawer==='toc')tocResults();if(drawer==='search')searchResults();
  }
  function openDrawer(value){captureScroll();clearSelection();drawer=value;syncReading();saveReading();lastFocus=document.activeElement;drawDrawer();$('.reader-sheet').classList.add('entering');
    $('.reader-header').inert=true;$('.reader-bottom').inert=true;viewport.inert=true;$('.reader-quiet-footer').inert=true;
    requestAnimationFrame(()=>{if(drawer!==value)return;const input=value==='search'?$('#reader-search'):null;(input||$('.reader-sheet [data-reader-action="close"]'))?.focus({preventScroll:true});if(value==='toc'){const active=$('.reader-toc-list .active'),list=$('.reader-sheet-content');if(active)list.scrollTop=Math.max(0,active.offsetTop-list.offsetTop-list.clientHeight/2+active.clientHeight/2);}});
  }
  function closeDrawer(force=false){if(noteBusy)return;if(!force&&drawer==='annotation'&&JSON.stringify(noteDraft)!==noteOriginal){discardPrompt=true;drawDrawer();return;}drawer='';syncReading();clearTimeout(searchTimer);$('.reader-modal-host').innerHTML='';$('.reader-header').inert=false;$('.reader-bottom').inert=false;viewport.inert=false;$('.reader-quiet-footer').inert=false;lastFocus?.isConnected&&lastFocus.focus({preventScroll:true});}
  function editAnnotation(note){
    noteDraft=note?{...structuredClone(note),editing:true,pin:isPinned('note',note.id)}:{id:uid(),bookId:book.id,title:'',body:'',quote:current().text.slice(selection.start,selection.end),anchor:{...selection},created:Date.now(),editing:false,pin:false};
    noteOriginal=JSON.stringify(noteDraft);discardPrompt=false;openDrawer('annotation');
  }
  async function saveAnnotation(){
    if(noteBusy)return;if(!noteDraft.body.trim()){say('先写下一点想法吧');$('#note-body').focus();return;}
    const item={...noteDraft,title:noteDraft.title.trim()||'读书批注',body:noteDraft.body.trim(),updated:Date.now()},index=state.notes.findIndex(n=>n.id===item.id),before=index>=0?state.notes[index]:null;
    delete item.editing;delete item.pin;
    const highlightsBefore=[...state.highlights];
    const apply=()=>{
      if(index>=0)state.notes[index]=item;else state.notes.unshift(item);
      if(item.anchor&&!state.highlights.some(h=>h.bookId===book.id&&h.anchor?.chapter===item.anchor.chapter&&h.anchor.start===item.anchor.start&&h.anchor.end===item.anchor.end))state.highlights.push({id:uid(),bookId:book.id,anchor:{...item.anchor},quote:item.quote,color:'gold',created:Date.now()});
    };
    noteBusy=true;drawDrawer();
    try{
      if(onCommit)await onCommit(['notes','highlights'],apply);else{apply();await onSave();}
    }catch(error){
      if(!onCommit){state.notes=state.notes.filter(n=>n.id!==item.id);if(before)state.notes.splice(index,0,before);state.highlights=highlightsBefore;}
      noteBusy=false;drawDrawer();say(error?.message||'未能保存，请重试');return;
    }
    let pinSaved=true;
    if(noteDraft.pin&&!isPinned('note',item.id))pinSaved=await onPin?.('note',item.id);
    else if(!noteDraft.pin&&isPinned('note',item.id))pinSaved=await onUnpin?.('note',item.id);
    noteBusy=false;closeDrawer(true);renderText();await layout();say(pinSaved===false?'批注已保存，纸片墙未更新':'批注已保存');
  }

  function changeSetting(key,value){captureScroll();settings=readerSettings({...settings,[key]:value});state.settings.reader=settings;applySettings();layout();scheduleSave();if(drawer==='settings'){
    const scroll=$('.reader-sheet-content').scrollTop;drawDrawer();$('.reader-sheet-content').scrollTop=scroll;$('.reader-sheet [data-key="'+key+'"][aria-pressed="true"]')?.focus({preventScroll:true});
  }}
  root.addEventListener('click',async event=>{
    const link=event.target.closest('[data-book-target]');if(link){event.preventDefault();event.stopPropagation();const target=link.dataset.bookTarget;if(book.epub?.notes?.[target]){footnote=book.epub.notes[target];openDrawer('footnote');}else if(book.epub?.targets?.[target])navigate(book.epub.targets[target],{remember:true});else say('这个注释或链接暂不可用');return;}
    const button=event.target.closest('[data-reader-action]');
    if(button&&!button.disabled){
      event.stopPropagation();const a=button.dataset.readerAction;
      if(a==='exit'){captureScroll();flush();onExit();}
      else if(a==='previous')turn(-1);else if(a==='next')turn(1);else if(a==='chrome')toggleChrome();else if(a==='bookmark')toggleBookmark();
      else if(['toc','search','records','settings'].includes(a))openDrawer(a);else if(a==='close')closeDrawer();
      else if(a==='chapter'){closeDrawer();navigate({chapter:Number(button.dataset.index),offset:Number(button.dataset.offset)||0},{remember:true});}
      else if(a==='next-chapter'){lastChapterTurn=Date.now();navigate({chapter:Math.min(chapters.length-1,location.chapter+1),offset:0});}
      else if(a==='finish'){book.finishedAt=Date.now();setLocation({chapter:chapters.length-1,offset:chapters.at(-1).text.length});$('.reader-chapter-flow').innerHTML=finishMarkup();flush();say('这本书读完了');}
      else if(a==='back-jump'){const loc=history.pop();if(loc)navigate(loc);}
      else if(a==='search-jump'){const hit={chapter:Number(button.dataset.chapter),start:Number(button.dataset.start),end:Number(button.dataset.end)};closeDrawer();navigate({chapter:hit.chapter,offset:hit.start},{remember:true,hit});}
      else if(a==='setting'){const key=button.dataset.key;changeSetting(key,['margin','lineHeight'].includes(key)?Number(button.dataset.value):button.dataset.value);}
      else if(a==='settings-tab'){settingsTab=button.dataset.value;drawDrawer();}
      else if(a==='font-down'||a==='font-up')changeSetting('fontSize',settings.fontSize+(a==='font-up'?1:-1));
      else if(a==='reset-settings'){settings={...READER_DEFAULTS};state.settings.reader=settings;applySettings();layout();drawDrawer();scheduleSave();}
      else if(a==='record-tab'){recordsTab=button.dataset.value;drawDrawer();$('.reader-record-tabs [aria-selected="true"]')?.focus();}
      else if(a==='toggle-audio')onToggleAudio?.();
      else if(a==='pin-record'){const kind=recordsTab==='notes'?'note':'highlight',id=button.dataset.id;if(isPinned(kind,id))await onUnpin?.(kind,id);else await onPin?.(kind,id);drawDrawer();}
      else if(a==='record-jump'){
        const list=recordsTab==='bookmarks'?state.bookmarks:recordsTab==='highlights'?state.highlights:state.notes,item=list.find(i=>i.id===button.dataset.id);if(!item)return;
        closeDrawer();navigate(item.location||{chapter:item.anchor.chapter,offset:item.anchor.start},{remember:true,hit:item.anchor||null});
      }else if(a==='remove-record'){
        const key=recordsTab==='bookmarks'?'bookmarks':'highlights';state[key]=state[key].filter(i=>i.id!==button.dataset.id);drawDrawer();renderText();layout();updateChrome();flush();
      }else if(a==='edit-note'){const note=state.notes.find(n=>n.id===button.dataset.id);if(note)editAnnotation(note);}
      else if(a==='save-note')await saveAnnotation();
      else if(a==='discard-note'){closeDrawer(true);noteDraft=null;}
      else if(a==='continue-note'){discardPrompt=false;drawDrawer();$('#note-body').focus();}
      else if(a==='all-notes'){captureScroll();flush();onNotes();}
      else if(a==='clear-selection')clearSelection();
      else if(a==='highlight'){if(saveHighlight()){clearSelection();renderText();layout();say('已划线');}}
      else if(a==='pin-selection'){const h=saveHighlight();if(h){await onPin?.('highlight',h.id);clearSelection();renderText();layout();}}
      else if(a==='annotate'&&selection)editAnnotation();
      else if(a==='remove-highlight'){state.highlights=state.highlights.filter(h=>h.id!==selectedHighlight);clearSelection();renderText();layout();flush();say('已移除划线，批注仍保留');}
      else if(a==='copy'&&selection){try{await navigator.clipboard.writeText(chapters[selection.chapter].text.slice(selection.start,selection.end));say('已复制摘录');clearSelection();}catch{say('无法复制，请使用系统的复制菜单');}}
      return;
    }
    if(drawer||!viewport.contains(event.target)||Date.now()<ignoreClickUntil||getSelection()?.toString())return;
    const mark=event.target.closest('[data-highlight]');if(mark){const h=state.highlights.find(h=>h.id===mark.dataset.highlight);if(h?.anchor){selection={...h.anchor};selectedHighlight=h.id;showSelection();}return;}
    if(selection){clearSelection();return;}
    const rect=viewport.getBoundingClientRect(),ratio=(event.clientX-rect.left)/rect.width;
    if(settings.mode==='pages'&&(ratio<.2||ratio>.8))turn(ratio<.2?-1:1);else toggleChrome();
  },{signal});
  root.addEventListener('pointerdown',event=>{
    if(event.target.closest('.reader-selection')){event.preventDefault();return;}
    if(!viewport.contains(event.target)||drawer)return;
    if(!event.isPrimary){gesture=null;ignoreClickUntil=Date.now()+600;return;}
    gesture={x:event.clientX,y:event.clientY,time:Date.now(),pointer:event.pointerId,type:event.pointerType};
  },{signal});
  root.addEventListener('pointerup',event=>{
    if(!gesture||event.pointerId!==gesture.pointer)return;
    const g=gesture;gesture=null;const dx=event.clientX-g.x,dy=event.clientY-g.y,elapsed=Date.now()-g.time;
    if(elapsed>350||Math.abs(dx)>12||Math.abs(dy)>12)ignoreClickUntil=Date.now()+400;
    if(g.type==='touch'&&settings.mode==='pages'&&Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.8&&elapsed<600&&!getSelection()?.toString())turn(dx<0?1:-1);
  },{signal});
  root.addEventListener('pointercancel',()=>{gesture=null;ignoreClickUntil=Date.now()+400;},{signal});
  root.addEventListener('input',event=>{
    if(drawer==='annotation'){if(event.target.id==='note-title')noteDraft.title=event.target.value;if(event.target.id==='note-body')noteDraft.body=event.target.value;if(event.target.id==='reader-note-pin')noteDraft.pin=event.target.checked;}
    if(event.target.id==='reader-progress')$('.reader-progress output').textContent=(Number(event.target.value)/10).toFixed(1)+'%';
    if(event.target.id==='reader-toc-search'){tocQuery=event.target.value;tocResults();}
    if(event.target.id==='reader-search'){query=event.target.value;clearTimeout(searchTimer);searchTimer=setTimeout(searchResults,180);}
    if(event.target.matches('.reader-font-range'))$('.reader-size-row output').textContent=event.target.value;
  },{signal});
  root.addEventListener('change',event=>{
    if(event.target.id==='reader-progress')navigate(progressLocation(chapters,Number(event.target.value)/1000),{remember:true});
    if(event.target.matches('.reader-font-range'))changeSetting('fontSize',Number(event.target.value));
  },{signal});
  document.addEventListener('selectionchange',()=>{clearTimeout(selectionTimer);selectionTimer=setTimeout(selectionChanged,60);},{signal});
  viewport.addEventListener('scroll',()=>{if(settings.mode!=='scroll'||restoring)return;cancelAnimationFrame(scrollFrame);scrollFrame=requestAnimationFrame(captureScroll);},{signal,passive:true});
  // A deliberate second upward swipe at the chapter boundary continues reading.
  // touchend is used here because native vertical scrolling cancels pointerup.
  viewport.addEventListener('touchstart',event=>{scrollGesture=settings.mode==='scroll'&&!drawer&&event.touches.length===1?{y:event.touches[0].clientY,x:event.touches[0].clientX,end:scrollAtEnd()}:null;},{signal,passive:true});
  viewport.addEventListener('touchend',event=>{const g=scrollGesture;scrollGesture=null;const t=event.changedTouches[0];if(g?.end&&t&&g.y-t.clientY>70&&Math.abs(t.clientX-g.x)<60&&!getSelection()?.toString())nextScrollChapter();},{signal,passive:true});
  viewport.addEventListener('wheel',event=>{if(settings.mode==='scroll'&&scrollAtEnd()&&event.deltaY>35)nextScrollChapter();},{signal,passive:true});
  function nextScrollChapter(){if(drawer||restoring||Date.now()-lastChapterTurn<700||location.chapter>=chapters.length-1)return;lastChapterTurn=Date.now();navigate({chapter:location.chapter+1,offset:0});}
  document.addEventListener('keydown',event=>{
    if(destroyed)return;
    if(drawer){
      if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closeDrawer();}
      if(event.key==='Tab'){
        const nodes=[...$('.reader-sheet').querySelectorAll('button:not(:disabled),input,textarea')],first=nodes[0],last=nodes.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }return;
    }
    if(/INPUT|TEXTAREA|BUTTON/.test(event.target.tagName))return;
    if(event.key==='Escape'){event.preventDefault();if(selection)clearSelection();else if(!chrome)toggleChrome();return;}
    if(getSelection()?.toString())return;
    if(['ArrowRight','PageDown','ArrowLeft','PageUp',' '].includes(event.key)){event.preventDefault();turn(['ArrowLeft','PageUp'].includes(event.key)?-1:1);}
  },{signal});
  window.addEventListener('focus',syncReading,{signal});
  window.addEventListener('blur',()=>{readingClock.setActive(false);saveReading();},{signal});
  window.addEventListener('pageshow',syncReading,{signal});
  document.addEventListener('visibilitychange',()=>{syncReading();saveReading();if(document.hidden){captureScroll();flush();}},{signal});
  window.addEventListener('pagehide',()=>{readingClock.stop();readingDirty=false;captureScroll();flush();},{signal});
  const observer=new ResizeObserver(entries=>{
    const r=entries[0].contentRect,key=Math.round(r.width)+':'+Math.round(r.height);if(key===previousSize)return;previousSize=key;
    clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!destroyed)layout();},80);
  });observer.observe(viewport);
  const keyboardChanged=()=>{const v=window.visualViewport;root.style.setProperty('--reader-keyboard',Math.max(0,v?window.innerHeight-v.height-v.offsetTop:0)+'px');};
  window.visualViewport?.addEventListener('resize',keyboardChanged,{signal});keyboardChanged();
  applySettings();renderText();layout();scheduleSave();
  return {setPresented(value){presented=!!value;syncReading();},setAudio(value){sound=value;const status=$('[data-reader-audio-status]'),toggle=$('[data-reader-action="toggle-audio"]');if(status)status.textContent=sound.playing?'正在播放':'已暂停';if(toggle){toggle.textContent=sound.playing?'暂停':'播放';toggle.setAttribute('aria-label',sound.playing?'暂停环境音':'播放环境音');}},destroy(){readingClock.stop();clearInterval(readingInterval);captureScroll();flush();destroyed=true;abort.abort();observer.disconnect();clearTimeout(resizeTimer);clearTimeout(searchTimer);clearTimeout(selectionTimer);cancelAnimationFrame(scrollFrame);layoutTicket++;}};
}
