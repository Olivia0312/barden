import test from 'node:test';
import assert from 'node:assert/strict';
import {NeteaseSource,smsAcknowledgement} from '../server/music/source.mjs';
import {createMusicServer} from '../server/music/service.mjs';
import {smsInput,createSMSLimiter} from '../server/music/sms.mjs';

// Fixture values never reach a real provider or send real SMS messages.
const phone='13800000000',captcha='123456';
const challenge={code:-462,data:{verifyUrl:'https://st.music.163.com/encrypt-pages',verifyType:40,verifyId:1007602,verifyToken:'private-verification',params:{event_id:'private-event',sign:'private-sign'}}};
async function setup(t,handler){
  const calls=[],events=[];
  const server=createMusicServer({factory:()=>new NeteaseSource({qr:{toDataURL:async()=> 'data:image/png;base64,ZmFrZQ=='},request:async(path,data,options)=>{calls.push({path,data:structuredClone(data),options});return handler(path,data,options);}},{onFailure:e=>events.push(e)})});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});
  const base='http://127.0.0.1:'+server.address().port+'/api/music/';let cookie='';
  return {calls,events,async request(action,data={},stranger=false){
    const response=await fetch(base+action,{method:action==='status'?'GET':'POST',headers:{Origin:'http://localhost:4173','X-Barden-Request':'1','Content-Type':'application/json',Cookie:stranger?'':cookie},...(action==='status'?{}:{body:JSON.stringify(data)})});
    if(!stranger)cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;
    return {status:response.status,body:await response.json(),headers:response.headers};
  }};
}
test('SMS input and resend limits validate before any provider call',()=>{
  assert.deepEqual(smsInput({phone:'138 0000 0000'}),{phone,countrycode:'86'});
  for(const input of [{phone:'wrong'},{phone,countrycode:'1'},{phone:{}}])assert.throws(()=>smsInput(input),{code:'sms_input'});
  assert.throws(()=>smsInput({phone,captcha:'abc'},{login:true}),{code:'sms_input'});
  const limit=createSMSLimiter();limit(phone,'a');assert.throws(()=>limit(phone,'b'),e=>e.code==='sms_rate_limit'&&e.retryAfter<=60);
});
test('HTTP/API success never proves delivery and explicit send refusal is not accepted',async t=>{
  assert.equal(smsAcknowledgement({code:200,data:true}),'accepted');
  assert.equal(smsAcknowledgement({code:200}),'unconfirmed');
  assert.equal(smsAcknowledgement({code:200,data:{private:'do-not-reflect'}}),'unconfirmed');
  for(const body of [{code:200,data:false},{code:200,success:false},{code:200,data:{success:false}}])assert.throws(()=>smsAcknowledgement(body),{code:'sms_not_accepted'});
  const app=await setup(t,async()=>({body:{code:200,data:false}}));
  const reply=await app.request('sms-send',{phone});assert.equal(reply.body.code,'sms_not_accepted');assert.equal(reply.body.sent,undefined);
  assert.equal((await app.request('sms-login',{phone,captcha})).status,401);
});
test('SMS login keeps cookies private and same-phone ownership; success exposes only profile',async t=>{
  const app=await setup(t,async(path,data,options)=>{
    if(path.endsWith('/sent/v1')){
      assert.equal(path,'/api/middle/captcha/sent/v1');assert.equal(options.crypto,'eapi');
      assert.deepEqual(data,{ctcode:'86',secrete:'music_middleuser_pclogin',cellphone:phone,scene:'0'});
      assert.equal(options.realIP,undefined);assert.equal(options.proxy,undefined);
      return {body:{code:200,data:true},cookie:['NMTID=private-marker']};
    }
    assert.equal(options.crypto,'weapi');
    assert.equal(options.cookie.NMTID,'private-marker');assert.equal(data.captcha,captcha);assert.equal(data.password,undefined);
    return {body:{code:200,profile:{userId:7,nickname:'读者'},token:'private-token'},cookie:['MUSIC_U=private-login']};
  });
  assert.equal((await app.request('sms-send',{phone:'no'})).status,400);assert.equal(app.calls.length,0);
  assert.equal((await app.request('sms-login',{phone,captcha})).status,401);
  const sent=await app.request('sms-send',{phone});assert.equal(sent.body.sent,true);assert.equal(sent.headers.get('cache-control'),'no-store');
  assert.equal((await app.request('status')).body.sms.phone,phone);
  assert.equal((await app.request('status')).body.sms.sent,true);
  assert.equal((await app.request('status',{},true)).body.sms,null);
  assert.equal((await app.request('sms-send',{phone})).body.code,'sms_rate_limit');
  assert.equal((await app.request('sms-login',{phone,captcha},true)).status,401);
  assert.equal((await app.request('sms-login',{phone:'13900000000',captcha})).body.code,'sms_not_sent');
  const logged=await app.request('sms-login',{phone,captcha});assert.deepEqual(logged.body,{connected:true,user:{id:'7',name:'读者'}});
  assert.equal(app.calls.length,2);assert.ok(!JSON.stringify(logged.body).includes('private'));
  assert.equal((await app.request('status',{},true)).body.connected,false);
  assert.equal((await app.request('sms-send',{phone})).status,409);
});
test('bad SMS codes can retry with a bound budget, no credentials in diagnostic errors',async t=>{
  const app=await setup(t,async path=>path.endsWith('/sent/v1')?{body:{code:200}}:{body:{code:503,msg:'private '+phone+captcha}});
  await app.request('sms-send',{phone});
  for(let i=0;i<5;i++)assert.equal((await app.request('sms-login',{phone,captcha})).body.code,'sms_invalid');
  assert.equal((await app.request('sms-login',{phone,captcha})).body.code,'sms_expired');
  assert.equal(app.calls.length,6);assert.ok(!JSON.stringify(app.events).includes(phone));assert.ok(!JSON.stringify(app.events).includes(captcha));
});
test('SMS login challenge resumes within original session without sending another SMS',async t=>{
  let blocked=true;
  const app=await setup(t,async(path,data,options)=>{
    if(path.endsWith('/sent/v1'))return {body:{code:200}};
    if(blocked)throw {body:challenge,cookie:['NMTID=private-marker']};
    assert.equal(options.cookie.NMTID,'private-marker');assert.equal(data.captcha,captcha);
    return {body:{code:200,profile:{userId:9,nickname:'读者'}}};
  });
  await app.request('sms-send',{phone});const failure=await app.request('sms-login',{phone,captcha});
  assert.equal(failure.body.code,'source_verification');assert.ok(failure.body.verification);
  assert.equal((await app.request('status',{},true)).body.verification,null);
  blocked=false;assert.equal((await app.request('resume-verification')).body.connected,true);
  assert.equal(app.calls.filter(c=>c.path.endsWith('/sent/v1')).length,1);
  assert.equal((await app.request('status')).body.verification,null);
});
test('SMS send challenge retains its owner and cannot bypass the resend cooldown',async t=>{
  const app=await setup(t,async()=>{throw {body:challenge};});
  const failure=await app.request('sms-send',{phone});assert.ok(failure.headers.get('set-cookie'));assert.ok(failure.body.verification);
  assert.equal((await app.request('resume-verification')).body.code,'sms_rate_limit');assert.equal(app.calls.length,1);
  assert.equal((await app.request('sms-login',{phone,captcha})).body.code,'sms_not_sent');
});
test('V1 send resumes once after cooldown with its original scene and cookies',async t=>{
  let blocked=true;const now=Date.now;
  const app=await setup(t,async(path,data,options)=>{
    assert.equal(path,'/api/middle/captcha/sent/v1');assert.equal(options.crypto,'eapi');assert.equal(data.scene,'0');
    if(blocked)throw {body:challenge,cookie:['NMTID=private-marker']};
    assert.equal(options.cookie.NMTID,'private-marker');return {body:{code:200,data:true}};
  });
  await app.request('sms-send',{phone});blocked=false;
  try{
    Date.now=()=>now()+61000;
    const reply=await app.request('resume-verification');assert.equal(reply.body.sent,true);assert.equal(reply.body.acknowledgement,'accepted');
    assert.equal(app.calls.length,2);assert.equal((await app.request('status')).body.verification,null);
  }finally{Date.now=now;}
});
test('successful SMS auth retries profile without consuming the code again',async t=>{
  let profiles=0;
  const app=await setup(t,async path=>{
    if(path.endsWith('/sent/v1')||path.endsWith('/cellphone'))return {body:{code:200},cookie:['MUSIC_U=private-login']};
    if(++profiles===1)throw {body:{code:-460}};
    return {body:{code:200,profile:{userId:1,nickname:'读者'}}};
  });
  await app.request('sms-send',{phone});assert.equal((await app.request('sms-login',{phone,captcha})).body.pending,true);
  assert.equal((await app.request('check')).body.connected,true);
  assert.equal(app.calls.filter(c=>c.path.endsWith('/cellphone')).length,1);
});

test('login 10004 exposes only an official account challenge to its owner and resumes the same session',async t=>{
  const url='https://st.music.163.com/st/user-new/phoneReuse/index.html?scene=fixture&sign=private%2bsign';
  let blocked=true;const now=Date.now;
  const app=await setup(t,async(path,data,options)=>{
    if(path.endsWith('/sent/v1'))return {body:{code:200,data:true},cookie:['NMTID=private-marker']};
    assert.equal(options.cookie.NMTID,'private-marker');assert.equal(data.captcha,captcha);
    if(blocked)throw {body:{code:10004,redirectUrl:url,message:'private '+phone+captcha},cookie:['NMTID=private-marker']};
    return {body:{code:200,profile:{userId:11,nickname:'读者'}}};
  });
  await app.request('sms-send',{phone});const failure=await app.request('sms-login',{phone,captcha});
  assert.equal(failure.status,403);assert.equal(failure.body.code,'source_verification');
  assert.equal(failure.body.verification.kind,'account');assert.equal(failure.body.verification.url,url);
  assert.equal(failure.headers.get('cache-control'),'no-store');assert.equal(failure.body.connected,undefined);
  assert.equal((await app.request('status',{},true)).body.verification,null);
  assert.equal((await app.request('resume-verification',{},true)).status,401);
  assert.equal(app.calls.length,2,'No automatic login retry or extra SMS');
  assert.equal((await app.request('status')).body.verification.url,url);
  assert.equal((await app.request('resume-verification',{verified:true})).body.code,'source_verification','Client cannot claim authorization');
  try{
    Date.now=()=>now()+3000;blocked=false;
    assert.deepEqual((await app.request('resume-verification')).body,{connected:true,user:{id:'11',name:'读者'}});
  }finally{Date.now=now;}
  assert.equal((await app.request('status')).body.verification,null);
  assert.equal(app.calls.filter(c=>c.path.endsWith('/sent/v1')).length,1);
  for(const privateValue of [phone,captcha,url,'private'])assert.ok(!JSON.stringify(app.events).includes(privateValue));
  assert.equal(app.events[0].upstream,10004);
});

test('10004 without a trusted account URL is a login refusal, not a wrong-code error or a retry loop',async()=>{
  for(const redirectUrl of [undefined,'https://evil.invalid/verify','https://st.music.163.com/unknown']){
    let calls=0;const source=new NeteaseSource({request:async()=>{calls++;return {body:{code:10004,redirectUrl,message:'private-response'}};}});
    // A new refusal must not leave an obsolete slider challenge visible.
    source.verification={url:'https://st.music.163.com/encrypt-pages?old',retry:{},expiresAt:Date.now()+60000};
    await assert.rejects(source.loginSMS({phone,countrycode:'86',captcha}),error=>error.code==='source_login_restricted'&&error.status===403&&!error.message.includes('private-response'));
    assert.equal(await source.verificationView(),null);assert.equal(calls,1);
  }
  const source=new NeteaseSource({request:async()=>({body:{code:10004,redirectUrl:'https://st.music.163.com/st/user-new/phoneReuse/index.html'}})});
  await assert.rejects(source.profile(),{code:'source_unavailable'});
  assert.equal(await source.verificationView(),null,'Do not reinterpret unrelated endpoint codes');
});
