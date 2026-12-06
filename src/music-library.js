import {musicRequest} from './music-client.js';
import {isNativeApp} from './platform.js';
import {shareMusicLoginQR} from './native-sources.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const newMusicLibrary=()=>({user:null,playlists:[],playlist:null,tracks:[],more:false,total:0,nextOffset:0,tab:'netease'});
export function mountMusicLibrary(root,{model,audio,onNotice}){
  let disposed=false,serial=0,busy=false,error='',qr=null,qrState='',timer=null,aborter=null,qrExpiry=0,pollFailures=0;
  const resumableStates=['waiting','confirm','reconnecting','retry'];
  const button=(action,text,extra='')=>'<button type="button" data-music-action="'+action+'" '+extra+'>'+text+'</button>';
  const art=(url)=>url?'<img src="'+esc(url)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'<span class="ncm-cover-empty" aria-hidden="true">♫</span>';
  function draw(){if(disposed)return;const connected=!!model.user;
    root.innerHTML='<div class="ncm-library">'+(connected?'<div class="ncm-account"><span>'+esc(model.user.name)+'</span>'+button('disconnect','断开')+'</div>':'')+
      (error?'<p class="ncm-error" role="alert">'+esc(error)+'</p>':'')+
      (!connected?'<div class="ncm-connect">'+(qr?'<img class="ncm-qr" src="'+esc(qr)+'" alt="网易云音乐登录二维码"><p role="status">'+({waiting:isNativeApp?'在网易云扫一扫中，从相册识别二维码':'用网易云音乐 App 扫码',confirm:'请在网易云中确认登录',reconnecting:'正在恢复连接…',retry:'可继续检查登录，无需重新扫码',expired:'二维码已过期',error:'连接中断，请重试'}[qrState]||'正在连接…')+'</p>'+(qrState==='retry'?button('retry-login','重试连接','class="pill-btn strong"'):['expired','error'].includes(qrState)?button('connect','重新生成二维码','class="pill-btn strong"'):(isNativeApp?button('share-qr','保存登录二维码','class="pill-btn"'):'<small>二维码仅用于本次连接</small>')):'<span class="ncm-record" aria-hidden="true">♫</span><h3>把你的歌单带进书房</h3><p>连接后，选择自己的网易云歌单。</p>'+button('connect',busy?'正在连接…':'连接网易云音乐','class="pill-btn strong" '+(busy?'disabled':''))+'<small>'+(isNativeApp?'登录凭据保存在这台 iPhone 的钥匙串中':'社区接口 · 登录状态仅保留在本次本机服务中')+'</small>')+'</div>':
        '<div class="ncm-list-head">'+(model.playlist?button('back','‹ 我的歌单'):'<h3>我的歌单</h3>')+button('refresh','刷新',busy?'disabled':'')+'</div>'+
        (model.playlist?'<h4 class="ncm-playlist-name">'+esc(model.playlist.name)+'</h4>':'')+
        '<div class="ncm-list">'+(model.playlist?model.tracks.map(s=>button('play',art(s.cover)+'<span><strong>'+esc(s.name)+'</strong><small>'+esc(s.artist)+'</small></span><span class="ncm-track-state" aria-hidden="true">▷</span>','class="ncm-track" data-id="'+esc(s.id)+'" aria-label="播放 '+esc(s.name)+'"')).join(''):model.playlists.map(p=>button('playlist',art(p.cover)+'<span><strong>'+esc(p.name)+'</strong><small>'+p.count+' 首</small></span><span aria-hidden="true">›</span>','class="ncm-playlist" data-id="'+esc(p.id)+'"')).join(''))+'</div>'+
        (busy?'<p class="ncm-empty" role="status">正在加载…</p>':!(model.playlist?model.tracks:model.playlists).length?'<p class="ncm-empty">'+(error?'暂时无法加载，请重试。':model.playlist?'这个歌单还没有歌曲':'还没有歌单')+'</p>':'')+
        (model.more?button('more','加载更多','class="ncm-more" '+(busy?'disabled':'')):'')+(error?button('refresh','重试','class="ncm-more" '+(busy?'disabled':'')):'')
      )+'</div>';sync();
  }
  function sync(){const sound=audio.state();root.querySelectorAll('.ncm-track').forEach(row=>{const active=sound.source==='netease'&&row.dataset.id===sound.id;row.classList.toggle('active',active);row.setAttribute('aria-pressed',String(active));row.querySelector('.ncm-track-state').textContent=active?(sound.loading?'…':sound.playing?'Ⅱ':'▷'):'▷';});}
  async function run(operation,{loginCheck=false}={}){if(busy)return;busy=true;error='';const current=++serial;aborter=new AbortController();draw();try{await operation(aborter.signal);}catch(e){if(disposed||current!==serial)return;
      const interrupted=['source_network','source_timeout','busy'].includes(e.code)||e.name==='AbortError';
      if(loginCheck&&qr&&interrupted){
        // Switching to the provider app may interrupt the foreground request.
        // Keep its QR/session and resume only when Barden is visible again.
        if(!document.hidden)pollFailures++;
        qrState=Date.now()>=qrExpiry?'expired':document.hidden||pollFailures<3?'reconnecting':'retry';
        error=qrState==='retry'?e.message:'';
      }else{
        error=e.message;
        if(e.code==='login_required'){model.user=null;model.playlists=[];model.tracks=[];model.playlist=null;audio.resetOnline();}
        if(qr)qrState='error';
      }
      clearTimeout(timer);
    }
    finally{if(!disposed&&current===serial){busy=false;draw();}}}
  async function load(signal,more=false){const result=await musicRequest(model.playlist?'tracks':'playlists',{...(model.playlist?{id:model.playlist.id}:{}),offset:more?model.nextOffset:0},signal);if(disposed)return;
    const key=model.playlist?'tracks':'playlists';model[key]=more?[...model[key],...result.items.filter(item=>!model[key].some(old=>old.id===item.id))]:result.items;model.nextOffset=result.nextOffset??(model.playlist?(more?model.nextOffset:0)+50:model[key].length);model.more=!!result.more;model.total=result.total||0;if(model.playlist)audio.extendQueue(model.tracks,model.playlist.id);}
  function schedule(){clearTimeout(timer);if(disposed||document.hidden||!qr||!['waiting','confirm','reconnecting'].includes(qrState))return;timer=setTimeout(poll,pollFailures>1?5000:2500);}
  async function poll(){
    if(disposed||document.hidden)return;
    if(busy){schedule();return;}
    if(!qr||!resumableStates.includes(qrState))return;
    if(Date.now()>=qrExpiry){qrState='expired';error='';draw();return;}
    await run(async signal=>{const result=await musicRequest('check',{},signal);if(disposed)return;pollFailures=0;if(result.connected){qr=null;model.user=result.user;model.playlist=null;model.playlists=[];await load(signal);}else qrState=result.status;},{loginCheck:true});schedule();
  }
  const onClick=event=>{const node=event.target.closest('[data-music-action]');if(!node||disposed)return;const action=node.dataset.musicAction;
    if(action==='share-qr'){shareMusicLoginQR().catch(e=>onNotice(e.message||'暂时无法保存二维码。'));return;}
    if(action==='play'){const song=model.tracks.find(s=>s.id===node.dataset.id);if(song){const sound=audio.state();if(sound.source==='netease'&&sound.id===song.id)audio.toggle();else audio.start(song,model.tracks,model.playlist.id);}return;}
    if(busy)return;
    if(action==='connect'){clearTimeout(timer);run(async signal=>{const result=await musicRequest('qr',{},signal);if(disposed)return;qr=result.image;qrState='waiting';pollFailures=0;qrExpiry=Date.now()+Math.min(300,Math.max(1,Number(result.expiresIn)||180))*1000;schedule();});}
    if(action==='retry-login'){pollFailures=0;qrState='reconnecting';poll();}
    if(action==='disconnect'){run(async signal=>{await musicRequest('disconnect',{},signal);if(disposed)return;model.user=null;model.playlist=null;model.playlists=[];model.tracks=[];qr=null;audio.resetOnline();});}
    if(action==='playlist'){model.playlist=model.playlists.find(p=>p.id===node.dataset.id);model.tracks=[];model.more=false;run(signal=>load(signal));}
    if(action==='back'){model.playlist=null;model.more=false;run(signal=>load(signal));}
    if(action==='refresh')run(signal=>load(signal));
    if(action==='more')run(signal=>load(signal,true));
  };
  const onVisible=()=>{clearTimeout(timer);if(!document.hidden&&qr&&resumableStates.includes(qrState)){pollFailures=0;poll();}};
  document.addEventListener('visibilitychange',onVisible);
  root.addEventListener('click',onClick);
  run(async signal=>{const status=await musicRequest('status',undefined,signal);if(disposed)return;model.user=status.user;if(status.connected){await musicRequest('verify',{},signal);await load(signal);}else{model.playlist=null;model.playlists=[];model.tracks=[];audio.resetOnline();}});
  return {sync,destroy(){disposed=true;serial++;aborter?.abort();clearTimeout(timer);root.removeEventListener('click',onClick);document.removeEventListener('visibilitychange',onVisible);}};
}
