// Manual, account-free diagnostic. Run each case in a fresh process so upstream
// module-global cookies cannot cross-contaminate the comparison. Never scan its QR.
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {loadProtocol,NeteaseSource} from './source.mjs';

export async function diagnoseMusic(protocol,variant,{emit=()=>{},wait=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  if(!['baseline','coherent'].includes(variant))throw new Error('Unknown diagnostic case');
  const identity={os:'pc',osver:'Microsoft-Windows-10-Professional-build-19045-64bit',appver:'3.1.29.205117',channel:'netease',deviceId:randomBytes(26).toString('hex').toUpperCase()};
  const ua='Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36 Chrome/91.0.4472.164 NeteaseMusicDesktop/3.1.29.205117';
  const wrapped={...protocol,request:async(path,data,options)=>{
    // Keep the actual network exit unchanged: no proxy or claimed IP headers.
    if(variant==='coherent')options={...options,cookie:{...options.cookie,...identity},ua:options.crypto==='eapi'?ua:options.ua};
    try{return await protocol.request(path,data,options);}
    catch(error){
      const detail=error?.body?.data;
      if(Number(error?.body?.code)===-462&&detail){
        let u;try{u=new URL(detail.verifyUrl);}catch{}
        // Report the public verification route's shape, never its query values.
        const trusted=u?.protocol==='https:'&&['music.163.com','st.music.163.com'].includes(u.hostname);
        emit({variant,stage:'verification_shape',trustedHost:trusted?u.hostname:'unknown',path:trusted&&/^\/[a-zA-Z/_.-]{1,100}$/.test(u.pathname)?u.pathname:'unknown',queryFields:trusted?['verifyId','verifyType','verifyToken','params','token','captchaId'].filter(k=>u.searchParams.has(k)):[],hasToken:typeof detail.verifyToken==='string'&&!!detail.verifyToken,hasEvent:!!detail.params?.event_id,hasSignature:!!detail.params?.sign});
      }
      throw error;
    }
  }};
  const source=new NeteaseSource(wrapped,{onFailure:event=>emit({variant,...event})});
  try{
    const qr=await source.qr();emit({variant,stage:'qr',upstream:200});
    await wait(2500);
    const code=await source.check(qr.key);emit({variant,stage:'confirm',upstream:code});
    return code;
  }catch{return null;}
  finally{source.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  // Upstream prints raw errors to console directly; suppress them before loading.
  console.log=console.warn=console.error=console.debug=()=>{};
  const variant=process.argv[2];
  if(!['baseline','coherent'].includes(variant)){
    process.stderr.write('Usage: node server/music/diagnose.mjs baseline|coherent\n');process.exit(2);
  }
  const timeout=setTimeout(()=>{process.stdout.write(JSON.stringify({service:'netease-probe',variant,stage:'timeout'})+'\n');process.exit(1);},45000);
  try{
    const protocol=await loadProtocol();
    await diagnoseMusic(protocol,variant,{emit:event=>process.stdout.write(JSON.stringify({service:'netease-probe',...event})+'\n')});
  }catch{process.stdout.write(JSON.stringify({service:'netease-probe',variant,stage:'setup_failed'})+'\n');process.exitCode=1;}
  finally{clearTimeout(timeout);}
}
