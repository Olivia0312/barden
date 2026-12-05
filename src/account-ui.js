import {localWeb} from './deployment.js';
import {account,accountRequest} from './account-client.js';
import {isNativeApp} from './platform.js';
import {makeStudyBackup,parseStudyBackup} from './study-backup.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function accountMarkup(){
  if(localWeb)return '<div class="account-content" data-account><div class="account-mark">B</div><h2>本机书房</h2><p class="account-intro">图书、笔记和布置保存在当前浏览器中。</p><button data-action="go" data-target="backup">备份书房</button><p role="status" class="account-status"></p></div>';
  if(account.user&&!account.local)return `<div class="account-content" data-account><div class="account-mark">B</div><h2>你的专属书房</h2><p class="account-email">${esc(account.user.email)}</p><div class="account-info">图书、笔记和布置保存在此账号中。<br>在其他设备登录后，可继续使用。</div><button data-account-refresh>同步最新书房</button><button data-account-import>从本机书房导入</button><div data-account-preview></div><button data-account-logout>退出账号</button><p role="status" class="account-status"></p></div>`;
  return `<div class="account-content" data-account><div class="account-mark">B</div><h2>把书房带在身边</h2><p class="account-intro">登录后，在不同设备继续阅读。</p><form data-account-form>
  ${isNativeApp?`<label>账号服务地址<input name="server" type="url" value="${esc(account.server)}" placeholder="https://你的服务地址" required autocapitalize="none" autocomplete="url"></label>`:''}
  <label>邮箱<input name="email" type="email" required autocomplete="username" autocapitalize="none" maxlength="254"></label><label>密码<input name="password" type="password" required minlength="10" maxlength="128" autocomplete="current-password" placeholder="至少 10 个字符"></label><button class="account-primary" type="submit" data-account-submit>登录</button></form>
  <button class="account-text" data-account-mode>没有账号？创建账号</button><p role="status" class="account-status">${esc(account.error)}</p><div class="account-local"><button data-account-local>继续使用本机书房</button><p>原有图书和布置会保留，登录不会自动迁移。</p></div></div>`;
}
export function mountAccount(root,{loadLocal,onImport,beforeLogout}){
  let busy=false,mode='login',draft=null,disposed=false;
  const status=root.querySelector('[role=status]');
  const message=text=>{if(!disposed)status.textContent=text;};
  const setBusy=value=>{busy=value;if(!disposed)root.querySelectorAll('button,input').forEach(n=>n.disabled=value);};
  async function run(job){if(busy)return;setBusy(true);message('');try{await job();}catch(error){message(error.message||'暂时无法完成，请稍后重试。');}finally{setBusy(false);}}
  const reload=()=>{localStorage.setItem('barden-auth-event',String(Date.now())+Math.random());location.replace(location.pathname);};
  async function submit(event){event.preventDefault();const form=new FormData(event.currentTarget);await run(async()=>{
    if(isNativeApp)await accountRequest('auth/configure',{server:String(form.get('server')||'')});
    await accountRequest('auth/'+mode,{email:String(form.get('email')||''),password:String(form.get('password')||'')});
    localStorage.removeItem('barden-local-mode');reload();
  });}
  function click(event){const button=event.target.closest('button');if(!button||busy)return;
    if(button.hasAttribute('data-account-mode')){mode=mode==='login'?'register':'login';root.querySelector('[data-account-submit]').textContent=mode==='login'?'登录':'创建账号';button.textContent=mode==='login'?'没有账号？创建账号':'已有账号？去登录';root.querySelector('[name=password]').autocomplete=mode==='login'?'current-password':'new-password';message('');}
    if(button.hasAttribute('data-account-logout'))run(async()=>{await beforeLogout();await accountRequest('auth/logout',{});localStorage.removeItem('barden-local-mode');reload();});
    if(button.hasAttribute('data-account-local'))run(async()=>{if(account.user)await accountRequest('auth/logout',{});localStorage.setItem('barden-local-mode','yes');localStorage.setItem('reading-cottage-login','yes');reload();});
    if(button.hasAttribute('data-account-refresh'))run(async()=>{await beforeLogout();reload();});
    if(button.hasAttribute('data-account-import'))run(async()=>{const local=await loadLocal();if(!local)throw Error('这台设备还没有本机书房。');draft=parseStudyBackup(makeStudyBackup(local).text);root.querySelector('[data-account-preview]').innerHTML=`<div class="account-import"><strong>${draft.counts.books} 本书 · ${draft.counts.notes} 篇笔记</strong><p>将替换当前账号书房。本机原件不变，当前账号的内容会保留一份恢复副本。</p><button data-account-confirm>确认导入本机书房</button><button data-account-cancel>取消</button></div>`;});
    if(button.hasAttribute('data-account-cancel')){draft=null;root.querySelector('[data-account-preview]').innerHTML='';}
    if(button.hasAttribute('data-account-confirm')&&draft)run(()=>onImport(draft.data));
  }
  root.querySelector('form')?.addEventListener('submit',submit);root.addEventListener('click',click);
  return {get busy(){return busy;},destroy(){disposed=true;draft=null;root.removeEventListener('click',click);root.querySelector('form')?.removeEventListener('submit',submit);}};
}
