import {BACKUP_LIMIT,makeStudyBackup,parseStudyBackup} from './study-backup.js';
import {isNativeApp} from './platform.js';
import {shareStudyBackup} from './native-sources.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function backupMarkup(){return `<div class="backup-content" data-backup>
 <section class="backup-summary"><span class="backup-eyebrow">留一份安心</span><h2>把书房好好保存</h2><p>图书、笔记、阅读记录、照片与房间布置，一起保存在你的文件里。</p><div data-backup-counts></div></section>
 <section class="backup-card"><h3>导出书房</h3><p>保存一份完整备份，也可以带到另一台设备。</p><button class="backup-primary" data-backup-export>导出备份</button></section>
 <section class="backup-card"><h3>恢复书房</h3><p>选择 Barden 备份文件，确认后替换当前书房。</p><button data-backup-choose>选择备份文件</button><input type="file" accept=".json,application/json" hidden aria-label="书房备份文件"><div data-backup-preview></div></section>
 <section class="backup-card backup-previous" hidden><h3>恢复前的书房</h3><p>上一次恢复前的数据已保留在本机，可以导出后重新恢复。</p><button data-backup-previous>导出恢复前的备份</button></section>
 <p class="backup-status" role="status" aria-live="polite"></p><p class="backup-footnote">账号登录状态不包含在备份中。单份文件上限 64 MB。</p></div>`;}
export async function downloadBackup(state){
  const {text,filename}=makeStudyBackup(state);
  if(isNativeApp)return (await shareStudyBackup(text)).completed;
  const file=new Blob([text],{type:'application/json'}),url=URL.createObjectURL(file),link=document.createElement('a');
  link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);return true;
}
export function mountBackup(root,{getState,onRestore,loadRestorePoint}){
  let busy=false,destroyed=false,draft=null,previous=null;
  const input=root.querySelector('input'),preview=root.querySelector('[data-backup-preview]'),status=root.querySelector('.backup-status');
  const state=getState();root.querySelector('[data-backup-counts]').textContent=state.books.length+' 本书 · '+state.notes.length+' 篇笔记 · '+Object.keys(state.readingStats.days).length+' 个阅读日';
  const show=message=>{if(!destroyed)status.textContent=message;};
  const setBusy=value=>{busy=value;if(!destroyed)root.querySelectorAll('button,input').forEach(n=>n.disabled=value);};
  loadRestorePoint().then(value=>{previous=value;if(!destroyed)root.querySelector('.backup-previous').hidden=!previous?.state;}).catch(()=>show('暂时无法读取恢复前的副本，请稍后重试。'));
  async function run(job){if(busy)return;setBusy(true);show('');try{await job();}catch(error){show(error.message||'暂时无法完成，请稍后重试。');}finally{setBusy(false);}}
  function drawPreview(){preview.innerHTML=draft?`<div class="backup-confirm"><strong>将恢复这份书房</strong><span>${draft.createdAt?esc(new Date(draft.createdAt).toLocaleString('zh-CN')):'日期未记录'}</span><p>${draft.counts.books} 本书 · ${draft.counts.notes} 篇笔记<br>${draft.counts.photos} 张照片 · ${draft.counts.days} 个阅读日</p><p>当前书房会被替换。恢复前的内容会自动保留一份，直到下一次恢复。</p><div><button data-backup-cancel>取消</button><button class="backup-primary" data-backup-restore>确认恢复</button></div></div>`:'';}
  async function change(){const file=input.files?.[0];input.value='';if(!file||busy)return;await run(async()=>{draft=null;drawPreview();if(file.size>BACKUP_LIMIT)throw Error('备份文件不能超过 64 MB。');const candidate=parseStudyBackup(await file.text());if(destroyed)return;draft=candidate;drawPreview();});}
  function click(event){const button=event.target.closest('button');if(!button||busy)return;
    if(button.hasAttribute('data-backup-choose'))input.click();
    if(button.hasAttribute('data-backup-export'))run(async()=>show(await downloadBackup(getState())?(isNativeApp?'备份已导出':'备份文件已开始下载'):'已取消导出'));
    if(button.hasAttribute('data-backup-previous'))run(async()=>{if(!previous?.state)throw Error('暂时没有可导出的恢复副本。');show(await downloadBackup(previous.state)?'恢复前的备份已导出':'已取消导出');});
    if(button.hasAttribute('data-backup-cancel')){draft=null;drawPreview();show('');}
    if(button.hasAttribute('data-backup-restore')&&draft)run(()=>onRestore(draft.data));
  }
  input.addEventListener('change',change);root.addEventListener('click',click);
  return {get busy(){return busy;},destroy(){destroyed=true;input.removeEventListener('change',change);root.removeEventListener('click',click);draft=null;previous=null;}};
}
