import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createWebPreview} from '../scripts/preview-web.mjs';

test('local preview preserves Host/Origin checks, request bodies and private response cookies',async()=>{
  const backend=createServer(async(req,res)=>{
    if(req.headers.origin!=='http://'+req.headers.host){res.writeHead(403);res.end();return;}
    if(req.url==='/api/books/download'){
      const bytes=Buffer.from([80,75,3,4,0,255,128,1]);
      res.writeHead(200,{'Content-Type':'application/epub+zip','X-Book-Format':'epub','Content-Length':bytes.length,'Content-Disposition':'attachment; filename="book.epub"'});res.end(bytes);return;
    }
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    res.setHeader('Content-Type','application/json');
    res.setHeader('Set-Cookie','fixture=only-a-test; HttpOnly; SameSite=Strict; Path=/api');
    res.end(JSON.stringify({host:req.headers.host,body:Buffer.concat(chunks).toString()}));
  });
  let preview;
  try{
    await new Promise(resolve=>backend.listen(0,'127.0.0.1',resolve));
    preview=createWebPreview({apiTarget:'http://127.0.0.1:'+backend.address().port});
    await new Promise(resolve=>preview.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+preview.address().port;
    const response=await fetch(origin+'/api/echo',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{"fixture":true}'});
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{host:new URL(origin).host,body:'{"fixture":true}'});
    assert.equal(response.headers.get('Cache-Control'),'private, no-store');
    assert.match(response.headers.get('Set-Cookie'),/HttpOnly/);
    assert.equal((await fetch(origin+'/api/echo',{headers:{Origin:'https://attacker.invalid'}})).status,403);
    const download=await fetch(origin+'/api/books/download',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'});
    assert.equal(download.headers.get('X-Book-Format'),'epub');
    assert.equal(download.headers.get('Content-Length'),'8');
    assert.match(download.headers.get('Content-Disposition'),/book\.epub/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()),Buffer.from([80,75,3,4,0,255,128,1]));
  }finally{
    for(const server of [preview,backend].filter(Boolean)){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  }
});
