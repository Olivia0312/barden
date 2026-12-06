import test from 'node:test';
import assert from 'node:assert/strict';
import {createMusicTestServer} from '../server/music/test-server.mjs';

const invite='fixture-test-invite-not-a-real-secret-12345',origin='https://barden.example';
async function setup(t){
  let accounts=0,closed=0;
  const expiresAt=Date.now()+3600000;
  const server=await createMusicTestServer({invite,expiresAt,origin,hosts:['127.0.0.1'],factory:()=>{
    const id=String(++accounts);return {
      qr:async()=>({key:'private-key-'+id,image:'fixture'}),check:async()=>803,
      profile:async()=>({id,name:'fixture-'+id}),playlists:async()=>({items:[{id,name:'my playlist',count:1}]}),
      close(){closed++;}
    };
  }});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.shutdown());
  const base='http://127.0.0.1:'+server.address().port;
  const client=()=>{let cookie='';return {async request(action,data,headers={}){
    const response=await fetch(base+'/api/music-test/'+action,{method:data===undefined?'GET':'POST',headers:{Origin:origin,'X-Barden-Request':'1','Content-Type':'application/json',Cookie:cookie,...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});
    cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;
    return {status:response.status,body:await response.json(),headers:response.headers};
  }}};
  return {base,client,expiresAt,accounts:()=>accounts,closed:()=>closed};
}
test('test gate blocks unauthenticated requests, wrong origins, arbitrary routes and normal account access',async t=>{
  const app=await setup(t),client=app.client();
  assert.equal((await client.request('session')).body.authorized,false);
  for(const action of ['qr','sms-send','sms-login','play','resume-verification'])assert.equal((await client.request(action,{})).status,401);
  assert.equal(app.accounts(),0);
  assert.equal((await client.request('claim',{invite:'wrong'})).status,401);
  assert.equal((await client.request('claim',{invite},{Origin:'https://evil.invalid'})).status,403);
  assert.equal((await client.request('claim',{invite},{'X-Barden-Request':''})).status,403);
  const claimed=await client.request('claim',{invite});assert.equal(claimed.body.authorized,true);
  assert.match(claimed.headers.get('set-cookie'),/HttpOnly; SameSite=Strict; Path=\/api\/music-test;/);assert.match(claimed.headers.get('set-cookie'),/Secure/);
  assert.equal(claimed.headers.get('cache-control'),'private, no-store');
  assert.equal((await client.request('session')).body.authorized,true);
  assert.equal((await client.request('arbitrary-url',{})).status,404);
  const response=await fetch(app.base+'/api/study');assert.equal(response.status,503);
  assert.equal((await(await fetch(app.base+'/api/health')).json()).mode,'music-test');
});
test('test browsers have separate music sessions and leaving revokes only that browser',async t=>{
  const app=await setup(t),a=app.client(),b=app.client(),stranger=app.client();
  for(const client of [a,b]){await client.request('claim',{invite});await client.request('qr',{});await client.request('check',{});}
  assert.equal((await a.request('status')).body.user.id,'1');assert.equal((await b.request('status')).body.user.id,'2');
  assert.equal((await stranger.request('status')).status,401);
  assert.equal((await a.request('playlists',{})).body.items[0].id,'1');assert.equal((await b.request('playlists',{})).body.items[0].id,'2');
  await a.request('leave',{});assert.equal((await a.request('status')).status,401);assert.equal((await a.request('session')).body.authorized,false);
  assert.equal((await b.request('status')).body.user.id,'2');assert.equal(app.closed(),1);
});
test('the configured expiry closes claims and existing sessions without touching a database',async t=>{
  const app=await setup(t),client=app.client();await client.request('claim',{invite});
  const now=Date.now;
  try{
    Date.now=()=>app.expiresAt+1;
    assert.equal((await client.request('status')).body.code,'test_expired');assert.equal((await client.request('claim',{invite})).status,410);
    assert.equal(app.accounts(),0);
  }finally{Date.now=now;}
});
