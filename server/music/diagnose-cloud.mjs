// Temporary Docker command: node server/music/diagnose-cloud.mjs <expiry epoch>
// The normal application always starts; diagnostics are bounded and expire.
import {spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const expiry=Number(process.argv[2]),now=Math.floor(Date.now()/1000);
let run=Number.isSafeInteger(expiry)&&expiry>now&&expiry<=now+600;
if(run){
  try{writeFileSync(join(tmpdir(),'barden-music-probe-completed'),'1',{flag:'wx',mode:0o600});}catch{run=false;}
}
if(run){
  for(const variant of ['baseline','coherent'])await new Promise(resolve=>{
    const child=spawn(process.execPath,['server/music/diagnose.mjs',variant],{stdio:'inherit'});
    const timer=setTimeout(()=>child.kill('SIGKILL'),50000);
    child.on('error',()=>{clearTimeout(timer);resolve();});
    child.on('exit',()=>{clearTimeout(timer);resolve();});
  });
}
await import('../../scripts/start-cloud.mjs');
