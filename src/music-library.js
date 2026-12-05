import {musicRequest} from './music-client.js';
import {isNativeApp} from './platform.js';
import {shareMusicLoginQR} from './native-sources.js';
import {webDeployment} from './deployment.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const newMusicLibrary=()=>({user:null,playlists:[],playlist:null,tracks:[],more:false,total:0,nextOffset:0,tab:'netease'});
function verificationView(value){
  if(value?.expired)return {expired:true};
  try{
    if(typeof value.url!=='string'||value.url.length>8192||/[\x00-\x20\x7f\\]/.test(value.url))return null;
    const url=new URL(value.url);
    const kind=url.pathname==='/st/user-new/phoneReuse/index.html'?'account':'challenge';
    if(url.protocol!=='https:'||url.hostname!=='st.music.163.com'||!['/encrypt-pages','/st/user-new/phoneReuse/index.html'].includes(url.pathname)||url.port||url.username||url.password||url.hash)return null;
    const expiresAt=Number(value.expiresAt);if(!Number.isFinite(expiresAt))return null;
    if(expiresAt<=Date.now())return {expired:true};
    return {url:value.url,kind,expiresAt,image:/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value.image||'')?value.image:''};
  }catch{return null;}
}
export function mountMusicLibrary(root,{model,audio,onNotice}){
  let disposed=false,serial=0,busy=false,error='',failureCode='',qr=null,qrState='',pending=false,verification=null,timer=null,aborter=null;
  let loginMode=isNativeApp?'qr':'sms',phone='',captcha='',smsSent=false,smsNotice='',resendAt=0;
  const button=(action,text,extra='')=>'<button type="button" data-music-action="'+action+'" '+extra+'>'+text+'</button>';
  const art=(url)=>url?'<img src="'+esc(url)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'<span class="ncm-cover-empty" aria-hidden="true">♫</span>';
  const smsMessage=value=>value==='accepted'?'网易云已受理，请留意短信':'短信请求已提交，暂未确认发送结果';
  function smsRemaining(){return Math.max(0,Math.ceil((resendAt-Date.now())/1000));}
  function smsForm(){
    const remaining=smsRemaining();
    return '<h3>手机号登录</h3><form class="ncm-sms-form"><label for="ncm-phone">手机号</label><div class="ncm-phone-field"><span>+86</span><input id="ncm-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="11" placeholder="中国大陆手机号" value="'+esc(phone)+'" '+(busy?'disabled':'')+' required></div><label for="ncm-captcha">短信验证码</label><div class="ncm-code-field"><input id="ncm-captcha" name="captcha" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="输入验证码" value="'+esc(captcha)+'" '+(busy?'disabled':'')+' required>'+button('sms-send',remaining?remaining+' 秒后重发':'获取验证码',(busy||remaining?'disabled':'')+' class="ncm-send-code"')+'</div>'+(smsNotice?'<p class="ncm-sms-notice" role="status">'+esc(smsNotice)+'</p>':'')+'<button type="submit" class="pill-btn strong" '+(busy?'disabled':'')+'>'+(busy?'正在连接…':'登录并连接')+'</button><small>验证码由网易云发送，仅用于本次登录</small></form>';
  }
  function connection(){
    const disabled=busy?'disabled':'';
    if(verification){
      if(verification.expired||Date.now()>=verification.expiresAt)return '<h3>验证已过期</h3><p>重新连接，获取新的验证入口。</p>'+button('connect','重新连接','class="pill-btn strong" '+disabled);
      return '<h3>'+(verification.kind==='account'?'账号安全验证':'安全验证')+'</h3><p>'+(verification.kind==='account'?'在网易云官方页面按提示确认账号。<br>也可用网易云 App 扫描下方二维码。':'用网易云音乐 App 扫描下方二维码，<br>完成验证后回到这里。')+'</p>'+(verification.image?'<img class="ncm-qr" src="'+esc(verification.image)+'" alt="网易云安全验证二维码">':'')+'<div class="ncm-verification-actions"><a class="pill-btn" href="'+esc(verification.url)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">打开网易云验证页 ↗</a>'+button('resume-verification',busy?'正在确认…':'已完成，继续连接','class="pill-btn strong" '+disabled)+(verification.image?'<a class="ncm-save-qr" href="'+esc(verification.image)+'" download="netease-verification.png">保存二维码</a>':'')+'</div>';
    }
    if(failureCode==='source_verification')return '<h3>需要安全验证</h3><p>暂未获取到可用的验证入口。</p>'+button('connect','重新连接','class="pill-btn strong" '+disabled);
    if(failureCode==='source_login_restricted')return '<h3>暂时无法登录</h3><p>这次登录未获网易云允许，<br>重复发送短信不能确认问题已解决。</p>'+button('connect','返回登录','class="pill-btn" '+disabled);
    if(pending)return '<span class="ncm-record" aria-hidden="true">♫</span><h3>'+ (loginMode==='sms'?'登录已确认':'扫码已确认') +'</h3><p>账号资料尚未载入，可稍后继续连接。</p>'+button('retry','继续连接','class="pill-btn strong" '+disabled);
    if(loginMode==='sms')return smsForm();
    if(qr&&failureCode==='source_restricted')return '<span class="ncm-record" aria-hidden="true">♫</span><h3>暂时无法连接</h3>'+button('retry','重试连接','class="pill-btn strong" '+disabled);
    if(qr)return '<img class="ncm-qr" src="'+esc(qr)+'" alt="网易云音乐登录二维码"><p role="status">'+({waiting:isNativeApp?'在网易云扫一扫中，从相册识别二维码':'用网易云音乐 App 扫码',confirm:'请在网易云中确认登录',expired:'二维码已过期',error:'连接中断，请稍后重试'}[qrState]||'正在连接…')+'</p>'+(qrState==='expired'?button('connect','重新生成二维码','class="pill-btn strong" '+disabled):qrState==='error'?button('retry','重试连接','class="pill-btn strong" '+disabled):isNativeApp?button('share-qr','保存登录二维码','class="pill-btn"'):'<small>二维码仅用于本次连接</small>');
    return '<span class="ncm-record" aria-hidden="true">♫</span><h3>把你的歌单带进书房</h3><p>连接后，选择自己的网易云歌单。</p>'+button('connect',busy?'正在连接…':'连接网易云音乐','class="pill-btn strong" '+disabled)+'<small>'+(isNativeApp?'登录凭据保存在这台 iPhone 的钥匙串中':webDeployment?'社区接口 · 连接可能受网易云平台限制':'社区接口 · 登录状态仅保留在本次本机服务中')+'</small>';
  }
  function draw(){if(disposed)return;const connected=!!model.user;
    root.innerHTML='<div class="ncm-library">'+(connected?'<div class="ncm-account"><span>'+esc(model.user.name)+'</span>'+button('disconnect','断开')+'</div>':'')+
      (error?'<p class="ncm-error" role="alert">'+esc(error)+'</p>':'')+
      (!connected||verification||failureCode==='source_verification'?'<div class="ncm-connect">'+connection()+(!isNativeApp&&!model.user?button(loginMode==='sms'?'mode-qr':'mode-sms',loginMode==='sms'?'使用扫码登录':'使用短信验证码登录','class="ncm-login-switch" '+(busy?'disabled':'')):'')+'</div>':
        '<div class="ncm-list-head">'+(model.playlist?button('back','‹ 我的歌单'):'<h3>我的歌单</h3>')+button('refresh','刷新',busy?'disabled':'')+'</div>'+
        (model.playlist?'<h4 class="ncm-playlist-name">'+esc(model.playlist.name)+'</h4>':'')+
        '<div class="ncm-list">'+(model.playlist?model.tracks.map(s=>button('play',art(s.cover)+'<span><strong>'+esc(s.name)+'</strong><small>'+esc(s.artist)+'</small></span><span class="ncm-track-state" aria-hidden="true">▷</span>','class="ncm-track" data-id="'+esc(s.id)+'" aria-label="播放 '+esc(s.name)+'"')).join(''):model.playlists.map(p=>button('playlist',art(p.cover)+'<span><strong>'+esc(p.name)+'</strong><small>'+p.count+' 首</small></span><span aria-hidden="true">›</span>','class="ncm-playlist" data-id="'+esc(p.id)+'"')).join(''))+'</div>'+
        (busy?'<p class="ncm-empty" role="status">正在加载…</p>':!(model.playlist?model.tracks:model.playlists).length?'<p class="ncm-empty">'+(error?'暂时无法加载，请重试。':model.playlist?'这个歌单还没有歌曲':'还没有歌单')+'</p>':'')+
        (model.more?button('more','加载更多','class="ncm-more" '+(busy?'disabled':'')):'')+(error?button('refresh','重试','class="ncm-more" '+(busy?'disabled':'')):'')
      )+'</div>';sync();
  }
  function sync(){const sound=audio.state();root.querySelectorAll('.ncm-track').forEach(row=>{const active=sound.source==='netease'&&row.dataset.id===sound.id;row.classList.toggle('active',active);row.setAttribute('aria-pressed',String(active));row.querySelector('.ncm-track-state').textContent=active?(sound.loading?'…':sound.playing?'Ⅱ':'▷'):'▷';});}
  async function run(operation){if(busy)return;busy=true;error='';const current=++serial;aborter=new AbortController();draw();try{await operation(aborter.signal);failureCode='';}catch(e){if(disposed||current!==serial)return;failureCode=e.code||'';if(e.retryAfter)resendAt=Date.now()+e.retryAfter*1000;if(e.code==='sms_invalid')captcha='';if(e.code==='sms_expired'){smsSent=false;captcha='';verification=null;}if(e.verification!==undefined)verification=verificationView(e.verification);if(e.code==='verification_expired')verification={expired:true};error=webDeployment&&e.code==='source_restricted'?'网易云暂时拒绝了当前网页的连接。请稍后重试，或先使用环境音。':e.message;if(e.pending){pending=true;qr=null;}if(e.code==='login_required'){pending=false;qr=null;verification=null;model.user=null;model.playlists=[];model.tracks=[];model.playlist=null;audio.resetOnline();}if(qr||pending||verification){qrState='error';clearTimeout(timer);}}
    finally{if(!disposed&&current===serial){busy=false;draw();}}}
  async function load(signal,more=false){const result=await musicRequest(model.playlist?'tracks':'playlists',{...(model.playlist?{id:model.playlist.id}:{}),offset:more?model.nextOffset:0},signal);if(disposed)return;
    const key=model.playlist?'tracks':'playlists';model[key]=more?[...model[key],...result.items.filter(item=>!model[key].some(old=>old.id===item.id))]:result.items;model.nextOffset=result.nextOffset??(model.playlist?(more?model.nextOffset:0)+50:model[key].length);model.more=!!result.more;model.total=result.total||0;if(model.playlist)audio.extendQueue(model.tracks,model.playlist.id);}
  function schedule(){clearTimeout(timer);if(disposed||verification||!qr||!['waiting','confirm'].includes(qrState))return;timer=setTimeout(poll,2500);}
  async function accept(result,signal){if(disposed)return;verification=null;if(result.sent){loginMode='sms';smsSent=true;captcha='';qr=null;pending=false;smsNotice=smsMessage(result.acknowledgement);resendAt=Date.now()+(result.retryAfter||60)*1000;return;}if(result.connected){captcha='';phone='';smsSent=false;pending=false;qr=null;model.user=result.user;model.playlist=null;model.playlists=[];await load(signal);}else{if(result.image){loginMode='qr';qr=result.image;pending=false;}qrState=result.status;if(qrState==='expired'){pending=false;if(!qr)error='连接已过期，请重新扫码。';}}}
  async function poll(){if(disposed||verification||busy){schedule();return;}await run(async signal=>accept(await musicRequest('check',{},signal),signal));schedule();}
  const onClick=event=>{const node=event.target.closest('[data-music-action]');if(!node||disposed)return;const action=node.dataset.musicAction;
    if(action==='share-qr'){shareMusicLoginQR().catch(e=>onNotice(e.message||'暂时无法保存二维码。'));return;}
    if(action==='play'){const song=model.tracks.find(s=>s.id===node.dataset.id);if(song){const sound=audio.state();if(sound.source==='netease'&&sound.id===song.id)audio.toggle();else audio.start(song,model.tracks,model.playlist.id);}return;}
    if(busy)return;
    if(action==='mode-sms'||action==='mode-qr'||(action==='connect'&&loginMode==='sms')){clearTimeout(timer);run(async signal=>{await musicRequest('disconnect',{},signal);if(disposed)return;loginMode=action==='mode-qr'?'qr':'sms';qr=null;pending=false;verification=null;captcha='';smsSent=false;smsNotice='';});return;}
    if(action==='sms-send'){if(!/^1[3-9]\d{9}$/.test(phone)){error='请输入正确的中国大陆手机号。';draw();return;}if(smsRemaining())return;run(async signal=>{smsSent=false;captcha='';smsNotice='';await accept(await musicRequest('sms-send',{phone,countrycode:'86'},signal),signal);});return;}
    if(action==='connect'){clearTimeout(timer);run(async signal=>{if(model.user){await musicRequest('disconnect',{},signal);if(disposed)return;model.user=null;audio.resetOnline();}const result=await musicRequest('qr',{},signal);if(disposed)return;verification=null;pending=false;qr=result.image;qrState='waiting';schedule();});}
    if(action==='resume-verification'){clearTimeout(timer);run(async signal=>{await accept(await musicRequest('resume-verification',{},signal),signal);schedule();});}
    if(action==='retry'){clearTimeout(timer);poll();}
    if(action==='disconnect'){run(async signal=>{await musicRequest('disconnect',{},signal);if(disposed)return;model.user=null;model.playlist=null;model.playlists=[];model.tracks=[];pending=false;qr=null;verification=null;audio.resetOnline();});}
    if(action==='playlist'){model.playlist=model.playlists.find(p=>p.id===node.dataset.id);model.tracks=[];model.more=false;run(signal=>load(signal));}
    if(action==='back'){model.playlist=null;model.more=false;run(signal=>load(signal));}
    if(action==='refresh')run(signal=>load(signal));
    if(action==='more')run(signal=>load(signal,true));
  };
  const onInput=event=>{if(event.target.name==='phone'){phone=event.target.value;if(smsSent){smsSent=false;captcha='';smsNotice='';const input=root.querySelector('#ncm-captcha');if(input)input.value='';root.querySelector('.ncm-sms-notice')?.remove();}}if(event.target.name==='captcha')captcha=event.target.value;};
  const onSubmit=event=>{if(!event.target.matches('.ncm-sms-form'))return;event.preventDefault();if(busy)return;
    if(!smsSent){error='请先获取短信验证码。';draw();return;}
    if(!/^\d{4,6}$/.test(captcha)){error='请输入 4 至 6 位短信验证码。';draw();return;}
    run(async signal=>accept(await musicRequest('sms-login',{phone,countrycode:'86',captcha},signal),signal));
  };
  const countdown=setInterval(()=>{const node=root.querySelector('[data-music-action="sms-send"]');if(!node)return;const remaining=smsRemaining();node.textContent=remaining?remaining+' 秒后重发':'获取验证码';node.disabled=busy||remaining>0;},1000);
  root.addEventListener('input',onInput);root.addEventListener('submit',onSubmit);
  const onVisible=()=>{if(!document.hidden&&!verification&&qr&&['waiting','confirm'].includes(qrState)){clearTimeout(timer);poll();}};
  document.addEventListener('visibilitychange',onVisible);
  root.addEventListener('click',onClick);
  run(async signal=>{const status=await musicRequest('status',undefined,signal);if(disposed)return;model.user=status.user;pending=status.pending===true;if(status.sms){loginMode='sms';phone=String(status.sms.phone||'');smsSent=status.sms.sent===true;resendAt=Date.now()+(Number(status.sms.retryAfter)||0)*1000;if(smsSent)smsNotice=smsMessage(status.sms.acknowledgement);}verification=verificationView(status.verification);if(verification)return;if(status.connected){await musicRequest('verify',{},signal);await load(signal);}else{model.playlist=null;model.playlists=[];model.tracks=[];audio.resetOnline();}});
  return {sync,destroy(){disposed=true;serial++;aborter?.abort();clearTimeout(timer);clearInterval(countdown);phone='';captcha='';root.removeEventListener('input',onInput);root.removeEventListener('submit',onSubmit);root.removeEventListener('click',onClick);document.removeEventListener('visibilitychange',onVisible);}};
}
