import {AMBIENT_TRACKS} from './room-life.js';

// Playback is runtime state. A remembered track never auto-plays after reload.
export function createAmbientAudio(preference={},onChange=()=>{}){
  let context=null,nodes=[],interval=null,master=null,playing=false,request=0;
  let track=AMBIENT_TRACKS.includes(preference.track)?preference.track:'',volume=Number.isFinite(preference.volume)?Math.max(0,Math.min(1,preference.volume)):.4;
  const state=()=>({track,volume,playing:playing&&context?.state==='running'});
  const emit=()=>onChange(state());
  function clear(){clearInterval(interval);interval=null;for(const n of nodes){try{n.stop?.();}catch{}try{n.disconnect();}catch{}}nodes=[];master=null;playing=false;}
  function pause(){request++;clear();emit();}
  async function play(next=track,nextVolume=volume){
    const ticket=++request;clear();track=AMBIENT_TRACKS.includes(next)?next:'';volume=Math.min(1,Math.max(0,Number(nextVolume)||0));emit();if(!track)return;
    const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('当前浏览器不能播放环境音');
    if(!context){context=new Audio();context.addEventListener('statechange',emit);}
    try{await context.resume();}catch{emit();throw Error('声音未能启动，请再点击播放');}
    if(ticket!==request)return;
    if(context.state!=='running'){emit();throw Error('声音尚未启动，请点击播放重试');}
    master=context.createGain();master.gain.value=volume*.11;master.connect(context.destination);nodes.push(master);
    if(track==='午后钢琴'){
      const tones=[261.63,329.63,392,523.25,392,329.63];let i=0;
      const note=()=>{
        if(!master)return;const oscillator=context.createOscillator(),gain=context.createGain(),now=context.currentTime;
        oscillator.type='sine';oscillator.frequency.value=tones[i++%tones.length];gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.18,now+.03);gain.gain.exponentialRampToValueAtTime(.0001,now+1.5);
        oscillator.connect(gain).connect(master);oscillator.start(now);oscillator.stop(now+1.6);nodes.push(oscillator,gain);
        oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();nodes=nodes.filter(n=>n!==oscillator&&n!==gain);};
      };note();interval=setInterval(note,800);
    }else{
      const length=context.sampleRate*3,buffer=context.createBuffer(1,length,context.sampleRate),data=buffer.getChannelData(0);let last=0;
      for(let i=0;i<length;i++){last=(last+(Math.random()-.5)*.16)/1.015;data[i]=last;}
      const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();source.buffer=buffer;source.loop=true;filter.type='lowpass';filter.frequency.value=track==='雨落窗边'?1100:500;gain.gain.value=track==='雨落窗边'?.65:.5;
      source.connect(filter).connect(gain).connect(master);source.start();nodes.push(source,filter,gain);
    }
    playing=true;emit();
  }
  return {state,play,pause,toggle:()=>state().playing?(pause(),Promise.resolve()):play(),setVolume(value){volume=Math.min(1,Math.max(0,Number(value)||0));if(master)master.gain.setTargetAtTime(volume*.11,context.currentTime,.06);emit();},destroy(){pause();context?.close();}};
}
