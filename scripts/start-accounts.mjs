import {existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
if(existsSync(root+'.env'))process.loadEnvFile(root+'.env');
const python=process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python';
if(!existsSync(new URL('../'+python,import.meta.url))){
  console.error('请先在项目目录运行：python3 -m venv .venv\n然后运行：.venv/bin/python -m pip install -r server/requirements.txt');
  process.exit(1);
}
let music;
try{
  const response=await fetch('http://127.0.0.1:4174/health',{signal:AbortSignal.timeout(800)});
  if((await response.json()).service!=='barden-music')throw Error('音乐服务端口已被其他程序使用');
}catch(error){
  if(error.message==='音乐服务端口已被其他程序使用')console.warn(error.message);
  else if(existsSync(new URL('../server/music/node_modules/@neteasecloudmusicapienhanced/api/package.json',import.meta.url))){
    music=spawn(process.execPath,['server/music/service.mjs'],{cwd:root,stdio:'inherit'});
    music.on('error',()=>console.warn('音乐服务启动失败，环境音仍可使用。'));
  }else console.warn('网易云组件尚未安装。需要时运行 npm --prefix server/music ci --ignore-scripts');
}
const child=spawn(python,['-B','server/accounts.py',...process.argv.slice(2)],{cwd:root,stdio:'inherit'});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{child.kill(signal);music?.kill(signal);});
child.on('exit',code=>{music?.kill();process.exit(code??0);});
