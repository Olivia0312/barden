import {AMBIENT_TRACKS,THEMES,pinView,isPinned,sceneMatches} from './room-life.js';
import {atmosphereControls} from './room-atmosphere-ui.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(action,title,attrs='',body=esc(title))=>'<button data-action="'+action+'" '+attrs+'>'+body+'</button>';
const head=title=>'<div class="sheet-head"><h2>'+title+'</h2>'+button('close-sheet','关闭','class="icon-btn" aria-label="关闭"','×')+'</div>';
export function roomLifeSheet({sheet,state,audio,draft,pinTab,pinId}){
  if(sheet==='scenes')return head('我的时光')+'<div class="scene-list">'+state.roomLife.scenes.map(scene=>{
    const active=sceneMatches(scene,state)&&scene.id===state.roomLife.activeSceneId;
    return '<article class="scene-card" data-theme="'+scene.theme+'">'+button('apply-scene',scene.name,'class="scene-choose" data-id="'+esc(scene.id)+'" aria-label="使用'+esc(scene.name)+'"','<span class="scene-symbol">'+(scene.theme==='night'?'☾':'☀')+'</span><span><strong>'+esc(scene.name)+'</strong><small>'+esc(scene.track||'安静')+' · '+THEMES[scene.theme]+'</small></span><span class="scene-active">'+(active?'已选用':'')+'</span>')+
      '<div class="scene-card-tools"><span>灯光 '+scene.light+'%</span>'+button('edit-scene','调整','data-id="'+esc(scene.id)+'" aria-label="调整'+esc(scene.name)+'"')+button('delete-scene','删除','data-id="'+esc(scene.id)+'" aria-label="删除'+esc(scene.name)+'"')+'</div></article>';
  }).join('')+'</div>'+button('new-scene','＋ 保存当前组合','class="pill-btn strong life-wide"')+(audio.track&&!audio.playing?'<p class="sheet-hint">环境音已暂停</p>':'');
  if(sheet==='scene-edit')return head('保存一段时光')+'<label for="scene-name">名称</label><input id="scene-name" class="sheet-input" maxlength="16" value="'+esc(draft.name)+'" placeholder="为这段时光起个名字">'+
    '<label for="scene-light">灯光 <output id="scene-light-value">'+draft.light+'%</output></label><input id="scene-light" class="life-range" type="range" min="20" max="100" value="'+draft.light+'" aria-label="场景灯光">'+
    '<label>环境音</label><div class="life-options audio-options">'+[...AMBIENT_TRACKS,''].map(track=>button('scene-option',track||'安静','data-key="track" data-value="'+track+'" aria-pressed="'+(draft.track===track)+'"')).join('')+'</div>'+
    '<label for="scene-volume">音量 <output id="scene-volume-value">'+Math.round(draft.volume*100)+'%</output></label><input id="scene-volume" class="life-range" type="range" min="0" max="100" value="'+Math.round(draft.volume*100)+'" aria-label="场景音量">'+
    '<label>阅读纸张</label><div class="life-options">'+Object.entries(THEMES).map(([key,label])=>button('scene-option',label,'data-key="theme" data-value="'+key+'" aria-pressed="'+(draft.theme===key)+'"')).join('')+'</div>'+
    atmosphereControls(draft.atmosphere,state.room3d,{scene:true})+
    '<div class="sheet-actions">'+button('open-scenes','取消','class="pill-btn"')+button('save-scene','保存并使用','class="pill-btn strong"')+'</div>';
  if(sheet==='scene-delete')return head('删除这个组合？')+'<p>删除「'+esc(draft.name)+'」的场景记录，当前灯光和阅读设置会保留。</p><div class="sheet-actions">'+button('open-scenes','取消','class="pill-btn"')+button('confirm-delete-scene','删除','class="pill-btn danger" data-id="'+esc(draft.id)+'"')+'</div>';
  if(sheet==='board'){
    const pins=state.roomLife.pins.map(p=>pinView(state,p));
    return head('我的纸片墙')+'<div class="board-meta"><span>'+pins.length+' / 6 张纸片</span>'+button('choose-pin','＋ 贴纸片','class="text-btn"')+'</div>'+
      (!state.room3d.items.pinboard.visible?'<p class="sheet-hint">笔记板已收纳，纸片仍保留。</p>':'')+
      '<div class="paper-wall">'+(pins.length?pins.map((p,i)=>'<article class="wall-paper paper-color-'+i%3+'">'+button('open-pin',p.title,'class="wall-paper-main" data-id="'+esc(p.id)+'" aria-label="打开纸片'+esc(p.title)+'"','<strong>'+esc(p.title)+'</strong><p>'+esc(p.quote||p.body)+'</p><small>'+esc(p.bookTitle?('《'+p.bookTitle+'》'):'随想')+'</small>')+
        '<div class="wall-paper-tools">'+button('pin-detail','展开','data-id="'+esc(p.id)+'" aria-label="展开纸片'+esc(p.title)+'"')+button('unpin','取下','data-id="'+esc(p.id)+'" aria-label="取下纸片'+esc(p.title)+'"')+'</div></article>').join(''):'<div class="board-empty"><span>✧</span><p>还没有纸片</p>'+button('choose-pin','贴第一张纸片','class="pill-btn"')+'</div>')+'</div>';
  }
  if(sheet==='pin-picker'){
    const kind=pinTab,items=kind==='note'?state.notes:state.highlights;
    return head('挑一张纸片')+'<div class="life-options pin-tabs">'+[['note','笔记与随想'],['highlight','读书摘录']].map(([key,label])=>button('pin-tab',label,'data-value="'+key+'" aria-pressed="'+(kind===key)+'"')).join('')+'</div>'+
      (items.length?'<div class="pin-pick-list">'+[...items].sort((a,b)=>(b.updated||b.created||0)-(a.updated||a.created||0)).map(item=>button('pin-source',item.title||'摘录','class="pin-pick" data-kind="'+kind+'" data-id="'+esc(item.id)+'" aria-label="贴上'+esc(item.title||item.quote?.slice(0,16)||'摘录')+'"','<span><strong>'+esc(item.title||'摘录')+'</strong><small>'+esc((item.quote||item.body||'').slice(0,90))+'</small></span><em>'+ (isPinned(state,kind,item.id)?'已贴':'＋')+'</em>')).join('')+'</div>':'<p class="empty-state">'+(kind==='highlight'?'还没有摘录':'还没有笔记或随想')+'</p>');
  }
  if(sheet==='pin-detail'){
    const pin=state.roomLife.pins.find(p=>p.id===pinId);if(!pin)return head('这张纸片已取下');const p=pinView(state,pin);
    return head('一张纸片')+'<article class="pin-detail"><h3>'+esc(p.title)+'</h3>'+(p.quote?'<blockquote>'+esc(p.quote)+'</blockquote>':'')+'<p>'+esc(p.body)+'</p><small>'+esc(p.bookTitle?('《'+p.bookTitle+'》'):'随想')+'</small></article>'+
      (p.missingBook?'<p class="sheet-hint">原书已移出书架，纸片仍为你保留。</p>':'')+
      '<div class="sheet-actions">'+button('open-board','回到纸片墙','class="pill-btn"')+(p.location?button('open-pin','回到原文','class="pill-btn strong" data-id="'+esc(p.id)+'"'):p.kind==='note'&&p.live?button('edit-pinned-note','编辑纸片','class="pill-btn" data-id="'+esc(p.sourceId)+'"'):'')+'</div>';
  }
  return '';
}
