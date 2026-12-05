import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const env={...process.env,BARDEN_API_ONLY:'1',BARDEN_MUSIC_PORT:'4174'};
function fail(message){console.error(message);process.exit(1);}
let origin;
try{origin=new URL(env.BARDEN_PUBLIC_ORIGIN);}catch{fail('Set BARDEN_PUBLIC_ORIGIN to the final Vercel HTTPS origin.');}
if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)fail('BARDEN_PUBLIC_ORIGIN must be an HTTPS origin without a path or credentials.');
if(!env.BARDEN_DATABASE_URL)fail('Set BARDEN_DATABASE_URL to persistent PostgreSQL. Cloud startup never falls back to ephemeral SQLite.');
env.BARDEN_BACKEND_HOSTS=env.BARDEN_BACKEND_HOSTS||env.RENDER_EXTERNAL_HOSTNAME||'';
if(!env.BARDEN_BACKEND_HOSTS||env.BARDEN_BACKEND_HOSTS.split(',').some(host=>! /^[a-z0-9.-]+$/.test(host)))fail('Set BARDEN_BACKEND_HOSTS to exact backend hostnames.');
for(const [name,fallback,max] of [['BARDEN_MAX_USERS','20',10000],['BARDEN_MAX_STUDY_MB','16',64]]){
  env[name]??=fallback;
  if(!/^\d+$/.test(env[name])||+env[name]<1||+env[name]>max)fail(`Invalid ${name}.`);
}
const port=Number(env.PORT||10000);
if(!Number.isInteger(port)||port<1||port>65535||port===4174)fail('Invalid PORT.');
let stopping=false;
const children=[];
function stop(code){
  if(stopping)return;stopping=true;
  for(const child of children)child.kill('SIGTERM');
  setTimeout(()=>{for(const child of children)child.kill('SIGKILL');process.exit(code);},5000).unref();
  Promise.all(children.map(child=>child.exitCode!==null?Promise.resolve():new Promise(resolve=>child.once('exit',resolve)))).then(()=>process.exit(code));
}
function run(command,args){
  const child=spawn(command,args,{cwd:root,env,stdio:'inherit'});children.push(child);
  child.on('error',()=>{console.error('A backend process could not start.');stop(1);});
  child.on('exit',()=>{if(!stopping){console.error('A backend process stopped.');stop(1);}});
  return child;
}
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>stop(0));
run(process.execPath,['server/music/service.mjs']);
let ready=false;
for(let attempt=0;attempt<40&&!stopping;attempt++){
  try{const response=await fetch('http://127.0.0.1:4174/health',{signal:AbortSignal.timeout(500)});ready=(await response.json()).service==='barden-music';}catch{}
  if(ready)break;
  await new Promise(resolve=>setTimeout(resolve,250));
}
if(!ready){console.error('Music service did not become ready.');stop(1);}
else run(env.BARDEN_PYTHON||'.venv/bin/python',['-B','server/accounts.py','--host','0.0.0.0','--port',String(port)]);
