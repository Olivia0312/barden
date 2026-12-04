import * as THREE from 'three';

const wrap=(ctx,value,x,y,width,lineHeight,limit)=>{
  const lines=[];let line='';for(const char of String(value||'')){if(char==='\n'||ctx.measureText(line+char).width>width){lines.push(line);line=char==='\n'?'':char;}else line+=char;if(lines.length===limit)break;}
  if(lines.length<limit&&line)lines.push(line);lines.slice(0,limit).forEach((s,i)=>ctx.fillText(s,x,y+i*lineHeight));
};
export function createRoomLifeVisuals(objects,onChange){
  const board=objects.get('pinboard'),player=objects.get('record-player');
  const additions=[],resources=new Set();let previous='',pinsKey='',playing=false,disposed=false,lastFrame=0,displayTexture;
  const covers=new Map();
  const own=r=>(resources.add(r),r);
  function surface(parent,w,h,position,rotation){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=384;
    const texture=own(new THREE.CanvasTexture(canvas));texture.colorSpace=THREE.SRGBColorSpace;
    const material=own(new THREE.MeshStandardMaterial({map:texture,roughness:1,polygonOffset:true,polygonOffsetFactor:-1}));
    const mesh=new THREE.Mesh(own(new THREE.PlaneGeometry(w,h)),material);mesh.position.fromArray(position);if(rotation)mesh.rotation.set(...rotation);mesh.castShadow=false;parent.add(mesh);additions.push(mesh);return {mesh,canvas,texture,ctx:canvas.getContext('2d')};
  }
  const papers=new THREE.Group();papers.name='pinned-papers';board.add(papers);additions.push(papers);
  const display=surface(player,.62,.075,[-.1,1.025,.276]);display.mesh.name='record-display';displayTexture=display.texture;
  const lampMaterial=own(new THREE.MeshStandardMaterial({color:'#8d8a6d',emissive:'#b4cf87',emissiveIntensity:0,roughness:.5}));
  const lamp=new THREE.Mesh(own(new THREE.SphereGeometry(.018,12,8)),lampMaterial);lamp.position.set(.45,1.03,.278);lamp.name='record-status-light';player.add(lamp);additions.push(lamp);
  let paperResources=[];
  function clearPapers(){papers.clear();paperResources.forEach(r=>{r.dispose();resources.delete(r);});paperResources=[];}
  function drawBook(cover,value){
    const token=++cover.token,ctx=cover.ctx;
    const paint=image=>{
      if(disposed||token!==cover.token)return;
      ctx.fillStyle=['#a86a48','#315554','#aa834a','#ad7c74','#63785c','#526d78'][Math.abs(value?.color||0)%6];ctx.fillRect(0,0,512,384);
      if(image){const scale=Math.min(512/image.naturalWidth,384/image.naturalHeight),w=image.naturalWidth*scale,h=image.naturalHeight*scale;ctx.fillStyle='#f7f2e8';ctx.fillRect(0,0,512,384);ctx.drawImage(image,(512-w)/2,(384-h)/2,w,h);cover.texture.needsUpdate=true;onChange?.();return;}
      ctx.strokeStyle='#e6d0a0';ctx.lineWidth=2;ctx.strokeRect(20,24,472,336);ctx.fillStyle='#fff4d8';ctx.textAlign='center';ctx.font='48px "Songti SC",serif';
      wrap(ctx,value?.title||'等一本好书',256,130,420,60,3);ctx.font='22px sans-serif';ctx.fillText(value?'BARDEN':'从书架挑一本',256,324);cover.texture.needsUpdate=true;onChange?.();
    };paint();
    if(value?.cover?.startsWith('data:image/')){const image=new Image();image.onload=()=>paint(image);image.src=value.cover;}
    cover.mesh.userData.bookId=value?.id||'';
  }
  function drawPapers(values){
    clearPapers();
    values.slice(0,6).forEach((pin,index)=>{
      const g=new THREE.Group();g.position.set(-.39+(index%3)*.39,.64-Math.floor(index/3)*.37,.067);g.rotation.z=[-.04,.025,-.025,.03,-.02,.04][index];g.userData.pinId=pin.id;g.name='paper-'+pin.id;papers.add(g);
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;const ctx=canvas.getContext('2d');
      ctx.fillStyle=['#f4e8c8','#e8d8cc','#e1e7cf'][index%3];ctx.fillRect(0,0,256,256);ctx.fillStyle='#8f5e45';ctx.beginPath();ctx.arc(128,17,6,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#3e5140';ctx.font='bold 26px "Songti SC",serif';wrap(ctx,pin.title,19,58,218,31,1);ctx.font='22px "Songti SC",serif';wrap(ctx,pin.quote||pin.body,19,99,218,32,4);
      const texture=own(new THREE.CanvasTexture(canvas));texture.colorSpace=THREE.SRGBColorSpace;
      const material=own(new THREE.MeshStandardMaterial({map:texture,roughness:1,side:THREE.DoubleSide})),geometry=own(new THREE.PlaneGeometry(.335,.315));
      const mesh=new THREE.Mesh(geometry,material);mesh.userData.pinId=pin.id;g.add(mesh);paperResources.push(texture,material,geometry);
    });
  }
  return {
    update(life={}){
      const books=life.roomBooks||[{itemId:'closed-book',...life.book}];
      for(const value of books){
        const parent=objects.get(value.itemId);if(!parent)continue;
        let cover=covers.get(value.itemId);
        if(!cover){cover=surface(parent,.536,.386,[0,.091,0],[-Math.PI/2,0,0]);cover.mesh.name='book-cover';cover.token=0;covers.set(value.itemId,cover);}
        if(!cover.previous||cover.previous.id!==value.id||cover.previous.title!==value.title||cover.previous.cover!==value.cover||cover.previous.color!==value.color){cover.previous=value;drawBook(cover,value);}
      }
      const nextPins=JSON.stringify(life.pins||[]);if(pinsKey!==nextPins){pinsKey=nextPins;drawPapers(life.pins||[]);}
      const audio=life.audio||{},key=JSON.stringify(audio);playing=!!audio.playing;
      if(previous!==key){previous=key;const ctx=display.ctx;ctx.fillStyle='#244332';ctx.fillRect(0,0,512,384);ctx.fillStyle=playing?'#d7eab8':'#a6b59a';ctx.textAlign='center';ctx.font='bold 82px sans-serif';ctx.fillText(audio.track||'安静',256,160);ctx.font='65px sans-serif';ctx.fillText(playing?(audio.volume===0?'静音播放':'正在播放'):'已暂停',256,290);displayTexture.needsUpdate=true;
        lampMaterial.color.set(playing?'#a9c875':'#827e60');lampMaterial.emissiveIntensity=playing?.8:0;
        const arm=player.getObjectByName('record-arm');if(arm)arm.rotation.y=playing?0:-.55;
      }onChange?.();
    },
    animate(time,enabled){
      const delta=lastFrame?Math.min(.05,(time-lastFrame)/1000):0;lastFrame=time;
      if(!playing||!enabled||!player.visible)return false;
      const disc=player.getObjectByName('record-disc');if(disc)disc.rotation.y-=delta*1.3;return true;
    },
    dispose(){disposed=true;additions.forEach(n=>n.removeFromParent());resources.forEach(r=>r.dispose());resources.clear();}
  };
}
