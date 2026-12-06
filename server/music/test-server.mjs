// Opt-in, time-limited music diagnostics. This runtime never opens the Barden
// account database and never serves account, study or book-source operations.
import http from 'node:http';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createMusicServer} from './service.mjs';
import {loadProtocol,NeteaseSource} from './source.mjs';

const actions=new Set(['status','verify','qr','check','sms-send','sms-login','resume-verification','disconnect','playlists','tracks','play']);
const COOKIE='barden_music_test';
const digest=value=>createHash('sha256').update(value).digest();
export async function createMusicTestServer({factory,invite,expiresAt,origin,hosts,secure=true}){
  if(typeof invite!=='string'||invite.length<32||!Number.isFinite(expiresAt)||expiresAt<=Date.now()||expiresAt-Date.now()>12*3600000)throw Error('Invalid music test configuration');
  const sessions=new Map(),inviteHash=digest(invite);invite='';let failedClaims=0;
  const music=createMusicServer({factory});
  await new Promise((resolve,reject)=>{music.once('error',reject);music.listen(0,'127.0.0.1',resolve);});
  const musicBase='http://127.0.0.1:'+music.address().port+'/api/music/';
  const server=http.createServer(async(req,res)=>{
    const send=(body,status=200,sessionId)=>{
      if(res.destroyed||res.writableEnded)return;
      res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');
      res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
      if(sessionId!==undefined)res.setHeader('Set-Cookie',`${COOKIE}=${sessionId}; HttpOnly; SameSite=Strict; Path=/api/music-test; Max-Age=${sessionId?Math.max(0,Math.floor((expiresAt-Date.now())/1000)):0}${secure?'; Secure':''}`);
      res.writeHead(status);res.end(JSON.stringify(body));
    };
    try{
      if(!hosts.includes(new URL('http://'+req.headers.host).hostname)){send({error:'请求地址无效。',code:'host'},403);return;}
      const path=new URL(req.url,'http://localhost').pathname;
      if(path==='/api/health'&&req.method==='GET'){send({ok:true,mode:'music-test'});return;}
      if(!path.startsWith('/api/music-test/')){send({error:'账号服务暂不可用，请稍后再试。',code:'service-unavailable'},503);return;}
      if(Date.now()>=expiresAt){send({error:'音乐测试已结束。',code:'test_expired'},410);return;}
      const action=path.slice('/api/music-test/'.length),mutation=req.method==='POST';
      if((req.headers.origin&&req.headers.origin!==origin)||(mutation&&(req.headers.origin!==origin||req.headers['x-barden-request']!=='1'))){send({error:'请从 Barden 测试页面进入。',code:'origin'},403);return;}
      if(!['GET','POST'].includes(req.method)||((action==='session'||action==='status')?mutation:!mutation)){send({error:'请求无效。',code:'method'},405);return;}
      const cookie=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
      let session=sessions.get(cookie);
      if(action==='session'){send({authorized:!!session,expiresAt});return;}
      if(action!=='claim'&&!session){send({error:'请使用专属测试链接进入。',code:'test_required'},401);return;}
      let data={};
      if(mutation){
        if(req.headers['content-type']?.split(';')[0]!=='application/json'){send({error:'请求格式不正确。',code:'input'},400);return;}
        let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096){send({error:'请求过大。',code:'input'},413);return;}}
        try{data=JSON.parse(raw);}catch{send({error:'请求格式不正确。',code:'input'},400);return;}
        if(!data||typeof data!=='object'||Array.isArray(data)){send({error:'请求格式不正确。',code:'input'},400);return;}
      }
      if(action==='claim'){
        if(typeof data.invite!=='string'||!timingSafeEqual(digest(data.invite),inviteHash)){failedClaims++;send({error:'测试口令无效。',code:failedClaims>=30?'rate_limit':'test_required'},failedClaims>=30?429:401);return;}
        if(session){send({authorized:true,expiresAt});return;}
        if(sessions.size>=4){send({error:'测试设备数量已达上限。',code:'rate_limit'},429);return;}
        const id=randomBytes(32).toString('base64url');sessions.set(id,{cookie:'',busy:false});send({authorized:true,expiresAt},200,id);return;
      }
      if(!actions.has(action)&&action!=='leave'){send({error:'找不到此功能。',code:'not_found'},404);return;}
      if(session.busy){send({error:'上一项请求还未完成，请稍候。',code:'busy'},409);return;}
      session.busy=true;
      try{
        const response=await fetch(musicBase+(action==='leave'?'disconnect':action),{method:mutation?'POST':'GET',headers:{Origin:'http://localhost:4173','X-Barden-Request':'1','Content-Type':'application/json','X-Barden-Music-Owner':cookie,Cookie:session.cookie},...(mutation?{body:JSON.stringify(action==='leave'?{}:data)}:{}),signal:AbortSignal.timeout(25000),redirect:'error'});
        session.cookie=response.headers.get('set-cookie')?.split(';')[0]||session.cookie;
        const body=await response.json();
        if(Date.now()>=expiresAt){send({error:'音乐测试已结束。',code:'test_expired'},410);return;}
        if(action==='leave'){sessions.delete(cookie);send({authorized:false},200,'');}
        else send(body,response.status);
      }finally{session.busy=false;}
    }catch{send({error:'音乐测试服务暂时没有响应，请稍后再试。',code:'test_unavailable'},502);}
  });
  server.requestTimeout=30000;server.headersTimeout=10000;
  server.shutdown=async()=>{sessions.clear();server.closeAllConnections();music.closeAllConnections();await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>music.close(r))]);};
  return server;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const expiresAt=Number(process.env.BARDEN_MUSIC_TEST_UNTIL)*1000;
  if(!expiresAt||expiresAt<=Date.now())await import('../../scripts/start-cloud.mjs');
  else{
    // The protocol dependency sometimes logs raw errors; suppress those logs.
    console.log=console.warn=console.error=console.debug=()=>{};
    const protocol=await loadProtocol();
    const server=await createMusicTestServer({invite:process.env.BARDEN_MUSIC_TEST_TOKEN,expiresAt,origin:process.env.BARDEN_PUBLIC_ORIGIN,hosts:[process.env.RENDER_EXTERNAL_HOSTNAME],factory:()=>new NeteaseSource(protocol,{onFailure:({stage,code,upstream,verifyType})=>process.stderr.write(JSON.stringify({service:'netease',stage,code,upstream,...(verifyType?{verifyType}:{})})+'\n')})});
    server.listen(Number(process.env.PORT)||10000,'0.0.0.0',()=>process.stdout.write('Barden isolated music test ready\n'));
    const expiry=setTimeout(async()=>{await server.shutdown();await import('../../scripts/start-cloud.mjs');},expiresAt-Date.now());
    for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{clearTimeout(expiry);await server.shutdown();process.exit(0);});
  }
}
