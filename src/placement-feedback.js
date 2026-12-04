import * as THREE from 'three';

// One reusable particle buffer, one draw call, and no textures or model rebuilds.
export function createPlacementFeedback(scene,{volume=()=>.4}={}){
  const count=14,positions=new Float32Array(count*3),seeds=new Float32Array(count);
  for(let i=0;i<count;i++)seeds[i]=(i*.61803398875)%1;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('seed',new THREE.BufferAttribute(seeds,1));
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{progress:{value:0},pixelRatio:{value:1}},
    vertexShader:`attribute float seed; uniform float progress; uniform float pixelRatio; varying float fade;
      void main(){vec3 p=position; float a=seed*6.283185; p.xz+=vec2(cos(a),sin(a))*progress*.19; p.y+=sin(progress*1.57)*(.06+seed*.08);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);gl_PointSize=(7.+seed*7.+progress*8.)*pixelRatio;
      fade=sin(min(1.,progress*5.)*1.57)*pow(1.-progress,1.6)*.24;}`,
    fragmentShader:`varying float fade; void main(){float r=length(gl_PointCoord-.5)*2.;float alpha=(1.-smoothstep(.08,1.,r))*fade;if(alpha<.005)discard;gl_FragColor=vec4(.79,.72,.61,alpha);}`});
  const dust=new THREE.Points(geometry,material);dust.name='placement-dust';dust.visible=false;dust.frustumCulled=false;scene.add(dust);
  let started=0,context=null,buffer=null,disposed=false,soundGeneration=0;
  const voices=new Set();
  function prime(){
    if(disposed||volume()<=0)return Promise.resolve();
    try{const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Audio)return Promise.resolve();
      context ||= new Audio();const ready=context.state==='suspended'?context.resume().catch(()=>{}):Promise.resolve();
      if(!buffer){buffer=context.createBuffer(1,Math.ceil(context.sampleRate*.12),context.sampleRate);const data=buffer.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*Math.pow(1-i/data.length,3);}
      return ready;
    }catch{/* Placement must still work when sound is unavailable. */}
    return Promise.resolve();
  }
  function sound(){
    const ticket=++soundGeneration,at=performance.now();
    prime().then(()=>{
    if(disposed||ticket!==soundGeneration||performance.now()-at>300||!buffer||context?.state!=='running'||volume()<=0)return;
    // A short, muted wooden tap. Repeated placements never accumulate voices.
    for(const stop of voices)stop();
    const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
    source.buffer=buffer;filter.type='lowpass';filter.frequency.value=680;gain.gain.value=Math.min(1,Math.max(0,volume()))*.22;
    source.connect(filter).connect(gain).connect(context.destination);
    const stop=()=>{try{source.stop();}catch{}source.disconnect();filter.disconnect();gain.disconnect();voices.delete(stop);};voices.add(stop);source.onended=stop;source.start();
    }).catch(()=>{});
  }
  return {prime,
    trigger(item,def,{reducedMotion=false,pixelRatio=1}={}){
      if(disposed)return;sound();dust.visible=!reducedMotion;started=performance.now();material.uniforms.progress.value=0;material.uniforms.pixelRatio.value=pixelRatio;
      const c=Math.cos(item.rotation),s=Math.sin(item.rotation);
      for(let i=0;i<count;i++){const a=i/count*Math.PI*2,x=Math.cos(a)*Math.min(def.w/2,.85),z=Math.sin(a)*Math.min(def.d/2,.7);
        positions.set([item.x+x*c+z*s,item.y+.025,item.z-x*s+z*c],i*3);}
      geometry.attributes.position.needsUpdate=true;
    },
    animate(time){if(!dust.visible)return false;const progress=Math.max(0,(time-started)/520);dust.visible=progress<1;material.uniforms.progress.value=Math.min(1,progress);return dust.visible;},
    clear(){soundGeneration++;dust.visible=false;for(const stop of voices)stop();},
    dispose(){disposed=true;soundGeneration++;dust.removeFromParent();geometry.dispose();material.dispose();for(const stop of voices)stop();context?.close().catch(()=>{});}
  };
}
