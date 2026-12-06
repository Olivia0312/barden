import {createAmbientAudio} from './ambient-audio.js';
import {musicRequest} from './music-client.js';
import {MusicOrder} from './music-order.js';

export function createMusicAudio(preference={},onChange=()=>{},onNotice=()=>{},options={}){
  const request=options.request||musicRequest;
  const order=new MusicOrder(options.mode);let playlistKey='';
  let source='ambient',item=null,queue=[],index=-1,loading=false,error='',generation=0,pending=null,urlAt=0,destroyed=false;
  const remembered=options.resume;
  if(remembered?.source==='netease'&&/^[0-9]+$/.test(String(remembered.id))&&typeof remembered.name==='string'){
    item={id:String(remembered.id),name:remembered.name.slice(0,300),artist:typeof remembered.artist==='string'?remembered.artist.slice(0,300):'',cover:typeof remembered.cover==='string'&&remembered.cover.startsWith('https://')?remembered.cover:''};
    source='netease';order.reset([item],item.id);queue=order.items;index=0;
  }
  const media=new Audio();media.preload='none';media.volume=Number.isFinite(preference.volume)?preference.volume:.4;
  const ambient=createAmbientAudio(preference,()=>{if(source==='ambient')emit();});
  const state=()=>source==='ambient'?{...ambient.state(),source,mode:order.mode}:{source,mode:order.mode,canPrevious:order.canPrevious,canNext:order.canNext,track:item?.name||'',artist:item?.artist||'',cover:item?.cover||'',id:item?.id||'',volume:ambient.state().volume,playing:!media.paused&&!media.ended&&!loading,loading,error,queueIndex:index,queueLength:queue.length};
  function emit(){if(!destroyed)onChange(state());}
  function cancel(){generation++;pending?.abort();pending=null;loading=false;}
  function publish(){
    if(!('mediaSession' in navigator)||!item)return;
    try{navigator.mediaSession.metadata=new MediaMetadata({title:item.name,artist:item.artist,album:'Barden · 网易云音乐',artwork:item.cover?[{src:item.cover}]:[]});}catch{}
  }
  async function start(next,list,key=''){
    if(list){order.reset(list,next.id);playlistKey=key;}queue=order.items;
    cancel();const ticket=generation;source='netease';ambient.pause();media.pause();media.removeAttribute('src');media.load();
    item=next;queue=order.items;index=order.index;error='';loading=true;urlAt=0;emit();publish();
    pending=new AbortController();
    try{
      const result=await request('play',{id:item.id},pending.signal);if(ticket!==generation)return;
      media.src=result.url;urlAt=Date.now();await media.play();if(ticket!==generation)return;loading=false;emit();
    }catch(e){if(ticket!==generation)return;loading=false;error=e.name==='NotAllowedError'?'点播放继续听':e.message||'这首歌播放失败，请重试。';emit();onNotice(error);}
    finally{if(ticket===generation)pending=null;}
  }
  async function toggle(){
    if(source==='ambient')return ambient.toggle();
    if(!media.paused||loading){pause();return;}
    if(!item)return;
    if(!media.getAttribute('src')||Date.now()-urlAt>10*60*1000)return start(item);
    error='';try{await media.play();emit();}catch{error='播放未能开始，请重试。';emit();onNotice(error);}
  }
  function pause(){cancel();if(source==='ambient')ambient.pause();else{media.pause();emit();}}
  async function step(delta,ended=false){const next=order.move(delta,{ended});if(next)await start(next);else emit();}
  async function play(track,volume){cancel();media.pause();media.removeAttribute('src');media.load();source='ambient';item=null;error='';if('mediaSession' in navigator)navigator.mediaSession.metadata=null;await ambient.play(track,volume??ambient.state().volume);}
  function resetOnline(){if(source==='netease'){cancel();media.pause();media.removeAttribute('src');media.load();source='ambient';item=null;queue=[];index=-1;error='';emit();}if('mediaSession' in navigator)navigator.mediaSession.metadata=null;}
  media.addEventListener('playing',()=>{if(source==='netease'){loading=false;error='';emit();}});
  media.addEventListener('waiting',()=>{if(source==='netease'&&!media.paused){loading=true;emit();}});
  media.addEventListener('pause',()=>{if(source==='netease')emit();});
  media.addEventListener('ended',()=>{if(source==='netease')step(1,true);});
  media.addEventListener('error',()=>{if(source==='netease'&&media.getAttribute('src')){loading=false;error='音频未能加载，请点击播放重试。';urlAt=0;emit();}});
  if('mediaSession' in navigator){for(const [action,handler] of Object.entries({play:()=>toggle(),pause:()=>pause(),nexttrack:()=>step(1),previoustrack:()=>step(-1)})){try{navigator.mediaSession.setActionHandler(action,handler);}catch{}}}
  return {state,play,pause,toggle,start,step,resetOnline,setMode(mode){order.setMode(mode);emit();},extendQueue(items,key){if(source==='netease'&&key===playlistKey){order.extend(items);queue=order.items;emit();}},preference:()=>ambient.state(),resumePreference:()=>source==='netease'&&item?{source,id:item.id,name:item.name,artist:item.artist||'',cover:item.cover||''}:null,setVolume(value){const volume=Math.min(1,Math.max(0,Number(value)||0));media.volume=volume;ambient.setVolume(volume);if(source!=='ambient')emit();},destroy(){destroyed=true;cancel();media.pause();media.removeAttribute('src');media.load();ambient.destroy();}};
}
