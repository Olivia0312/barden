import {normalizeShelf,addShelfDecor,moveShelfItem,setShelfBookDisplay,shelfLayout,shelfDecorDefinition} from './shelf-layout.js';
import {shelfRowsMarkup,shelfDesignTools,mountShelf} from './shelf-ui.js';
import {account,initializeAccount,createAccountStore} from './account-client.js';
import {accountMarkup,mountAccount} from './account-ui.js';
import {uid} from './core.js';
import {backupMarkup,mountBackup} from './backup-ui.js';
import {BACKUP_FIELDS} from './study-backup.js';
import {libraryMarkup,mountLibrary} from './library-search.js';
import {PHOTO_FRAMES,normalizePhotos,normalizeCinema} from './personal-room.js';
import {photoEditorMarkup,mountPhotoEditor} from './photo-editor.js';
import {cinemaMarkup,mountCinema} from './cinema.js';
import {createStateStore} from './state-store.js';
import {createStateWrites} from './state-writes.js';
import {isNativeApp} from './platform.js';
import {room3DMarkup,mountRoom3D} from './room-3d.js';
import {readerMarkup,mountReader} from './reader.js';
import {createBookOpening} from './book-opening.js';
import {readingChapters,locationProgress} from './reader-model.js';
import {createMusicAudio} from './music-audio.js';
import {MUSIC_MODES} from './music-order.js';
import {normalizeReadingStats,localDay,shiftMonth} from './reading-stats.js';
import {readingStatsMarkup} from './reading-stats-ui.js';
import {newMusicLibrary,mountMusicLibrary} from './music-library.js';
import {musicRequest} from './music-client.js';
import {normalizeRoomLife,normalizeScene,currentSceneValues,applyScene,sceneMatches,resumeBook,pinSource,pinView,isPinned,AMBIENT_TRACKS} from './room-life.js';
import {normalizeAtmosphere,atmosphereAt,ROOM_LAMPS,formatHour} from './room-atmosphere.js';
import {atmosphereControls,ambienceControls} from './room-atmosphere-ui.js';
import {roomLifeSheet} from './room-life-ui.js';
import {normalizeRoom3D,visibility3D,FURNITURE_3D,FURNITURE_CATEGORIES,furniture3D,roomFurniture3D} from './room-3d-model.js';
import {bookPlacement,reconcileRoomBooks,takeBook,returnBook,placedBooks} from './room-books.js';
import {prepareBookFile,existingSourceBook} from './book-import.js';
import {upgradeBookContent} from './book-content-upgrade.js';
import {newBookSearch,bookSearchMarkup,mountBookSearch} from './book-search.js';
import {guideMarkup,GUIDE_STEPS,GUIDE_STORAGE_KEY} from './onboarding.js';

const BRAND_NAME='Barden';
const $=selector=>document.querySelector(selector);
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const paths={
  television:'M3 5h18v14H3ZM8 22h8m-4-3v3M9 9l6 3-6 3Z',photo:'M3 3h18v18H3ZM3 16l5-5 4 4 4-6 5 7M8 7h.01',
  user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
  sequence:'M4 5h11M4 12h11M4 19h6m8-5 4 4-4 4m-4-4h8',shuffle:'M3 5h3c5 0 7 14 12 14h3m-4-4 4 4-4 4M3 19h3c5 0 7-14 12-14h3m-4-4 4 4-4 4',repeat:'M17 3l4 4-4 4m4-4H7a4 4 0 0 0-4 4m4 10-4-4 4-4m-4 4h14a4 4 0 0 0 4-4M11 10l1-1v6',
  more:'M5 12h.01M12 12h.01M19 12h.01',
  board:'M3 4h18v16H3ZM7 8h5v7H7Zm8 1h3m-3 4h3M8 2v4m8-4v4',
  import:'M12 3v11m-4-4 4 4 4-4M4 14v6h16v-6',
  'book-place':'M3 21h18M5 17V5h4v12M5 8h4m4 9V3h4v14m-4-4h4m3-2v6',
  scenes:'M12 3 2 8l10 5 10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  overview:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',
  'nav-chair':'M6 11V6.5A3.5 3.5 0 0 1 9.5 3h5A3.5 3.5 0 0 1 18 6.5V11M6 14h12M5 20v2m14-2v2M3 10a2 2 0 0 1 3 1.7V15h12v-3.3a2 2 0 0 1 4 0V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6.3A2 2 0 0 1 3 10Z',
  'nav-record':'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM6.6 9.3a6 6 0 0 1 2.7-2.7m5.4 10.8a6 6 0 0 0 2.7-2.7',
  'nav-books':'M3 4h4v16H3ZM7 7H3m7-4h4v17h-4ZM10 16h4M16 5l3.5-1L23 19.5l-3.5 1ZM2 21h21',
  'nav-notes':'M7 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM9 3v18M3 7h4m-4 5h4m-4 5h4m6-10h5m-5 4h5m-5 4h3',
  back:'M15 4 7 12l8 8',close:'M5 5l14 14M19 5 5 19',settings:'M10 3h4l.5 2.3 1.9 1.1 2.2-.7 2 3.6-1.7 1.6v2.2l1.7 1.6-2 3.6-2.2-.7-1.9 1.1L14 21h-4l-.5-2.3-1.9-1.1-2.2.7-2-3.6 1.7-1.6v-2.2L3.4 9.3l2-3.6 2.2.7 1.9-1.1ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  chair:'M4 13V8c0-3 2-5 5-5h6c3 0 5 2 5 5v5M3 13h18v6H3zM5 19v3m14-3v3M3 14a2 2 0 0 1-2-2m20 2a2 2 0 0 0 2-2',
  music:'M9 18V5l12-2v13M9 18a3 2 0 1 1-6 0 3 2 0 0 1 6 0m12-2a3 2 0 1 1-6 0 3 2 0 0 1 6 0',books:'M3 21V4h4v17m3 0V3h4v18m4 0L15 5l4-1 3 16M2 21h21',
  note:'M15 4l5 5M4 20l5-1L21 7l-5-5L4 14z',plus:'M12 4v16M4 12h16',search:'M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16m6-2 6 7',
  menu:'M7 5h14M7 12h14M7 19h14M2 5h1M2 12h1M2 19h1',arrowLeft:'M15 5l-7 7 7 7',arrowRight:'M9 5l7 7-7 7',
  sun:'M12 3v2m0 14v2M3 12h2m14 0h2M5.5 5.5 7 7m10 10 1.5 1.5M5.5 18.5 7 17m10-10 1.5-1.5M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  file:'M6 2h8l5 5v15H6zM14 2v5h5',play:'M8 5l11 7-11 7z',pause:'M8 5v14m8-14v14',quiet:'M11 4 6 8H3v8h3l5 4zM16 9l5 6m0-6-5 6',trash:'M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14'
};
const icon=name=>'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+(paths[name]||paths.note)+'"/></svg>';
const story=[
  {title:'第一章 · 给自己留一间房',text:'傍晚的光落在窗边。她把手机放远了一点，坐到那张旧扶手椅里。书就在手边，她终于不必等到一个完整的下午。\n窗外的树影慢慢移过纸面。她停下来，听见房间里安静的呼吸。\n有些时刻，值得慢慢记住。她在页边画下一条浅浅的线，然后接着读下去。\n书架上的书安静地站着。读过的、尚未打开的，都有自己的位置。她想，生活也许不必总是被填得满满当当。\n只读这一小段，也足够让她回到自己身边。'},
  {title:'第二章 · 窗边',text:'雨刚停，叶子上还留着一点水光。她把书翻过一页，听见远处缓慢的车声。\n房间很小，却刚好装得下一个不必解释的下午。桌上的花开得并不整齐，她喜欢它们这样。\n读到一句喜欢的话时，她没有急着把它变成道理，只是轻轻记下来。\n等到夜色落下来，她合上书，知道明天还能从这里接着读。'}
];
const demoTitles=['窗边来信','一间自己的小屋','雨停以后','灯下的纸页','缓慢的下午','留白练习','散步的人','海风与书'];
function freshState(){
  const now=Date.now();
  const books=demoTitles.map((title,index)=>({
    id:'demo-'+index,title,author:BRAND_NAME+' · 原创示例',chapters:story,page:0,
    color:index%8,cover:'',created:now-index*60000
  }));
  return {
    version:9,books,
    notes:[
      {id:'note-demo-book',title:'关于留白',body:'读到这里，想起了自己的小屋。',quote:'有些时刻，值得慢慢记住。',bookId:books[0].id,page:0,created:now-86400000,updated:now-86400000},
      {id:'note-demo-thought',title:'窗边',body:'窗外的花影落在纸上，忽然觉得很安静。',quote:'',bookId:'',page:0,created:now-172800000,updated:now-172800000}
    ],
    highlights:[],
    room3d:normalizeRoom3D(),
    settings:{light:100,lastBook:books[0].id,roomView:'3d'}
  };
}
const spineColors=[
  ['#c58765','#264742'],['#315554','#f7ead6'],['#c59b57','#243e3b'],['#d6a09a','#294a45'],
  ['#6f7960','#f8efdc'],['#526d78','#f7ead6'],['#e5d7bd','#34534b'],['#9b674d','#f9edda']
];
let stateStore=createStateStore({onConflict:showStorageConflict});
const stateWrites=createStateWrites({getState:()=>state,save:value=>stateStore.save(value)});
let state,route='account',sheet='';
const shelfGeometry={rowWidth:320,coverRatios:new Map()};
let shelfDesign=false,shelfCatalogOpen=true,selectedShelfDecor='',shelfController=null;
let manage=false,selectedBook='',noteTab='book',noteSearch='',activeBook='',draftNote=null,noteOriginal=null,noteReturn='notes';
let importDraft={file:null,parsed:null,title:'',cover:''},roomDraft=null,lightDraft=100,atmosphereDraft=null;
let roomController=null,roomControllerRoute='',savingRoom=false,readerController=null,roomCatState=null;
let selectedRoomItem='';
let furnitureCategory='全部';
const room3DCameras={home:null,decorate:null};
const activeRoom=()=>state.room3d;
const activeCameras=()=>room3DCameras;
const roomViewMarkup=editing=>room3DMarkup(editing);
let audio=null,toastTimer=null,readerReturn='shelf',readerEntryAnchor=null;
let bookOpening=null,openingOrigin='',readerEntering=false;
function cancelBookOpening(){bookOpening?.cancel();bookOpening=null;readerEntering=false;}
let sceneDraft=null,sceneOriginal='',pinTab='note',activePin='',draftPin=false,applyingScene=false;
let notesReturn='home',shelfReturn='home',boardReturn='home',decorateReturn='home',readerReturnSheet='';
let profileMonth=localDay().slice(0,7),profileDay=localDay();
let profileDraft=null,profileOriginal='',savingProfile=false,avatarBusy=false,avatarGeneration=0;
let guideStep=0,guideSeen=false,guideReplay=false;
let renderedRoute='',sheetStack=[],sheetOpener=null,noteOriginalPin=false,savingNote=false,importBusy=false,importGeneration=0;
const viewScrolls=new Map();
let bookSearchController=null;
const bookSearchState=newBookSearch();
const musicLibraryState=newMusicLibrary();
let musicLibraryController=null;
let photoController=null,photoFrameId='',cinemaController=null,libraryController=null;
let backupController=null,accountController=null;
const libraryState={query:'',filter:'all',sort:'added',limit:24,scroll:0};

function statusbar(){return '<div class="statusbar"><span>9:41</span><span class="status-icons">▂▅▇  ◉  ▰</span></div>';}
function header(title,left='',right=''){
  return '<header class="page-header"><div class="left">'+left+'</div><h1'+(title===BRAND_NAME?' class="brand-title"':'')+'>'+escapeHTML(title)+'</h1><div class="right">'+right+'</div></header>';
}
function backButton(target){return '<button class="icon-btn" data-action="go" data-target="'+target+'" aria-label="返回">'+icon('back')+'</button>';}
function plainButton(action,text,extra=''){return '<button class="pill-btn '+extra+'" data-action="'+action+'">'+text+'</button>';}
function homePage(){
  return '<section class="view home-view">'+
    header(BRAND_NAME,'<button class="icon-btn home-profile" data-action="go" data-target="profile" aria-label="个人主页">'+profileAvatar(state.profile)+'</button>','<button class="icon-btn home-ambience" data-action="open-scenes" aria-label="氛围" title="氛围" aria-controls="ambience-panel" aria-expanded="false">'+icon('sun')+'</button><button class="icon-btn home-more" data-action="open-room-menu" aria-label="更多选项" aria-haspopup="dialog" aria-expanded="false">'+icon('more')+'</button>')+
    roomViewMarkup(false)+
    '<nav class="home-bottom" aria-label="书房导航">'+
    '<button class="nav-tile" data-action="decorate"><span class="nav-glyph">'+icon('nav-chair')+'</span><span>装修</span></button>'+
    '<button class="nav-tile" data-action="open-music" data-playing="'+audio.state().playing+'"><span class="nav-glyph">'+icon('nav-record')+'</span><span>音乐</span></button>'+
    '<button class="nav-tile" data-action="go" data-target="shelf"><span class="nav-glyph">'+icon('nav-books')+'</span><span>书架</span></button>'+
    '<button class="nav-tile" data-action="go" data-target="notes"><span class="nav-glyph">'+icon('nav-notes')+'</span><span>笔记</span></button>'+
    '</nav></section>';
}
function normalizeProfile(value={}){
  return {name:typeof value?.name==='string'?value.name.trim().slice(0,24)||'读者':'读者',bio:typeof value?.bio==='string'?value.bio.trim().slice(0,80):'',avatar:typeof value?.avatar==='string'&&/^data:image\/(png|jpeg|webp);base64,/.test(value.avatar)&&value.avatar.length<2*1024*1024?value.avatar:''};
}
function profileAvatar(profile){return '<span class="profile-avatar" aria-hidden="true">'+(profile.avatar?'<img src="'+escapeHTML(profile.avatar)+'" alt="">':icon('user'))+'</span>';}
function profilePage(){
  const profile=state.profile,recent=state.books.filter(book=>Number.isFinite(book.lastRead)&&book.lastRead>0).sort((a,b)=>b.lastRead-a.lastRead).slice(0,3);
  const stat=(label,count,action,extra='')=>'<button data-action="'+action+'" '+extra+' aria-label="'+label+'"><strong>'+count+'</strong><span>'+label+'</span></button>';
  const recentBooks=recent.map(book=>{
    const progress=Math.round(locationProgress(readingChapters(book),book.location)*100),date=new Date(book.lastRead).toLocaleDateString('zh-CN',{month:'long',day:'numeric'});
    return '<button class="profile-recent-book" data-action="profile-read" data-id="'+escapeHTML(book.id)+'" aria-label="继续阅读'+escapeHTML(book.title)+'">'+shelfCover(book)+'<span class="profile-book-copy"><strong>'+escapeHTML(book.title)+'</strong><small>'+date+' · '+progress+'%</small></span>'+icon('arrowRight')+'</button>';
  }).join('');
  return '<section class="view profile-view">'+header('个人',backButton('home'),'<button class="icon-btn" data-action="open-settings" aria-label="设置">'+icon('settings')+'</button>')+
    '<div class="profile-scroll"><button class="profile-identity" data-action="edit-profile" aria-label="编辑个人资料">'+profileAvatar(profile)+'<span class="profile-identity-copy"><strong>'+escapeHTML(profile.name)+'</strong><span>'+escapeHTML(profile.bio||'编辑个人资料')+'</span></span>'+icon('note')+'</button>'+
    readingStatsMarkup(state.readingStats,state.books,{month:profileMonth,selected:profileDay},icon)+
    '<div class="profile-stats" role="group" aria-label="阅读收藏">'+stat('藏书',state.books.length,'go','data-target="shelf"')+stat('笔记',state.notes.length,'go','data-target="notes"')+stat('纸片墙',state.roomLife.pins.length,'open-board')+'</div>'+
    '<section class="profile-recent"><div class="profile-section-head"><h2>最近阅读</h2><button class="text-btn" data-action="go" data-target="shelf" aria-label="查看书架">书架 '+icon('arrowRight')+'</button></div>'+
    (recentBooks||'<div class="profile-empty"><p>还没有阅读记录</p><button class="text-btn" data-action="go" data-target="shelf">去书架</button></div>')+'</section>'+
    '<button class="profile-scene-link" data-action="open-scenes">'+icon('scenes')+'<span>我的时光</span>'+icon('arrowRight')+'</button></div></section>';
}
function decoratePage(){
  return '<section class="view home-view decorate-view">'+
    header('装修书房','<button class="text-btn" data-action="cancel-decorate">取消</button>','<button class="text-btn" data-action="open-layers">家具</button>')+
    roomViewMarkup(true)+
    '<div class="decorate-bottom"><div class="light-row">'+icon('sun')+'<span>亮度</span><input id="light-range" type="range" min="20" max="100" value="'+lightDraft+'" aria-label="灯光亮度"><button class="text-btn" data-action="open-atmosphere">窗外</button></div>'+
    plainButton('save-decorate','保存布置','strong')+'</div></section>';
}
function shelfPage(){
  const books=state.books;
  const last=books.find(book=>book.id===state.settings.lastBook&&book.lastRead&&book.location);
  const resume=last?'<button class="shelf-resume" data-action="read" data-id="'+escapeHTML(last.id)+'" aria-label="继续阅读'+escapeHTML(last.title)+'">'+shelfCover(last)+'<span class="shelf-resume-copy"><small>继续阅读</small><strong>'+escapeHTML(last.title)+'</strong></span><span class="shelf-resume-progress">'+Math.round(locationProgress(readingChapters(last),last.location)*100)+'%</span>'+icon('arrowRight')+'</button>':'';
  const rows=shelfRowsMarkup(state,{design:shelfDesign,manage,selectedBook,selectedDecor:selectedShelfDecor,colors:spineColors,geometry:shelfGeometry});
  const selectedIndex=books.findIndex(book=>book.id===selectedBook),selected=books[selectedIndex];
  const selectedPlacement=selected?bookPlacement(state.room3d,selected.id):null;
  const manageBar=manage&&selected?'<div class="manage-bar"><div class="manage-book-heading">'+shelfCover(selected)+'<div class="manage-book-copy"><strong class="manage-book-title">'+escapeHTML(selected.title)+'</strong>'+(selected.author?'<small>'+escapeHTML(selected.author)+'</small>':'')+'</div><button class="danger" data-action="delete-book" aria-label="移除所选图书">'+icon('trash')+'</button></div><div class="manage-book-tools"><button class="manage-book-placement" data-action="'+(selectedPlacement.status==='shelf'?'take-room-book':'return-room-book')+'" data-id="'+escapeHTML(selected.id)+'">'+(selectedPlacement.status==='shelf'?'放入书房':'收回书架')+'</button></div></div>':'';
  const finishDesign='<button class="text-btn" data-action="finish-shelf-design">完成</button>';
  return '<section class="view view-scroll shelf-view" data-shelf-mode="'+(shelfDesign?'design':manage?'manage':'browse')+'">'+
    header(shelfDesign?'设计书架':manage?'管理书架':'书架',shelfDesign?'<button class="icon-btn" data-action="finish-shelf-design" aria-label="退出设计">'+icon('back')+'</button>':manage?'<button class="icon-btn" data-action="toggle-manage" aria-label="返回">'+icon('back')+'</button>':backButton(shelfReturn),shelfDesign?finishDesign:'<button class="text-btn" data-action="toggle-manage" '+(!manage&&!books.length?'disabled':'')+'>'+(manage?'完成':'管理')+'</button>')+
    '<div class="shelf-intro"><span class="shelf-count"><strong>'+books.length+'</strong><span>本藏书</span>'+'</span>'+(!manage&&!shelfDesign?'<span class="shelf-quick-actions"><button class="icon-btn shelf-search" data-action="go" data-target="library" aria-label="搜索藏书">'+icon('search')+'</button><button class="text-btn shelf-notes" data-action="go" data-target="notes" aria-label="进入笔记">'+icon('nav-notes')+'<span>笔记</span></button></span>':'')+'</div>'+
    '<div class="shelf-scroll">'+(!manage&&!shelfDesign?resume:'')+'<div class="bookshelf">'+rows+'</div>'+(!books.length&&!shelfDesign?'<p class="shelf-caption" role="status">书架还没有图书</p>':'')+'</div>'+(shelfDesign?shelfDesignTools(state,{selectedBook,selectedDecor:selectedShelfDecor,catalogOpen:shelfCatalogOpen,icon,geometry:shelfGeometry}):manageBar)+
    (!manage&&!shelfDesign?'<div class="shelf-controls" role="group" aria-label="书架操作"><button class="shelf-action" data-action="go" data-target="discover">'+icon('search')+'<span>在线找书</span></button><button class="shelf-action" data-action="open-import">'+icon('import')+'<span>导入图书</span></button><button class="shelf-action" data-action="start-shelf-design">'+icon('book-place')+'<span>设计书架</span></button></div>':'')+'</section>';
}
function revealShelfSelection(){[...document.querySelectorAll('[data-shelf-item]')].find(n=>n.dataset.id===(selectedShelfDecor||selectedBook))?.scrollIntoView({block:'nearest',behavior:'auto'});}

function shelfCover(book){
  const colors=spineColors[book.color%spineColors.length];
  return '<span class="shelf-cover" aria-hidden="true" style="--cover-color:'+colors[0]+';--cover-ink:'+colors[1]+'">'+(book.cover?'<img src="'+escapeHTML(book.cover)+'" alt="">':icon('nav-books'))+'</span>';
}
function roomBookList(){
  const model=route==='decorate'?roomDraft:state.room3d;
  return '<div class="room-book-list">'+state.books.map(book=>{
    const {status}=bookPlacement(model,book.id),colors=spineColors[book.color%spineColors.length];
    return '<article class="room-book-row" data-book-id="'+escapeHTML(book.id)+'"><div class="room-book-cover" style="--book-color:'+colors[0]+';--book-ink:'+colors[1]+'">'+(book.cover?'<img src="'+escapeHTML(book.cover)+'" alt="">':'<span>'+escapeHTML(book.title)+'</span>')+'</div><div class="room-book-info"><strong>'+escapeHTML(book.title)+'</strong><small>'+({room:'已放在书房',stored:'随家具收纳',shelf:'在书架上'}[status])+'</small><div class="room-book-actions"><button data-action="take-room-book" data-id="'+escapeHTML(book.id)+'" aria-label="'+(status==='room'?'定位':'放入书房：')+escapeHTML(book.title)+'">'+(status==='room'?'调整位置':'放入书房')+'</button>'+(status!=='shelf'?'<button class="book-return" data-action="return-room-book" data-id="'+escapeHTML(book.id)+'" aria-label="收回书架：'+escapeHTML(book.title)+'">收回书架</button>':'')+'</div></div></article>';
  }).join('')+(state.books.length?'':'<p class="empty-state">先导入一本喜欢的书。</p>')+'</div>';
}
function noteCard(note){
  const linked=state.books.find(book=>book.id===note.bookId);
  const updated=new Date(note.updated),date=updated.toLocaleDateString('zh-CN',{...(updated.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{}),month:'long',day:'numeric'});
  const source=linked?.title||note.bookTitle;
  return '<button class="note-card'+(note.bookId?'':' thought-card')+'" data-action="edit-note" data-id="'+escapeHTML(note.id)+'">'+
    '<h2>'+escapeHTML(note.title||'无题')+'</h2>'+
    (note.quote?'<blockquote>'+escapeHTML(note.quote)+'</blockquote>':'')+
    (note.body?'<p>'+escapeHTML(note.body)+'</p>':'')+
    '<span class="note-card-footer">'+(source?'<span class="source">'+icon('nav-books')+'<span>'+escapeHTML(source)+'</span></span>':'')+
    '<time class="date">'+date+'</time></span></button>';
}
function notesList(){
  const query=noteSearch.trim().toLocaleLowerCase();
  const list=state.notes.filter(note=>(noteTab==='book'?!!note.bookId:!note.bookId)&&
    [note.title,note.body,note.quote,note.bookTitle,state.books.find(book=>book.id===note.bookId)?.title].filter(Boolean).join('\n').toLocaleLowerCase().includes(query)).sort((a,b)=>b.updated-a.updated);
  return list.length?list.map(noteCard).join(''):'<div class="empty-state">'+icon(query?'search':'nav-notes')+'<p>'+(query?'没有找到相关'+(noteTab==='book'?'笔记':'随想'):noteTab==='book'?'还没有读书笔记':'还没有随想')+'</p>'+(query?'<button class="text-btn" data-action="clear-note-search">清除搜索</button>':'')+'</div>';
}
function notesPage(){
  return '<section class="view view-scroll notes-view">'+
    header('笔记',backButton(notesReturn),'<button class="icon-btn notes-board" data-action="open-board" aria-label="我的纸片墙" aria-haspopup="dialog">'+icon('board')+'</button>')+
    '<div class="note-tabs" role="group" aria-label="笔记分类"><button class="'+(noteTab==='book'?'active':'')+'" data-action="note-tab" data-value="book" aria-pressed="'+(noteTab==='book')+'">读书笔记</button>'+
    '<button class="'+(noteTab==='thought'?'active':'')+'" data-action="note-tab" data-value="thought" aria-pressed="'+(noteTab==='thought')+'">随想</button></div>'+
    '<div class="notes-toolbar"><label class="searchbar">'+icon('search')+'<input id="note-search" type="search" aria-label="'+(noteTab==='book'?'搜索笔记':'搜索随想')+'" placeholder="'+(noteTab==='book'?'搜索笔记':'搜索随想')+'" value="'+escapeHTML(noteSearch)+'"></label>'+
    (noteTab==='thought'?'<button class="thought-compose" data-action="new-thought">'+icon('note')+'<span>写随想</span></button>':'')+'</div>'+
    '<div class="notes-list" aria-label="'+(noteTab==='book'?'读书笔记':'随想')+'">'+notesList()+'</div></section>';
}
function editorPage(){
  const linked=state.books.find(book=>book.id===draftNote.bookId);
  return '<section class="view editor-view">'+header(draftNote.bookId?'写读书笔记':'写随想',backButton(noteReturn),'<button class="text-btn" data-action="save-note">保存</button>')+
    '<div class="editor-paper"><input id="note-title" aria-label="笔记标题" placeholder="写下标题" maxlength="80" value="'+escapeHTML(draftNote.title)+'">'+
    (draftNote.quote?'<blockquote>'+escapeHTML(draftNote.quote)+'</blockquote>':'')+
    '<textarea id="note-body" aria-label="笔记正文" placeholder="把此刻的想法留在这里">'+escapeHTML(draftNote.body)+'</textarea>'+
    '<div class="paper-meta">'+(linked||draftNote.bookTitle?'《'+escapeHTML(linked?.title||draftNote.bookTitle)+'》 · ':'')+new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric'})+'</div></div>'+
    '<label class="editor-pin-toggle"><input type="checkbox" id="note-pin" '+(draftPin?'checked':'')+'> 贴到书房的纸片墙</label></section>';
}
function sheetHTML(){
  const head=(title)=>'<div class="sheet-head"><h2>'+title+'</h2><button class="icon-btn" data-action="close-sheet" aria-label="关闭">'+icon('close')+'</button></div>';
  let content='';
  if(sheet==='profile-edit'){
    content=head('编辑资料')+'<div class="profile-editor"><div class="profile-avatar-edit"><button class="profile-avatar-upload" data-action="choose-avatar" '+(avatarBusy?'disabled':'')+'>'+profileAvatar(profileDraft)+'<span>'+(avatarBusy?'正在处理…':'更换头像')+'</span></button>'+(profileDraft.avatar?'<button class="text-btn" data-action="remove-avatar">移除头像</button>':'')+'</div>'+
      '<label for="profile-name">昵称</label><input class="sheet-input" id="profile-name" autocomplete="nickname" maxlength="24" value="'+escapeHTML(profileDraft.name)+'">'+
      '<label for="profile-bio">简介</label><textarea class="sheet-input" id="profile-bio" maxlength="80" rows="3" placeholder="写一点关于自己">'+escapeHTML(profileDraft.bio)+'</textarea>'+
      '<button class="pill-btn strong" data-action="save-profile" '+(avatarBusy||savingProfile?'disabled':'')+'>'+(savingProfile?'保存中…':'保存')+'</button></div>';
  }else if(sheet==='cancel-profile'){
    content=head('放弃资料修改？')+'<p>尚未保存的修改会丢失。</p><div class="sheet-actions">'+plainButton('close-sheet','继续编辑')+plainButton('discard-profile','放弃修改','danger')+'</div>';
  }else if(sheet==='shelf-photo'){
    content=head('相框照片')+photoEditorMarkup();
  }else if(sheet==='photo-edit'){
    content=head(PHOTO_FRAMES[photoFrameId].name)+photoEditorMarkup();
  }else if(sheet==='photos'){
    content=head('相框')+'<div class="personal-frame-list">'+Object.entries(PHOTO_FRAMES).map(([id,frame])=>'<div class="personal-frame-row"><button data-action="edit-frame" data-id="'+id+'"><img src="'+escapeHTML(state.photos[id]?.src||furniture3D(id).thumbnail)+'" alt=""><span>'+frame.name+'<small>'+(state.photos[id]?'更换照片':'选择照片')+'</small></span></button>'+(!state.room3d.items[id]?.visible?'<button class="text-btn" data-action="place-personal" data-id="'+id+'">放入书房</button>':'')+'</div>').join('')+'</div>';
  }else if(sheet==='room-menu'){
    const row=(action,name,glyph)=>'<button class="room-menu-row" data-action="'+action+'"><span class="room-menu-icon">'+icon(glyph)+'</span><span>'+name+'</span>'+icon('arrowRight')+'</button>';
    content=head('书房选项')+'<div class="room-menu-links">'+(roomController?.getCamera().bookmark?row('return-home-view','回到保存的视角','overview'):'')+row('open-cinema','观影','television')+row('open-photos','相框','photo')+row('default-home-view','默认近景','overview')+row('open-settings','设置','settings')+'</div>';
  }else if(sheet==='music'){
    const sound=audio.state();
    content=head('音乐')+'<div class="music-art"><img data-now-cover src="'+escapeHTML(sound.cover||'assets/room-furniture/record-player.png')+'" alt="" referrerpolicy="no-referrer"><div><strong data-now-track>'+escapeHTML(sound.track||'安静时分')+'</strong><span data-now-artist>'+escapeHTML(sound.artist||'')+'</span><span class="music-status">'+soundStatus(sound)+'</span></div></div>'+
      '<div class="music-transport"><button class="pill-btn" data-action="toggle-audio" '+(!sound.track?'disabled':'')+'>'+(sound.playing?'暂停':'播放')+'</button><div class="music-volume"><div class="music-volume-heading"><label for="music-volume">音量</label><output for="music-volume" data-music-volume>'+Math.round(sound.volume*100)+'%</output></div><input id="music-volume" type="range" min="0" max="100" step="1" value="'+Math.round(sound.volume*100)+'" aria-label="音乐音量" aria-valuetext="'+Math.round(sound.volume*100)+'%"></div></div>'+
      '<div class="music-steps" data-music-steps '+(sound.source!=='netease'?'hidden':'')+'><button data-action="music-mode" aria-label="播放模式：'+MUSIC_MODES[sound.mode]+'" title="切换播放模式">'+icon(sound.mode)+'<span>'+MUSIC_MODES[sound.mode]+'</span></button><button data-action="music-previous">'+icon('arrowLeft')+'上一首</button><button data-action="music-next">下一首'+icon('arrowRight')+'</button></div>'+
      '<nav class="music-tabs" aria-label="音乐来源">'+[['netease','网易云'],['ambient','环境音']].map(([key,label])=>'<button data-action="music-tab" data-value="'+key+'" aria-pressed="'+(musicLibraryState.tab===key)+'">'+label+'</button>').join('')+'</nav>'+
      (musicLibraryState.tab==='netease'?'<div data-music-library></div>':[...AMBIENT_TRACKS,'安静'].map(name=>{const active=name==='安静'?!sound.track:sound.source==='ambient'&&sound.playing&&sound.track===name;return '<button class="sheet-row '+(active?'active':'')+'" aria-pressed="'+active+'" data-action="music-track" data-value="'+name+'"><span class="music-track-label">'+name+'</span>'+icon(name==='安静'?'quiet':active?'pause':'play')+'</button>';}).join(''));
  }else if(sheet==='import'){
    content=head('导入图书')+
      '<label>文件</label><button class="sheet-row" data-action="choose-book-file">'+icon('file')+'<span>'+escapeHTML(importDraft.file?.name||'选择 TXT / EPUB 文件')+'</span></button>'+
      '<label for="import-title">书名</label><input class="sheet-input" id="import-title" placeholder="为这本书起个名字" value="'+escapeHTML(importDraft.title)+'">'+
      '<label>封面（可选）</label><button class="sheet-row" data-action="choose-cover">上传封面 <span>＋</span></button>'+
      (importDraft.cover?'<img class="upload-preview" src="'+escapeHTML(importDraft.cover)+'" alt="已选封面">':'')+
      '<button class="pill-btn strong" data-action="finish-import" '+(!importDraft.parsed||importBusy?'disabled':'')+'>'+(importBusy?'正在整理…':'放入书架')+'</button>';
  }else if(sheet==='room-books'){
    content=head('摆放图书')+roomBookList();
  }else if(sheet==='layers'){
    const displayOrder=roomFurniture3D(roomDraft).filter(d=>d.id!=='closed-book'||roomDraft.items[d.id].bookId).map(item=>item.id).sort((a,b)=>Number(roomDraft.items[b].visible)-Number(roomDraft.items[a].visible));
    content=head('房间家具')+
      '<div class="room-layer-list">'+displayOrder.map(id=>{
        const item=roomDraft.items[id],def=furniture3D(id),book=state.books.find(b=>b.id===item.bookId),name=escapeHTML(book?.title||def.name),hideLabel=book?'收回书架':'收起';
        return '<div class="room-layer-row '+(selectedRoomItem===id?'selected':'')+'" data-layer-row-id="'+escapeHTML(id)+'">'+
          '<button class="room-layer-choose" data-action="select-room-item" data-id="'+escapeHTML(id)+'" aria-label="'+(item.visible?'定位':'放回')+name+'">'+
          '<img src="'+escapeHTML(book?.cover||def.thumbnail)+'" alt="" loading="lazy"><span>'+name+'<small>'+(item.visible?'已摆放':book?(item.hiddenBy?'随家具收纳':'在书架上'):'已收纳')+'</small></span></button>'+
          '<button class="room-layer-visibility" data-action="toggle-room-item" data-id="'+escapeHTML(id)+'" aria-label="'+(item.visible?hideLabel:'放回')+name+'">'+(item.visible?hideLabel:'放回')+'</button></div>';
      }).join('')+'</div>';
  }else if(sheet==='furniture'){
    const catalog=FURNITURE_3D.filter(item=>item.id!=='closed-book');
    const items=catalog.filter(item=>furnitureCategory==='全部'||(furnitureCategory==='已收纳'?!roomDraft.items[item.id].visible:item.category===furnitureCategory));
    const stored=catalog.filter(item=>!roomDraft.items[item.id].visible).length;
    content='<div class="furniture-toolbar">'+head('家具库')+'<p class="furniture-intro">'+catalog.length+' 件家具 <span>'+stored+' 件已收纳</span></p>'+
      '<nav class="furniture-categories" aria-label="家具分类">'+[...FURNITURE_CATEGORIES,'图书'].map(category=>'<button data-action="furniture-category" data-value="'+category+'" aria-pressed="'+(category===furnitureCategory)+'">'+category+'</button>').join('')+'</nav></div>'+
      (furnitureCategory==='图书'?roomBookList():'<div class="furniture-grid">'+items.map(item=>'<button class="furniture-card" data-action="add-furniture" data-id="'+item.id+'" aria-label="'+(roomDraft.items[item.id].visible?'定位':'放入')+item.name+'">'+
        '<span class="furniture-card-image"><img src="'+item.thumbnail+'" alt="" loading="lazy"></span><strong>'+item.name+'</strong><span class="furniture-card-action '+(roomDraft.items[item.id].visible?'is-placed':'')+'">'+(roomDraft.items[item.id].visible?'已摆放 · 查看':'＋ 放入书房')+'</span></button>').join('')+'</div>'+(items.length?'':'<p class="empty-state">家具都在房间里。</p>'));
  }else if(sheet==='delete-book'){
    content=head('移除图书')+'<p>移除《'+escapeHTML(state.books.find(book=>book.id===selectedBook)?.title||'')+'》？相关读书笔记会保留。</p>'+
      '<div class="sheet-actions">'+plainButton('close-sheet','取消')+plainButton('confirm-delete-book','移除','danger')+'</div>';
  }else if(['scenes','scene-edit','scene-delete','board','pin-picker','pin-detail'].includes(sheet)){
    content=roomLifeSheet({sheet,state,audio:audio.state(),draft:sceneDraft,pinTab,pinId:activePin});
  }else if(sheet==='atmosphere'||sheet==='lamps'){
    const model=route==='decorate'?roomDraft:state.room3d;
    content=head('窗外与灯光')+(isLiveSheet()?ambienceControls(currentAtmosphere(),model,{tab:sheet,light:route==='decorate'?lightDraft:state.settings.light}):atmosphereControls(currentAtmosphere(),model));
  }else if(sheet==='settings'){
    content=head('书房设置')+'<p class="sheet-hint">'+(account.user&&!account.local?'书房保存在当前账号中。重要内容仍建议定期导出备份。':isNativeApp?'书和笔记保存在这台 iPhone。请勿删除 App，以免丢失本地内容。':'书和笔记保存在当前浏览器。清除站点数据后无法恢复。')+'</p>'+
      '<button class="sheet-row" data-action="go" data-target="account">'+(account.user&&!account.local?'账号与同步':'登录与同步')+'</button>'+
      '<button class="sheet-row" data-action="go" data-target="backup">书房备份</button>'+
      '<button class="sheet-row" data-action="open-guide">使用引导</button>'+
      '<button class="sheet-row" data-action="open-atmosphere">窗外与灯光</button>'+
      '<button class="sheet-row" data-action="reset-furniture">恢复初始布置</button>'+
      (account.user&&!account.local?'':isNativeApp?'<p class="sheet-hint">个人试用版 · 本地使用，无需登录</p>':'<p class="sheet-hint">本机书房独立保存，不自动上传。</p>');
  }else if(sheet==='guide'){
    content=guideMarkup(guideStep,{replay:guideReplay});
  }else if(sheet==='cancel-note'){
    content=head('放下这张纸片？')+'<p>尚未保存的修改会丢失。</p>'+
      '<div class="sheet-actions">'+plainButton('close-sheet','继续写')+plainButton('confirm-cancel-note','放下','danger')+'</div>';
  }else if(sheet==='reset-room'){
    content=head('恢复初始布置？')+'<p>家具的位置会恢复到最初的布置。图书、阅读进度和笔记会保留。</p><div class="sheet-actions">'+plainButton('close-sheet','保留布置')+plainButton('confirm-reset-furniture','恢复','danger')+'</div>';
  }else if(sheet==='cancel-decorate'){
    content=head('放弃这次布置？')+'<p>这次调整还没有保存。</p><div class="sheet-actions">'+plainButton('close-sheet','继续布置')+plainButton('confirm-cancel-decorate','放弃修改','danger')+'</div>';
  }else if(sheet==='cancel-scene'){
    content=head('放弃场景修改？')+'<p>尚未保存的组合设置会丢失。</p><div class="sheet-actions">'+plainButton('close-sheet','继续调整')+plainButton('discard-scene','放弃修改','danger')+'</div>';
  }
  if(isLiveSheet()){
    const tabs=sheet==='scene-edit'?'':'<nav class="ambience-tabs" aria-label="氛围分类">'+[['scenes','场景'],['atmosphere','窗外'],['lamps','灯光']].filter(([key])=>route!=='decorate'||key!=='scenes').map(([key,label])=>'<button data-action="ambience-tab" data-value="'+key+'" aria-pressed="'+(sheet===key)+'">'+label+'</button>').join('')+'</nav>';
    const body=content.slice(content.indexOf('</div>')+6);
    return '<section id="ambience-panel" class="sheet-panel ambience-panel" role="region" aria-labelledby="sheet-title">'+head(sheet==='scene-edit'?'保存一段时光':'氛围').replace('<h2>','<h2 id="sheet-title">')+tabs+'<div class="ambience-content">'+body+'</div></section>';
  }
  return '<div class="sheet-backdrop" data-action="close-sheet"></div><section class="sheet-panel '+(sheet==='furniture'?'furniture-panel':sheet==='guide'?'guide-panel':sheet==='room-menu'?'room-menu-panel':'life-panel')+'" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">'+content.replace('<h2>','<h2 id="sheet-title">')+'</section>';
}
function isLiveSheet(name=sheet){return ['home','decorate'].includes(route)&&['scenes','atmosphere','lamps','scene-edit'].includes(name);}
function sheetScroller(){return $('.ambience-content')||$('.sheet-panel');}
function previewingScene(){return isLiveSheet('scene-edit')&&sceneDraft&&(sheet==='scene-edit'||sheetStack.some(entry=>entry.name==='scene-edit'));}
function syncAmbiencePreview(){
  if(!roomController)return;
  roomController.setLight(previewingScene()?sceneDraft.light:route==='decorate'?lightDraft:state.settings.light);syncRoomLife();
}
function render(){
  if(bookOpening&&route!==openingOrigin&&route!=='reader')cancelBookOpening();
  shelfController?.destroy();shelfController=null;
  photoController?.destroy();photoController=null;cinemaController?.destroy();cinemaController=null;libraryController?.destroy();libraryController=null;backupController?.destroy();backupController=null;accountController?.destroy();accountController=null;
  musicLibraryController?.destroy();musicLibraryController=null;
  const sameRoute=renderedRoute===route,oldSheetScroll=sameRoute?sheetScroller()?.scrollTop||0:0,oldFocus=sameRoute?focusIdentity(document.activeElement):null;
  const oldScroll=$('.shelf-scroll,.notes-list,.profile-scroll');
  if(oldScroll&&renderedRoute)viewScrolls.set(renderedRoute,oldScroll.scrollTop);
  if(route!==renderedRoute){sheetStack=[];sheetOpener=null;}
  if(bookSearchController){bookSearchController.destroy();bookSearchController=null;}
  if(readerController){readerController.destroy();readerController=null;}
  if(roomController){
    roomCatState=roomController.getCatState?.()||roomCatState;
    room3DCameras[roomControllerRoute]=roomController.getCamera();
    if(roomControllerRoute==='decorate')selectedRoomItem=roomController.getSelection();
    roomController.destroy();roomController=null;
  }
  const view=route==='account'?'<section class="view account-view">'+header('账号',state?backButton('profile'):'')+accountMarkup()+'</section>':route==='home'?homePage():route==='profile'?profilePage():route==='decorate'?decoratePage():
    route==='backup'?'<section class="view backup-view">'+header('书房备份',backButton('profile'))+backupMarkup()+'</section>':route==='library'?'<section class="view library-view">'+header('藏书',backButton('shelf'))+libraryMarkup()+'</section>':route==='cinema'?'<section class="view cinema-view">'+header('观影',backButton('home'),'<button class="text-btn" data-action="place-personal" data-id="room-tv">'+(state.room3d.items['room-tv']?.visible?'摆放电视':'放入电视')+'</button>')+cinemaMarkup()+'</section>':route==='shelf'?shelfPage():route==='discover'?'<section class="view discover-view">'+header('在线找书',backButton('shelf'))+bookSearchMarkup()+'</section>':route==='reader'?readerMarkup():route==='notes'?notesPage():editorPage();
  $('#app').innerHTML='<main class="device '+(['home','decorate'].includes(route)?(route==='home'?'device-room device-home':'device-room'):route==='reader'?'device-reader':'')+'">'+statusbar()+view+'<div class="sheet-host">'+(sheet?sheetHTML():'')+'</div></main>';
  if(route==='account')accountController=mountAccount($('[data-account]'),{loadLocal:()=>createStateStore().load(),onImport:restoreStudy,beforeLogout:()=>stateStore.hasPendingChanges?persist():Promise.resolve()});
  if(route==='backup')backupController=mountBackup($('[data-backup]'),{getState:()=>state,onRestore:restoreStudy,loadRestorePoint:()=>stateStore.loadRestorePoint()});
  if(route==='shelf')shelfController=mountShelf($('.shelf-view'),{shelf:state.shelf,books:state.books,editing:shelfDesign,geometry:shelfGeometry,onGeometryChange:render,onNotice:toast,onMove:async(type,id,row,x)=>{
    try{await commitState(['shelf'],()=>{if(!moveShelfItem(state.shelf,state.books,type,id,row,x,shelfGeometry))throw Error('这里已有摆件，请换个位置');});selectedShelfDecor=type==='decor'?id:'';selectedBook=type==='book'?id:'';shelfCatalogOpen=false;render();revealShelfSelection();}catch(error){render();throw error;}
  }});
  if(route==='library')libraryController=mountLibrary($('[data-library]'),{books:state.books,model:libraryState,onRead:(id,source)=>readBook(id,{returnTo:'library',source})});
  if(route==='cinema')cinemaController=mountCinema($('[data-cinema]'),{value:state.cinema,onPlay:()=>audio.pause(),onSave:value=>commitState(['cinema'],()=>{state.cinema=value;})});
  if(route==='discover')bookSearchController=mountBookSearch($('[data-book-search]'),{
    model:bookSearchState,getBooks:()=>state.books,onImport:importSourceBook,
    onCover:updateSourceCover,
    onRead:(id,source)=>readBook(id,{returnTo:'discover',source}),onShelf:()=>go('shelf'),
    onStageChange:stage=>{const title=$('.discover-view .page-header h1');if(title){title.textContent=stage==='search'?'在线找书':stage==='connect'?'连接书源':'在线找书';title.setAttribute('aria-live','polite');}}
  });
  if(route==='reader'){
    const book=currentBook();
    if(!book){go('shelf');return;}
    readerController=mountReader($('[data-reader]'),{book,state,initiallyPresented:!readerEntering,
      onSave:()=>persist(),onCommit:commitState,onNotice:toast,onExit:()=>{go(readerReturn,{remember:false});if(readerReturnSheet)showSheet(readerReturnSheet);},initialAnchor:readerEntryAnchor,
      onPin:pinToRoom,onUnpin:unpinSource,isPinned:(kind,id)=>isPinned(state,kind,id),
      audio:audio.state(),onToggleAudio:()=>audio.toggle().catch(fail),
      onAnnotate:(quote,anchor)=>startNote(activeBook,quote,anchor),
      onEditNote:id=>{const note=state.notes.find(n=>n.id===id);if(!note)return;draftNote=structuredClone(note);noteOriginal=structuredClone(note);draftPin=noteOriginalPin=isPinned(state,'note',id);noteReturn='reader';route='editor';render();},
      onNotes:()=>{noteTab='book';go('notes');}
    });
    readerEntryAnchor=null;
  }
  if(route==='home'||route==='decorate'){
    const editing=route==='decorate',key=route,cameras=activeCameras(),cameraKey='room3DCamera';
    roomControllerRoute=key;
    try{
    roomController=mountRoom3D($('[data-room-3d]'),{
      editing,catState:roomCatState,life:roomLifePayload(),model:editing?roomDraft:activeRoom(),selection:editing?selectedRoomItem:'',
      onSelect:id=>{if(editing)selectedRoomItem=id;},
      feedbackVolume:()=>audio.state().volume,onNotice:toast,onToggleLamp:id=>toggleLamp(id).catch(fail),onCustomizeFrame:openPhoto,
      onActivate:action=>{if(editing||sheet&&!isLiveSheet()||previewingScene())return;if(action==='atmosphere')showSheet('atmosphere');else if(action?.type==='lamp')toggleLamp(action.id).catch(fail);else if(action==='shelf')go('shelf');else if(action==='music')toggleRoomMusic().catch(fail);else if(action==='cinema')go('cinema');else if(action?.type==='frame')openPhoto(action.id);else if(action==='resume'){const book=resumeBook(state);if(book)readBook(book.id,{returnTo:'home'});else go('shelf');}else if(action==='board')showSheet('board');else if(action?.type==='pin')openPin(action.id);else if(action?.type==='book')readBook(action.id,{returnTo:'home'});},
      camera:cameras[key]||(editing?null:state.settings[cameraKey]),
      onCameraChange:camera=>{
        cameras[key]=camera;
        if(!editing){state.settings[cameraKey]=camera;persist().catch(fail);}
      }
    });
    roomController.setLight(editing?lightDraft:state.settings.light);
    }catch(error){
      console.warn('3D renderer unavailable',error);
      $('[data-room-3d]').outerHTML='<div class="room3d-error"><p>当前浏览器暂时无法显示 3D 小屋。</p><button data-action="retry-room">重新加载 3D 小屋</button></div>';
    }
  }
  renderedRoute=route;
  const newScroll=$('.shelf-scroll,.notes-list,.profile-scroll');if(newScroll)newScroll.scrollTop=viewScrolls.get(route)||0;
  syncSheetAccessibility();
  mountMusicPanel();
  mountPhotoPanel();
  if(sheet&&sameRoute){sheetScroller().scrollTop=oldSheetScroll;restoreFocus(oldFocus,$('.sheet-panel'));}
  if(route==='home'&&!sheet&&!guideSeen){guideStep=0;guideReplay=false;showSheet('guide');}
}
function focusIdentity(node){return node?{id:node.id,action:node.dataset?.action,dataId:node.dataset?.id,value:node.dataset?.value,key:node.dataset?.key}:null;}
function restoreFocus(identity,scope=document){
  if(!identity)return false;
  const match=[...scope.querySelectorAll('button,input,textarea,select')].find(n=>identity.id?n.id===identity.id:identity.action&&n.dataset.action===identity.action&&n.dataset.id===identity.dataId&&n.dataset.value===identity.value&&n.dataset.key===identity.key);
  if(match&&!match.disabled){match.focus({preventScroll:true});return true;}return false;
}
function syncSheetAccessibility(){
  const live=isLiveSheet();$('.device')?.classList.toggle('has-ambience',live);
  const view=$('.device>.view');if(view)view.inert=!!sheet&&!live;
  $('.home-ambience')?.setAttribute('aria-expanded',String(live));
  document.querySelectorAll('.home-view>.page-header button').forEach(button=>button.disabled=!!previewingScene());
  $('.home-more')?.setAttribute('aria-expanded',String(sheet==='room-menu'||sheetStack.some(entry=>entry.name==='room-menu')));
  if(sheet)$('.sheet-panel [data-action="close-sheet"]')?.focus({preventScroll:true});
}
function renderSheet({preserve=true}={}){
  photoController?.destroy();photoController=null;
  musicLibraryController?.destroy();musicLibraryController=null;
  const old=sheetScroller(),scroll=preserve?old?.scrollTop||0:0,focus=preserve?focusIdentity(document.activeElement):null;
  $('.sheet-host').innerHTML=sheet?sheetHTML():'';
  syncSheetAccessibility();
  mountMusicPanel();
  mountPhotoPanel();
  const panel=$('.sheet-panel');if(panel){sheetScroller().scrollTop=scroll;restoreFocus(focus,panel);}
  syncAmbiencePreview();
}
function showSheet(value){
  const same=sheet===value;
  if(!sheet)sheetOpener=focusIdentity(document.activeElement);
  if(isLiveSheet(value)&&['scenes','atmosphere','lamps'].includes(value)&&['scenes','atmosphere','lamps'].includes(sheet)){sheet=value;renderSheet({preserve:same});return;}
  if(sheet&&!same){const index=sheetStack.findIndex(entry=>entry.name===value);if(index>=0)sheetStack.splice(index);else if(['board','scenes'].includes(value)&&sheet!=='room-menu')sheetStack=[];else sheetStack.push({name:sheet,scroll:sheetScroller()?.scrollTop||0,focus:focusIdentity(document.activeElement)});}
  if(value==='board')boardReturn=route;
  sheet=value;if(route!==renderedRoute)render();else renderSheet({preserve:same});
}
function closeSheet(all=false){
  const wasLive=isLiveSheet();
  if(importBusy||savingNote||savingRoom||savingProfile||applyingScene||photoController?.saving||stateWrites.busy)return;
  if(sheet==='profile-edit'&&JSON.stringify(profileDraft)!==profileOriginal){showSheet('cancel-profile');return;}
  if(sheet==='profile-edit'){avatarGeneration++;avatarBusy=false;profileDraft=null;}
  if(sheet==='guide'){guideSeen=true;try{localStorage.setItem(GUIDE_STORAGE_KEY,'yes');}catch(error){fail(error);}}
  if(sheet==='scene-edit'&&JSON.stringify(sceneDraft)!==sceneOriginal){showSheet('cancel-scene');return;}
  const previous=all?null:sheetStack.pop();sheet=previous?.name||'';
  if(!sheet){sheetStack=[];importGeneration++;}
  renderSheet({preserve:false});
  refreshRoom();syncRoomLife();
  if(previous){sheetScroller().scrollTop=previous.scroll;restoreFocus(previous.focus,$('.sheet-panel'));}
  else{if(!restoreFocus(sheetOpener)&&wasLive)$('.home-ambience')?.focus({preventScroll:true});sheetOpener=null;}
}
function returnToScenes(){
  const index=sheetStack.findIndex(entry=>entry.name==='scenes');
  if(index>=0)sheetStack.splice(index);else sheetStack=[];
  sheet='scenes';renderSheet({preserve:false});
}
function refreshRoom(){
  if(!roomController)return;
  if(typeof roomController.refresh==='function')roomController.refresh();
  // Older open previews may still hold a controller without incremental refresh.
  // Remount with the current draft and camera so furniture updates remain visible.
  else render();
}
function toast(message){const node=$('#toast');node.textContent=message;node.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove('show'),2800);}

function openPhoto(id){if(!Object.hasOwn(PHOTO_FRAMES,id))return;photoFrameId=id;showSheet('photo-edit');}
function mountPhotoPanel(){
  if(sheet==='shelf-photo'){
    const item=state.shelf.decor.find(d=>d.id===selectedShelfDecor),def=shelfDecorDefinition(item?.kind);if(!def?.frame)return;
    photoController=mountPhotoEditor($('[data-photo-editor]'),{frame:def.frame,value:item.photo,onClose:()=>{closeSheet();render();},onSave:value=>commitState(['shelf'],()=>{state.shelf.decor.find(d=>d.id===item.id).photo=value;})});return;
  }
  if(sheet!=='photo-edit')return;
  const id=photoFrameId;
  photoController=mountPhotoEditor($('[data-photo-editor]'),{id,value:state.photos[id],onClose:()=>closeSheet(),onSave:async value=>{
    await commitState(['photos'],()=>{state.photos={...state.photos};if(value)state.photos[id]=value;else delete state.photos[id];});syncRoomLife();
  }});
}
function placePersonal(id){
  if(!['room-tv',...Object.keys(PHOTO_FRAMES)].includes(id))return;
  const draft=structuredClone(state.room3d);
  if(!visibility3D(draft,id,true)){toast('房间暂时放不下，请先收起一些家具');return;}
  decorateReturn=route;roomDraft=draft;lightDraft=state.settings.light;atmosphereDraft=structuredClone(state.settings.atmosphere);activeCameras().decorate=null;selectedRoomItem=id;
  sheet='';sheetStack=[];route='decorate';render();roomController?.focusItem(id);
}
function persist(){return stateWrites.persist();}
const commitState=(paths,change)=>stateWrites.change(paths,change);
function showStorageConflict(error){
  const locked=['account-changed','auth-required'].includes(error?.code);
  if(locked){document.body.classList.add('account-locked');$('#app').inert=true;audio?.destroy();}
  if(document.querySelector('.storage-conflict'))return;
  const banner=document.createElement('aside');banner.className='storage-conflict';banner.setAttribute('role','alert');
  banner.innerHTML='<span>书房或登录账号已更新。为保护已有内容，请重新打开后继续。</span><button type="button">重新打开</button>';
  banner.querySelector('button').addEventListener('click',()=>location.reload());document.body.append(banner);
}
window.addEventListener('storage',event=>{if(event.key==='barden-auth-event'&&account.user&&!account.local)showStorageConflict({code:'account-changed'});});
let retryingStorage=false;
function resumeStorage(){
  if(document.hidden||!state||!stateStore.hasPendingChanges||stateStore.hasConflict||retryingStorage)return;
  retryingStorage=true;persist().catch(fail).finally(()=>{retryingStorage=false;});
}
document.addEventListener('visibilitychange',resumeStorage);
window.addEventListener('pageshow',resumeStorage);
function currentBook(){return state.books.find(book=>book.id===activeBook);}
function go(target,{remember=true}={}){
  cancelBookOpening();
  if(cinemaController?.saving||photoController?.saving||backupController?.busy||accountController?.busy)return;
  if(target==='board'){route=boardReturn;sheet='board';render();return;}
  if(remember&&target==='notes'&&!['notes','editor'].includes(route))notesReturn=route;
  if(remember&&target==='shelf'&&['home','profile'].includes(route))shelfReturn=route;
  if(route==='decorate')roomDraft=null;
  if(target!=='shelf'){manage=false;selectedBook='';shelfDesign=false;selectedShelfDecor='';}
  sheet='';sheetStack=[];route=target;render();
}
async function saveProfile(){
  if(savingProfile||avatarBusy||!profileDraft)return;
  if(!profileDraft.name.trim()){toast('请填写昵称');$('#profile-name')?.focus();return;}
  savingProfile=true;
  const profile=normalizeProfile(profileDraft);
  document.querySelectorAll('.profile-editor button,.profile-editor input,.profile-editor textarea').forEach(node=>node.disabled=true);
  try{await commitState(['profile'],()=>{state.profile=profile;});profileDraft=null;profileOriginal='';avatarGeneration++;go('profile');}
  catch(error){fail(error);}
  finally{savingProfile=false;if(sheet==='profile-edit')renderSheet();}
}
function startNote(bookId='',quote='',anchor=null){
  noteReturn=route;draftPin=noteOriginalPin=false;
  draftNote={id:uid(),title:quote?'读书批注':'',body:'',quote,bookId,page:currentBook()?.page||0,...(anchor?{anchor}:{}),created:Date.now(),updated:Date.now()};
  noteOriginal=structuredClone(draftNote);
  route='editor';sheet='';render();
}
async function saveNote(){
  if(savingNote)return;
  draftNote.title=$('#note-title')?.value.trim()||'';
  draftNote.body=$('#note-body')?.value.trim()||'';
  if(!draftNote.body&&!draftNote.quote){toast('先写下一点想法吧');return;}
  savingNote=true;
  document.querySelectorAll('[data-action="save-note"]').forEach(n=>n.disabled=true);
  draftNote.updated=Date.now();let pinResult=null;
  try{await commitState(['notes','roomLife.pins'],()=>{
    const index=state.notes.findIndex(note=>note.id===draftNote.id);
    if(index<0)state.notes.unshift(structuredClone(draftNote));else state.notes[index]=structuredClone(draftNote);
    if(draftPin)pinResult=pinSource(state,'note',draftNote.id,uid());else state.roomLife.pins=state.roomLife.pins.filter(p=>!(p.kind==='note'&&p.sourceId===draftNote.id));
  });noteTab=draftNote.bookId?'book':'thought';noteSearch='';viewScrolls.set('notes',0);go(noteReturn==='reader'?'reader':noteReturn==='board'?'board':'notes');toast(pinResult?.ok?'已保存，纸片也留在书房了':pinResult?.message||'已收进笔记');}
  finally{savingNote=false;document.querySelectorAll('[data-action="save-note"]').forEach(n=>n.disabled=false);}
}
function fail(error){
  console.error(error);
  const message=typeof error?.message==='string'?error.message:'';
  if(error?.name==='QuotaExceededError'){toast('本机存储空间不足，暂时无法保存。');return;}
  const internal=['TypeError','ReferenceError','SyntaxError','RangeError'].includes(error?.name);
  toast(!internal&&message.length<=180&&/[\u3400-\u9fff]/.test(message)?message:'这次操作未完成，请重试。');
}
function readBook(id,{location:target,returnTo='shelf',anchor=null,source=null}={}){
  if(bookOpening)return;
  const book=state.books.find(item=>item.id===id);if(!book)return;
  const returnSheet=['board','pin-detail'].includes(sheet)?'board':'';
  const colors=spineColors[book.color%spineColors.length]||spineColors[0];
  const paper={white:'#fff',sage:'#e6eddf',night:'#202722'}[state.settings.reader?.theme]||'#f7f2e8';
  const opening=createBookOpening({book,source,container:$('.device'),color:colors[0],ink:colors[1],paper});
  bookOpening=opening;openingOrigin=route;readerEntering=opening.animated;
  opening.run(()=>{
    activeBook=id;if(target)book.location={...target};readerReturn=returnTo;readerReturnSheet=returnSheet;readerEntryAnchor=anchor;
    state.settings.lastBook=id;route='reader';sheet='';render();persist().catch(fail);
    return $('[data-reader]');
  }).then(root=>{
    if(root?.isConnected){root.querySelector('.reader-viewport')?.focus({preventScroll:true});readerController?.setPresented(true);}
  }).catch(fail).finally(()=>{
    if(bookOpening===opening){bookOpening=null;readerEntering=false;readerController?.setPresented(true);}
  });
}
function soundStatus(sound){return sound.error|| (sound.loading?'正在加载…':sound.playing?(sound.volume===0?'静音播放':'正在播放'):(sound.track?'已暂停':'安静'));}
function mountMusicPanel(){
  const root=$('[data-music-library]');if(root)musicLibraryController=mountMusicLibrary(root,{model:musicLibraryState,audio,onNotice:toast});
  if(sheet==='music')syncMusicControls(audio.state());
}
function syncMusicControls(sound){
  const artist=$('[data-now-artist]');if(artist)artist.textContent=sound.artist||'';
  const cover=$('[data-now-cover]'),src=sound.cover||'assets/room-furniture/record-player.png';if(cover&&cover.getAttribute('src')!==src)cover.src=src;
  const steps=$('[data-music-steps]');if(steps)steps.hidden=sound.source!=='netease';
  const previous=$('[data-action="music-previous"]'),next=$('[data-action="music-next"]');
  if(previous)previous.disabled=sound.loading||!sound.canPrevious;
  if(next)next.disabled=sound.loading||!sound.canNext;
  const mode=$('[data-action="music-mode"]');if(mode){mode.innerHTML=icon(sound.mode)+'<span>'+MUSIC_MODES[sound.mode]+'</span>';mode.setAttribute('aria-label','播放模式：'+MUSIC_MODES[sound.mode]);}
  musicLibraryController?.sync();
}
function currentAtmosphere(){return previewingScene()?sceneDraft.atmosphere:route==='decorate'?atmosphereDraft:state.settings.atmosphere;}
async function toggleLamp(id){
  if(!ROOM_LAMPS.some(l=>l.id===id))return;
  const value=currentAtmosphere();value.lamps[id]=!value.lamps[id];syncRoomLife();
  if(sheet==='atmosphere'||sheet==='lamps')renderSheet();
  if(route!=='decorate')await persist();
}
function changeAtmosphere(value,key,input){
  if(key==='hour'){value.mode='manual';value.hour=Math.max(0,Math.min(23.99,Number(input)||0));}
  else if(key==='motion')value.motion=input==='true';
  else if(key==='mode'&&['clock','manual'].includes(input)){if(input==='manual'&&value.mode==='clock')value.hour=Math.min(23.75,Math.round(atmosphereAt(value).hour*4)/4);value.mode=input;}
  else if(key==='weather'&&['clear','rain'].includes(input))value.weather=input;
}
function placeBookInRoom(bookId){
  const book=state.books.find(b=>b.id===bookId);if(!book)return;
  const editing=route==='decorate',draft=editing?roomDraft:structuredClone(state.room3d),result=takeBook(draft,book);
  if(!result.ok){toast(result.message);return;}
  if(!editing){decorateReturn=route;manage=false;selectedBook='';roomDraft=draft;lightDraft=state.settings.light;atmosphereDraft=structuredClone(state.settings.atmosphere);activeCameras().decorate=null;selectedRoomItem='';}
  route='decorate';sheet='';render();roomController?.focusItem(result.id);
  if(!result.existing)toast('已取出，待保存');
}
async function putBookBack(bookId){
  const editing=route==='decorate';
  if(editing)returnBook(roomDraft,bookId);else await commitState(['room3d'],()=>returnBook(state.room3d,bookId));
  render();toast(editing?'已收回书架，待保存':'已收回书架');
}
function roomLifePayload(){
  const book=resumeBook(state),scene=state.roomLife.scenes.find(s=>s.id===state.roomLife.activeSceneId&&sceneMatches(s,state));
  return {photos:state.photos,atmosphere:currentAtmosphere(),roomBooks:placedBooks(route==='decorate'?roomDraft:state.room3d,state.books),book:book?{id:book.id,title:book.title,cover:book.cover}:null,audio:audio.state(),sceneName:scene?.name||'',
    pins:state.roomLife.pins.map(p=>{const v=pinView(state,p);return {id:v.id,title:v.title,quote:v.quote.slice(0,180),body:v.body.slice(0,180)};})};
}
function syncRoomLife(){roomController?.setLife(roomLifePayload());}
async function toggleRoomMusic(){
  if(!audio.state().track)return audio.play('午后钢琴');
  return audio.toggle();
}
function onAudioChange(sound){
  state.settings.musicPlaybackMode=sound.mode;state.settings.musicResume=audio.resumePreference();const preference=audio.preference();state.settings.ambient={track:preference.track,volume:preference.volume};syncRoomLife();readerController?.setAudio(sound);
  syncMusicControls(sound);
  $('.home-bottom [data-action="open-music"]')?.setAttribute('data-playing',String(sound.playing));
  const status=$('.music-status');if(status)status.textContent=soundStatus(sound);
  const title=$('[data-now-track]');if(title)title.textContent=sound.track||'安静时分';
  const toggle=$('[data-action="toggle-audio"]');if(toggle){toggle.disabled=!sound.track;toggle.textContent=sound.loading?'取消':sound.playing?'暂停':'播放';}
  const volume=$('#music-volume'),percent=Math.round(sound.volume*100)+'%';
  if(volume){volume.value=Math.round(sound.volume*100);volume.setAttribute('aria-valuetext',percent);}
  const volumeLabel=$('[data-music-volume]');if(volumeLabel)volumeLabel.textContent=percent;
  document.querySelectorAll('[data-action="music-track"]').forEach(node=>{const quiet=node.dataset.value==='安静',active=quiet?!sound.track:sound.playing&&node.dataset.value===sound.track;node.classList.toggle('active',active);node.setAttribute('aria-pressed',String(active));node.querySelector('.icon').outerHTML=icon(quiet?'quiet':active?'pause':'play');});
  persist().catch(fail);
}
async function pinToRoom(kind,id){
  try{const result=await commitState(['roomLife.pins'],()=>pinSource(state,kind,id,uid()));syncRoomLife();toast(result.ok?(result.existing?'这张纸片已经在墙上':'已贴到书房的纸片墙'):result.message);return result.ok;}
  catch(error){fail(error);return false;}
}
async function unpinSource(kind,id){
  try{await commitState(['roomLife.pins'],()=>{state.roomLife.pins=state.roomLife.pins.filter(p=>p.kind!==kind||p.sourceId!==id);});syncRoomLife();toast('已取下，原笔记仍保留');return true;}
  catch(error){fail(error);return false;}
}
function openPin(id){
  const pin=state.roomLife.pins.find(p=>p.id===id);if(!pin)return;const view=pinView(state,pin);
  if(view.location)readBook(view.bookId,{location:view.location,anchor:view.anchor,returnTo:route==='home'?'home':'notes'});
  else{activePin=id;showSheet('pin-detail');}
}
async function useScene(scene,save=false){
  if(applyingScene)return;const keepOpen=isLiveSheet();applyingScene=true;
  document.querySelectorAll('[data-action="apply-scene"],[data-action="save-scene"]').forEach(n=>n.disabled=true);
  try{
    const selected=await commitState(['roomLife','settings.light','settings.ambient','settings.atmosphere','settings.reader'],()=>{
      if(save){const index=state.roomLife.scenes.findIndex(s=>s.id===scene.id);if(index>=0)state.roomLife.scenes[index]=scene;else state.roomLife.scenes.push(scene);}
      return applyScene(state,scene);
    });
    roomController?.setLight(selected.light);let soundError='';try{await audio.play(selected.track,selected.volume);}catch(error){soundError=error.message;}
    sheet=keepOpen?'scenes':'';sheetStack=[];syncRoomLife();renderSheet({preserve:false});if(!keepOpen)restoreFocus(sheetOpener);if(soundError)toast('场景已保存；'+soundError);return !soundError;
  }finally{applyingScene=false;document.querySelectorAll('[data-action="apply-scene"],[data-action="save-scene"]').forEach(n=>n.disabled=false);}
}


function requestedEntry(){const view=new URLSearchParams(location.search).get('view');return ['shelf','discover','profile','cinema','library','backup','account'].includes(view)?view:'home';}
async function upgradeExistingBook(existing,parsed){
  if(!parsed.epub?.version||existing.epub?.version)return false;
  const result=await commitState(['books','notes','highlights','bookmarks'],()=>upgradeBookContent(state,existing,parsed));
  toast(result.unresolved?'图文排版已更新；'+result.unresolved+' 条旧记录已保留，原文位置待确认':'已更新图文排版，阅读记录已保留');return true;
}
async function importBook(){
  importDraft.title=$('#import-title')?.value||importDraft.title;
  if(!importDraft.file||!importDraft.parsed){toast('先选择一本 TXT 或 EPUB');return;}
  const title=importDraft.title.trim();
  if(!title){toast('给这本书写上书名');return;}
  const parsed=importDraft.parsed;
  const existing=existingSourceBook(state.books,null,parsed.fingerprint);
  if(existing){try{const upgraded=await upgradeExistingBook(existing,parsed);sheet='';route='shelf';render();if(!upgraded)toast('这本书已经在书架上了');}catch(error){fail(error);}return;}
  const entry={id:uid(),title,author:parsed.author||'本地导入',chapters:parsed.chapters,page:0,
    ...(parsed.epub?{epub:parsed.epub}:{}),fingerprint:parsed.fingerprint,color:state.books.length%spineColors.length,cover:importDraft.cover||'',created:Date.now()};
  await commitState(['books'],()=>{state.books.push(entry);});sheet='';route='shelf';manage=false;render();toast('已放入书架');
}
async function updateSourceCover(sourceId,cover){
  const book=existingSourceBook(state.books,sourceId);if(!book||book.cover||!cover)return;
  try{await commitState(['books'],()=>{const current=state.books.find(b=>b.id===book.id);if(current&&!current.cover)current.cover=cover;});}catch(error){fail(error);}
}
async function importSourceBook(parsed,source){
  const existing=existingSourceBook(state.books,source.sourceId,parsed.fingerprint);
  if(existing){
    const upgraded=await upgradeExistingBook(existing,parsed);
    if(existing.source?.id!==source.sourceId){
      await commitState(['books'],()=>{existing.source={id:source.sourceId,provider:'zlibrary'};});
    }
    await updateSourceCover(source.sourceId,parsed.cover);
    if(!upgraded)toast('这本书已经在书架上了');return existing;
  }
  const entry={id:uid(),title:source.title||parsed.title,author:source.author||parsed.author,
    chapters:parsed.chapters,...(parsed.epub?{epub:parsed.epub}:{}),page:0,fingerprint:parsed.fingerprint,color:state.books.length%spineColors.length,
    cover:parsed.cover||'',created:Date.now(),source:{id:source.sourceId,provider:'zlibrary',format:source.extension}};
  await commitState(['books'],()=>{state.books.push(entry);});toast('已加入书架，可以开始阅读了');return entry;
}
function discardNote(){
  if(savingNote)return;
  const title=$('#note-title')?.value||'',body=$('#note-body')?.value||'';
  if(title!==noteOriginal?.title||body!==noteOriginal?.body||draftPin!==noteOriginalPin)showSheet('cancel-note');
  else go(noteReturn);
}
async function handle(action,element){
  if(stateWrites.busy||backupController?.busy||accountController?.busy)return;
  const value=element.dataset.value;
  if(action==='open-cinema'){go('cinema');return;}
  if(action==='open-photos'){showSheet('photos');return;}
  if(action==='edit-frame'){openPhoto(element.dataset.id);return;}
  if(action==='place-personal'){placePersonal(element.dataset.id);return;}
  if(action==='edit-profile'){profileDraft=structuredClone(state.profile);profileOriginal=JSON.stringify(profileDraft);avatarBusy=false;avatarGeneration++;showSheet('profile-edit');return;}
  if(action==='choose-avatar'){$('#profile-avatar-file').click();return;}
  if(action==='remove-avatar'){avatarGeneration++;avatarBusy=false;profileDraft.avatar='';renderSheet();return;}
  if(action==='save-profile'){await saveProfile();return;}
  if(action==='discard-profile'){avatarGeneration++;avatarBusy=false;profileDraft=null;profileOriginal='';sheet='';sheetStack=[];renderSheet({preserve:false});restoreFocus(sheetOpener);return;}
  if(action==='reading-month'){const next=shiftMonth(profileMonth,Number(element.dataset.delta));if(next>localDay().slice(0,7))return;profileMonth=next;profileDay=next===localDay().slice(0,7)?localDay():Object.keys(state.readingStats.days).filter(day=>day.startsWith(next)).sort().at(-1)||next+'-01';render();return;}
  if(action==='reading-day'){profileDay=element.dataset.day;render();return;}
  if(action==='profile-read'){readBook(element.dataset.id,{returnTo:'profile',source:element});return;}
  if(action==='return-home-view'||action==='default-home-view'){closeSheet();if(roomController?.getCamera().locked)roomController.setView('lock-view');roomController?.setView(action==='return-home-view'?'home-view':'default-view');return;}
  if(action==='open-room-menu'){showSheet('room-menu');return;}
  if(action==='open-guide'){guideStep=0;guideReplay=true;showSheet('guide');return;}
  if(action==='guide-next'){if(guideStep===GUIDE_STEPS-1)closeSheet();else{guideStep++;renderSheet({preserve:false});$('.guide-actions [data-action="guide-next"]').focus({preventScroll:true});}return;}
  if(action==='guide-previous'){guideStep=Math.max(0,guideStep-1);renderSheet({preserve:false});$('.guide-actions button').focus({preventScroll:true});return;}
  if(action==='open-scenes'){if(sheet==='scene-edit')returnToScenes();else showSheet('scenes');return;}
  if(action==='ambience-tab'){if(['scenes','atmosphere','lamps'].includes(value)&&isLiveSheet())showSheet(value);return;}
  if(action==='new-scene'){sceneDraft={...currentSceneValues(state),id:uid(),name:''};sceneOriginal=JSON.stringify(sceneDraft);showSheet('scene-edit');return;}
  if(action==='edit-scene'||action==='delete-scene'){
    const scene=state.roomLife.scenes.find(s=>s.id===element.dataset.id);if(!scene)return;sceneDraft=structuredClone(scene);sceneOriginal=JSON.stringify(sceneDraft);showSheet(action==='edit-scene'?'scene-edit':'scene-delete');return;
  }
  if(action==='discard-scene'){returnToScenes();return;}
  if(action==='scene-option'){sceneDraft[element.dataset.key]=value;showSheet('scene-edit');return;}
  if(action==='save-scene'){
    if(applyingScene)return;
    if(!sceneDraft.name.trim()){toast('给这段时光起个名字吧');return;}
    sceneDraft=normalizeScene(sceneDraft);
    if(await useScene(sceneDraft,true))toast('已保存并切换到「'+sceneDraft.name+'」');return;
  }
  if(action==='apply-scene'){const scene=state.roomLife.scenes.find(s=>s.id===element.dataset.id);if(scene)await useScene(scene);return;}
  if(action==='confirm-delete-scene'){
    await commitState(['roomLife.scenes','roomLife.activeSceneId'],()=>{state.roomLife.scenes=state.roomLife.scenes.filter(s=>s.id!==element.dataset.id);if(state.roomLife.activeSceneId===element.dataset.id)state.roomLife.activeSceneId='';});showSheet('scenes');return;
  }
  if(action==='open-board'){showSheet('board');return;}
  if(action==='choose-pin'){pinTab='note';showSheet('pin-picker');return;}
  if(action==='pin-tab'){pinTab=value;showSheet('pin-picker');return;}
  if(action==='pin-source'){if(await pinToRoom(element.dataset.kind,element.dataset.id))showSheet('board');return;}
  if(action==='open-pin'){openPin(element.dataset.id);return;}
  if(action==='pin-detail'){activePin=element.dataset.id;showSheet('pin-detail');return;}
  if(action==='unpin'){await commitState(['roomLife.pins'],()=>{state.roomLife.pins=state.roomLife.pins.filter(p=>p.id!==element.dataset.id);});showSheet('board');syncRoomLife();toast('已取下，原笔记仍保留');return;}
  if(action==='edit-pinned-note'){
    const note=state.notes.find(n=>n.id===element.dataset.id);if(!note)return;
    boardReturn=route;draftNote=structuredClone(note);noteOriginal=structuredClone(note);draftPin=noteOriginalPin=true;noteReturn='board';route='editor';sheet='';render();return;
  }
  if(action==='go'){
    if(route==='editor'){discardNote();return;}
    go(element.dataset.target);return;
  }
  if(action==='go-notes'){go('notes');return;}
  if(action==='open-settings'){showSheet('settings');return;}
  if(action==='open-atmosphere'){showSheet('atmosphere');return;}
  if(action==='toggle-lamp'){await toggleLamp(element.dataset.id);return;}
  if(action==='scene-toggle-lamp'){const id=element.dataset.id;if(ROOM_LAMPS.some(l=>l.id===id))sceneDraft.atmosphere.lamps[id]=!sceneDraft.atmosphere.lamps[id];renderSheet();return;}
  if(action==='atmosphere-option'||action==='scene-atmosphere-option'){
    const inScene=action==='scene-atmosphere-option',target=inScene?sceneDraft.atmosphere:currentAtmosphere();changeAtmosphere(target,element.dataset.key,value);
    if(!inScene)syncRoomLife();renderSheet();
    if(!inScene&&route!=='decorate')await persist();return;
  }
  if(action==='retry-room'){render();return;}
  if(action==='reset-furniture'){showSheet('reset-room');return;}
  if(action==='confirm-reset-furniture'){
    const reset=normalizeRoom3D();
    for(const [id,item] of Object.entries(state.room3d.items))if(item.bookId||id==='closed-book')reset.items[id]=structuredClone(item);
    await commitState(['room3d','settings.room3DCamera'],()=>{state.room3d=normalizeRoom3D(reset);reconcileRoomBooks(state);state.settings.room3DCamera=null;});room3DCameras.home=null;
roomController?.destroy();roomController=null;
    sheet='';sheetStack=[];render();toast('已恢复初始布置');return;
  }
  if(action==='decorate'){
    decorateReturn='home';roomDraft=structuredClone(activeRoom());activeCameras().decorate=null;selectedRoomItem='';lightDraft=state.settings.light;atmosphereDraft=structuredClone(state.settings.atmosphere);route='decorate';render();return;
  }
  if(action==='cancel-decorate'){
    if(savingRoom)return;
    if(JSON.stringify(roomDraft)!==JSON.stringify(state.room3d)||lightDraft!==state.settings.light||JSON.stringify(atmosphereDraft)!==JSON.stringify(state.settings.atmosphere))showSheet('cancel-decorate');else go(decorateReturn);return;
  }
  if(action==='confirm-cancel-decorate'){if(!savingRoom)go(decorateReturn);return;}
  if(action==='save-decorate'){
    if(savingRoom)return;savingRoom=true;element.disabled=true;
    try{await commitState(['room3d','settings.light','settings.atmosphere'],()=>{state.room3d=normalizeRoom3D(roomDraft);state.settings.light=lightDraft;state.settings.atmosphere=normalizeAtmosphere(atmosphereDraft);});go('home');toast('布置已保存');}
    finally{savingRoom=false;element.disabled=false;}
    return;
  }
  if(action==='open-layers'){showSheet('layers');return;}
  if(action==='open-room-books'){showSheet('room-books');return;}
  if(action==='take-room-book'){placeBookInRoom(element.dataset.id);return;}
  if(action==='return-room-book'){await putBookBack(element.dataset.id);return;}
  if(action==='open-furniture'){
    if(!['home','decorate'].includes(route))return;
    if(route==='home'){
      decorateReturn='home';
      roomDraft=structuredClone(activeRoom());activeCameras().decorate=null;
      selectedRoomItem='';lightDraft=state.settings.light;atmosphereDraft=structuredClone(state.settings.atmosphere);route='decorate';
    }
    furnitureCategory='全部';showSheet('furniture');return;
  }
  if(action==='furniture-category'){
    if(![...FURNITURE_CATEGORIES,'图书'].includes(value)||sheet!=='furniture')return;
    const left=$('.furniture-categories').scrollLeft;furnitureCategory=value;renderSheet({preserve:false});
    const nav=$('.furniture-categories');nav.scrollLeft=left;nav.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});return;
  }
  if(action==='add-furniture'){
    const id=element.dataset.id;if(!roomDraft||!furniture3D(id))return;
    const wasVisible=roomDraft.items[id]?.visible;
    if(!visibility3D(roomDraft,id,true)){toast('房间暂时放不下，请先收起一些家具');return;}
    closeSheet();roomController?.focusItem(id);if(!wasVisible)roomController?.placementFeedback(id);return;
  }
  if(action==='select-room-item'){
    const id=element.dataset.id;if(!furniture3D(id))return;
    if(roomDraft.items[id]?.bookId){placeBookInRoom(roomDraft.items[id].bookId);return;}
    const wasVisible=roomDraft.items[id]?.visible;
    if(!visibility3D(roomDraft,id,true)){toast('房间暂时放不下，请先收起一些家具');return;}
    closeSheet();roomController?.focusItem(id);if(!wasVisible)roomController?.placementFeedback(id);return;
  }
  if(action==='toggle-room-item'){
    const id=element.dataset.id;if(!furniture3D(id))return;
    const item=roomDraft.items[id];if(item?.bookId){if(item.visible||item.hiddenBy)await putBookBack(item.bookId);else placeBookInRoom(item.bookId);return;}
    if(!visibility3D(roomDraft,id,!roomDraft.items[id].visible))toast('房间暂时放不下，请先收起一些家具');refreshRoom();syncRoomLife();renderSheet();return;
  }
  if(action==='open-music'){showSheet('music');return;}
  if(action==='music-tab'){musicLibraryState.tab=value==='netease'?'netease':'ambient';renderSheet({preserve:false});return;}
  if(action==='music-mode'){const modes=Object.keys(MUSIC_MODES);audio.setMode(modes[(modes.indexOf(audio.state().mode)+1)%modes.length]);return;}
  if(action==='music-previous'){await audio.step(-1);return;}
  if(action==='music-next'){await audio.step(1);return;}
  if(action==='toggle-audio'){await audio.toggle();return;}
  if(action==='music-track'){
    if(value==='安静')await audio.play('');else if(audio.state().playing&&audio.state().track===value)audio.pause();else await audio.play(value);
    return;
  }
  if(action==='open-import'){importGeneration++;importBusy=false;importDraft={file:null,parsed:null,title:'',cover:''};showSheet('import');return;}
  if(action==='choose-book-file'){$('#book-file').click();return;}
  if(action==='choose-cover'){
    importDraft.title=$('#import-title')?.value||importDraft.title;$('#cover-file').click();return;
  }
  if(action==='finish-import'){if(importBusy)return;importBusy=true;element.disabled=true;try{await importBook();}finally{importBusy=false;if(sheet==='import')renderSheet();}return;}
  if(action==='start-shelf-design'||action==='finish-shelf-design'){
    if(route!=='shelf')return;const scroll=$('.shelf-scroll');if(scroll)scroll.scrollTop=0;shelfDesign=action==='start-shelf-design';shelfCatalogOpen=true;manage=false;selectedBook='';selectedShelfDecor='';render();return;
  }
  if(action==='shelf-catalog'){if(route==='shelf'&&shelfDesign){shelfCatalogOpen=!shelfCatalogOpen;render();}return;}
  if(action==='shelf-book-display'){
    if(route!=='shelf'||!shelfDesign||!selectedBook||!['spine','cover'].includes(value))return;
    await commitState(['shelf'],()=>setShelfBookDisplay(state.shelf,state.books,selectedBook,value,shelfGeometry));render();revealShelfSelection();return;
  }
  if(action==='select-shelf-decor'){
    if(route!=='shelf'||!shelfDesign)return;selectedShelfDecor=element.dataset.id;selectedBook='';shelfCatalogOpen=false;render();revealShelfSelection();return;
  }
  if(action==='add-shelf-decor'){
    if(route!=='shelf'||!shelfDesign)return;const id=uid();let added;
    await commitState(['shelf'],()=>{added=addShelfDecor(state.shelf,state.books,element.dataset.kind,id,shelfGeometry);if(!added)throw Error('摆件数量已达上限');});selectedShelfDecor=added.id;selectedBook='';shelfCatalogOpen=false;render();revealShelfSelection();return;
  }
  if(action==='nudge-shelf-item'){
    if(route!=='shelf'||!shelfDesign)return;const item=shelfLayout(state.books,state.shelf,{geometry:shelfGeometry}).items.find(d=>d.type==='book'?d.id===selectedBook:d.id===selectedShelfDecor);if(!item)return;
    const dir=element.dataset.dir,row=item.row+(dir==='up'?-1:dir==='down'?1:0),x=item.x+(dir==='left'?-1:dir==='right'?1:0);
    await commitState(['shelf'],()=>{if(!moveShelfItem(state.shelf,state.books,item.type,item.id,row,x,shelfGeometry))throw Error('这里已有摆件，请换个位置');});render();revealShelfSelection();return;
  }
  if(action==='remove-shelf-decor'){
    if(route!=='shelf'||!shelfDesign)return;
    await commitState(['shelf'],()=>{const item=state.shelf.decor.find(d=>d.id===selectedShelfDecor);if(item)item.stored=true;});selectedShelfDecor='';render();return;
  }
  if(action==='shelf-decor-photo'){
    if(route==='shelf'&&shelfDesign&&shelfDecorDefinition(state.shelf.decor.find(d=>d.id===selectedShelfDecor)?.kind)?.frame)showSheet('shelf-photo');return;
  }
  if(action==='toggle-manage'){shelfDesign=false;manage=!manage;selectedBook='';selectedShelfDecor='';render();return;}
  if(action==='select-book'){if(!manage&&!shelfDesign)return;selectedBook=element.dataset.id;selectedShelfDecor='';shelfCatalogOpen=false;render();if(shelfDesign)revealShelfSelection();return;}
  if(action==='delete-book'){if(!selectedBook){toast('先选择一本书');return;}showSheet('delete-book');return;}
  if(action==='confirm-delete-book'){
    const id=selectedBook,removed=state.books.find(book=>book.id===id);if(!removed)return;
    element.disabled=true;
    try{await commitState(['books','notes','highlights','bookmarks','room3d','settings.lastBook','shelf'],()=>{
      state.books=state.books.filter(book=>book.id!==id);state.shelf=normalizeShelf(state.shelf,state.books);
      state.notes=state.notes.map(note=>note.bookId===id?{...note,bookId:'deleted:'+id,bookTitle:removed.title,title:note.title||removed.title}:note);
      state.highlights=state.highlights.filter(item=>item.bookId!==id);state.bookmarks=(state.bookmarks||[]).filter(item=>item.bookId!==id);
      if(state.settings.lastBook===id)state.settings.lastBook=state.books[0]?.id||'';reconcileRoomBooks(state);
    });selectedBook='';sheet='';render();toast('已移出书架，笔记仍在');}
    finally{element.disabled=false;}
    return;
  }
  if(action==='read'){readBook(element.dataset.id,{source:element});return;}
  if(action==='note-tab'){noteTab=value;viewScrolls.set('notes',0);$('.notes-list').scrollTop=0;render();return;}
  if(action==='clear-note-search'){noteSearch='';render();$('#note-search')?.focus();return;}
  if(action==='new-thought'){startNote();return;}
  if(action==='edit-note'){
    const note=state.notes.find(item=>item.id===element.dataset.id);
    if(!note)return;
    draftNote=structuredClone(note);noteOriginal=structuredClone(note);draftPin=noteOriginalPin=isPinned(state,'note',note.id);noteReturn='notes';route='editor';render();return;
  }
  if(action==='save-note'){await saveNote();return;}
  if(action==='cancel-note'){discardNote();return;}
  if(action==='confirm-cancel-note'){sheet='';go(noteReturn);return;}
  if(action==='close-sheet'){closeSheet();return;}
}
document.addEventListener('click',event=>{
  const element=event.target.closest('[data-action]');
  if(element&&!element.disabled)handle(element.dataset.action,element).catch(fail);
});
document.addEventListener('input',event=>{
  const target=event.target;
  if(target.id==='import-title')importDraft.title=target.value;
  if(target.id==='profile-name'&&profileDraft)profileDraft.name=target.value;
  if(target.id==='profile-bio'&&profileDraft)profileDraft.bio=target.value;
  if(target.id==='note-search'){
    noteSearch=target.value;
    // Keep the input mounted so Chinese composition, focus and caret survive filtering.
    const list=$('.notes-list');if(list){list.innerHTML=notesList();list.scrollTop=0;}
  }
  if(target.id==='light-range'){
    lightDraft=Number(target.value);roomController?.setLight(lightDraft);
  }
  if(route==='editor'&&target.id==='note-title')draftNote.title=target.value;
  if(route==='editor'&&target.id==='note-body')draftNote.body=target.value;
  if(target.id==='music-volume')audio.setVolume(Number(target.value)/100);
  if(target.id==='scene-name')sceneDraft.name=target.value;
  if(target.id==='scene-light'){sceneDraft.light=Number(target.value);$('#scene-light-value').textContent=target.value+'%';if(previewingScene())syncAmbiencePreview();}
  if(target.id==='ambience-light'){
    const light=Number(target.value);if(route==='decorate')lightDraft=light;else state.settings.light=light;
    roomController?.setLight(light);$('#ambience-light-value').textContent=light+'%';if(route!=='decorate')persist().catch(fail);
  }
  if(target.id==='scene-volume'){sceneDraft.volume=Number(target.value)/100;$('#scene-volume-value').textContent=target.value+'%';}
  if(target.id==='atmosphere-hour'||target.id==='scene-atmosphere-hour'){
    const inScene=target.id==='scene-atmosphere-hour',value=inScene?sceneDraft.atmosphere:currentAtmosphere();changeAtmosphere(value,'hour',target.value);
    if($('[data-hour-output]'))$('[data-hour-output]').textContent=formatHour(value.hour);if($('[data-atmosphere-clock]'))$('[data-atmosphere-clock]').textContent=formatHour(value.hour)+' · '+(value.weather==='rain'?'雨落窗前':'晴日微风');
    if(inScene&&previewingScene())syncAmbiencePreview();
    const clockButton=$('.ambience-time-row [data-key="mode"]');if(clockButton){clockButton.setAttribute('aria-pressed','false');clockButton.dataset.value='clock';}
    document.querySelectorAll('[data-action="atmosphere-option"][data-key="hour"]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.value)===value.hour)));
    if(!inScene){syncRoomLife();if(route!=='decorate')persist().catch(fail);}
  }
});
document.addEventListener('change',event=>{
  const target=event.target;
  if(target.id==='note-pin')draftPin=target.checked;
});
document.addEventListener('keydown',event=>{
  if(!sheet)return;
  if(event.key==='Escape'){event.preventDefault();closeSheet();return;}
  if(event.key==='Tab'&&!isLiveSheet()){
    const panel=$('.sheet-panel'),nodes=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea,select,[tabindex="0"]')].filter(n=>n.getClientRects().length);
    const first=nodes[0],last=nodes.at(-1);
    if(event.shiftKey&&(!panel.contains(document.activeElement)||document.activeElement===first)){event.preventDefault();last?.focus();}
    else if(!event.shiftKey&&(!panel.contains(document.activeElement)||document.activeElement===last)){event.preventDefault();first?.focus();}
  }
});
$('#book-file').addEventListener('change',async event=>{
  const file=event.target.files?.[0];event.target.value='';
  if(!file)return;
  if(file.size>15*1024*1024){toast('单本书不能超过 15 MB');return;}
  const generation=++importGeneration;importBusy=true;renderSheet();
  try{
    const parsed=await prepareBookFile(file);
    if(generation!==importGeneration||sheet!=='import')return;
    importDraft={...importDraft,file,parsed,title:importDraft.title.trim()||parsed.title||file.name.replace(/\.[^.]+$/,'')};
  }catch(error){if(generation===importGeneration)fail(error);}
  finally{if(generation===importGeneration){importBusy=false;if(sheet==='import')renderSheet();}}
});
$('#cover-file').addEventListener('change',async event=>{
  const file=event.target.files?.[0];event.target.value='';
  if(!file)return;
  if(file.size>3*1024*1024){toast('封面图片请小于 3 MB');return;}
  const generation=importGeneration;
  try{
    const url=await new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);
    });
    if(generation!==importGeneration||sheet!=='import')return;
    const img=new Image();img.src=url;await img.decode();
    if(generation!==importGeneration||sheet!=='import')return;
    importDraft.cover=url;renderSheet();
  }catch(error){fail(error);}
});
$('#profile-avatar-file').addEventListener('change',async event=>{
  const file=event.target.files[0];event.target.value='';
  if(!file||sheet!=='profile-edit'||!profileDraft||savingProfile)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){toast('请选择 JPG、PNG 或 WebP 图片');return;}
  if(file.size>8*1024*1024){toast('头像图片请小于 8 MB');return;}
  const generation=++avatarGeneration,url=URL.createObjectURL(file);avatarBusy=true;renderSheet();
  try{
    const img=new Image();img.src=url;await img.decode();
    if(generation!==avatarGeneration||sheet!=='profile-edit'||!profileDraft)return;
    const size=Math.min(img.naturalWidth,img.naturalHeight);
    if(!size||img.naturalWidth*img.naturalHeight>40000000)throw new Error('这张图片尺寸过大，请换一张');
    const canvas=document.createElement('canvas');canvas.width=canvas.height=384;const ctx=canvas.getContext('2d');
    ctx.fillStyle='#faf6eb';ctx.fillRect(0,0,384,384);ctx.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,384,384);
    profileDraft.avatar=canvas.toDataURL('image/jpeg',.86);
  }catch(error){if(generation===avatarGeneration&&sheet==='profile-edit')toast(error.message==='这张图片尺寸过大，请换一张'?error.message:'无法读取这张图片，请换一张');}
  finally{URL.revokeObjectURL(url);if(generation===avatarGeneration){avatarBusy=false;if(sheet==='profile-edit')renderSheet();}}
});
window.addEventListener('beforeunload',event=>{
  if((profileDraft&&JSON.stringify(profileDraft)!==profileOriginal)||(route==='editor'&&noteOriginal&&(draftNote?.title!==noteOriginal.title||draftNote?.body!==noteOriginal.body||draftPin!==noteOriginalPin))||(route==='decorate'&&roomDraft&&(JSON.stringify(roomDraft)!==JSON.stringify(state.room3d)||lightDraft!==state.settings.light||JSON.stringify(atmosphereDraft)!==JSON.stringify(state.settings.atmosphere)))){event.preventDefault();event.returnValue='';}
});
async function restoreStudy(data){
  await stateWrites.change(BACKUP_FIELDS,()=>{for(const key of BACKUP_FIELDS){if(Object.hasOwn(data,key))state[key]=structuredClone(data[key]);else delete state[key];}},value=>stateStore.restore(value));
  audio.destroy();audio=createMusicAudio(state.settings.ambient,onAudioChange,toast,{mode:state.settings.musicPlaybackMode,resume:state.settings.musicResume});
  room3DCameras.home=null;room3DCameras.decorate=null;roomCatState=null;roomDraft=null;selectedRoomItem='';selectedBook='';activeBook='';manage=false;shelfDesign=false;selectedShelfDecor='';
  libraryState.query='';libraryState.filter='all';libraryState.scroll=0;viewScrolls.clear();
  profileMonth=localDay().slice(0,7);profileDay=localDay();route='home';sheet='';sheetStack=[];render();toast('书房已恢复');
}
async function init(){
  try{
    guideSeen=localStorage.getItem(GUIDE_STORAGE_KEY)==='yes';
    await initializeAccount();
    if(account.enabled&&!account.local&&(!account.user||account.error)){route='account';render();return;}
    if(account.user&&!account.local)stateStore=createAccountStore({user:account.user,onConflict:showStorageConflict});
    state=await stateStore.load();
    if(!state){state=freshState();if(account.user&&!account.local){state.books=[];state.notes=[];state.settings.lastBook='';}await persist();}
    const needsShelfMigration=!state.shelf;state.shelf=normalizeShelf(state.shelf,state.books);
    state.highlights ||= [];
    const needsRoomMigration=state.version!==9||state.room3d?.version!==5||state.settings?.roomView!=='3d';
    const needsLifeMigration=!state.roomLife||!state.settings?.ambient;
    const needsBookMigration=!state.roomBooksVersion;
    const needsAtmosphereMigration=!state.settings?.atmosphere;
    const needsReadingMigration=!state.readingStats;state.readingStats=normalizeReadingStats(state.readingStats);
    const needsPersonalMigration=!state.photos||!state.cinema||!state.room3d?.items?.['room-tv'];state.photos=normalizePhotos(state.photos);state.cinema=normalizeCinema(state.cinema);
    const needsProfileMigration=!state.profile;state.profile=normalizeProfile(state.profile);
    let needsBrandMigration=false;
    for(const book of state.books){
      if(/^demo-\d+$/.test(book.id)&&book.author==='阅读小屋 · 原创示例'){
        book.author=BRAND_NAME+' · 原创示例';needsBrandMigration=true;
      }
    }
    if(state.room3d&&state.room3d.version!==5&&!state.room3dBeforeCollision)state.room3dBeforeCollision=structuredClone(state.room3d);
    state.room3d=normalizeRoom3D(state.room3d);
    state.settings ||= {light:100,lastBook:state.books[0]?.id||''};
    if(!Number.isFinite(state.settings.light))state.settings.light=100;
    state.settings.roomView='3d';
    state.settings.atmosphere=normalizeAtmosphere(state.settings.atmosphere);
    reconcileRoomBooks(state);
    state.roomLife=normalizeRoomLife(state.roomLife);
    audio=createMusicAudio(state.settings.ambient,onAudioChange,toast,{mode:state.settings.musicPlaybackMode,resume:state.settings.musicResume});
    const rememberedAmbient=audio.preference();state.settings.ambient={track:rememberedAmbient.track,volume:rememberedAmbient.volume};
    state.version=9;
    if(needsShelfMigration||needsRoomMigration||needsBrandMigration||needsLifeMigration||needsBookMigration||needsAtmosphereMigration||needsProfileMigration||needsReadingMigration||needsPersonalMigration)await persist();
    route=account.user&&!account.local||account.local||isNativeApp||localStorage.getItem('reading-cottage-login')==='yes'?requestedEntry():'account';
    if(route==='home'&&new URLSearchParams(location.search).get('view')==='reader'&&state.books.some(book=>book.id===state.settings.lastBook)){
      activeBook=state.settings.lastBook;route='reader';
    }
    render();
  }catch(error){
    throw error;
  }
}
export const ready=init();
