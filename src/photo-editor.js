import {PHOTO_FRAMES,normalizePhoto,photoCrop,paintPhoto} from './personal-room.js';

export function photoEditorMarkup(){return `<div class="photo-editor" data-photo-editor>
  <div class="photo-preview"><canvas aria-label="照片裁剪预览，可拖动调整位置"></canvas><span data-photo-empty>放一张喜欢的照片</span></div>
  <input type="file" accept="image/jpeg,image/png,image/webp" data-photo-file hidden>
  <div class="photo-pick-row"><button type="button" data-photo-action="choose">选择照片</button><button type="button" data-photo-action="remove" hidden>恢复原画</button></div>
  <div class="photo-adjust" hidden><label>大小<input type="range" min="1" max="3" step=".01" value="1" data-photo-key="zoom" aria-label="照片缩放"></label>
    <details><summary>调整位置</summary><label>左右<input type="range" min="0" max="1" step=".01" data-photo-key="x" aria-label="照片水平位置"></label><label>上下<input type="range" min="0" max="1" step=".01" data-photo-key="y" aria-label="照片垂直位置"></label></details></div>
  <p class="personal-status" data-photo-status role="status"></p>
  <div class="photo-actions"><button type="button" data-photo-action="cancel">取消</button><button type="button" class="personal-primary" data-photo-action="save" disabled>保存照片</button></div></div>`;}

export function mountPhotoEditor(root,{id,value,frame:frameSpec,onSave,onClose}){
  const frame=frameSpec||PHOTO_FRAMES[id],canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d'),status=root.querySelector('[data-photo-status]');
  canvas.width=Math.round(640*frame.width/Math.max(frame.width,frame.height));canvas.height=Math.round(640*frame.height/Math.max(frame.width,frame.height));
  canvas.style.aspectRatio=frame.width+'/'+frame.height;
  let draft=normalizePhoto(value),image=null,disposed=false,generation=0,loading=false,saving=false,drag=null;
  const preview=root.querySelector('.photo-preview');
  const resize=new ResizeObserver(()=>{const ratio=frame.width/frame.height,width=Math.max(1,Math.min(preview.clientWidth-68,(preview.clientHeight-68)*ratio));canvas.style.width=width+'px';canvas.style.height=width/ratio+'px';});resize.observe(preview);
  function sync(){
    root.querySelector('[data-photo-empty]').hidden=!!image&&!!draft;
    root.querySelector('.photo-adjust').hidden=!image||!draft;
    root.querySelector('[data-photo-action="remove"]').hidden=!draft;
    root.querySelector('[data-photo-action="choose"]').textContent=loading?'正在处理…':draft?'更换照片':'选择照片';
    root.querySelector('[data-photo-action="save"]').textContent=saving?'保存中…':'保存照片';
    for(const n of root.querySelectorAll('button,input,summary')){if('disabled' in n)n.disabled=saving||loading;}
    root.querySelector('[data-photo-action="cancel"]').disabled=saving;
    root.querySelector('[data-photo-action="save"]').disabled=saving||loading||JSON.stringify(draft)===JSON.stringify(normalizePhoto(value));
    for(const n of root.querySelectorAll('[data-photo-key]'))n.value=draft?.[n.dataset.photoKey]??(n.dataset.photoKey==='zoom'?1:.5);
    ctx.clearRect(0,0,canvas.width,canvas.height);if(image&&draft)paintPhoto(ctx,image,draft);
  }
  async function load(src){const img=new Image();img.src=src;await img.decode();return img;}
  if(draft){const token=++generation;loading=true;load(draft.src).then(img=>{if(disposed||generation!==token)return;image=img;loading=false;sync();}).catch(()=>{if(disposed||generation!==token)return;loading=false;status.textContent='照片无法打开，请重新选择';sync();});}
  sync();
  async function fileChange(event){
    const file=event.target.files?.[0];event.target.value='';if(!file)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){status.textContent='请选择 JPG、PNG 或 WebP 照片';return;}
    if(file.size>12*1024*1024){status.textContent='请选择 12 MB 以内的照片';return;}
    const token=++generation,url=URL.createObjectURL(file);loading=true;status.textContent='';sync();
    try{
      const original=await load(url);if(disposed||generation!==token)return;
      if(original.naturalWidth*original.naturalHeight>40_000_000)throw new Error('照片尺寸太大，请缩小后再选择');
      const scale=Math.min(1,1280/Math.max(original.naturalWidth,original.naturalHeight)),small=document.createElement('canvas');
      small.width=Math.max(1,Math.round(original.naturalWidth*scale));small.height=Math.max(1,Math.round(original.naturalHeight*scale));
      const c=small.getContext('2d');c.fillStyle='#f3ede0';c.fillRect(0,0,small.width,small.height);c.drawImage(original,0,0,small.width,small.height);
      const src=small.toDataURL('image/jpeg',.86);small.width=small.height=1;
      const next=await load(src);if(disposed||generation!==token)return;
      draft={src,x:.5,y:.5,zoom:1};image=next;
    }catch(error){if(!disposed&&generation===token)status.textContent=error.message==='照片尺寸太大，请缩小后再选择'?error.message:'这张照片无法读取，请换一张试试';}
    finally{URL.revokeObjectURL(url);if(!disposed&&generation===token){loading=false;sync();}}
  }
  function input(event){const key=event.target.dataset.photoKey;if(!key||!draft||loading||saving)return;draft[key]=Number(event.target.value);sync();}
  function down(event){if(!event.isPrimary||!draft||!image||loading||saving)return;event.preventDefault();drag={x:event.clientX,y:event.clientY,photo:{...draft}};canvas.setPointerCapture(event.pointerId);}
  function move(event){if(!drag)return;const rect=canvas.getBoundingClientRect(),crop=photoCrop(image.naturalWidth,image.naturalHeight,frame.width/frame.height,drag.photo);
    draft.x=Math.max(0,Math.min(1,drag.photo.x-(event.clientX-drag.x)/rect.width*crop.w/(image.naturalWidth-crop.w||Infinity)));
    draft.y=Math.max(0,Math.min(1,drag.photo.y-(event.clientY-drag.y)/rect.height*crop.h/(image.naturalHeight-crop.h||Infinity)));sync();}
  function up(){drag=null;}
  async function click(event){
    const action=event.target.closest('[data-photo-action]')?.dataset.photoAction;if(!action||saving)return;
    if(action==='choose'){root.querySelector('[data-photo-file]').click();return;}
    if(action==='cancel'){onClose();return;}
    if(action==='remove'){generation++;draft=null;image=null;status.textContent='保存后将恢复原画';sync();return;}
    if(action==='save'&&!loading){saving=true;status.textContent='';sync();try{await onSave(draft?{...draft}:null);saving=false;if(!disposed)onClose();}catch{saving=false;if(!disposed){status.textContent='照片未保存，请检查设备存储后重试';sync();}}}
  }
  root.addEventListener('click',click);root.addEventListener('input',input);root.querySelector('[data-photo-file]').addEventListener('change',fileChange);
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);canvas.addEventListener('lostpointercapture',up);
  return {get saving(){return saving;},destroy(){disposed=true;generation++;resize.disconnect();root.removeEventListener('click',click);root.removeEventListener('input',input);root.querySelector('[data-photo-file]').removeEventListener('change',fileChange);canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',up);canvas.removeEventListener('lostpointercapture',up);image=null;canvas.width=canvas.height=1;}};
}
