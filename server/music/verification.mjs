// The upstream encrypt-pages route runs the verification in the NetEase App.
// Pass its own challenge fields through; never manufacture a validation result.
export function verificationURL(data){
  if(!data||typeof data!=='object')return '';
  try{
    const supplied=new URL(data.verifyUrl);
    if(supplied.protocol!=='https:'||supplied.hostname!=='st.music.163.com'||supplied.pathname!=='/encrypt-pages'||supplied.port||supplied.username||supplied.password)return '';
    const type=Number(data.verifyType),id=String(data.verifyId);
    if(![20,40,41].includes(type)||!/^\d{1,10}$/.test(id))return '';
    const token=data.verifyToken,event=data.params?.event_id,sign=data.params?.sign;
    if(![token,event,sign].every(value=>typeof value==='string'&&value.length>0&&value.length<=4096&&!/[\x00-\x1f\x7f]/.test(value)))return '';
    const url=new URL('https://st.music.163.com/encrypt-pages');
    url.searchParams.set('verifyId',id);url.searchParams.set('verifyType',String(type));
    url.searchParams.set('verifyToken',token);url.searchParams.set('params',JSON.stringify({event_id:event,sign}));
    url.searchParams.set('bizKey','login');
    return url.href;
  }catch{return '';}
}

// Login code 10004 uses a different official account-verification page.
// Keep its signed query unchanged; only expose this exact HTTPS route to its
// session owner. Never visit it on the server or infer that verification passed.
export function accountVerificationURL(value){
  if(typeof value!=='string'||value.length>8192||/[\x00-\x20\x7f\\]/.test(value))return '';
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.hostname!=='st.music.163.com'||url.pathname!=='/st/user-new/phoneReuse/index.html'||url.port||url.username||url.password||url.hash)return '';
    return value;
  }catch{return '';}
}
