const pad=value=>String(value).padStart(2,'0');
export const localDay=(value=Date.now())=>{const date=new Date(value);return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`;};
const validDay=key=>/^\d{4}-\d{2}-\d{2}$/.test(key)&&localDay(new Date(key+'T12:00:00'))===key;
const safeId=id=>id&&!['__proto__','constructor','prototype'].includes(id);
export function normalizeReadingStats(value){
  const days={},books={};
  for(const [day,records] of Object.entries(value?.days||{})){
    if(!validDay(day)||!records||typeof records!=='object')continue;
    const entries=Object.entries(records).filter(([id,ms])=>safeId(id)&&Number.isFinite(ms)&&ms>0).map(([id,ms])=>[id,Math.min(86400000,Math.round(ms))]);
    if(entries.length)days[day]=Object.fromEntries(entries);
  }
  for(const [id,book] of Object.entries(value?.books||{}))if(safeId(id)&&book&&typeof book==='object')books[id]={title:String(book.title||'未命名图书'),cover:typeof book.cover==='string'?book.cover:''};
  return {days,books};
}
// Split at local midnight rather than assigning a whole session to its ending date.
export function addReadingTime(stats,book,start,end){
  if(!safeId(book?.id)||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return;
  stats.books[book.id]={title:book.title||'未命名图书',cover:book.cover||''};
  while(start<end){
    const date=new Date(start),day=localDay(date),midnight=new Date(date.getFullYear(),date.getMonth(),date.getDate()+1).getTime(),stop=Math.min(end,midnight);
    const records=stats.days[day]||={};
    records[book.id]=(records[book.id]||0)+(stop-start);start=stop;
  }
}
export function dayReading(stats,day){
  const entries=Object.entries(stats.days[day]||{}).filter(([,ms])=>ms>0).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  return {total:entries.reduce((sum,[,ms])=>sum+ms,0),bookId:entries[0]?.[0]||'',entries};
}
export function readingSummary(stats,today=localDay()){
  const totals=Object.keys(stats.days).map(day=>dayReading(stats,day).total);
  return {total:totals.reduce((a,b)=>a+b,0),days:totals.filter(ms=>ms>0).length,today:dayReading(stats,today).total};
}
export function readingDuration(ms){
  if(!ms)return '0 分钟';
  const minutes=Math.floor(ms/60000);if(!minutes)return '不足 1 分钟';
  const hours=Math.floor(minutes/60),rest=minutes%60;
  return hours?`${hours} 小时${rest?` ${rest} 分钟`:''}`:`${minutes} 分钟`;
}
export function shiftMonth(month,delta){const [year,value]=month.split('-').map(Number);return localDay(new Date(year,value-1+delta,1)).slice(0,7);}
export function monthDays(month){const [year,value]=month.split('-').map(Number),first=new Date(year,value-1,1);return {offset:(first.getDay()+6)%7,days:Array.from({length:new Date(year,value,0).getDate()},(_,i)=>`${month}-${pad(i+1)}`)};}

// The monotonic clock rejects browser sleep / wall-clock changes. The caller
// explicitly stops the session at visibility, focus and reader-panel boundaries.
export function createReadingClock({record,now=Date.now,monotonic=()=>performance.now()}){
  let active=false,wall=now(),mono=monotonic();
  function checkpoint(){
    const next=now(),tick=monotonic(),elapsed=tick-mono;
    if(active&&elapsed>0&&elapsed<=15000&&Math.abs(next-wall-elapsed)<2000)record(wall,wall+elapsed);
    wall=next;mono=tick;
  }
  return {checkpoint,setActive(value){checkpoint();active=!!value;},stop(){checkpoint();active=false;}};
}
