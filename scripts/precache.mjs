import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
async function walk(dir, prefix='') {
  const entries = await readdir(dir,{withFileTypes:true});
  const out=[];
  for(const entry of entries) {
    const path=prefix+entry.name;
    if(entry.isDirectory()) out.push(...await walk(join(dir,entry.name),path+'/'));
    else if(path!=='sw.js') out.push(path);
  }
  return out.sort();
}
const files=await walk('dist');
const hash=createHash('sha256');
for(const file of files) { hash.update(file); hash.update(await readFile(join('dist',file))); }
const template=await readFile('public/sw.js','utf8');
hash.update(template);
const version=hash.digest('hex').slice(0,16);
await writeFile('dist/sw.js',template.replace('/*BUILD_VERSION*/ "dev"',JSON.stringify(version)).replace('/*BUILD_FILES*/ []',JSON.stringify(files)));
console.log(`PWA: ${files.length} files, ${version}`);
