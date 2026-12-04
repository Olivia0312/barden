import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url));
process.chdir(root);
const venv=process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python';
function run(command,args){
  const result=spawnSync(command,args,{stdio:'inherit'});
  if(result.error||result.status!==0){console.error(result.error?.message||'Setup failed. See the command output above.');process.exit(result.status||1);}
}
if(!existsSync(venv)){
  const python=[process.env.BARDEN_PYTHON,'python3','python'].filter(Boolean).find(command=>spawnSync(command,['-c','import sys; sys.exit(sys.version_info < (3, 10))'],{stdio:'ignore'}).status===0);
  if(!python){console.error('Install Python 3.10 or later, then run npm run setup again.');process.exit(1);}
  run(python,['-m','venv','.venv']);
}
run(venv,['-m','pip','install','-r','server/requirements.lock.txt']);
console.log('Ready. Run npm start, then open http://localhost:4180. Music integration is optional: npm run setup:music.');
