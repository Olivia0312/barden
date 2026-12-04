// EPUB content is stored as inert, typed nodes. No publisher HTML, CSS,
// scripts or remote resources are ever inserted into the application's DOM.
const TAGS=new Set('p h1 h2 h3 h4 h5 h6 div section article blockquote ul ol li table thead tbody tfoot tr th td figure figcaption pre br hr em strong b i u s sup sub code span a'.split(' '));
const BLOCKS=new Set('p h1 h2 h3 h4 h5 h6 div section article blockquote ul ol li table thead tbody tfoot tr th td figure figcaption pre'.split(' '));
const DROP=new Set('script style iframe object embed form input button select textarea audio video canvas template noscript nav'.split(' '));
const typeOf=n=>(n.getAttribute('epub:type')||n.getAttribute('role')||'').split(/\s+/);
const isNote=n=>typeOf(n).some(t=>['footnote','endnote','doc-footnote','doc-endnote'].includes(t));
const xml=source=>{const d=new DOMParser().parseFromString(source,'application/xml');if(d.querySelector('parsererror'))throw new Error('EPUB 元数据无法解析。');return d;};
const dirname=path=>path.includes('/')?path.slice(0,path.lastIndexOf('/')):'';
const base64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
export const safeImage=value=>typeof value==='string'&&/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(value)&&value.length<12*1024*1024?value:'';
function imageMime(bytes){
 if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)return 'image/png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(new TextDecoder().decode(bytes.slice(0,6)).match(/^GIF8[79]a$/))return 'image/gif';
 if(new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP')return 'image/webp';
 return '';
}
export async function parseBookPackage(read,filename,resolvePath){
 const container=xml(await read('META-INF/container.xml')),root=container.getElementsByTagNameNS('*','rootfile')[0]?.getAttribute('full-path');
 if(!root)throw new Error('未找到 EPUB 内容目录。');
 const opf=xml(await read(root)),base=dirname(root),manifest=[...opf.getElementsByTagNameNS('*','item')];
 const items=new Map(manifest.map(n=>[n.getAttribute('id'),n])),documents=new Map(),images=Object.create(null),targets=Object.create(null),notes=Object.create(null),noteElements=new Set();
 let imageBytes=0;
 const resolve=(from,href)=>{
  if(!href||/^(?:[a-z][\w+.-]*:|\/\/)/i.test(href))return null;
  const [path,fragment='']=href.split('#');
  try{return {path:path?resolvePath(dirname(from),path.split('?')[0]):from,id:decodeURIComponent(fragment)};}catch{return null;}
 };
 const key=ref=>ref.path+'#'+ref.id;
 async function doc(path){if(!documents.has(path))documents.set(path,new DOMParser().parseFromString(await read(path),'text/html'));return documents.get(path);}
 const spine=[];
 for(const ref of opf.getElementsByTagNameNS('*','itemref')){
  const item=items.get(ref.getAttribute('idref'));if(!item||!/(?:xhtml|html)/.test(item.getAttribute('media-type')||''))continue;
  const path=resolvePath(base,item.getAttribute('href'));
  await doc(path);if(ref.getAttribute('linear')!=='no')spine.push(path);
 }
 // Explicit note references can point to a separate, non-linear XHTML file.
 for(const [path,d] of [...documents])for(const a of d.querySelectorAll('a[href]')){
  if(!typeOf(a).some(t=>['noteref','doc-noteref'].includes(t)))continue;
  const ref=resolve(path,a.getAttribute('href'));if(!ref)continue;
  try{const target=(await doc(ref.path)).getElementById(ref.id);if(target)noteElements.add(target);}catch{/* Broken note links stay readable text. */}
 }
 for(const d of documents.values())for(const n of d.querySelectorAll('[id]'))if(isNote(n))noteElements.add(n);
 async function loadImage(path){
  if(Object.hasOwn(images,path))return;
  images[path]='';
  try{const bytes=await read.bytes(path),mime=imageMime(bytes);if(mime&&bytes.length<=8*1024*1024&&imageBytes+bytes.length<=24*1024*1024){images[path]='data:'+mime+';base64,'+base64(bytes);imageBytes+=bytes.length;}}catch{/* Show alternative text for missing/unsupported images. */}
 }
 for(const [path,d] of documents)for(const img of d.querySelectorAll('img[src]')){const ref=resolve(path,img.getAttribute('src'));if(ref)await loadImage(ref.path);}
 function flow(element,path,chapter,{note=false}={}){
  let text='';const localTargets=Object.create(null);
  const newline=()=>{if(text&&!text.endsWith('\n'))text+='\n';};
  function visit(n,pre=false,inlineParent=false){
   if(n.nodeType===3){let value=pre?n.data:n.data.replace(/\s+/g,' ');if(!value.trim()&&(!inlineParent||!text||text.endsWith('\n')))return null;
    const start=text.length;text+=value;return {tag:'text',text:value,start,end:text.length};}
   if(n.nodeType!==1)return null;
   const tag=n.localName.toLowerCase();
   if(DROP.has(tag)||n.hidden||n.getAttribute('aria-hidden')==='true'||(!note&&noteElements.has(n)))return null;
   if(BLOCKS.has(tag))newline();
   const id=n.getAttribute('id');if(id)localTargets[path+'#'+id]={chapter,offset:text.length};
   if(tag==='img'){
    const ref=resolve(path,n.getAttribute('src')),image=ref&&images[ref.path],alt=n.getAttribute('alt')||'书中插图';
    newline();const start=text.length;text+='\ufffc';newline();
    return {tag:'img',image:image?ref.path:'',alt,start,end:start+1};
   }
   if(tag==='svg')return null;
   if(tag==='br'){text+='\n';return {tag:'br'};}
   const children=[...n.childNodes].map(c=>visit(c,pre||tag==='pre',!BLOCKS.has(tag)||['p','h1','h2','h3','h4','h5','h6','li','td','th','figcaption'].includes(tag))).filter(Boolean);
   if(BLOCKS.has(tag))newline();
   const result={tag:TAGS.has(tag)?tag:'div',children};
   if(tag==='a'){const ref=resolve(path,n.getAttribute('href'));if(ref)result.target=key(ref);}
   if(tag==='td'||tag==='th')for(const attr of ['colspan','rowspan']){const value=Number(n.getAttribute(attr));if(Number.isInteger(value)&&value>1&&value<=12)result[attr]=value;}
   if(tag==='ol'){const value=Number(n.getAttribute('start'));if(Number.isInteger(value)&&value>0&&value<10000)result.listStart=value;}
   return result;
  }
  const content=visit(element);return {text:text.replace(/\n+$/,''),content:content?.children||[],localTargets};
 }
 const chapters=[];
 for(const path of spine){const d=documents.get(path),chapter=chapters.length,built=flow(d.body,path,chapter);if(!built.text.trim()&&!built.content.length)continue;
  const title=d.querySelector('h1,h2,h3')?.textContent.trim()||d.querySelector('title')?.textContent.trim()||'章节 '+(chapter+1);
  chapters.push({title,text:built.text,content:built.content,href:path});targets[path+'#']={chapter,offset:0};Object.assign(targets,built.localTargets);
 }
 if(!chapters.length)throw new Error('未找到可阅读内容；暂不支持 DRM 书籍。');
 for(const [path,d] of documents)for(const n of noteElements){if(n.ownerDocument!==d||!n.id)continue;const built=flow(n,path,0,{note:true});notes[path+'#'+n.id]={text:built.text,content:built.content};}
 let toc=[];
 const navItem=manifest.find(n=>(n.getAttribute('properties')||'').split(/\s+/).includes('nav'));
 if(navItem){const path=resolvePath(base,navItem.getAttribute('href')),d=await doc(path),nav=[...d.querySelectorAll('nav')].find(n=>typeOf(n).includes('toc'))||d.querySelector('nav');
  if(nav)toc=[...nav.querySelectorAll('a[href]')].map(a=>{const ref=resolve(path,a.getAttribute('href')),target=ref&&targets[key(ref)];let depth=-1;for(let n=a.parentElement;n&&n!==nav;n=n.parentElement)if(n.localName==='ol'||n.localName==='ul')depth++;
   return target?{title:a.textContent.trim(),...target,depth:Math.max(0,Math.min(6,depth))}:null;}).filter(Boolean);
 }
 if(!toc.length){const ncxItem=manifest.find(n=>n.getAttribute('media-type')==='application/x-dtbncx+xml');if(ncxItem){const path=resolvePath(base,ncxItem.getAttribute('href')),d=xml(await read(path));
  toc=[...d.getElementsByTagNameNS('*','navPoint')].map(n=>{const href=n.getElementsByTagNameNS('*','content')[0]?.getAttribute('src'),ref=resolve(path,href),target=ref&&targets[key(ref)];let depth=0;for(let p=n.parentElement;p;p=p.parentElement)if(p.localName==='navPoint')depth++;
   return target?{title:n.getElementsByTagNameNS('*','text')[0]?.textContent.trim()||chapters[target.chapter].title,...target,depth:Math.min(6,depth)}:null;}).filter(Boolean);
 }}
 if(!toc.length)toc=chapters.map((c,chapter)=>({title:c.title,chapter,offset:0,depth:0}));
 return {title:opf.getElementsByTagNameNS('*','title')[0]?.textContent||filename.replace(/\.epub$/i,''),author:opf.getElementsByTagNameNS('*','creator')[0]?.textContent||'作者未标注',chapters,epub:{version:1,images,targets,notes,toc}};
}

export function renderBookContent(nodes,{images={},marks=[],escape,segments,interactive=true}={}){
 const render=n=>{
  if(!n||typeof n!=='object')return '';
  if(n.tag==='text'){
   const value=String(n.text||''),start=Number(n.start)||0,end=start+value.length;
   const html=segments({text:value,start,end},marks).map(s=>{const h=s.marks.find(m=>m.id),found=s.marks.some(m=>m.search);return h||found?'<mark class="'+(found?'reader-search-hit ':'')+(h?'mark-'+(['gold','sage','rose'].includes(h.color)?h.color:'gold'):'')+'"'+(h?' data-highlight="'+escape(h.id)+'"':'')+'>'+escape(s.text)+'</mark>':escape(s.text);}).join('');
   return '<span data-start="'+start+'" data-end="'+end+'">'+html+'</span>';
  }
  if(n.tag==='img'){const src=safeImage(images[n.image]),at=Math.max(0,Number(n.start)||0);return src?'<img class="reader-book-image" data-atom-start="'+at+'" src="'+src+'" alt="'+escape(n.alt||'书中插图')+'" draggable="false">':'<span class="reader-image-missing" data-atom-start="'+at+'">'+escape(n.alt||'插图暂不可用')+'</span>';}
  if(!TAGS.has(n.tag))return '';
  const children=(Array.isArray(n.children)?n.children:[]).map(render).join('');
  if(n.tag==='br'||n.tag==='hr')return '<'+n.tag+'>';
  if(n.tag==='a')return interactive&&typeof n.target==='string'?'<a href="#" data-book-target="'+escape(n.target)+'">'+children+'</a>':'<span>'+children+'</span>';
  let attrs='';if(n.tag==='td'||n.tag==='th')for(const attr of ['colspan','rowspan'])if(Number.isInteger(n[attr])&&n[attr]>1&&n[attr]<=12)attrs+=' '+attr+'="'+n[attr]+'"';
  if(n.tag==='ol'&&Number.isInteger(n.listStart)&&n.listStart>0&&n.listStart<10000)attrs+=' start="'+n.listStart+'"';
  return '<'+n.tag+attrs+'>'+children+'</'+n.tag+'>';
 };
 return (Array.isArray(nodes)?nodes:[]).map(render).join('');
}
