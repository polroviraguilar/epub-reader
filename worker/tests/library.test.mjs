import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import worker from '../index.js';

const origin='https://polroviraguilar.github.io';
const api='https://example.workers.dev';
const sub='folio-test-user',email='reader@example.test';
const refresh='private-refresh-token',access='private-access-token';
const hash=buffer=>createHash('sha256').update(buffer).digest('hex');
async function fixture(){
  const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON;');
  for(const name of ['0001_auth.sql','0002_library.sql']) sqlite.exec(readFileSync(new URL(`../migrations/${name}`,import.meta.url),'utf8'));
  function prepare(sql,args=[]){return {bind:(...v)=>prepare(sql,v),first:async()=>sqlite.prepare(sql).get(...args)??null,run:async()=>sqlite.prepare(sql).run(...args),all:async()=>({results:sqlite.prepare(sql).all(...args)})};}
  const DB={prepare,batch:async stmts=>{sqlite.exec('BEGIN');try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
  const keyBytes=randomBytes(32),iv=randomBytes(12),key=await crypto.subtle.importKey('raw',keyBytes,'AES-GCM',false,['encrypt']);
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(`folio:google-refresh:v1:${sub}`)},key,new TextEncoder().encode(refresh));
  const encrypted=`v1.${iv.toString('base64url')}.${Buffer.from(ciphertext).toString('base64url')}`;
  sqlite.prepare('INSERT INTO auth_users(sub,email,name,refresh_token_encrypted,updated_at) VALUES (?,?,?,?,?)').run(sub,email,'Reader',encrypted,Date.now());
  const session=randomBytes(32).toString('base64url');
  sqlite.prepare('INSERT INTO auth_sessions(token_hash,sub,created_at,expires_at) VALUES (?,?,?,?)').run(createHash('sha256').update(session).digest('base64url'),sub,Date.now(),Date.now()+600000);
  const env={DB,GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',GOOGLE_REDIRECT_URI:`${api}/auth/google/callback`,ALLOWED_EMAIL:email,TOKEN_ENCRYPTION_KEY:keyBytes.toString('base64url'),FRONTEND_URLS:`${origin}/the-archive/`};
  const data=Buffer.from('test-epub-content');
  const book={hash:hash(data),title:'Test EPUB',author:'Example',fileName:'Test.epub',fileSize:data.length,importedAt:1700000000000,thumbnail:null};
  const cloud=new Map(),resumables=new Map();let sequence=0,uploaded=0,refreshError=false,failUpload=false;
  const original=globalThis.fetch;
  globalThis.fetch=async (input,opts={})=>{
    const u=new URL(input);assert.equal(opts.redirect,'manual');
    if(u.href==='https://oauth2.googleapis.com/token'){
      assert.equal(opts.body.get('grant_type'),'refresh_token');assert.equal(opts.body.get('refresh_token'),refresh);assert.equal(opts.body.get('client_secret'),'test-secret');
      return refreshError?Response.json({error:'invalid_grant'},{status:400}):Response.json({access_token:access,expires_in:3600});
    }
    assert.equal(u.origin,'https://www.googleapis.com');assert.equal(new Headers(opts.headers).get('Authorization'),`Bearer ${access}`);
    if(u.pathname==='/drive/v3/files/generateIds')return Response.json({ids:[`generated-${++sequence}`]});
    if(u.pathname==='/drive/v3/files'&&opts.method==='POST'){
      const meta=JSON.parse(opts.body);if(cloud.has(meta.id))return new Response(null,{status:409});
      cloud.set(meta.id,meta);return Response.json(meta);
    }
    if(u.pathname==='/upload/drive/v3/files'&&opts.method==='POST'){
      const meta=JSON.parse(opts.body);assert.equal(u.searchParams.get('uploadType'),'resumable');assert.ok(cloud.has(meta.parents[0]));
      if(cloud.has(meta.id))return new Response(null,{status:409});
      resumables.set(meta.id,meta);return new Response(null,{headers:{Location:`https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=${meta.id}`}});
    }
    if(u.pathname==='/upload/drive/v3/files'&&opts.method==='PUT'){
      if(failUpload)return new Response(null,{status:503});
      const meta=resumables.get(u.searchParams.get('upload_id'));const content=Buffer.from(await opts.body.arrayBuffer());
      if(cloud.has(meta.id))return new Response(null,{status:409});
      const file={...meta,size:String(content.length),sha256Checksum:hash(content),trashed:false,content};cloud.set(meta.id,file);uploaded++;return Response.json({...file,content:undefined});
    }
    const match=u.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/);
    if(match){const file=cloud.get(match[1]);if(!file)return new Response(null,{status:404});return u.searchParams.get('alt')==='media'?new Response(file.content):Response.json({...file,content:undefined});}
    throw new Error('Unexpected mocked Drive request');
  };
  const call=(path,{method='GET',body,auth=true,from=origin,mime='application/json'}={})=>worker.fetch(new Request(`${api}${path}`,{method,headers:{Origin:from,...(auth?{Authorization:`Bearer ${session}`}:{}) ,...(body?{'Content-Type':mime}:{})},body:body?(mime==='application/json'?JSON.stringify(body):body):undefined}),env);
  return {sqlite,cloud,data,book,call,setRefreshError:v=>refreshError=v,setFailUpload:v=>failUpload=v,uploaded:()=>uploaded,close:()=>{globalThis.fetch=original;sqlite.close();}};
}
test('phase 05 private library',async t=>{
  await t.test('reject unauthorized, unapproved origins and invalid metadata',async()=>{
    const f=await fixture();try{
      assert.equal((await f.call('/library/books',{auth:false})).status,401);
      assert.equal((await f.call('/library/books',{from:'https://other.example'})).status,403);
      assert.equal((await f.call('/library/books/reserve',{method:'POST',body:{...f.book,fileSize:21*1024*1024}})).status,400);
      assert.equal((await f.call('/library/books/reserve',{method:'POST',body:{...f.book,thumbnail:'bad'}})).status,400);
      assert.equal(f.cloud.size,0);
    }finally{f.close();}
  });
  await t.test('reserve, SHA-256 integrity, resumable upload, private catalogue, duplicate retry and download',async()=>{
    const f=await fixture();try{
      const reserve=()=>f.call('/library/books/reserve',{method:'POST',body:f.book});
      const upload=body=>f.call(`/library/books/${f.book.hash}/upload`,{method:'POST',body,mime:'application/epub+zip'});
      let r=await reserve();assert.equal(r.status,200);assert.equal((await r.json()).ready,false);
      assert.deepEqual(await (await f.call('/library/books')).json(),{books:[],next:null});
      assert.equal((await upload(Buffer.alloc(f.data.length,9))).status,409);
      assert.equal(f.uploaded(),0);
      r=await upload(f.data);assert.equal(r.status,200);assert.equal((await r.json()).ready,true);assert.equal(f.uploaded(),1);
      const result=await (await f.call('/library/books')).json();assert.deepEqual(result,{books:[f.book],next:null});assert.ok(!JSON.stringify(result).includes('generated-'));assert.ok(!JSON.stringify(result).includes(access));
      assert.equal((await (await reserve()).json()).ready,true);assert.equal((await (await upload(f.data)).json()).ready,true);assert.equal(f.uploaded(),1);
      assert.equal(f.cloud.size,2); // one private folder, one EPUB
      r=await f.call(`/library/books/${f.book.hash}/download`);assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');assert.equal(r.headers.get('Content-Type'),'application/epub+zip');assert.deepEqual(Buffer.from(await r.arrayBuffer()),f.data);
      const file=[...f.cloud.values()].find(x=>x.appProperties?.folioKind==='epub');file.trashed=true;
      r=await f.call(`/library/books/${f.book.hash}/download`);assert.equal(r.status,409);
    }finally{f.close();}
  });
  await t.test('failed upload leaves no published record; retries recover without duplicates',async()=>{
    const f=await fixture();try{
      const reserve=()=>f.call('/library/books/reserve',{method:'POST',body:f.book});
      const upload=()=>f.call(`/library/books/${f.book.hash}/upload`,{method:'POST',body:f.data,mime:'application/epub+zip'});
      assert.equal((await reserve()).status,200);f.setFailUpload(true);
      assert.equal((await upload()).status,503);assert.equal((await (await f.call('/library/books')).json()).books.length,0);
      f.setFailUpload(false);assert.equal((await upload()).status,200);
      // Simulate completion at Drive but an interrupted final D1 update.
      f.sqlite.prepare('UPDATE library_books SET ready=0').run();
      assert.equal((await upload()).status,200);assert.equal(f.uploaded(),1);
    }finally{f.close();}
  });
  await t.test('expired Drive authorization is explicit and non-destructive',async()=>{
    const f=await fixture();try{
      f.setRefreshError(true);const r=await f.call('/library/books/reserve',{method:'POST',body:f.book});assert.equal(r.status,403);assert.deepEqual(await r.json(),{error:'drive_reauthorize'});assert.equal(f.cloud.size,0);
    }finally{f.close();}
  });
  await t.test('pagination only returns ready rows, without duplicates',async()=>{
    const f=await fixture();try{
      const stmt=f.sqlite.prepare('INSERT INTO library_books(sub,hash,drive_id,file_name,file_size,title,author,imported_at,ready) VALUES (?,?,?,?,?,?,?,?,?)');
      for(let i=0;i<43;i++)stmt.run(sub,i.toString(16).padStart(64,'0'),`file-${i}`,`${i}.epub`,10,`Book ${i}`,'Author',0,i===42?0:1);
      const one=await (await f.call('/library/books')).json();assert.equal(one.books.length,40);assert.ok(one.next);
      const two=await (await f.call(`/library/books?after=${one.next}`)).json();assert.equal(two.books.length,2);assert.equal(two.next,null);assert.equal(new Set([...one.books,...two.books].map(b=>b.hash)).size,42);
    }finally{f.close();}
  });
});
