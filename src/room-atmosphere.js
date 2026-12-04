import {FURNITURE_3D} from './room-3d-model.js';

export const ROOM_LAMPS=FURNITURE_3D.filter(item=>item.category==='灯具');
export const DAY_PRESETS=[['清晨',7.5],['午后',14],['黄昏',17.5],['夜晚',22]];
export function normalizeAtmosphere(value={}){
  value ||= {};
  return {mode:value.mode==='manual'?'manual':'clock',hour:Number.isFinite(value.hour)?Math.max(0,Math.min(23.99,value.hour)):14,
    weather:value.weather==='rain'?'rain':'clear',motion:value.motion!==false,
    lamps:Object.fromEntries(ROOM_LAMPS.map(l=>[l.id,typeof value.lamps?.[l.id]==='boolean'?value.lamps[l.id]:true]))};
}
export function atmosphereAt(value,date=new Date()){
  const v=normalizeAtmosphere(value),hour=v.mode==='clock'?date.getHours()+date.getMinutes()/60+date.getSeconds()/3600:v.hour;
  const height=Math.sin((hour-6)/13*Math.PI),daylight=hour>=6&&hour<=19?Math.max(0,height):0;
  const twilight=Math.max(0,1-Math.min(Math.abs(hour-6),Math.abs(hour-19))/1.8);
  return {...v,hour,daylight,twilight,warmth:daylight>0?Math.pow(1-daylight,.55):twilight,
    sunlight:v.weather==='clear'?daylight:0,phase:hour<5.5||hour>=19.5?'夜晚':hour<10?'清晨':hour<16.5?'白昼':'黄昏',
    time:formatHour(hour),sunX:Math.max(-1,Math.min(1,(hour-12.5)/6.5))};
}
export function formatHour(hour){const minutes=Math.floor(hour*60);return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');}
export function sameAtmosphere(a,b){return JSON.stringify(normalizeAtmosphere(a))===JSON.stringify(normalizeAtmosphere(b));}
