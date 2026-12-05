const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));
export const PHOTO_FRAMES={
  'wall-art':{name:'墙上相框',width:.70,height:.95,position:[0,.55,.079]},
  'desk-frame':{name:'桌面相框',width:.48,height:.36,position:[0,.29,.071]}
};
// Keep existing TV placements loadable as decoration; viewing is withdrawn.
export const PERSONAL_FURNITURE=[
  {id:'desk-frame',name:'橡木桌面相框',category:'摆件',w:.60,d:.30,h:.57,accessory:true,x:2.45,y:1.33,z:-1.60,parent:'desk'},
  {id:'room-tv',name:'胡桃木电视',category:'影音',w:1.45,d:.58,h:1.28,x:2.5,y:0,z:1.9,catalog:false}
].map(item=>({...item,personal:true,defaultVisible:false,thumbnail:`assets/personal-furniture/${item.id}.png`}));
export function normalizePhoto(value){
  if(!value||typeof value.src!=='string'||!/^data:image\/(jpeg|png|webp);base64,/.test(value.src)||value.src.length>2*1024*1024)return null;
  return {src:value.src,x:clamp(value.x??.5,0,1),y:clamp(value.y??.5,0,1),zoom:clamp(value.zoom??1,1,3)};
}
export function normalizePhotos(value){return Object.fromEntries(Object.keys(PHOTO_FRAMES).map(id=>[id,normalizePhoto(value?.[id])]).filter(([,photo])=>photo));}
// x/y describe travel within the available crop, not the image's absolute centre.
export function photoCrop(width,height,ratio,photo={}){
  const zoom=clamp(photo.zoom??1,1,3),w=Math.min(width,height*ratio)/zoom,h=w/ratio;
  return {x:(width-w)*clamp(photo.x??.5,0,1),y:(height-h)*clamp(photo.y??.5,0,1),w,h};
}
export function paintPhoto(ctx,image,photo){
  const {width,height}=ctx.canvas,crop=photoCrop(image.naturalWidth||image.width,image.naturalHeight||image.height,width/height,photo);
  ctx.fillStyle='#f3ede0';ctx.fillRect(0,0,width,height);ctx.drawImage(image,crop.x,crop.y,crop.w,crop.h,0,0,width,height);
}
const bv=/^BV[0-9A-Za-z]{10}$/;
export function parseBilibili(input){
  let raw=String(input||'').trim(),id=raw,part=1;
  if(!raw||raw.length>2048)throw new Error('请输入 B 站视频链接或 BV 号');
  if(!/^(BV[0-9A-Za-z]{10}|av\d+|ep\d+)$/i.test(raw)){
    const match=raw.match(/https?:\/\/[^\s<>"“”]+/i);if(match)raw=match[0];
    if(/^((www|m)\.)?bilibili\.com\//i.test(raw))raw='https://'+raw;
    let url;try{url=new URL(raw);}catch{throw new Error('请粘贴完整的 B 站视频链接或 BV 号');}
    if(url.hostname==='b23.tv')throw new Error('暂不支持短链接，请在 B 站打开后复制完整链接或 BV 号');
    if(url.protocol!=='https:'||url.username||url.password||url.port||!['bilibili.com','www.bilibili.com','m.bilibili.com','player.bilibili.com'].includes(url.hostname))throw new Error('仅支持 B 站官方视频链接');
    if(url.hostname==='player.bilibili.com'&&url.pathname==='/player.html')id=url.searchParams.get('bvid')||(url.searchParams.get('episodeId')?'ep'+url.searchParams.get('episodeId'):url.searchParams.get('aid')?'av'+url.searchParams.get('aid'):'');
    else id=url.pathname.match(/^\/video\/(BV[0-9A-Za-z]{10}|av\d+)(?:\/|$)/)?.[1]||url.pathname.match(/^\/bangumi\/play\/(ep\d+)(?:\/|$)/)?.[1]||'';
    const p=Number(url.searchParams.get('p')||1);if(Number.isSafeInteger(p)&&p>=1&&p<=10000)part=p;
  }
  if(bv.test(id))return {id:id+':'+part,bvid:id,part};
  if(/^av[1-9]\d{0,15}$/i.test(id))return {id:id.toLowerCase()+':'+part,aid:id.slice(2),part};
  if(/^ep[1-9]\d{0,15}$/i.test(id))return {id:id.toLowerCase(),episodeId:id.slice(2),part:1};
  throw new Error('此链接不是可添加的视频，请使用视频页或单集链接');
}
export function bilibiliPage(video){return video.episodeId?'https://www.bilibili.com/bangumi/play/ep'+video.episodeId:'https://www.bilibili.com/video/'+(video.bvid||'av'+video.aid)+'/?p='+video.part;}
export function bilibiliPlayer(video){
  const url=new URL('https://player.bilibili.com/player.html');
  if(video.bvid)url.searchParams.set('bvid',video.bvid);else if(video.episodeId)url.searchParams.set('episodeId',video.episodeId);else url.searchParams.set('aid',video.aid);
  for(const [k,v] of Object.entries({p:video.part,autoplay:'0',danmaku:'0',poster:'1'}))url.searchParams.set(k,String(v));
  return url.href;
}
export function normalizeCinema(value){
  const items=[],seen=new Set();
  for(const item of (Array.isArray(value?.items)?value.items:[]).slice(0,100)){
    try{const v=parseBilibili(bilibiliPage(item));if(seen.has(v.id))continue;seen.add(v.id);items.push({...v,title:typeof item.title==='string'?item.title.trim().slice(0,80):'',added:Number.isFinite(item.added)?item.added:0});}catch{}
  }
  return {items,lastOpened:items.some(v=>v.id===value?.lastOpened)?value.lastOpened:''};
}
