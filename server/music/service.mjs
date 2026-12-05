import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {loadProtocol,NeteaseSource,MusicError} from './source.mjs';
import {smsInput,createSMSLimiter} from './sms.mjs';

const TTL=8*60*60*1000,COOKIE='barden_music',token=()=>randomBytes(32).toString('base64url');
export function createMusicServer({factory,origins=['http://localhost:4173','http://127.0.0.1:4173']}={}){
  const sessions=new Map(),attempts=new Map(),limitSMS=createSMSLimiter();
  const server=http.createServer(async(req,res)=>{
    let session;
    const send=(data,status=200,cookie)=>{
      if(res.destroyed||res.writableEnded)return;
      res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
      if(cookie!==undefined)res.setHeader('Set-Cookie',`${COOKIE}=${cookie}; HttpOnly; SameSite=Strict; Path=/api/music; Max-Age=${cookie?TTL/1000:0}`);
      res.writeHead(status);res.end(JSON.stringify(data));
    };
    try{
      const host=new URL('http://'+req.headers.host).hostname,origin=req.headers.origin;
      if(!['localhost','127.0.0.1','[::1]'].includes(host))throw new MusicError('请使用本机预览地址。',403,'host');
      if(origin&&!origins.includes(origin))throw new MusicError('请从 Barden 页面连接。',403,'origin');
      if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Vary','Origin');}
      if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','GET, POST');res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Barden-Request');res.writeHead(204);res.end();return;}
      const path=new URL(req.url,'http://localhost').pathname;
      if(path==='/health'&&req.method==='GET'){send({service:'barden-music',version:1});return;}
      if(!path.startsWith('/api/music/'))throw new MusicError('找不到此功能。',404,'not_found');
      const now=Date.now();for(const [key,s] of sessions){if(now-s.touched>TTL&&!s.busy){s.active=false;s.source.close();sessions.delete(key);}}
      const cookie=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
      session=sessions.get(cookie);if(session)session.touched=now;
      const action=path.slice('/api/music/'.length);
      if(req.method==='GET'&&action==='status'){send({connected:!!session?.user,pending:!!session?.authorizedUntil&&session.authorizedUntil>now,user:session?.user||null,sms:session?.sms&&session.sms.expires>now?{phone:session.sms.phone,sent:session.sms.sent,acknowledgement:session.sms.acknowledgement,retryAfter:Math.max(0,Math.ceil((session.sms.resendAt-now)/1000))}:null,verification:session?.active?await session.source.verificationView?.()||null:null,provider:'网易云音乐'});return;}
      if(req.method!=='POST'||req.headers['x-barden-request']!=='1'||!origin)throw new MusicError('请求无效，请刷新重试。',403,'csrf');
      if(!['verify','qr','check','sms-send','sms-login','resume-verification','disconnect','playlists','tracks','play'].includes(action))throw new MusicError('找不到此功能。',404,'not_found');
      if(req.headers['content-type']?.split(';')[0]!=='application/json')throw new MusicError('请求格式不正确。',400,'input');
      let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)throw new MusicError('请求过大。',413,'input');}
      let data;try{data=JSON.parse(raw||'{}');}catch{throw new MusicError('请求格式不正确。',400,'input');}
      if(!data||typeof data!=='object'||Array.isArray(data))throw new MusicError('请求格式不正确。',400,'input');
      if(action==='disconnect'){if(session){session.active=false;session.source.close();sessions.delete(cookie);}send({connected:false},200,'');return;}
      const smsOwner=String(req.headers['x-barden-music-owner']||req.socket.remoteAddress);
      if(action==='sms-send'){
        const input=smsInput(data);
        if(session?.busy)throw new MusicError('正在连接，请稍候。',409,'busy');
        if(session?.user)throw new MusicError('已连接网易云，请先断开再更换账号。',409,'connected');
        if(sessions.size>=64)throw new MusicError('请求太频繁，请稍后再试。',429,'rate_limit');
        limitSMS(input.phone,smsOwner);
        if(session){session.active=false;session.source.close();sessions.delete(cookie);}
        const source=await factory(),id=token();session={source,active:true,touched:now,busy:true,user:null,playlists:new Set(),songs:new Set(),qr:null,sms:{...input,sent:false,resendAt:now+60000,expires:now+10*60*1000,attempts:0}};sessions.set(id,session);
        try{
          const acknowledgement=await source.sendSMS(input);session.sms.acknowledgement=acknowledgement;if(!session.active)throw new MusicError('连接已取消。',409,'cancelled');session.sms.sent=true;
          send({sent:true,acknowledgement,retryAfter:60},200,id);
        }catch(error){
          const verification=session.active?await source.verificationView?.():null;
          if(error.code==='source_verification'&&verification){send({error:error.message,code:error.code,pending:false,verification},error.status,id);return;}
          sessions.delete(id);source.close();throw error;
        }finally{session.busy=false;}return;
      }
      if(action==='qr'){
        const key=req.socket.remoteAddress,previous=(attempts.get(key)||[]).filter(t=>now-t<60000);
        if(previous.length>=6||sessions.size>=64)throw new MusicError('请求太频繁，请稍后再试。',429,'rate_limit');attempts.set(key,[...previous,now]);
        if(session?.busy)throw new MusicError('正在连接，请稍候。',409,'busy');
        if(session?.user)throw new MusicError('已连接网易云，请先断开再更换账号。',409,'connected');
        if(session){session.active=false;session.source.close();sessions.delete(cookie);}
        const source=await factory(),id=token();session={source,active:true,touched:now,busy:true,user:null,playlists:new Set(),songs:new Set(),qr:null};sessions.set(id,session);
        try{const qr=await source.qr();if(!session.active)throw new MusicError('连接已取消。',409,'cancelled');session.qr={key:qr.key,image:qr.image,expires:Date.now()+180000};send({image:qr.image,status:'waiting',expiresIn:180},200,id);}
        catch(error){
          const verification=session.active?await source.verificationView?.():null;
          if(error.code==='source_verification'&&verification){send({error:error.message,code:error.code,pending:false,verification},error.status,id);return;}
          sessions.delete(id);source.close();throw error;
        }finally{session.busy=false;}return;
      }
      if(!session)throw new MusicError('请先连接网易云账号。',401,'login_required');
      if(session.busy)throw new MusicError('上一项请求还未完成，请稍候。',409,'busy');session.busy=true;
      try{
        let output,resumed;
        if(action==='sms-login'){
          const input=smsInput(data,{login:true});
          if(session.user)throw new MusicError('已连接网易云，请先断开再更换账号。',409,'connected');
          if(!session.sms?.sent||session.sms.phone!==input.phone||session.sms.countrycode!==input.countrycode)throw new MusicError('请先为这个手机号获取验证码。',400,'sms_not_sent');
          if(now>=session.sms.expires||session.sms.attempts>=5){session.source.verification=null;throw new MusicError('请重新获取验证码后登录。',400,'sms_expired');}
          session.sms.attempts++;
          const user=await session.source.loginSMS(input);
          if(!session.active)throw new MusicError('连接已取消。',409,'cancelled');
          session.authorizedUntil=Date.now()+5*60*1000;session.sms=null;
          session.user=user||await session.source.profile();session.authorizedUntil=0;
          if(!session.active)throw new MusicError('连接已取消。',409,'cancelled');
          send({connected:true,user:session.user});return;
        }
        if(action==='resume-verification'){
          if(session.lastResume&&now-session.lastResume<2500)throw new MusicError('正在确认验证结果，请稍候。',429,'rate_limit');
          session.lastResume=now;
          if(!session.source.resumeVerification)throw new MusicError('验证已过期，请重新连接。',410,'verification_expired');
          const retryPath=session.source.verification?.retry?.path;
          if(retryPath==='/api/middle/captcha/sent/v1')limitSMS(session.sms?.phone||'',smsOwner);
          if(retryPath==='/api/w/login/cellphone'){
            if(!session.sms||now>=session.sms.expires||session.sms.attempts>=5){session.source.verification=null;throw new MusicError('请重新获取验证码后登录。',400,'sms_expired');}
            session.sms.attempts++;
          }
          resumed=await session.source.resumeVerification();
          if(!session.active)throw new MusicError('连接已取消。',409,'cancelled');
          if(resumed.stage==='sms-send'){
            session.sms.acknowledgement=resumed.acknowledgement;session.sms.sent=true;session.sms.resendAt=Date.now()+60000;session.sms.expires=Date.now()+10*60*1000;
            send({sent:true,acknowledgement:resumed.acknowledgement,retryAfter:60});return;
          }
          if(resumed.stage==='sms-login'){
            session.authorizedUntil=Date.now()+5*60*1000;session.sms=null;
            session.user=resumed.user||await session.source.profile();session.authorizedUntil=0;
            if(!session.active)throw new MusicError('连接已取消。',409,'cancelled');
            send({connected:true,user:session.user});return;
          }
          if(resumed.stage==='qr'){
            session.qr={key:resumed.key,image:resumed.image,expires:Date.now()+180000};
            send({image:resumed.image,status:'waiting',expiresIn:180});return;
          }
          if(resumed.stage==='profile'){
            session.user=resumed.user;session.authorizedUntil=0;send({connected:true,user:session.user});return;
          }
          if(session.user){send({connected:true,user:session.user});return;}
          if(resumed.stage!=='confirm')throw new MusicError('请重新连接网易云账号。',401,'login_required');
          // If the original login QR expired while the user was verifying,
          // request a new QR with the same cookies, never a new source/session.
          if(resumed.code===800||([801,802].includes(resumed.code)&&(!session.qr||Date.now()>session.qr.expires))){
            const fresh=await session.source.qr();if(!session.active)throw new MusicError('连接已取消。',409,'cancelled');session.qr={key:fresh.key,image:fresh.image,expires:Date.now()+180000};
            send({image:fresh.image,status:'waiting',expiresIn:180});return;
          }
        }
        if(action==='check'||action==='resume-verification'){
          if(session.user){send({connected:true,user:session.user});return;}
          if(!resumed&&await session.source.verificationView?.())throw new MusicError('请先完成网易云安全验证，再回来继续连接。',403,'source_verification');
          if(session.authorizedUntil&&Date.now()>session.authorizedUntil){session.authorizedUntil=0;session.source.close();send({status:'expired'});return;}
          if(!session.authorizedUntil){
            if(!resumed&&(!session.qr||Date.now()>session.qr.expires)){send({status:'expired'});return;}
            const code=resumed?.code??await session.source.check(session.qr.key);
            if(code===803){session.authorizedUntil=Date.now()+5*60*1000;session.qr=null;}
            else if(code===800){session.qr=null;output={status:'expired'};}
            else if(code===801||code===802)output={status:code===802?'confirm':'waiting',...(resumed?{image:session.qr.image}:{})};
            else throw new MusicError('暂时无法确认登录状态，请重试。');
          }
          // A confirmed QR is single-use. Retrying profile loading must retain
          // its cookies and must not poll that consumed QR again.
          if(session.authorizedUntil){session.user=await session.source.profile();session.authorizedUntil=0;output={connected:true,user:session.user};}
        }else{
          if(!session.user)throw new MusicError('请先连接网易云账号。',401,'login_required');
          const offset=Number(data.offset||0),id=String(data.id||'');
          if(!Number.isSafeInteger(offset)||offset<0||offset>100000)throw new MusicError('列表位置无效。',400,'input');
          if(action==='verify'){session.user=await session.source.profile();output={connected:true,user:session.user};}
          if(action==='playlists'){output=await session.source.playlists(offset);for(const p of output.items)session.playlists.add(p.id);}
          if(action==='tracks'){if(!session.playlists.has(id))throw new MusicError('请先选择自己的歌单。',400,'input');output=await session.source.tracks(id,offset);for(const s of output.items)session.songs.add(s.id);}
          if(action==='play'){if(!session.songs.has(id))throw new MusicError('请先从歌单中选择歌曲。',400,'input');output=await session.source.playback(id);}
        }
        if(!session.active)throw new MusicError('连接已断开。',401,'login_required');send(output);
      }finally{session.busy=false;}
    }catch(error){if(error.status===401&&session){session.user=null;session.authorizedUntil=0;session.source.close();}send({error:error instanceof MusicError?error.message:'音乐连接暂时不可用，请稍后重试。',code:error.code||'internal',...(error.retryAfter?{retryAfter:error.retryAfter}:{}),pending:!!session?.authorizedUntil&&session.authorizedUntil>Date.now(),verification:session?.active?await session.source.verificationView?.()||null:null},error.status||502);}
  });
  server.requestTimeout=25000;server.headersTimeout=10000;
  server.on('close',()=>{for(const s of sessions.values()){s.active=false;s.source.close();}sessions.clear();});
  return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  // Upstream logs may contain request objects. Keep this private service silent.
  console.log=console.warn=console.error=console.debug=()=>{};
  const protocol=await loadProtocol();
  const server=createMusicServer({factory:()=>new NeteaseSource(protocol,{onFailure:event=>process.stderr.write(JSON.stringify({service:'netease',...event})+'\n')})});
  server.listen(Number(process.env.BARDEN_MUSIC_PORT)||4174,'127.0.0.1',()=>process.stdout.write('Barden music service ready\n'));
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
}
