import {spawnSync} from 'node:child_process';
const python=process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python';
const result=spawnSync(python,['-B','-m','unittest','discover','-s','server','-p',process.argv[2]||'test_*.py'],{stdio:'inherit'});
if(result.error)console.error(result.error.message+' — run npm run setup first.');
process.exit(result.status??1);
