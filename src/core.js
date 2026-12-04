export const uid=()=>globalThis.crypto.randomUUID();
export function paginate(chapters,limit=650){
 const pages=[];
 for(const c of chapters){let parts=[],len=0;for(const raw of c.text.split(/\n+/).map(s=>s.trim()).filter(Boolean)){
  // Split very long paragraphs without dropping any text.
  for(let i=0;i<raw.length;i+=limit){const p=raw.slice(i,i+limit);if(len+p.length>limit&&parts.length){pages.push({chapter:c.title,paragraphs:parts});parts=[];len=0;}parts.push(p);len+=p.length;}
 }if(parts.length)pages.push({chapter:c.title,paragraphs:parts});}
 return pages;
}
export function parseTxt(text,filename){
 text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 if(!text.trim())throw new Error('这份文件没有可阅读的文字。');
 const chapters=[];let title='正文',lines=[];
 for(const line of text.split('\n')){if(line.trim().length<=60&&!/[。！？；.!?;]$/.test(line.trim())&&/^\s*(第[零一二三四五六七八九十百千万\d]+[章节卷部回].{0,45}|chapter\s+\d+.{0,45})\s*$/i.test(line)){if(lines.join('').trim())chapters.push({title,text:lines.join('\n')});title=line.trim();lines=[];}else lines.push(line);}
 if(lines.join('').trim())chapters.push({title,text:lines.join('\n')});
 return {title:filename.replace(/\.txt$/i,''),author:'本地导入',chapters};
}
export function validateBackup(data){
 if(data?.format!=='private-study-v1'||!Array.isArray(data.books)||!Array.isArray(data.notes))throw new Error('不是有效的私人书房备份。');
 const ids=new Set();
 for(const b of data.books){if(!b||typeof b.id!=='string'||ids.has(b.id)||typeof b.title!=='string'||!Array.isArray(b.chapters)||!b.chapters.length||!b.chapters.every(c=>typeof c.title==='string'&&typeof c.text==='string')||!paginate(b.chapters).length)throw new Error('备份中的书籍数据不完整。');b.color=Number.isInteger(b.color)?Math.abs(b.color)%5:0;b.scroll=Number.isFinite(b.scroll)?Math.max(0,b.scroll):0;b.author=typeof b.author==='string'?b.author:'作者未标注';ids.add(b.id);b.page=Math.max(0,Math.min(Number.isFinite(b.page)?Math.floor(b.page):0,paginate(b.chapters).length-1));}
 const ns=new Set();for(const n of data.notes){if(!n||typeof n.id!=='string'||ns.has(n.id)||typeof n.body!=='string'||(n.title!==undefined&&typeof n.title!=='string')||(n.quote!==undefined&&typeof n.quote!=='string')||(n.bookId&& !ids.has(n.bookId)))throw new Error('备份中的笔记数据不完整。');n.color=['cream','yellow','green'].includes(n.color)?n.color:'cream';n.created=Number.isFinite(n.created)?n.created:Date.now();n.updated=Number.isFinite(n.updated)?n.updated:Date.now();n.page=Number.isInteger(n.page)?Math.max(0,n.page):0;ns.add(n.id);}
 return data;
}
export function resolveZipPath(base,path){const out=[];for(const p of (base+'/'+decodeURIComponent(path).split('#')[0]).split('/')){if(p==='..')out.pop();else if(p&&p!=='.')out.push(p);}return out.join('/');}
// Read only ZIP directory entries needed for EPUB; bounded decompression.
export async function unzip(buffer){
 const dv=new DataView(buffer),bytes=new Uint8Array(buffer);let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(dv.getUint32(i,true)===0x06054b50){end=i;break;}
 if(end<0)throw new Error('无法读取 EPUB 文件，请确认它是有效且未加密的 EPUB。');
 const count=dv.getUint16(end+10,true);let pos=dv.getUint32(end+16,true),total=0;const entries=new Map();
 if(count>10000)throw new Error('文件结构过大，请使用较小的 EPUB。');
 for(let i=0;i<count;i++){
  if(dv.getUint32(pos,true)!==0x02014b50)throw new Error('EPUB 目录已损坏。');
  const flags=dv.getUint16(pos+8,true),method=dv.getUint16(pos+10,true),size=dv.getUint32(pos+20,true),raw=dv.getUint32(pos+24,true),nl=dv.getUint16(pos+28,true),el=dv.getUint16(pos+30,true),cl=dv.getUint16(pos+32,true),offset=dv.getUint32(pos+42,true);
  if(flags&1)throw new Error('暂不支持加密的 EPUB。');
  total+=raw;if(total>80*1024*1024)throw new Error('解压后的书籍过大，暂不支持。');
  const name=new TextDecoder().decode(bytes.slice(pos+46,pos+46+nl));entries.set(name,{method,size,raw,offset});pos+=46+nl+el+cl;
 }
 const readBytes=async name=>{const e=entries.get(name);if(!e)throw new Error('EPUB 缺少文件：'+name);const p=e.offset;if(dv.getUint32(p,true)!==0x04034b50)throw new Error('EPUB 文件已损坏。');const start=p+30+dv.getUint16(p+26,true)+dv.getUint16(p+28,true),part=bytes.slice(start,start+e.size);let output;
  if(e.method===0)output=part;else if(e.method===8){let ds;try{ds=new DecompressionStream('deflate-raw');}catch{throw new Error('当前浏览器不支持 EPUB 解压，请更新浏览器或使用 TXT。');}
   const reader=new Blob([part]).stream().pipeThrough(ds).getReader(),chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>Math.min(e.raw+1024,16*1024*1024)){await reader.cancel();throw new Error('EPUB 章节过大。');}chunks.push(value);}output=new Uint8Array(size);let at=0;for(const chunk of chunks){output.set(chunk,at);at+=chunk.length;}
  }else throw new Error('暂不支持此 EPUB 压缩格式。');
  return output;
 };
 return Object.assign(async name=>new TextDecoder().decode(await readBytes(name)),{bytes:readBytes});
}
export async function parseEpub(buffer,filename){
 const {parseBookPackage}=await import('./epub-content.js');
 return parseBookPackage(await unzip(buffer),filename,resolveZipPath);
}
