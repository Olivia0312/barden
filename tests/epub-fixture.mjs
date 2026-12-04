import {deflateSync} from 'node:zlib';
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
export function storedZip(files){
 const local=[],central=[];let offset=0;
 for(const [name,value] of Object.entries(files)){
  const path=Buffer.from(name),data=Buffer.isBuffer(value)?value:Buffer.from(value),crc=crc32(data),header=Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt32LE(crc,14);header.writeUInt32LE(data.length,18);header.writeUInt32LE(data.length,22);header.writeUInt16LE(path.length,26);
  local.push(header,path,data);const cd=Buffer.alloc(46);cd.writeUInt32LE(0x02014b50);cd.writeUInt16LE(20,4);cd.writeUInt16LE(20,6);cd.writeUInt32LE(crc,16);cd.writeUInt32LE(data.length,20);cd.writeUInt32LE(data.length,24);cd.writeUInt16LE(path.length,28);cd.writeUInt32LE(offset,42);central.push(cd,path);offset+=30+path.length+data.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,directory,end]);
}
function diagram(){
 const chunk=(type,data)=>{const kind=Buffer.from(type),size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([kind,data])));return Buffer.concat([size,kind,data,crc]);};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(300);ihdr.writeUInt32BE(120,4);ihdr[8]=8;ihdr[9]=2;const pixels=Buffer.alloc(120*(1+900));
 for(let y=0;y<120;y++)for(let x=0;x<300;x++){const at=y*901+1+x*3,c=x>30&&x<270&&y>30&&y<90?[125,149,110]:[224,231,211];pixels.set(c,at);}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
export function structuredEpub(){return storedZip({
 'mimetype':'application/epub+zip',
 'META-INF/container.xml':'<container><rootfiles><rootfile full-path="EPUB/book.opf"/></rootfiles></container>',
 'EPUB/book.opf':'<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>图文阅读样本</dc:title><dc:creator>Barden 原创测试</dc:creator></metadata><manifest><item id="body" href="body.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="image" href="diagram.png" media-type="image/png"/></manifest><spine><itemref idref="body"/></spine></package>',
 'EPUB/nav.xhtml':'<html><body><nav epub:type="toc"><ol><li><a href="body.xhtml#volume">第一卷 慢下来的日子</a><ol><li><a href="body.xhtml#chapter1">第一章 窗前</a></li><li><a href="body.xhtml#chapter2">第二章 午后</a></li></ol></li></ol></nav></body></html>',
 'EPUB/body.xhtml':'<html><body><h1 id="volume">第一卷 慢下来的日子</h1><h2 id="chapter1">第一章 窗前</h2><p>这句话有<strong>重要的强调</strong>，也有<em>轻声的提示</em>。<a epub:type="noteref" href="#note1">[1]</a></p><figure><img src="diagram.png" alt="阅读时段示意图"/><figcaption>图一：留给阅读的时间</figcaption></figure><blockquote><p>给生活留一点空白。</p></blockquote><table><tr><th>时段</th><th>阅读分钟</th></tr><tr><td>上午</td><td>20</td></tr><tr><td>下午</td><td>35</td></tr></table><h2 id="chapter2">第二章 午后</h2><p>读到这里，停下来看看窗外。</p><aside id="note1" epub:type="footnote"><p>这是脚注的解释，不是正文下一段。<a href="#chapter1">返回</a></p></aside><script>window.epubExecuted=true</script><img src="https://example.invalid/tracker.png" onerror="window.epubExecuted=true" alt="外部图片不加载"/><a href="javascript:window.epubExecuted=true">无效链接</a></body></html>',
 'EPUB/diagram.png':diagram()
});}
