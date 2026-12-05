import {createRequire} from 'node:module';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {verificationURL,accountVerificationURL} from './verification.mjs';

// Upstream protocol implementation is pinned. Only the operations below are exposed.
// Do not launch its public router, load environment cookies or enable unblock routes.
let protocol;
export async function loadProtocol(){
  if(protocol)return protocol;
  const taskTemp=mkdtempSync(join(tmpdir(),'barden-music-'));
  process.env.TMPDIR=taskTemp;
  writeFileSync(join(taskTemp,'anonymous_token'),'');
  const require=createRequire(import.meta.url);
  const root=dirname(require.resolve('@neteasecloudmusicapienhanced/api/package.json'));
  const loggerPath=require.resolve(join(root,'util/logger.js'));
  const silent=()=>{};
  require.cache[loggerPath]={id:loggerPath,filename:loggerPath,loaded:true,exports:{info:silent,debug:silent,warn:silent,error:silent,log:silent}};
  protocol={request:require(join(root,'util/request.js')),qr:require('qrcode')};
  return protocol;
}
export class MusicError extends Error{
  constructor(message,status=502,code='source_unavailable'){super(message);this.status=status;this.code=code;}
}
// A successful API response is not an SMS delivery receipt. Expose only a
// fixed classification, never the upstream body (which can contain account data).
export function smsAcknowledgement(body){
  if(body.data===false||body.success===false||body.data?.success===false)throw new MusicError('网易云未确认短信发送，请稍后再试。',502,'sms_not_accepted');
  return body.data===true||body.success===true||body.data?.success===true?'accepted':'unconfirmed';
}
// An allowlist, not a dump of the upstream response: verification URLs, tokens,
// request IDs, messages and cookies can contain account or session information.
export function failureDetails(error){
  const body=error?.body||{},data=body.data||{},details={};
  for(const key of ['actionCode','verifyType','verifyId']){
    const value=data[key];
    if((typeof value==='number'||typeof value==='string')&&/^\d{1,10}$/.test(String(value)))details[key]=Number(value);
  }
  if(Array.isArray(data.frontRuleIds))details.ruleIds=data.frontRuleIds.filter(v=>/^\d{1,10}$/.test(String(v))).slice(0,8).map(Number);
  if(data.verifyUrl)details.hasVerificationURL=true;
  const message=String(data.blockText||body.message||body.msg||'');
  if(/绑定手机/.test(message))details.reason='phone_binding';
  else if(/验证|验证码/.test(message))details.reason='verification';
  else if(/环境.*(?:异常|风险)|(?:异常|风险).*环境/.test(message))details.reason='environment';
  else if(/频繁/.test(message))details.reason='rate_limit';
  else if(/拥挤/.test(message))details.reason='congestion';
  else if(message)details.reason='other';
  return details;
}
export function sourceError(error){
  const upstream=Number(error?.body?.code??error?.code??error?.status);
  if(upstream===301||upstream===302)return new MusicError('网易云登录已过期，请重新连接。',401,'login_required');
  if(upstream===-462){
    const details=failureDetails(error);
    if(details.reason==='verification'||(details.verifyType===40&&details.hasVerificationURL))return new MusicError('请先完成网易云安全验证，再回来继续连接。',403,'source_verification');
  }
  if(upstream===-460||upstream===-462)return new MusicError('网易云暂时限制了这次请求，请稍后再试。',429,'source_restricted');
  if(upstream===429)return new MusicError('网易云请求过于频繁，请稍后再试。',429,'rate_limit');
  if(upstream===401||upstream===403)return new MusicError('网易云未允许这次访问，请在网易云 App 中确认账号状态。',403,'source_denied');
  const detail=String(error?.body?.msg||error?.message||'');
  if(/timeout|timed out|ETIMEDOUT/i.test(detail))return new MusicError('连接网易云超时，请重试。',504,'source_timeout');
  if(/ENOTFOUND|EAI_AGAIN|ECONN|socket|network/i.test(detail))return new MusicError('暂时无法连接网易云，请检查网络后重试。',502,'source_network');
  return new MusicError('网易云暂时无法完成这个请求，请稍后重试。');
}
const stages=new Map([
  ['/api/login/qrcode/unikey','qr'],['/api/login/qrcode/client/login','confirm'],
  ['/api/middle/captcha/sent/v1','sms-send'],['/api/w/login/cellphone','sms-login'],
  ['/api/w/nuser/account/get','profile'],['/api/user/playlist','playlists'],
  ['/api/v6/playlist/detail','tracks'],['/api/v3/song/detail','songs'],
  ['/api/song/enhance/player/url/v1','playback']
]);
export function mediaURL(value,kind='cover'){
  try{const u=new URL(value);const domains=kind==='audio'?['music.126.net']:['music.126.net','music.163.com'];
    if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port||!domains.some(d=>u.hostname===d||u.hostname.endsWith('.'+d)))return '';
    u.protocol='https:';return u.href;
  }catch{return '';}
}
export function songView(song){return {id:String(song.id),name:String(song.name||'未命名歌曲').slice(0,160),artist:(song.ar||song.artists||[]).map(a=>a.name).join(' / ').slice(0,240),cover:mediaURL(song.al?.picUrl||song.album?.picUrl),duration:Math.round(Number(song.dt||song.duration||0)/1000)};}
export class NeteaseSource{
  constructor(protocol,{onFailure=()=>{}}={}){this.protocol=protocol;this.cookie={};this.user=null;this.verification=null;this.onFailure=onFailure;}
  failure(path,error,retry){
    let mapped=sourceError(error);const upstream=Number(error?.body?.code??error?.code??error?.status);
    if(stages.get(path)==='sms-login'&&[400,501,502,503,505,509].includes(upstream)&&!['source_timeout','source_network'].includes(mapped.code))mapped=new MusicError('验证码不正确或已失效，请检查后重试。',400,'sms_invalid');
    if(mapped.code==='sms_invalid')this.verification=null;
    if(stages.get(path)==='sms-login'&&upstream===10004){
      const url=accountVerificationURL(error?.body?.redirectUrl);
      this.verification=url&&retry?{url,kind:'account',expiresAt:Date.now()+10*60*1000,retry,image:''}:null;
      mapped=this.verification
        ?new MusicError('网易云要求额外的账号安全验证，请通过下方官方入口完成。',403,'source_verification')
        :new MusicError('网易云拒绝了这次验证码登录（10004），且未提供可用的验证入口。请先在网易云官方 App 检查账号状态，暂勿重复获取验证码。',403,'source_login_restricted');
    }else if(mapped.code==='source_verification'){
      const url=verificationURL(error?.body?.data);
      this.verification=url&&retry?{url,expiresAt:Date.now()+10*60*1000,retry,image:''}:null;
      if(!this.verification)mapped.message='网易云要求安全验证，但没有返回可用的验证入口。请稍后重新连接。';
    }
    // Only allowlisted diagnostic fields reach logs, never raw upstream data.
    try{this.onFailure({stage:stages.get(path)||'unknown',code:mapped.code,upstream:Number.isFinite(upstream)?upstream:null,...failureDetails(error)});}catch{}
    return mapped;
  }
  async call(path,data={},crypto='eapi'){
    if(this.closed)throw new MusicError('连接已取消。',409,'cancelled');
    const retry={path,data:structuredClone(data),crypto};
    let result;
    try{result=await this.protocol.request(path,data,{crypto,cookie:{...this.cookie},timeout:15000});}
    catch(error){if(this.closed)throw new MusicError('连接已取消。',409,'cancelled');this.rememberCookies(error?.cookie);throw this.failure(path,error,retry);}
    if(this.closed)throw new MusicError('连接已取消。',409,'cancelled');
    this.rememberCookies(result.cookie);
    const body=result.body||{};
    const code=Number(body.code),valid=code===200||(path==='/api/login/qrcode/client/login'&&[800,801,802,803].includes(code));
    if(!valid)throw this.failure(path,{body},retry);
    if(this.verification?.retry?.path===path)this.verification=null;
    return body;
  }
  rememberCookies(cookies){for(const raw of Array.isArray(cookies)?cookies:[]){if(typeof raw!=='string')continue;const pair=raw.split(';')[0],at=pair.indexOf('=');if(at>0)this.cookie[pair.slice(0,at)]=pair.slice(at+1);}}
  async verificationView(){
    const challenge=this.verification;if(!challenge)return null;
    if(Date.now()>=challenge.expiresAt){this.verification={expiresAt:challenge.expiresAt};return {expired:true};}
    if(!challenge.image){try{challenge.image=await this.protocol.qr.toDataURL(challenge.url,{width:280,margin:2,errorCorrectionLevel:'M'});}catch{}}
    if(this.verification!==challenge)return null;
    return Date.now()>=challenge.expiresAt?{expired:true}:{url:challenge.url,image:challenge.image,expiresAt:challenge.expiresAt,...(challenge.kind?{kind:challenge.kind}:{})};
  }
  async resumeVerification(){
    const challenge=this.verification;
    if(!challenge||Date.now()>=challenge.expiresAt)throw new MusicError('安全验证已过期，请重新连接。',410,'verification_expired');
    const {path,data,crypto}=challenge.retry;
    const body=await this.call(path,structuredClone(data),crypto);
    if(this.verification===challenge)this.verification=null;
    const result={stage:stages.get(path),code:Number(body.code)};
    if(result.stage==='qr')Object.assign(result,await this.qrResult(body));
    if(result.stage==='profile')result.user=this.profileResult(body);
    if(result.stage==='sms-login'&&body.profile?.userId)result.user=this.profileResult(body);
    if(result.stage==='sms-send')result.acknowledgement=smsAcknowledgement(body);
    return result;
  }
  async sendSMS({phone,countrycode}){const body=await this.call('/api/middle/captcha/sent/v1',{ctcode:countrycode,secrete:'music_middleuser_pclogin',cellphone:phone,scene:'0'},'eapi');return smsAcknowledgement(body);}
  async loginSMS({phone,countrycode,captcha}){const body=await this.call('/api/w/login/cellphone',{type:'1',https:'true',phone,countrycode,captcha,remember:'true',secureCaptcha:''},'weapi');return body.profile?.userId?this.profileResult(body):null;}
  async qrResult(result){const key=result.unikey||result.data?.unikey;if(!key)throw new MusicError('暂时无法生成二维码，请重试。');return {key,image:await this.protocol.qr.toDataURL('https://music.163.com/login?codekey='+encodeURIComponent(key),{width:248,margin:2,errorCorrectionLevel:'M'})};}
  async qr(){return this.qrResult(await this.call('/api/login/qrcode/unikey',{type:3}));}
  async check(key){const result=await this.call('/api/login/qrcode/client/login',{key,type:3});return Number(result.code);}
  profileResult(result){if(!result.profile?.userId)throw new MusicError('网易云登录已过期，请重新连接。',401,'login_required');this.user={id:String(result.profile.userId),name:String(result.profile.nickname||'网易云用户').slice(0,80)};return this.user;}
  async profile(){return this.profileResult(await this.call('/api/w/nuser/account/get',{},'weapi'));}
  async playlists(offset){const result=await this.call('/api/user/playlist',{uid:this.user.id,limit:30,offset,includeVideo:false},'weapi');return {items:(result.playlist||[]).map(p=>({id:String(p.id),name:String(p.name||'歌单').slice(0,160),cover:mediaURL(p.coverImgUrl),count:Number(p.trackCount)||0})),more:!!result.more};}
  async tracks(id,offset){
    const result=await this.call('/api/v6/playlist/detail',{id,n:100000,s:0},'weapi');
    const all=result.playlist?.trackIds||[],ids=all.slice(offset,offset+50).map(t=>t.id);
    if(!ids.length)return {items:[],more:false,total:all.length};
    const detail=await this.call('/api/v3/song/detail',{c:JSON.stringify(ids.map(id=>({id}))),ids:JSON.stringify(ids)},'weapi');
    const map=new Map((detail.songs||[]).map(s=>[String(s.id),s]));
    return {items:ids.map(id=>map.get(String(id))).filter(Boolean).map(songView),more:offset+50<all.length,total:all.length};
  }
  async playback(id){
    // Use the web playback protocol, consistent with the web account/session APIs.
    // The legacy eapi + v1 combination is rejected with -460 on this endpoint.
    const result=await this.call('/api/song/enhance/player/url/v1',{ids:JSON.stringify([Number(id)]),level:'standard',encodeType:'mp3'},'weapi');
    const item=result.data?.find(s=>String(s.id)===id);
    if(item?.freeTrialInfo)throw new MusicError('这首歌目前只能试听，请在网易云中确认会员或购买状态。',403,'preview_only');
    const url=mediaURL(item?.url,'audio');if(!url)throw new MusicError('这首歌暂时无法播放，可能需要会员、购买或受地区限制。',403,'unavailable');
    return {url,expiresIn:Number(item.expi)||1200};
  }
  close(){this.closed=true;this.cookie={};this.user=null;this.verification=null;}
}
