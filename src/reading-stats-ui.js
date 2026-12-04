import {localDay,readingSummary,dayReading,readingDuration,monthDays} from './reading-stats.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function readingStatsMarkup(stats,books,{month,selected},icon){
  const today=localDay(),summary=readingSummary(stats,today),calendar=monthDays(month),[year,number]=month.split('-');
  const getBook=id=>books.find(book=>book.id===id)||stats.books[id]||{title:'未命名图书',cover:''};
  const cover=book=>book.cover?'<img src="'+esc(book.cover)+'" alt="" loading="lazy">':'<span class="reading-cover-fallback" aria-hidden="true">'+icon('nav-books')+'</span>';
  const cells=calendar.days.map(day=>{
    const record=dayReading(stats,day),book=getBook(record.bookId),label=Number(day.slice(-2)),isToday=day===today;
    return '<button class="reading-day'+(record.total?' has-reading':'')+(day===selected?' is-selected':'')+'" data-action="reading-day" data-day="'+day+'" aria-pressed="'+(day===selected)+'" '+(isToday?'aria-current="date" ':'')+'aria-label="'+Number(number)+'月'+label+'日，'+(record.total?esc(book.title)+'，'+readingDuration(record.total):'未阅读')+'" '+(day>today?'disabled':'')+'>'+(record.total?cover(book):'')+'<span>'+label+'</span></button>';
  }).join('');
  const chosen=dayReading(stats,selected),chosenBook=getBook(chosen.bookId),chosenDate=Number(selected.slice(5,7))+'月'+Number(selected.slice(8))+'日';
  const monthTotal=calendar.days.reduce((sum,day)=>sum+dayReading(stats,day).total,0),monthCount=calendar.days.filter(day=>dayReading(stats,day).total>0).length;
  return '<section class="reading-overview" aria-label="阅读时长"><div><span>累计阅读</span><strong data-reading-total>'+readingDuration(summary.total)+'</strong></div><div class="reading-today"><span>今日</span><strong data-reading-today>'+readingDuration(summary.today)+'</strong></div><p>与书相伴 <b>'+summary.days+'</b> 天</p></section>'+
    '<section class="reading-calendar" aria-labelledby="reading-calendar-title"><div class="profile-section-head"><h2 id="reading-calendar-title">阅读日历</h2><div class="reading-month-controls"><button data-action="reading-month" data-delta="-1" aria-label="上个月">'+icon('arrowLeft')+'</button><span aria-live="polite">'+year+' 年 '+Number(number)+' 月</span><button data-action="reading-month" data-delta="1" aria-label="下个月" '+(month>=today.slice(0,7)?'disabled':'')+'>'+icon('arrowRight')+'</button></div></div>'+
    '<div class="reading-weekdays" aria-hidden="true">'+['一','二','三','四','五','六','日'].map(day=>'<span>'+day+'</span>').join('')+'</div><div class="reading-calendar-grid" role="group" aria-label="'+year+'年'+Number(number)+'月阅读记录">'+'<span class="reading-day-blank"></span>'.repeat(calendar.offset)+cells+'</div>'+
    '<div class="reading-month-summary"><span>'+monthCount+' 天阅读</span><span>'+readingDuration(monthTotal)+'</span></div>'+
    '<div class="reading-day-detail" aria-live="polite">'+(chosen.total?'<span class="reading-detail-cover">'+cover(chosenBook)+'</span>':'')+'<div><small>'+chosenDate+(chosen.total?' · '+readingDuration(chosen.total):'')+'</small><strong>'+(chosen.total?esc(chosenBook.title):'这一天还没有阅读记录')+'</strong>'+(chosen.entries.length>1?'<span>当天共读了 '+chosen.entries.length+' 本书</span>':'')+'</div></div></section>';
}
