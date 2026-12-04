import {readingChapters,clampLocation} from './reader-model.js';

// Upgrade only when the user explicitly imports/downloads the same edition.
// Keep the previous text and anchors so unmatched passages are never discarded.
export function upgradeBookContent(state,book,parsed){
 if(!parsed.epub?.version||book.epub?.version)return {upgraded:false,unresolved:0};
 const old=readingChapters(book),fresh=readingChapters(parsed),oldLocation=clampLocation(old,book.location||{});
 const compact=text=>{let value='',positions=[];for(let i=0;i<text.length;i++)if(!/[\s\ufffc]/.test(text[i])){value+=text[i];positions.push(i);}return {value,positions};};
 const normalized=fresh.map(c=>compact(c.text));
 function locate(quote,chapter,offset){
  const needle=compact(quote||'').value;if(!needle)return null;
  const preferred=fresh[chapter]?.title===old[chapter]?.title?chapter:fresh.findIndex(c=>c.title===old[chapter]?.title);
  const candidates=[];
  normalized.forEach((c,i)=>{let at=c.value.indexOf(needle);while(at>=0){candidates.push({chapter:i,start:c.positions[at],end:c.positions[at+needle.length-1]+1});at=c.value.indexOf(needle,at+1);}});
  const local=candidates.filter(c=>c.chapter===preferred);
  if(local.length){const target=(offset/Math.max(1,old[chapter]?.text.length||1))*fresh[preferred].text.length;return local.sort((a,b)=>Math.abs(a.start-target)-Math.abs(b.start-target))[0];}
  return candidates.length===1?candidates[0]:null;
 }
 book.previousTextEdition={chapters:book.chapters,location:{...oldLocation},savedAt:Date.now()};
 let unresolved=0;
 for(const entry of [...state.highlights,...state.notes].filter(n=>n.bookId===book.id&&n.anchor)){
  const anchor=entry.anchor,match=locate(entry.quote||old[anchor.chapter]?.text.slice(anchor.start,anchor.end),anchor.chapter,anchor.start);
  entry.previousAnchor={...anchor};
  if(match){entry.anchor=match;delete entry.anchorUnavailable;}
  else{delete entry.anchor;entry.anchorUnavailable=true;unresolved++;}
 }
 for(const entry of (state.bookmarks||[]).filter(n=>n.bookId===book.id&&n.location)){
  const loc=entry.location,match=locate(entry.quote||old[loc.chapter]?.text.slice(loc.offset,loc.offset+60),loc.chapter,loc.offset);
  entry.previousLocation={...loc};
  if(match)entry.location={chapter:match.chapter,offset:match.start};else{delete entry.location;entry.anchorUnavailable=true;unresolved++;}
 }
 const position=locate(old[oldLocation.chapter].text.slice(oldLocation.offset,oldLocation.offset+80),oldLocation.chapter,oldLocation.offset);
 book.chapters=parsed.chapters;book.epub=parsed.epub;
 book.location=book.finishedAt?{chapter:fresh.length-1,offset:fresh.at(-1).text.length}:position?{chapter:position.chapter,offset:position.start}:clampLocation(fresh,{chapter:oldLocation.chapter,offset:0});
 return {upgraded:true,unresolved};
}
