import {normalizeAtmosphere,atmosphereAt,ROOM_LAMPS,DAY_PRESETS,formatHour} from './room-atmosphere.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function ambienceControls(value,model,{tab,light=100}={}){
  const v=normalizeAtmosphere(value),now=atmosphereAt(v);
  const option=(key,val,label,active)=>'<button data-action="atmosphere-option" data-key="'+key+'" data-value="'+val+'" aria-pressed="'+active+'">'+label+'</button>';
  if(tab==='lamps')return '<div class="ambience-range-head"><label for="ambience-light">整体亮度</label><output id="ambience-light-value">'+light+'%</output></div><input id="ambience-light" class="life-range" type="range" min="20" max="100" value="'+light+'" aria-label="整体亮度">'+
    '<div class="ambience-lamps">'+ROOM_LAMPS.map(l=>'<button class="atmosphere-toggle" data-action="toggle-lamp" data-id="'+l.id+'" role="switch" aria-label="'+esc(l.name)+'" aria-checked="'+v.lamps[l.id]+'"><span>'+esc(l.name)+'<small>'+(!model?.items?.[l.id]?.visible?'已收纳':v.lamps[l.id]?'已开启':'已关闭')+'</small></span><i aria-hidden="true"></i></button>').join('')+'</div>';
  return '<div class="ambience-time-row"><label for="atmosphere-hour">窗外时刻 <output data-hour-output>'+now.time+'</output></label><button data-action="atmosphere-option" data-key="mode" data-value="'+(v.mode==='clock'?'manual':'clock')+'" aria-pressed="'+(v.mode==='clock')+'">跟随时间</button></div>'+
    '<input id="atmosphere-hour" class="life-range" type="range" min="0" max="23.75" step="0.25" value="'+Math.min(23.75,now.hour)+'" aria-label="窗外时刻">'+
    '<div class="atmosphere-presets">'+DAY_PRESETS.map(([label,hour])=>option('hour',hour,label,v.mode==='manual'&&v.hour===hour)).join('')+'</div>'+
    '<div class="ambience-weather"><div class="life-options">'+option('weather','clear','晴天',v.weather==='clear')+option('weather','rain','雨天',v.weather==='rain')+'</div><button class="atmosphere-toggle" data-action="atmosphere-option" data-key="motion" data-value="'+!v.motion+'" role="switch" aria-label="窗外动态" aria-checked="'+v.motion+'"><span>动态</span><i aria-hidden="true"></i></button></div>';
}
export function atmosphereControls(value,model,{scene=false}={}){
  const v=normalizeAtmosphere(value),now=atmosphereAt(v),prefix=scene?'scene-atmosphere':'atmosphere';
  const button=(key,val,label,active)=>'<button data-action="'+prefix+'-option" data-key="'+key+'" data-value="'+val+'" aria-pressed="'+active+'">'+label+'</button>';
  return '<div class="atmosphere-summary" data-phase="'+now.phase+'"><span class="atmosphere-orb" aria-hidden="true"></span><div><strong>'+(v.mode==='clock'?'此刻窗外':now.phase)+'</strong><small data-atmosphere-clock>'+now.time+' · '+(v.weather==='rain'?'雨落窗前':'晴日微风')+'</small></div></div>'+
    '<div class="atmosphere-section"><label>窗外时间</label><div class="life-options">'+button('mode','clock','跟随时间',v.mode==='clock')+button('mode','manual','停在此刻',v.mode==='manual')+'</div>'+
    '<div class="atmosphere-presets">'+DAY_PRESETS.map(([label,hour])=>button('hour',hour,label,v.mode==='manual'&&v.hour===hour)).join('')+'</div>'+
    (v.mode==='manual'?'<label for="'+prefix+'-hour">时刻 <output data-hour-output>'+formatHour(v.hour)+'</output></label><input id="'+prefix+'-hour" type="range" min="0" max="23.75" step="0.25" value="'+v.hour+'" class="life-range" aria-label="'+(scene?'场景':'')+'窗外时刻">':'')+
    '<label>天气</label><div class="life-options">'+button('weather','clear','晴天',v.weather==='clear')+button('weather','rain','雨天',v.weather==='rain')+'</div>'+
    '<button class="atmosphere-toggle" data-action="'+prefix+'-option" data-key="motion" data-value="'+!v.motion+'" role="switch" aria-checked="'+v.motion+'"><span>窗外动态<small>流云、树叶与雨丝</small></span><i aria-hidden="true"></i></button></div>'+
    '<div class="atmosphere-section"><label>屋里的灯</label><div class="lamp-switch-list">'+ROOM_LAMPS.map(l=>'<button class="atmosphere-toggle" data-action="'+(scene?'scene-toggle-lamp':'toggle-lamp')+'" data-id="'+l.id+'" role="switch" aria-label="'+esc(l.name)+'" aria-checked="'+v.lamps[l.id]+'"><span>'+esc(l.name)+'<small>'+(!model?.items?.[l.id]?.visible?'已收纳 · 放回后生效':v.lamps[l.id]?'亮着':'已关灯')+'</small></span><i aria-hidden="true"></i></button>').join('')+'</div></div>';
}
