import {cp,mkdir,readFile,writeFile,rm,readdir,lstat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import './version-assets.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const destination=path.join(root,'dist-native');
const {version}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
// Only public application resources belong in the installed app. Never copy the
// development servers, accounts, local config, dependencies, or QA artifacts.
const files=['index.html',...(await readdir(root)).filter(name=>name.endsWith('.css'))];
const directories=['src','assets','vendor'];
await rm(destination,{recursive:true,force:true});
await mkdir(destination,{recursive:true});
for(const name of [...files,...directories]){
  await cp(path.join(root,name),path.join(destination,name),{
    recursive:true,
    filter:async source=>!(await lstat(source)).isSymbolicLink()&&!path.basename(source).startsWith('.')
  });
}
const index=path.join(destination,'index.html');
await writeFile(index,(await readFile(index,'utf8')).replace('<title>Barden · 原型</title>','<title>Barden</title>'));
await writeFile(path.join(destination,'build.json'),JSON.stringify({name:'Barden',version,distribution:'personal-device'},null,2)+'\n');
console.log(`Barden ${version}: bundled local application resources into dist-native.`);
