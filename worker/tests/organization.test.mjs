import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import worker from '../index.js';
import {validOrganizationEvent} from '../organization.js';

const origin='https://polroviraguilar.github.io',api='https://example.workers.dev';
const hash='a'.repeat(64),reserved='b'.repeat(64),otherHash='c'.repeat(64);
const now=Date.now()-10000;
const event=(key,value,at=now,id='event-a')=>({key,value,at,id});
const bookKey=field=>`b:${hash}:${field}`;
const collection=event('c:fiction',{name:'Ficció',createdAt:now});
const mark=event(bookKey('bookmark'),'epubcfi(/6/2!/4)');
const fav=event(bookKey('favorite'),true);
function fixture(){
  const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON;');
  for(const name of ['0001_auth.sql','0002_library.sql','0003_progress.sql','0004_stats.sql','0005_organization.sql'])sqlite.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
  const prepare=(sql,args=[])=>({bind:(...v)=>prepare(sql,v),first:async()=>sqlite.prepare(sql).get(...args)??null,run:async()=>sqlite.prepare(sql).run(...args),all:async()=>({results:sqlite.prepare(sql).all(...args)})});
  const DB={prepare,batch:async stmts=>{sqlite.exec('BEGIN');try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
  const user=sqlite.prepare('INSERT INTO auth_users(sub,email,name,updated_at) VALUES (?,?,?,?)');
  const email='reader@example.test';user.run('u',email,'Reader',now);user.run('other',email,'Other',now);
  const session=sub=>{const token=randomBytes(32).toString('base64url');sqlite.prepare('INSERT INTO auth_sessions VALUES (?,?,?,?)').run(createHash('sha256').update(token).digest('base64url'),sub,now,Date.now()+600000);return token;};
  const first=session('u'),second=session('u'),other=session('other');
  const insert=sqlite.prepare('INSERT INTO library_books(sub,hash,drive_id,file_name,file_size,title,author,imported_at,ready) VALUES (?,?,?,?,?,?,?,?,?)');
  insert.run('u',hash,'a','book.epub',100,'Book','Writer',now,1);insert.run('u',reserved,'b','reserved.epub',100,'Reserved','Writer',now,0);insert.run('other',otherHash,'c','other.epub',100,'Other','Writer',now,1);
  const env={DB,FRONTEND_URLS:origin+'/epub-reader/',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',GOOGLE_REDIRECT_URI:api+'/auth/google/callback',ALLOWED_EMAIL:email,TOKEN_ENCRYPTION_KEY:randomBytes(32).toString('base64url')};
  const call=(events,{token=first,from=origin,after='',raw=false,schema=1}={})=>worker.fetch(new Request(api+'/library/organization?schema='+schema+(after?'&after='+encodeURIComponent(after):''),{method:events===undefined?'GET':'POST',headers:{Origin:from,...(token?{Authorization:'Bearer '+token}:{}),...(events!==undefined?{'Content-Type':'application/json'}:{})},body:events===undefined?undefined:JSON.stringify(raw?events:{events})}),env);
  return {first,second,other,call,sqlite,close:()=>sqlite.close()};
}
async function expect(p,status=200){const r=await p;assert.equal(r.status,status,await r.clone().text());return r.json();}
test('phase 08 organization: validation and private account scope',async()=>{
 const f=fixture();try{
  await expect(f.call(undefined,{token:null}),401);
  await expect(f.call(undefined,{from:'https://evil.example'}),403);
  await expect(f.call([fav],{token:f.other}),404);
  await expect(f.call([event(`b:${reserved}:favorite`,true)]),404);
  await expect(f.call([event(`b:${otherHash}:favorite`,true)]),404);
  for(const bad of [
    {...fav,voice:'private'}, {...fav,value:'true'}, {...fav,at:now+3600000},
    event(bookKey('bookmark'),'invalid'),event(bookKey('tags'),['same','same']),
    event(bookKey('membership'),['bad/id']), event('c:bad',{name:'',createdAt:now}),
    event('c:bad',{name:'Valid',createdAt:now+3600000}),event('reader:preferences',{ttsRate:2})
  ]) {assert.equal(validOrganizationEvent(bad),false);await expect(f.call([bad]),400);}
  await expect(f.call([fav,fav]),400);
  await expect(f.call({events:[fav],secret:'x'},{raw:true}),400);
  await expect(f.call([fav,collection]));
  assert.deepEqual(await expect(f.call(undefined,{token:f.other})),{events:[],next:null});
 }finally{f.close();}
});
test('phase 08 organization: independent streams, stale retries and deletions',async()=>{
 const f=fixture();try{
  await expect(f.call([fav,mark,collection,event(bookKey('tags'),['novel·la']),event(bookKey('membership'),['fiction'])]));
  const unfavorite=event(bookKey('favorite'),false,now+100,'event-b');
  const removeMark=event(bookKey('bookmark'),null,now+200,'event-c');
  const deleted=event('c:fiction',null,now+300,'event-d');
  await expect(f.call([unfavorite,removeMark,deleted],{token:f.second}));
  const retry=await expect(f.call([fav,mark,collection]));
  assert.deepEqual(retry.events,[unfavorite,removeMark,deleted]);
  const disconnectedRename=event('c:fiction',{name:'Ressuscitada',createdAt:now},now+500,'event-z');
  assert.deepEqual((await expect(f.call([disconnectedRename]))).events,[deleted]);
  const all=await expect(f.call());
  const byKey=new Map(all.events.map(e=>[e.key,e]));
  assert.deepEqual(byKey.get(bookKey('tags')).value,['novel·la']);
  assert.deepEqual(byKey.get(bookKey('membership')).value,['fiction']);
  assert.equal(byKey.get('c:fiction').value,null);
  assert.equal(byKey.get(bookKey('favorite')).value,false);
  assert.equal(byKey.get(bookKey('bookmark')).value,null);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM library_organization').get().n,5);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM library_books').get().n,3);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM library_progress').get().n,0);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM library_sessions').get().n,0);
 }finally{f.close();}
});
test('phase 08 organization: deterministic ties, idempotency, and pagination',async()=>{
 const f=fixture();try{
  const a=event(bookKey('favorite'),true,now,'event-z'),b=event(bookKey('favorite'),false,now,'event-a');
  await expect(f.call([a]));
  assert.deepEqual((await expect(f.call([b],{token:f.second}))).events,[a]);
  assert.deepEqual((await expect(f.call([{...a,value:false}]))).events,[a]);
  for(let i=0;i<34;i++)await expect(f.call([event('c:collection-'+String(i).padStart(2,'0'),{name:'Collection '+i,createdAt:now})]));
  const page1=await expect(f.call()),page2=await expect(f.call(undefined,{after:page1.next}));
  assert.equal(page1.events.length,30);
  assert.equal(page2.events.length,5);
  assert.equal(page2.next,null);
  assert.equal(new Set([...page1.events,...page2.events].map(e=>e.key)).size,35);
  await expect(f.call(undefined,{after:'invalid'}),400);
 }finally{f.close();}
});
test('V4 genres have their own stream; V3 readers never see an unsupported event',async()=>{
 const f=fixture();try{
  const genre=event(bookKey('genre'),'Fantasia');
  await expect(f.call([genre]),400);
  await expect(f.call([genre],{schema:2,token:f.other}),404);
  await expect(f.call([genre,fav,collection],{schema:2}));
  const modern=await expect(f.call(undefined,{schema:2}));
  assert.equal(modern.schema,2);assert.equal(modern.events.length,3);
  assert.deepEqual(modern.events.find(e=>e.key===genre.key),genre);
  const legacy=await expect(f.call());assert.equal(legacy.schema,undefined);assert.equal(legacy.events.length,2);assert(!legacy.events.some(e=>e.key===genre.key));
  const clear=event(genre.key,null,now+100,'event-b');
  await expect(f.call([clear],{schema:2,token:f.second}));
  assert.deepEqual((await expect(f.call([genre],{schema:2}))).events,[clear]);
  assert.equal((await expect(f.call(undefined,{schema:2}))).events.find(e=>e.key===genre.key).value,null);
  for(const value of [false,['Fantasia'],'','  ','x'.repeat(121),'Fantasia\n'])await expect(f.call([{...genre,value}],{schema:2}),400);
 }finally{f.close();}
});
