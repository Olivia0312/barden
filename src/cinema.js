import {parseBilibili,bilibiliPage,bilibiliPlayer,normalizeCinema} from './personal-room.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tv='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="5" width="18" height="13" rx="3"/><path d="M8 22h8M12 18v4M10 9l5 3-5 3Z"/></svg>';
export function cinemaMarkup(){return `<div class="cinema-content" data-cinema>
  <div class="cinema-source"><span><i></i>哔哩哔哩</span><details><summary>播放说明</summary><div><p>B 站账号暂未开放连接，片单保存在本机。</p><p>此处使用 B 站官方播放器。部分会员、付费或限制外嵌的内容需前往 B 站观看。</p></div></details></div>
  <section class="cinema-stage" aria-label="观影区"><div class="cinema-player" data-cinema-player>${tv}<span>给自己留一场电影的时间</span></div><div class="cinema-player-meta" hidden><strong data-cinema-title></strong><button type="button" data-cinema-action="stop" aria-label="关闭播放器">关闭</button></div><p data-player-status class="personal-status" role="status"></p><a class="cinema-origin" hidden target="_blank" rel="noopener noreferrer">在 B 站打开 ↗</a></section>
  <section class="cinema-collection"><div class="cinema-section-head"><h2>我的片单 <small data-cinema-count></small></h2><button type="button" data-cinema-action="add">＋ 添加视频</button></div>
  <form class="cinema-form" hidden><label for="cinema-link">视频链接</label><input id="cinema-link" name="link" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="粘贴 B 站链接或 BV 号" required maxlength="2048"><label for="cinema-name">片名 <span>选填</span></label><input id="cinema-name" name="title" placeholder="为这段影像起个名字" maxlength="80"><p data-form-status class="personal-status" role="status"></p><div><button type="button" data-cinema-action="cancel">取消</button><button class="personal-primary" type="submit">加入片单</button></div></form>
  <div class="cinema-list"></div><p class="personal-status" data-cinema-status role="status"></p></section></div>`;}

export function mountCinema(root,{value,onSave,onPlay}){
  let model=normalizeCinema(value),disposed=false,busy=false,active='',timer=null,editing='';
  const form=root.querySelector('form'),list=root.querySelector('.cinema-list'),player=root.querySelector('[data-cinema-player]'),blank=player.innerHTML;
  const status=root.querySelector('[data-cinema-status]'),formStatus=root.querySelector('[data-form-status]'),playerStatus=root.querySelector('[data-player-status]');
  function listRender(){root.querySelector('[data-cinema-count]').textContent=model.items.length?String(model.items.length):'';
    list.innerHTML=model.items.length?model.items.map(v=>`<article class="cinema-item${v.id===active?' is-open':''}"><button class="cinema-watch" type="button" data-cinema-action="play" data-id="${esc(v.id)}" aria-label="观看${esc(v.title||v.bvid||'av'+v.aid)}"><span class="cinema-ticket">${tv}</span><span><strong>${esc(v.title||v.bvid||(v.episodeId?'剧集 · ep'+v.episodeId:'av'+v.aid))}</strong><small>${v.id===active?'已打开':v.id===model.lastOpened?'上次打开':'Bilibili'}${v.part>1?' · 第 '+v.part+' 集':''}</small></span></button><details class="cinema-item-more"><summary aria-label="片单选项">···</summary><div><button type="button" data-cinema-action="edit" data-id="${esc(v.id)}">编辑</button><button type="button" data-cinema-action="remove" data-id="${esc(v.id)}">移除</button></div></details></article>`).join(''):'<div class="cinema-empty">片单还是空的</div>';
  }
  function lock(value){busy=value;for(const n of root.querySelectorAll('button,input'))n.disabled=busy;}
  async function save(next){lock(true);try{await onSave(next);if(disposed)return false;model=next;listRender();return true;}finally{if(!disposed)lock(false);}}
  function stop(){clearTimeout(timer);active='';player.replaceChildren();player.innerHTML=blank;root.querySelector('.cinema-player-meta').hidden=true;root.querySelector('.cinema-origin').hidden=true;playerStatus.textContent='';listRender();}
  function open(v){
    clearTimeout(timer);active=v.id;onPlay();const iframe=document.createElement('iframe');
    iframe.title=v.title||'B 站官方播放器';iframe.allow='autoplay; fullscreen; encrypted-media; picture-in-picture';iframe.allowFullscreen=true;
    iframe.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation');iframe.referrerPolicy='strict-origin-when-cross-origin';
    playerStatus.textContent='正在打开播放器…';iframe.addEventListener('load',()=>{if(disposed||active!==v.id)return;clearTimeout(timer);playerStatus.textContent='';},{once:true});
    iframe.addEventListener('error',()=>{if(disposed||active!==v.id)return;clearTimeout(timer);playerStatus.textContent='播放器未能打开，请重试或前往 B 站';},{once:true});
    iframe.src=bilibiliPlayer(v);player.replaceChildren(iframe);
    root.querySelector('.cinema-player-meta').hidden=false;root.querySelector('[data-cinema-title]').textContent=v.title||v.bvid||'B 站视频';
    const link=root.querySelector('.cinema-origin');link.href=bilibiliPage(v);link.hidden=false;
    timer=setTimeout(()=>{if(!disposed&&active===v.id)playerStatus.textContent='加载较慢，可以前往 B 站观看';},12000);
    listRender();root.scrollTop=0;
  }
  async function click(event){
    const node=event.target.closest('[data-cinema-action]'),action=node?.dataset.cinemaAction;if(!action||busy)return;status.textContent='';
    const v=model.items.find(v=>v.id===node.dataset.id);
    if(action==='add'||action==='edit'){
      editing=action==='edit'?v?.id||'':'';form.hidden=false;form.elements.link.value=v?bilibiliPage(v):'';form.elements.title.value=v?.title||'';formStatus.textContent='';form.querySelector('[type="submit"]').textContent=editing?'保存修改':'加入片单';form.elements.link.focus();return;
    }
    if(action==='cancel'){form.hidden=true;editing='';return;}
    if(action==='stop'){stop();return;}
    if(!v)return;
    try{
      if(action==='play'){open(v);await save({...model,lastOpened:v.id});}
      if(action==='remove'){if(await save({...model,items:model.items.filter(item=>item.id!==v.id),lastOpened:model.lastOpened===v.id?'':model.lastOpened})){if(active===v.id)stop();if(editing===v.id){form.hidden=true;editing='';}}}
    }catch{if(!disposed)status.textContent=action==='play'?'播放入口已打开，上次打开记录未保存':'未能保存修改，请稍后重试';}
  }
  async function submit(event){event.preventDefault();if(busy)return;formStatus.textContent='';
    try{
      const video=parseBilibili(form.elements.link.value),title=form.elements.title.value.trim(),duplicate=model.items.find(v=>v.id===video.id&&v.id!==editing);
      if(duplicate)throw new Error('这段视频已经在片单里了');
      if(!editing&&model.items.length>=100)throw new Error('片单最多保存 100 项，请先移除一些视频');
      const entry={...video,title,added:Date.now()},items=editing?model.items.map(v=>v.id===editing?entry:v):[entry,...model.items];
      const wasEditing=editing;
      if(await save({...model,items,lastOpened:model.lastOpened===editing?entry.id:model.lastOpened})){if(active===wasEditing)stop();editing='';form.hidden=true;form.reset();}
    }catch(error){if(!disposed)formStatus.textContent=error.message?.includes('B 站')||/链接|片单|视频|项/.test(error.message)?error.message:'片单未保存，请稍后重试';}
  }
  root.addEventListener('click',click);form.addEventListener('submit',submit);listRender();
  return {get saving(){return busy;},destroy(){disposed=true;clearTimeout(timer);root.removeEventListener('click',click);form.removeEventListener('submit',submit);player.replaceChildren();}};
}
