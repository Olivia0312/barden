import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {backendOrigin,previewBackendOrigin,webRoutes,buildWeb} from '../scripts/build-web.mjs';

test('backend configuration accepts an explicit HTTPS origin, never embedded secrets or local addresses',()=>{
  assert.equal(backendOrigin(''),'');assert.equal(backendOrigin('https://api.example.com/'),'https://api.example.com');
  for(const value of ['http://api.example.com','https://localhost','https://127.0.0.1','https://user:secret@api.example.com','https://api.example.com/path','https://api.example.com?token=secret','https://api.example.com/#secret'])assert.throws(()=>backendOrigin(value));
  const routes=webRoutes('https://api.example.com');assert.equal(routes.find(r=>r.dest?.startsWith('https://')).dest,'https://api.example.com/api/$1');
  assert.ok(routes.some(r=>r.headers?.['Vercel-CDN-Cache-Control']==='no-store'));
});
test('a connected local preview cannot turn a production build into a loopback proxy',async()=>{
  assert.equal(previewBackendOrigin('http://127.0.0.1:4180'),'http://127.0.0.1:4180');
  for(const origin of ['http://api.example.com','http://user:pass@localhost','http://localhost/path','http://localhost/?secret=x'])assert.throws(()=>previewBackendOrigin(origin));
  await assert.rejects(()=>buildWeb({previewBackend:'http://localhost:4180',backend:''}),/不能写入/);
  const destination=await mkdtemp(path.join(tmpdir(),'barden-connected-preview-'));
  try{
    const result=await buildWeb({destination,backend:'',previewBackend:'http://127.0.0.1:4180'});
    assert.equal(result.mode,'connected');
    assert.match(await readFile(path.join(result.staticDir,'web-config.js'),'utf8'),/"mode":"connected"/);
  }finally{await rm(destination,{recursive:true,force:true});}
});
test('web release contains only public runtime files, a complete offline shell and no account data',async()=>{
  const destination=await mkdtemp(path.join(tmpdir(),'barden-web-build-'));
  try{
    const result=await buildWeb({destination,backend:''});assert.equal(result.mode,'local');
    const names=await readdir(result.staticDir);
    for(const name of ['server','ios','tests','node_modules','.env','.git','qa-accounts','package.json'])assert.ok(!names.includes(name),name);
    const html=await readFile(path.join(result.staticDir,'index.html'),'utf8');assert.match(html,/web-config\.js/);assert.match(html,/manifest\.webmanifest/);
    const worker=await readFile(path.join(result.staticDir,'sw.js'),'utf8');assert.ok(!worker.includes('const BUILD=__BARDEN_BUILD__'));
    const build=JSON.parse(worker.match(/const BUILD=(.*);/)[1]);
    assert.ok(build.shell.includes('/src/boot.js?v='+result.version));assert.ok(build.shell.includes('/web-config.js'));
    assert.ok(build.shell.includes('/vendor/three/OrbitControls.js'));
    assert.ok(build.shell.includes('/vendor/three/RoundedBoxGeometry.js'));
    assert.ok(!build.shell.some(p=>p.startsWith('/api/')));
    for(const url of build.shell)await readFile(path.join(result.staticDir,new URL(url,'https://barden.test').pathname==='/'?'index.html':new URL(url,'https://barden.test').pathname.slice(1)));
    const manifest=JSON.parse(await readFile(path.join(result.staticDir,'manifest.webmanifest'),'utf8'));assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'/');
    const connected=await buildWeb({destination,backend:'https://backend.example.com'});assert.notEqual(connected.build,result.build);
    assert.match(await readFile(path.join(connected.staticDir,'web-config.js'),'utf8'),/"mode":"connected"/);
    assert.ok(!(await readFile(path.join(connected.staticDir,'web-config.js'),'utf8')).includes('backend.example.com'));
    const config=JSON.parse(await readFile(path.join(destination,'config.json'),'utf8'));assert.ok(config.routes.some(r=>r.dest==='https://backend.example.com/api/$1'));
  }finally{await rm(destination,{recursive:true,force:true});}
});
