import {parseEpub,parseTxt,paginate} from './core.js';
export const MAX_BOOK_BYTES=15*1024*1024;
export async function prepareBookFile(file){
  if(file.size>MAX_BOOK_BYTES)throw new Error('单本书不能超过 15 MB');
  const bytes=await file.arrayBuffer();
  let parsed;
  if(/\.epub$/i.test(file.name))parsed=await parseEpub(bytes,file.name);
  else if(/\.txt$/i.test(file.name)){
    let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{text=new TextDecoder('gb18030').decode(bytes);}
    if(/^\s*(<!doctype\s+html|<html|%PDF-)/i.test(text)||text.includes('\0'))throw new Error('下载内容不是可阅读的 TXT 文件');
    parsed=parseTxt(text,file.name);
  }else throw new Error('目前支持 TXT 和无 DRM 的 EPUB');
  if(!paginate(parsed.chapters,550).length)throw new Error('没有可阅读的文字');
  if(!globalThis.crypto?.subtle)return {...parsed,fingerprint:''};
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return {...parsed,fingerprint:Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')};
}
export function existingSourceBook(books,sourceId,fingerprint){
  return books.find(book=>(sourceId&&book.source?.id===sourceId)||(fingerprint&&book.fingerprint===fingerprint));
}
