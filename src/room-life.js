import {readerSettings,migrateReading,readingChapters,clampLocation} from './reader-model.js';
import {normalizeAtmosphere,sameAtmosphere} from './room-atmosphere.js';
export const AMBIENT_TRACKS=['雨落窗边','午后钢琴','林间风声'];
export const THEMES={paper:'暖纸',white:'素白',sage:'浅绿',night:'夜读'};
export const PIN_LIMIT=6;
export const DEFAULT_SCENES=[
  {id:'rainy-night',name:'雨夜',light:35,track:'雨落窗边',volume:.45,theme:'night'},
  {id:'sunny-afternoon',name:'午后',light:90,track:'午后钢琴',volume:.3,theme:'paper'}
].map(normalizeScene);
export function normalizeScene(value={}){
  return {id:typeof value.id==='string'?value.id:'',name:String(value.name||'我的时光').trim().slice(0,16)||'我的时光',
    light:Math.min(100,Math.max(20,Number.isFinite(value.light)?value.light:80)),track:AMBIENT_TRACKS.includes(value.track)?value.track:'',
    volume:Math.min(1,Math.max(0,Number.isFinite(value.volume)?value.volume:.4)),theme:Object.hasOwn(THEMES,value.theme)?value.theme:'paper',
    atmosphere:normalizeAtmosphere(value.atmosphere||(value.id==='rainy-night'?{mode:'manual',hour:22,weather:'rain'}:value.id==='sunny-afternoon'?{mode:'manual',hour:14}:{}))};
}
export function normalizeRoomLife(value={}){
  const scenes=Array.isArray(value.scenes)?value.scenes.map(normalizeScene).filter((s,i,a)=>s.id&&a.findIndex(x=>x.id===s.id)===i):structuredClone(DEFAULT_SCENES);
  const pins=Array.isArray(value.pins)?value.pins.filter((p,i,a)=>p&&typeof p.id==='string'&&['note','highlight'].includes(p.kind)&&typeof p.sourceId==='string'&&a.findIndex(x=>x.id===p.id||x.kind===p.kind&&x.sourceId===p.sourceId)===i).slice(0,PIN_LIMIT):[];
  return {scenes,pins,activeSceneId:scenes.some(s=>s.id===value.activeSceneId)?value.activeSceneId:''};
}
export function currentSceneValues(state){return normalizeScene({light:state.settings.light,theme:readerSettings(state.settings.reader).theme,atmosphere:state.settings.atmosphere,...state.settings.ambient});}
export function sceneMatches(scene,state){const v=currentSceneValues(state);return ['light','track','volume','theme'].every(k=>scene[k]===v[k])&&sameAtmosphere(scene.atmosphere,v.atmosphere);}
export function applyScene(state,scene){
  const value=normalizeScene(scene);state.settings.light=value.light;state.settings.reader={...readerSettings(state.settings.reader),theme:value.theme};
  state.settings.ambient={track:value.track,volume:value.volume};state.settings.atmosphere=structuredClone(value.atmosphere);state.roomLife.activeSceneId=value.id;return value;
}
export function resumeBook(state){return state.books.find(b=>b.id===state.settings.lastBook)||[...state.books].sort((a,b)=>(b.lastRead||0)-(a.lastRead||0))[0]||null;}
export function sourceItem(state,kind,id){return (kind==='note'?state.notes:state.highlights).find(s=>s.id===id);}
export function isPinned(state,kind,id){return state.roomLife.pins.some(p=>p.kind===kind&&p.sourceId===id);}
export function pinSource(state,kind,id,newId){
  if(isPinned(state,kind,id))return {ok:true,existing:true};
  if(state.roomLife.pins.length>=PIN_LIMIT)return {ok:false,message:'纸片墙最多贴 6 张，先取下一张吧'};
  const source=sourceItem(state,kind,id);if(!source)return {ok:false,message:'这张纸片已经不存在了'};
  const book=state.books.find(b=>b.id===source.bookId);if(book)migrateReading(book,state.highlights,state.notes);
  state.roomLife.pins.push({id:newId,kind,sourceId:id,snapshot:structuredClone({...source,bookTitle:book?.title||source.bookTitle||''})});
  return {ok:true,existing:false};
}
export function pinView(state,pin){
  const source=sourceItem(state,pin.kind,pin.sourceId)||pin.snapshot||{},book=state.books.find(b=>b.id===source.bookId);
  if(book&&!source.anchor)migrateReading(book,state.highlights,state.notes);
  const a=source.anchor,chapters=book?readingChapters(book):null;
  const valid=!!chapters&&Number.isInteger(a?.chapter)&&a.chapter>=0&&a.chapter<chapters.length&&Number.isInteger(a.start)&&a.start>=0&&a.start<=chapters[a.chapter].text.length;
  const location=valid?clampLocation(chapters,{chapter:a.chapter,offset:a.start}):null;
  return {id:pin.id,kind:pin.kind,sourceId:pin.sourceId,title:source.title||(pin.kind==='highlight'?'摘录':'一张纸片'),quote:source.quote||'',body:source.body||'',
    bookTitle:book?.title||source.bookTitle||pin.snapshot?.bookTitle||'',bookId:book?.id||'',anchor:valid?{...a}:null,location,
    live:!!sourceItem(state,pin.kind,pin.sourceId),missingBook:!!source.bookId&&!book};
}
