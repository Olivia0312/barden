import test from 'node:test';
import assert from 'node:assert/strict';
import {createMusicServer} from '../server/music/service.mjs';
import {MusicError,NeteaseSource,mediaURL,sourceError,failureDetails} from '../server/music/source.mjs';
import {diagnoseMusic} from '../server/music/diagnose.mjs';

test('music service isolates account sessions and exposes only selected playlist playback',async()=>{
  let calls=0;
  const server=createMusicServer({factory:()=>({
    qr:async()=>({key:'private-qr-key',image:'data:image/png;base64,fixture'}),check:async()=>803,
    profile:async()=>({id:'7',name:'测试读者'}),playlists:async()=>({items:[{id:'1',name:'午后'}],more:false}),
    tracks:async()=>({items:[{id:'2',name:'测试音乐'}],more:false}),playback:async()=>{calls++;return {url:'https://m7.music.126.net/fixture.mp3'};},close(){}
  })});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/api/music/';
  let cookie='';
  const request=async(action,data={},options={})=>{const r=await fetch(base+action,{method:'POST',headers:{Origin:'http://localhost:4173','X-Barden-Request':'1','Content-Type':'application/json',Cookie:cookie,...options.headers},body:JSON.stringify(data)});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return {status:r.status,body:await r.json(),headers:r.headers};};
  try{
    assert.equal((await request('play',{id:'2'})).status,401);
    assert.equal((await request('qr',{}, {headers:{Origin:'http://evil.invalid'}})).status,403);
    assert.equal((await request('qr',{}, {headers:{'X-Barden-Request':''}})).status,403);
    const qr=await request('qr');assert.equal(qr.status,200);assert.ok(qr.headers.get('set-cookie').includes('HttpOnly'));assert.ok(!JSON.stringify(qr.body).includes('private-qr-key'));
    assert.equal((await request('check')).body.connected,true);
    const stranger=await fetch(base+'status');assert.equal((await stranger.json()).connected,false);
    assert.equal((await request('tracks',{id:'1'})).status,400);
    await request('playlists');await request('tracks',{id:'1'});
    assert.equal((await request('play',{id:'999',url:'http://127.0.0.1'})).status,400);
    assert.equal((await request('song/url/match')).status,404);
    assert.equal((await request('play',{id:'2'})).status,200);assert.equal(calls,1);
    const old=cookie;await request('disconnect');assert.equal((await request('play',{id:'2'},{headers:{Cookie:old}})).status,401);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('provider follows actual playback rights and allows only known HTTPS music hosts',async()=>{
  let body={code:200,data:[{id:2,url:'http://m7.music.126.net/song.mp3',freeTrialInfo:{start:0,end:30}}]};
  const source=new NeteaseSource({request:async()=>({body,cookie:[]})});
  await assert.rejects(source.playback('2'),e=>e.code==='preview_only');
  body={code:200,data:[{id:2,url:null}]};await assert.rejects(source.playback('2'),e=>e.code==='unavailable');
  body={code:200,data:[{id:2,url:'http://m7.music.126.net/song.mp3'}]};assert.equal((await source.playback('2')).url,'https://m7.music.126.net/song.mp3');
  assert.equal(mediaURL('https://music.126.net.evil.invalid/file','audio'),'');assert.equal(mediaURL('http://127.0.0.1/file','audio'),'');assert.equal(mediaURL('https://user:pass@m7.music.126.net/file','audio'),'');
  body={code:301};await assert.rejects(source.profile(),e=>e instanceof MusicError&&e.status===401);
});
test('web playback uses the supported protocol without dropping the signed-in account',async()=>{
  const source=new NeteaseSource({request:async(path,data,options)=>{
    assert.equal(options.cookie.MUSIC_U,'fixture-account');
    if(options.crypto!=='weapi')throw {status:400,body:{code:-460,message:'检测到您的网络环境存在风险，请稍后再试'}};
    assert.equal(path,'/api/song/enhance/player/url/v1');assert.equal(data.level,'standard');
    return {body:{code:200,data:[{id:2,url:'https://m7.music.126.net/test.mp3'}]},cookie:[]};
  }});
  source.cookie={MUSIC_U:'fixture-account'};
  assert.equal((await source.playback('2')).url,'https://m7.music.126.net/test.mp3');
  assert.equal(source.cookie.MUSIC_U,'fixture-account');
});
test('upstream failures are classified without reflecting private request details',()=>{
  assert.equal(sourceError({status:400,body:{code:-460}}).code,'source_restricted');
  assert.equal(sourceError({status:502,body:{code:502,msg:'timeout of 15000ms exceeded'}}).code,'source_timeout');
  assert.equal(sourceError({body:{code:302}}).code,'login_required');
  assert.equal(sourceError({body:{code:403}}).code,'source_denied');
  assert.equal(sourceError({body:{code:429}}).code,'rate_limit');
  const error=sourceError({body:{code:502,msg:'ECONNRESET https://private.invalid/?token=secret'}});
  assert.equal(error.code,'source_network');assert.ok(!error.message.includes('secret'));
});
test('confirmed QR survives a profile failure and retries without consuming the QR twice',async()=>{
  let confirmations=0,profiles=0;
  const server=createMusicServer({factory:()=>({
    qr:async()=>({key:'private-one-use-key',image:'fixture'}),
    check:async()=>{confirmations++;return 803;},
    profile:async()=>{if(++profiles===1)throw new MusicError('暂时受限',429,'source_restricted');return {id:'7',name:'读者'};},close(){}
  })});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/api/music/';
  let cookie='';
  const request=async(action,method='POST')=>{const response=await fetch(base+action,{method,headers:{Origin:'http://localhost:4173','X-Barden-Request':'1','Content-Type':'application/json',Cookie:cookie},...(method==='POST'?{body:'{}'}:{})});cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;return {status:response.status,body:await response.json()};};
  try{
    await request('qr');const failure=await request('check');
    assert.equal(failure.status,429);assert.equal(failure.body.pending,true);
    assert.equal((await request('status','GET')).body.pending,true);
    assert.equal((await(await fetch(base+'status')).json()).pending,false);
    const success=await request('check');assert.equal(success.body.connected,true);
    assert.equal(confirmations,1);assert.equal(profiles,2);
    assert.equal((await request('status','GET')).body.pending,false);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('QR errors retain their classification and diagnostics contain no credentials',async()=>{
  const events=[],secret='private-cookie-and-key';let reject=false;
  const source=new NeteaseSource({request:async()=>{const result={body:{code:-460,message:secret},cookie:['MUSIC_U='+secret]};if(reject)throw result;return result;}},{onFailure:event=>events.push(event)});
  await assert.rejects(source.check(secret),e=>e.code==='source_restricted');
  reject=true;await assert.rejects(source.profile(),e=>e.code==='source_restricted');
  assert.deepEqual(events,[{stage:'confirm',code:'source_restricted',upstream:-460,reason:'other'},{stage:'profile',code:'source_restricted',upstream:-460,reason:'other'}]);
  assert.ok(!JSON.stringify(events).includes(secret));
});
test('restriction diagnostics allowlist rule numbers without leaking verification credentials',()=>{
  const secret='private-cookie-token-and-key';
  const details=failureDetails({body:{code:-462,message:secret,data:{actionCode:'1102401',verifyType:50,verifyId:1,frontRuleIds:[1102401,secret,{}],verifyUrl:'https://example.invalid/?token='+secret,verifyToken:secret,params:{sign:secret},blockText:'请完成验证操作 '+secret}}});
  assert.deepEqual(details,{actionCode:1102401,verifyType:50,verifyId:1,ruleIds:[1102401],hasVerificationURL:true,reason:'verification'});
  assert.ok(!JSON.stringify(details).includes(secret));
  const verification=sourceError({body:{code:-462,data:{verifyType:40,verifyId:1007602,verifyUrl:'https://example.invalid/?token='+secret}}});
  assert.equal(verification.code,'source_verification');assert.equal(verification.status,403);
  assert.ok(!verification.message.includes(secret));
  assert.equal(sourceError({body:{code:-462,message:'请完成验证操作'}}).code,'source_verification');
  assert.equal(sourceError({body:{code:-462,message:'网络太拥挤'}}).code,'source_restricted');
  assert.deepEqual(failureDetails({body:{data:{actionCode:secret,verifyType:null,verifyId:{},frontRuleIds:[null,false,1e30]}}}),{ruleIds:[]});
});
test('diagnostic compares two anonymous requests with stable per-case identity and no IP override',async()=>{
  const identities=[];
  for(const variant of ['baseline','coherent','coherent']){
    const calls=[],events=[];
    const protocol={qr:{toDataURL:async()=> 'private-image'},request:async(path,data,options)=>{
      calls.push({path,data,options});
      assert.equal(options.proxy,undefined);assert.equal(options.realIP,undefined);
      return path.endsWith('unikey')?{body:{code:200,unikey:'private-key'},cookie:['NMTID=private-marker']}:{body:{code:801},cookie:[]};
    }};
    assert.equal(await diagnoseMusic(protocol,variant,{emit:e=>events.push(e),wait:async()=>{}}),801);
    assert.equal(calls.length,2);assert.equal(calls[1].options.cookie.NMTID,'private-marker');
    assert.ok(!JSON.stringify(events).includes('private'));
    if(variant==='coherent'){
      assert.equal(calls[0].options.cookie.deviceId,calls[1].options.cookie.deviceId);
      assert.match(calls[0].options.cookie.deviceId,/^[A-F0-9]{52}$/);
      assert.ok(calls[0].options.ua.includes(calls[0].options.cookie.appver));
      identities.push(calls[0].options.cookie.deviceId);
    }else assert.equal(calls[0].options.cookie.deviceId,undefined);
  }
  assert.notEqual(identities[0],identities[1]);
});
