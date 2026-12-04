// Reading locations belong to the text, never to a screen size or page count.
export const READER_DEFAULTS={fontSize:20,font:'serif',lineHeight:1.85,margin:24,theme:'paper',mode:'pages'};
export function readerSettings(value={}){
  const choice=(key,values)=>values.includes(value[key])?value[key]:READER_DEFAULTS[key];
  return {fontSize:Number.isFinite(Number(value.fontSize))?Math.max(16,Math.min(30,Number(value.fontSize))):20,
    font:choice('font',['serif','sans']),lineHeight:choice('lineHeight',[1.6,1.85,2.1]),margin:choice('margin',[16,24,32]),
    theme:choice('theme',['paper','white','sage','night']),mode:choice('mode',['pages','scroll'])};
}
export function readingChapters(book){
  return book.chapters.map((chapter,index)=>{
    let offset=0;
    const paragraphs=chapter.text.split(/\n+/).map(s=>s.trim()).filter(Boolean).map(text=>{
      const p={text,start:offset,end:offset+text.length};offset+=text.length+1;return p;
    });
    return {title:chapter.title||'第 '+(index+1)+' 章',text:Array.isArray(chapter.content)?chapter.text:paragraphs.map(p=>p.text).join('\n'),paragraphs,content:chapter.content};
  });
}
export function clampLocation(chapters,location={}){
  const chapter=Math.max(0,Math.min(chapters.length-1,Math.floor(Number(location.chapter)||0)));
  let offset=Math.max(0,Math.min(chapters[chapter].text.length,Math.floor(Number(location.offset)||0)));
  // Never split a UTF-16 surrogate pair when resuming or scrubbing progress.
  if(offset>0&&/[\uDC00-\uDFFF]/.test(chapters[chapter].text[offset]||''))offset--;
  return {chapter,offset};
}
export function locationProgress(chapters,location){
  const total=chapters.reduce((n,c)=>n+Math.max(1,c.text.length),0),loc=clampLocation(chapters,location);
  return (chapters.slice(0,loc.chapter).reduce((n,c)=>n+Math.max(1,c.text.length),0)+loc.offset)/total;
}
export function progressLocation(chapters,fraction){
  let at=Math.max(0,Math.min(1,fraction))*chapters.reduce((n,c)=>n+Math.max(1,c.text.length),0);
  for(let chapter=0;chapter<chapters.length;chapter++){
    const size=Math.max(1,chapters[chapter].text.length);
    if(at<size||chapter===chapters.length-1)return clampLocation(chapters,{chapter,offset:Math.floor(at)});
    at-=size;
  }
}
// The old prototype used 550-character chunks. Reconstruct those boundaries
// once to retain progress and existing notes when switching reading engines.
export function legacyLocations(chapters,limit=550){
  const pages=[];
  chapters.forEach((chapter,index)=>{
    let used=0,start=null;
    for(const p of chapter.paragraphs)for(let at=0;at<p.text.length;at+=limit){
      const size=Math.min(limit,p.text.length-at);
      if(used+size>limit&&used){pages.push({chapter:index,offset:start});used=0;start=null;}
      if(start===null)start=p.start+at;used+=size;
    }
    if(used)pages.push({chapter:index,offset:start});
  });
  return pages.length?pages:[{chapter:0,offset:0}];
}
export function migrateReading(book,highlights=[],notes=[]){
  const chapters=readingChapters(book),legacy=legacyLocations(chapters);
  const oldLocation=page=>legacy[Math.max(0,Math.min(legacy.length-1,Math.floor(page)||0))];
  if(!book.location)book.location={...oldLocation(book.page)};
  book.location=clampLocation(chapters,book.location);
  for(const entry of [...highlights,...notes].filter(item=>item.bookId===book.id&&!item.anchor&&!item.anchorUnavailable)){
    const loc=oldLocation(entry.page),quote=(entry.quote||'').trim().replace(/\n\s*\n/g,'\n');
    const start=quote?chapters[loc.chapter].text.indexOf(quote,loc.offset):-1;
    if(start>=0)entry.anchor={chapter:loc.chapter,start,end:start+quote.length};
    else if(!quote)entry.anchor={chapter:loc.chapter,start:loc.offset,end:loc.offset};
    // An old quote without a recoverable location remains in the records list.
    // Do not assign it an unrelated occurrence in a different chapter.
  }
  return chapters;
}
export function searchReading(chapters,query,limit=200){
  query=query.trim();if(!query)return {matches:[],truncated:false};
  const escaped=query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),pattern=new RegExp(escaped,'giu'),matches=[];
  for(let chapter=0;chapter<chapters.length;chapter++){
    for(const match of chapters[chapter].text.matchAll(pattern)){
      if(matches.length===limit)return {matches,truncated:true};
      matches.push({chapter,start:match.index,end:match.index+match[0].length});
    }
  }
  return {matches,truncated:false};
}
export function sameLocation(a,b){return !!a&&!!b&&a.chapter===b.chapter&&a.offset===b.offset;}
export function markedSegments(paragraph,marks){
  const boundaries=new Set([paragraph.start,paragraph.end]);
  const ranges=marks.filter(m=>m.start<paragraph.end&&m.end>paragraph.start);
  for(const mark of ranges){boundaries.add(Math.max(paragraph.start,mark.start));boundaries.add(Math.min(paragraph.end,mark.end));}
  const sorted=[...boundaries].sort((a,b)=>a-b);
  return sorted.slice(0,-1).map((start,i)=>({text:paragraph.text.slice(start-paragraph.start,sorted[i+1]-paragraph.start),
    marks:ranges.filter(m=>m.start<sorted[i+1]&&m.end>start)}));
}
