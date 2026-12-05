import test from 'node:test';
import assert from 'node:assert/strict';
import {verificationURL,accountVerificationURL} from '../server/music/verification.mjs';
import {NeteaseSource} from '../server/music/source.mjs';
import {createMusicServer} from '../server/music/service.mjs';

const challenge=()=>({verifyUrl:'https://st.music.163.com/encrypt-pages',verifyType:40,verifyId:1007602,verifyToken:'private-token',params:{event_id:'private-event',sign:'private-sign'}});
const restricted=()=>({body:{code:-462,data:challenge()},cookie:['NMTID=private-marker; Path=/']});
const png='data:image/png;base64,ZmFrZQ==';
const qr={toDataURL:async()=>png};

test('account verification preserves the signed URL and permits only the exact official route',()=>{
  const url='https://st.music.163.com/st/user-new/phoneReuse/index.html?scene=fixture&sign=a%2bb%2F%3d';
  assert.equal(accountVerificationURL(url),url);
  for(const value of [null,{},url.replace('https:','http:'),url.replace('st.music.163.com','st.music.163.com.evil.invalid'),url.replace('st.music.163.com','user:pass@st.music.163.com'),url.replace('st.music.163.com','st.music.163.com:444'),url.replace('index.html','another.html'),url+'#redirect',url+'\n',url+'x'.repeat(8192)])assert.equal(accountVerificationURL(value),'');
});

test('verification permits only the known official route and preserves upstream challenge fields',()=>{
  const url=new URL(verificationURL(challenge()));
  assert.equal(url.searchParams.get('verifyToken'),'private-token');
  assert.deepEqual(JSON.parse(url.searchParams.get('params')),challenge().params);
  assert.equal(url.searchParams.get('verifyType'),'40');
  for(const verifyUrl of ['javascript:alert(1)','http://st.music.163.com/encrypt-pages','https://st.music.163.com.evil.invalid/encrypt-pages','https://user:pass@st.music.163.com/encrypt-pages','https://st.music.163.com:8443/encrypt-pages','https://st.music.163.com/other'])assert.equal(verificationURL({...challenge(),verifyUrl}),'');
  for(const patch of [{verifyType:50},{verifyId:'invalid'},{verifyToken:''},{params:{event_id:'event',sign:'\n'}}])assert.equal(verificationURL({...challenge(),...patch}),'');
});

test('resuming replays original data, keeps error cookies, and requires an upstream success',async()=>{
  let blocked=true;const requests=[],events=[];
  const source=new NeteaseSource({qr,request:async(path,data,options)=>{
    requests.push({path,data:structuredClone(data),options});data.header='mutated-by-protocol';
    if(blocked)throw restricted();return {body:{code:801},cookie:[]};
  }},{onFailure:event=>events.push(event)});
  await assert.rejects(source.check('private-login-key'),{code:'source_verification'});
  const view=await source.verificationView();assert.equal(view.image,png);assert.ok(view.url.startsWith('https://st.music.163.com/encrypt-pages?'));
  await assert.rejects(source.resumeVerification(),{code:'source_verification'});
  assert.ok(await source.verificationView());blocked=false;
  assert.deepEqual(await source.resumeVerification(),{stage:'confirm',code:801});
  assert.equal(await source.verificationView(),null);
  assert.deepEqual(requests[2].data,{key:'private-login-key',type:3});
  assert.equal(requests[2].options.cookie.NMTID,'private-marker');
  assert.ok(!JSON.stringify(events).includes('private-'));
});

test('expired or closed verification does not replay and an in-flight close cannot restore credentials',async()=>{
  let release;let count=0;
  const source=new NeteaseSource({qr,request:async()=>{count++;throw restricted();}});
  await assert.rejects(source.check('key'));
  source.verification.expiresAt=Date.now()-1;
  assert.deepEqual(await source.verificationView(),{expired:true});
  await assert.rejects(source.resumeVerification(),{code:'verification_expired'});assert.equal(count,1);
  source.close();assert.equal(await source.verificationView(),null);
  const delayed=new NeteaseSource({qr,request:()=>new Promise(resolve=>{release=resolve;})});
  const job=delayed.check('key');delayed.close();release({body:{code:803},cookie:['MUSIC_U=private']});
  await assert.rejects(job,{code:'cancelled'});assert.deepEqual(delayed.cookie,{});
});

async function service(t,protocol){
  let factories=0;const server=createMusicServer({factory:()=>{factories++;return new NeteaseSource({qr,...protocol});}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});
  const base='http://127.0.0.1:'+server.address().port+'/api/music/';let cookie='';
  return {factories:()=>factories,request:async(action,{stranger=false,data={}}={})=>{
    const response=await fetch(base+action,{method:action==='status'?'GET':'POST',headers:{Origin:'http://localhost:4173','X-Barden-Request':'1','Content-Type':'application/json',Cookie:stranger?'':cookie},...(action==='status'?{}:{body:JSON.stringify(data)})});
    if(!stranger)cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;
    return {status:response.status,body:await response.json(),headers:response.headers};
  }};
}

test('challenge survives reopening, belongs only to its session, and forged completion does not authorize',async t=>{
  let checks=0;
  const app=await service(t,{request:async path=>{if(path.endsWith('unikey'))return {body:{code:200,unikey:'key'}};checks++;throw restricted();}});
  await app.request('qr');const failure=await app.request('check');
  assert.equal(failure.status,403);assert.ok(failure.body.verification.url);assert.equal(failure.headers.get('cache-control'),'no-store');
  assert.ok((await app.request('status')).body.verification.image);
  assert.equal((await app.request('status',{stranger:true})).body.verification,null);
  assert.equal((await app.request('resume-verification',{stranger:true})).status,401);
  await app.request('check');assert.equal(checks,1,'Automatic checks are paused during verification');
  const forged=await app.request('resume-verification',{data:{verified:true,connected:true}});
  assert.equal(forged.status,403);assert.ok(forged.body.verification);assert.equal(forged.body.connected,undefined);assert.equal(checks,2);
  await app.request('disconnect');assert.equal((await app.request('status')).body.verification,null);
});

test('QR creation challenge preserves a session; resuming gets the login QR without replacing it',async t=>{
  let calls=0;
  const app=await service(t,{request:async(path,data,options)=>{if(++calls===1)throw restricted();assert.equal(options.cookie.NMTID,'private-marker');return {body:{code:200,unikey:'private-key'}};}});
  const first=await app.request('qr');assert.equal(first.status,403);assert.ok(first.headers.get('set-cookie'));assert.ok(first.body.verification);
  const resumed=await app.request('resume-verification');assert.equal(resumed.body.status,'waiting');assert.equal(resumed.body.image,png);assert.equal(app.factories(),1);
  assert.ok(!JSON.stringify(resumed.body).includes('private-key'));
});

test('expired login QR is replaced within the verified session, retaining its cookies',async t=>{
  let blocked=true,qrCalls=0;
  const app=await service(t,{request:async(path,data,options)=>{
    if(path.endsWith('unikey')){qrCalls++;if(qrCalls>1)assert.equal(options.cookie.NMTID,'private-marker');return {body:{code:200,unikey:'key-'+qrCalls}};}
    if(blocked)throw restricted();return {body:{code:800}};
  }});
  await app.request('qr');await app.request('check');blocked=false;
  const result=await app.request('resume-verification');assert.equal(result.body.status,'waiting');assert.equal(result.body.image,png);assert.equal(qrCalls,2);assert.equal(app.factories(),1);
});

test('profile verification resumes confirmed authorization without consuming the login QR twice',async t=>{
  let checks=0,profiles=0;
  const app=await service(t,{request:async path=>{
    if(path.endsWith('unikey'))return {body:{code:200,unikey:'private-key'}};
    if(path.includes('client/login')){checks++;return {body:{code:803}};}
    if(++profiles===1)throw restricted();return {body:{code:200,profile:{userId:7,nickname:'读者'}}};
  }});
  await app.request('qr');const failure=await app.request('check');assert.equal(failure.body.pending,true);assert.ok(failure.body.verification);
  const resumed=await app.request('resume-verification');assert.equal(resumed.body.connected,true);assert.equal(checks,1);assert.equal(profiles,2);
  assert.equal((await app.request('status')).body.verification,null);
});

test('provider-confirmed login resumes after the local QR lifetime, then verifies the profile',async t=>{
  let blocked=true;const originalNow=Date.now;
  const app=await service(t,{request:async path=>{
    if(path.endsWith('unikey'))return {body:{code:200,unikey:'private-key'}};
    if(path.includes('client/login')){if(blocked)throw restricted();return {body:{code:803}};}
    return {body:{code:200,profile:{userId:9,nickname:'读者'}}};
  }});
  await app.request('qr');await app.request('check');blocked=false;
  try{
    Date.now=()=>originalNow()+4*60*1000;
    const result=await app.request('resume-verification');assert.equal(result.body.connected,true);assert.equal(result.body.user.id,'9');
  }finally{Date.now=originalNow;}
});
