export const GUIDE_STORAGE_KEY='barden-guide-seen';
const steps=[
  {title:'房间里的东西，都能轻点',image:'bookcase',lines:['书柜选书，桌上的书接着读。','唱片机听音乐，灯和窗调整氛围。其他选项在右上角的「…」里。']},
  {title:'按你的心意摆放',image:'armchair',lines:['拖动转动视角，双指移动或缩放。点右下角的锁，保存并固定喜欢的视角。装修时，选中家具再拖动。','小物件拖进绿色区域，就能放上桌面或柜层。完成后保存布置。']},
  {title:'把阅读留在这里',image:'pinboard',lines:['书架里找书或导入，轻点书脊开始读。长按正文，可以摘录或批注。','笔记能贴到纸片墙；喜欢的灯光、声音和阅读主题，可以存成场景。']}
];
export const GUIDE_STEPS=steps.length;
export function guideMarkup(index,{replay=false}={}){
  const step=steps[index];
  return '<div class="sheet-head"><h2>认识 Barden</h2><button class="text-btn" data-action="close-sheet">'+(replay?'关闭':'跳过')+'</button></div>'+
    '<div class="guide-content" aria-live="polite" aria-atomic="true"><div class="guide-art" aria-hidden="true"><img src="assets/room-furniture/'+step.image+'.png" alt=""><span>0'+(index+1)+'</span></div>'+
    '<h3>'+step.title+'</h3>'+step.lines.map(line=>'<p>'+line+'</p>').join('')+'</div>'+
    '<div class="guide-progress" aria-label="第 '+(index+1)+' 步，共 '+steps.length+' 步">'+steps.map((_,i)=>'<span class="'+(i===index?'active':'')+'" aria-hidden="true"></span>').join('')+'</div>'+
    '<div class="guide-actions">'+(index?'<button class="text-btn" data-action="guide-previous">上一步</button>':'<span></span>')+'<button class="pill-btn strong" data-action="guide-next">'+(index===steps.length-1?(replay?'完成':'开始使用'):'下一步')+'</button></div>';
}
