import {createHmac,randomBytes} from 'node:crypto';
import {MusicError} from './source.mjs';

export function smsInput(data,{login=false}={}){
  const phone=typeof data.phone==='string'?data.phone.replace(/[\s-]/g,''):'';
  const countrycode=String(data.countrycode??'86').replace(/^\+/,'');
  if(countrycode!=='86'||!/^1[3-9]\d{9}$/.test(phone))throw new MusicError('请输入正确的中国大陆手机号。',400,'sms_input');
  const captcha=typeof data.captcha==='string'?data.captcha.trim():'';
  if(login&&!/^\d{4,6}$/.test(captcha))throw new MusicError('请输入 4 至 6 位短信验证码。',400,'sms_input');
  return {phone,countrycode,...(login?{captcha}:{})};
}

// In-memory salted keys: phone numbers and codes never enter rate-limit logs/storage.
export function createSMSLimiter(){
  const salt=randomBytes(32),attempts=new Map();
  return (phone,owner)=>{
    const now=Date.now(),hour=60*60*1000;
    for(const [key,times] of attempts){const active=times.filter(t=>now-t<hour);if(active.length)attempts.set(key,active);else attempts.delete(key);}
    const key=createHmac('sha256',salt).update(phone).digest('hex'),phoneTimes=attempts.get(key)||[],ownerKey='owner:'+owner,ownerTimes=attempts.get(ownerKey)||[];
    const last=phoneTimes.at(-1);
    let retryAfter=last!==undefined&&now-last<60000?Math.ceil((60000-now+last)/1000):0;
    if(phoneTimes.length>=5)retryAfter=Math.max(retryAfter,Math.ceil((hour-now+phoneTimes[0])/1000));
    if(ownerTimes.length>=10)retryAfter=Math.max(retryAfter,Math.ceil((hour-now+ownerTimes[0])/1000));
    if(retryAfter){const error=new MusicError(retryAfter<=60?'验证码请求已提交，请稍后再发送。':'短信请求过于频繁，请稍后再试。',429,'sms_rate_limit');error.retryAfter=retryAfter;throw error;}
    attempts.set(key,[...phoneTimes,now]);attempts.set(ownerKey,[...ownerTimes,now]);
  };
}
