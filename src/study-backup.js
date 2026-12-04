import {normalizeShelf} from './shelf-layout.js';
import {normalizeRoom3D} from './room-3d-model.js';
import {normalizeRoomLife} from './room-life.js';
import {normalizeReadingStats} from './reading-stats.js';
import {normalizePhotos,normalizeCinema} from './personal-room.js';
import {normalizeAtmosphere} from './room-atmosphere.js';
import {readerSettings} from './reader-model.js';
import {reconcileRoomBooks} from './room-books.js';

export const BACKUP_LIMIT=64*1024*1024;
export const BACKUP_FIELDS=['version','books','notes','highlights','bookmarks','settings','room3d','roomBooksVersion','roomLife','readingStats','profile','photos','cinema','shelf'];
const preferenceKeys=['light','lastBook','roomView','room3DCamera','reader','atmosphere','ambient','musicPlaybackMode','musicResume'];
const forbidden=new Set(['__proto__','constructor','prototype']);
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function checkTree(value,depth=0){
  if(depth>80)throw Error('备份结构过于复杂，无法安全读取。');
  if(value===null||['string','boolean'].includes(typeof value))return;
  if(typeof value==='number'&&Number.isFinite(value))return;
  if(typeof value!=='object'||(!Array.isArray(value)&&Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null))throw Error('备份中包含不支持的数据。');
  for(const [key,item] of Object.entries(value)){if(forbidden.has(key))throw Error('备份结构无效。');checkTree(item,depth+1);}
}
function records(value,label,limit){
  if(!Array.isArray(value)||value.length>limit)throw Error(label+'数据无效或数量过多。');
  const ids=new Set();for(const item of value){if(!object(item)||typeof item.id!=='string'||!item.id||item.id.length>256||forbidden.has(item.id)||ids.has(item.id))throw Error(label+'中有无效或重复记录。');ids.add(item.id);}
  return value;
}
function contentNodes(nodes){
  if(!Array.isArray(nodes))throw Error('备份中的图书排版数据无效。');
  for(const node of nodes){if(!object(node)||typeof node.tag!=='string'||(node.tag==='text'&&typeof node.text!=='string'))throw Error('备份中的图书排版数据无效。');if(node.children!==undefined)contentNodes(node.children);}
}
function location(value,book){return object(value)&&Number.isInteger(value.chapter)&&value.chapter>=0&&value.chapter<book.chapters.length&&Number.isInteger(value.offset)&&value.offset>=0;}
function studyData(input){
  const data=Object.fromEntries(BACKUP_FIELDS.filter(k=>Object.hasOwn(input,k)).map(k=>[k,input[k]]));
  data.settings=Object.fromEntries(preferenceKeys.filter(k=>Object.hasOwn(input.settings||{},k)).map(k=>[k,input.settings[k]]));
  return data;
}
export function makeStudyBackup(state,{date=new Date(),appVersion=''}={}){
  // Whitelist state/preferences: account sessions and connection credentials
  // never belong in a portable study archive.
  const data=studyData(state);
  const text=JSON.stringify({format:'barden-study',formatVersion:1,createdAt:date.toISOString(),appVersion,data},(key,value)=>{if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null)throw Error('书房中有暂不支持导出的文件，请保留当前数据。');return value;});
  if(new Blob([text]).size>BACKUP_LIMIT)throw Error('这份书房超过 64 MB，暂时无法导出为单个备份。');
  return {text,filename:'Barden-'+date.toISOString().slice(0,10)+'.barden.json'};
}
export function parseStudyBackup(text){
  if(typeof text!=='string'||text.length>BACKUP_LIMIT||new Blob([text]).size>BACKUP_LIMIT)throw Error('备份文件不能超过 64 MB。');
  let file;try{file=JSON.parse(text);}catch{throw Error('文件不完整或不是有效的 Barden 备份。');}
  if(file?.format!=='barden-study'||file.formatVersion!==1||!object(file.data))throw Error('请选择 Barden 导出的书房备份。');
  checkTree(file.data);
  const data=studyData(file.data);
  if(!Number.isInteger(data.version)||data.version>9||data.version<9)throw Error('这份备份的版本暂不支持，请使用相同或更新版本的 Barden。');
  records(data.books,'图书',10000);records(data.notes,'笔记',100000);records(data.highlights||=[],'摘录',100000);records(data.bookmarks||=[],'书签',100000);
  for(const book of data.books){
    if(typeof book.title!=='string'||!book.title.trim()||typeof book.author!=='string'||!Array.isArray(book.chapters)||!book.chapters.length||book.chapters.length>50000||book.chapters.some(c=>!object(c)||typeof c.text!=='string'||typeof c.title!=='string'))throw Error('备份中的图书内容不完整，未恢复任何数据。');
    if(book.cover!==undefined&&typeof book.cover!=='string'||book.location!==undefined&&!location(book.location,book))throw Error('备份中的图书信息或阅读位置无效。');
    if(book.epub){
      const epub=book.epub;if(!object(epub)||!object(epub.images)||!object(epub.notes)||!object(epub.targets)||!Array.isArray(epub.toc))throw Error('备份中的 EPUB 内容不完整。');
      if(Object.values(epub.images).some(v=>typeof v!=='string')||Object.values(epub.targets).some(v=>!location(v,book))||epub.toc.some(v=>!location(v,book)||typeof v.title!=='string'))throw Error('备份中的图书目录或插图无效。');
      for(const note of Object.values(epub.notes)){if(!object(note)||typeof note.text!=='string')throw Error('备份中的图书注释无效。');contentNodes(note.content);}
    }
    for(const chapter of book.chapters)if(chapter.content!==undefined)contentNodes(chapter.content);
  }
  for(const note of data.notes)if(typeof note.body!=='string'||typeof note.title!=='string'||typeof note.bookId!=='string'||note.quote!==undefined&&typeof note.quote!=='string')throw Error('备份中的笔记内容不完整。');
  for(const item of [...data.highlights,...data.bookmarks])if(typeof item.bookId!=='string')throw Error('备份中的阅读标记无效。');
  for(const field of ['settings','room3d','roomLife','readingStats','profile','photos','cinema'])if(!object(data[field]))throw Error('备份缺少完整的书房数据。');
  data.settings.light=Math.max(20,Math.min(100,Number(data.settings.light)||100));
  data.settings.roomView='3d';data.settings.reader=readerSettings(data.settings.reader||{});data.settings.atmosphere=normalizeAtmosphere(data.settings.atmosphere);
  const ambient=data.settings.ambient||{};data.settings.ambient={track:typeof ambient.track==='string'?ambient.track:'',volume:Math.max(0,Math.min(1,Number(ambient.volume)||0))};
  data.room3d=normalizeRoom3D(data.room3d);reconcileRoomBooks(data);data.roomLife=normalizeRoomLife(data.roomLife);data.readingStats=normalizeReadingStats(data.readingStats);
  data.shelf=normalizeShelf(data.shelf,data.books);
  data.photos=normalizePhotos(data.photos);data.cinema=normalizeCinema(data.cinema);
  const p=data.profile;data.profile={name:typeof p.name==='string'?p.name.trim().slice(0,24)||'读者':'读者',bio:typeof p.bio==='string'?p.bio.slice(0,80):'',avatar:typeof p.avatar==='string'&&/^data:image\/(png|jpeg|webp);base64,/.test(p.avatar)&&p.avatar.length<2*1024*1024?p.avatar:''};
  return {data,createdAt:Number.isFinite(Date.parse(file.createdAt))?file.createdAt:'',counts:{books:data.books.length,notes:data.notes.length,photos:Object.keys(data.photos).length+data.shelf.decor.filter(item=>item.photo).length,days:Object.keys(data.readingStats.days).length}};
}
