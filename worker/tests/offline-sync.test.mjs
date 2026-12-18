import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const load=async file=>{
 const source=readFileSync(new URL('../../src/cloud/'+file+'.ts',import.meta.url),'utf8');
 const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
 return import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
};
const {createSyncCoordinator}=await load('syncCoordinator');
const {validRemoteSession,newerSession}=await load('statsModel');
const ready={kind:'ready',count:1,pending:0,message:'Ready'},pending={kind:'pending',count:1,pending:5,message:'Pending'},error={kind:'error',count:1,pending:2,message:'Error'};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 let mode='online',visible=true,id=0,calls=0;
 const timers=new Map(),resolvers=[];
 const c=createSyncCoordinator({available:()=>mode,visible:()=>visible,setTimer:(fn,delay)=>{timers.set(++id,{fn,delay});return id;},clearTimer:id=>timers.delete(id),run:()=>{calls++;return new Promise(resolve=>resolvers.push(resolve));}});
 const next=()=>{assert.equal(timers.size,1);const [id,t]=[...timers][0];timers.delete(id);t.fn();return t.delay;};
 const complete=async result=>{assert.ok(resolvers.length);resolvers.shift()(result);await flush();};
 return {c,timers,next,complete,mode:v=>mode=v,visible:v=>visible=v,calls:()=>calls,delay:()=>[...timers.values()][0]?.delay};
}
test('in-flight edits are queued, no parallel passes, remaining batch retried quickly',async()=>{
 const f=fixture();f.c.start();assert.equal(f.calls(),1);assert.equal(f.c.getSnapshot().busy,true);
 f.c.changed();f.c.refresh();assert.equal(f.calls(),1);
 await f.complete(ready);assert.equal(f.next(),1000);assert.equal(f.calls(),2);
 await f.complete(pending);assert.equal(f.next(),3000);
 await f.complete(ready);assert.equal(f.delay(),60000);assert.equal(f.c.getSnapshot().busy,false);
 f.c.stop();assert.equal(f.timers.size,0);
});
test('offline transition suppresses stale success, reconnect starts a new pass',async()=>{
 const f=fixture();f.c.start();f.mode('offline');f.c.connectionChanged();
 assert.equal(f.c.getSnapshot().result.kind,'offline');assert.equal(f.c.getSnapshot().busy,false);
 await f.complete(ready);assert.equal(f.c.getSnapshot().result.kind,'offline');assert.equal(f.timers.size,0);
 f.mode('online');f.c.connectionChanged();assert.equal(f.calls(),2);
 await f.complete(ready);assert.equal(f.c.getSnapshot().result.kind,'ready');f.c.stop();
});
test('exponential retry, local changes respect backoff; manual retry overrides it',async()=>{
 const f=fixture();f.c.start();await f.complete(error);assert.equal(f.delay(),10000);
 f.c.changed();f.c.foreground();assert.equal(f.delay(),10000);assert.equal(f.calls(),1);
 f.next();await f.complete(error);assert.equal(f.delay(),20000);
 for(let i=0;i<8;i++){f.next();await f.complete(error);}
 assert.equal(f.delay(),300000);
 f.c.refresh();assert.equal(f.timers.size,0);await f.complete(error);assert.equal(f.delay(),10000);
 f.c.stop();
});
test('auth change while running and StrictMode remount invalidate old result',async()=>{
 const f=fixture();f.c.start();f.c.stop();f.c.start();
 f.c.connectionChanged();assert.equal(f.calls(),1);
 await f.complete(ready);assert.equal(f.next(),0);assert.equal(f.calls(),2);
 await f.complete(ready);assert.equal(f.c.getSnapshot().result.kind,'ready');f.c.stop();
});
test('hidden app defers full sync until visible',async()=>{
 const f=fixture();f.visible(false);f.c.start();assert.equal(f.calls(),0);assert.equal(f.delay(),60000);
 f.visible(true);f.c.foreground();assert.equal(f.calls(),1);await f.complete(ready);f.c.stop();
});
test('stats model rejects corrupt and extra fields, stale reading checkpoints never win',()=>{
 const s={id:'session-1',hash:'a'.repeat(64),startedAt:100,endedAt:null,durationMs:1000,ttsMs:500,startProgress:.1,endProgress:.2};
 assert.ok(validRemoteSession(s));for(const bad of [{...s,ttsMs:1001},{...s,id:'bad id'},{...s,hash:'invalid'},{...s,voice:'private'},{...s,startProgress:NaN},{...s,endedAt:99}])assert.equal(validRemoteSession(bad),false);
 assert.equal(newerSession({...s,durationMs:1001},s),true);assert.equal(newerSession({...s,durationMs:999},s),false);
 assert.equal(newerSession({...s,endedAt:1200},s),true);assert.equal(newerSession(s,{...s,endedAt:1200}),false);
});

test('service worker only caches static app assets and serves the shell offline',async()=>{
 const vm=await import('node:vm');
 const scope='https://example.test/the-archive/',prefix='lector-epub-v3:'+scope+':';
 const events=new Map(),storage=new Map([[prefix+'old',new Map()],['another-project',new Map()]]);
 const cached=[];
 const cacheFor=name=>{
  if(!storage.has(name))storage.set(name,new Map());
  const map=storage.get(name);
  return {addAll:async urls=>{for(const u of urls){cached.push(u);map.set(u,'cached:'+u);}},match:async r=>map.get(typeof r==='string'?r:r.url)};
 };
 const self={registration:{scope},clients:{claim:async()=>{}},addEventListener:(name,fn)=>events.set(name,fn)};
 const caches={open:async name=>cacheFor(name),keys:async()=>[...storage.keys()],delete:async name=>storage.delete(name)};
 const source=readFileSync(new URL('../../public/sw.js',import.meta.url),'utf8').replace('/*BUILD_VERSION*/ "dev"','"test"').replace('/*BUILD_FILES*/ []','["index.html","assets/app.js"]');
 vm.runInNewContext(source,{URL,self,caches,fetch:()=>{throw Error('offline');}});
 let wait;events.get('install')({waitUntil:p=>wait=p});await wait;
 assert.deepEqual(cached,[scope+'index.html',scope+'assets/app.js']);
 events.get('activate')({waitUntil:p=>wait=p});await wait;
 assert.equal(storage.has(prefix+'old'),false);assert.equal(storage.has('another-project'),true);
 function request(url,mode='cors',method='GET'){
  let response;events.get('fetch')({request:{url,method,mode},respondWith:p=>response=p});return response;
 }
 assert.equal(await request(scope,'navigate'),'cached:'+scope+'index.html');
 assert.equal(await request(scope+'assets/app.js'),'cached:'+scope+'assets/app.js');
 assert.equal(request('https://api.example.test/library/books'),undefined);
 assert.equal(request(scope+'unknown.epub'),undefined);assert.equal(request(scope+'assets/app.js','cors','POST'),undefined);
});

test('migration pauses new passes, waits for an in-flight pass and resumes once',async()=>{
 const f=fixture();f.c.start();assert.equal(f.calls(),1);
 const hold=f.c.suspend();let idle=false;void hold.idle.then(()=>idle=true);
 f.c.refresh();f.c.changed();f.c.connectionChanged();assert.equal(f.calls(),1);
 await flush();assert.equal(idle,false);
 await f.complete(ready);assert.equal(idle,true);assert.equal(f.timers.size,0);
 f.c.refresh();assert.equal(f.calls(),1);hold.release();assert.equal(f.calls(),2);
 hold.release();assert.equal(f.calls(),2);await f.complete(ready);f.c.stop();
});

test('local Archive candidate activates after complete precache, fetches current shell, falls back offline, preserves unrelated caches',async()=>{
 const vm=await import('node:vm');
 const scope='http://127.0.0.1:4174/',prefix='lector-epub-v3:'+scope+':';
 const events=new Map(),storage=new Map([[prefix+'old',new Map()],['another-project',new Map()]]);
 let complete=false,skips=0,online=true,claimed=false;
 const cacheFor=name=>{if(!storage.has(name))storage.set(name,new Map());const map=storage.get(name);return {addAll:async urls=>{for(const u of urls)map.set(u,'cached:'+u);complete=true;},match:async r=>map.get(typeof r==='string'?r:r.url)};};
 const self={registration:{scope},clients:{claim:async()=>{claimed=true;}},skipWaiting:async()=>{assert.equal(complete,true);skips++;},addEventListener:(name,fn)=>events.set(name,fn)};
 const caches={open:async name=>cacheFor(name),keys:async()=>[...storage.keys()],delete:async name=>storage.delete(name)};
 const source=readFileSync(new URL('../../public/sw.js',import.meta.url),'utf8').replace('/*BUILD_VERSION*/ "dev"','"test"').replace('/*BUILD_FILES*/ []','["index.html","assets/app.js"]');
 const fresh={ok:true,version:'4.0.2'};
 vm.runInNewContext(source,{URL,self,caches,fetch:async()=>{if(!online)throw Error('offline');return fresh;}});
 let wait;events.get('install')({waitUntil:p=>wait=p});await wait;assert.equal(skips,1);
 events.get('activate')({waitUntil:p=>wait=p});await wait;assert.equal(claimed,true);assert.equal(storage.has(prefix+'old'),false);assert.equal(storage.has('another-project'),true);
 function request(url,mode='cors',method='GET'){let response;events.get('fetch')({request:{url,method,mode},respondWith:p=>response=p});return response;}
 assert.equal(await request(scope+'?rev=4.0.2','navigate'),fresh);
 online=false;assert.equal(await request(scope,'navigate'),'cached:'+scope+'index.html');
 assert.equal(await request(scope+'assets/app.js'),'cached:'+scope+'assets/app.js');
 assert.equal(request(scope+'unknown.epub'),undefined);assert.equal(request(scope+'assets/app.js','cors','POST'),undefined);
});
