import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import worker from '../index.js';

const origin='https://polroviraguilar.github.io';
const api='https://example.workers.dev';
const sub='test-reader',email='reader@example.test';
const hash='a'.repeat(64),reserved='b'.repeat(64),otherHash='c'.repeat(64);
const now=Date.now()-10000;
const pos=(at=now,id='event-a',progress=.4)=>({at,id,currentCfi:`epubcfi(/6/2!/4/2:${Math.round(progress*100)})`,progress,status:'reading',lastReadAt:at,startedAt:now-60000,finishedAt:null});
const narr=(at=now,id='voice-a')=>({at,id,href:'chapter.xhtml',blockIndex:3,charIndex:42,savedAt:at});
const data=(position=null,narration=null)=>({position,narration});
function fixture(){
  const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON;');
  for(const name of ['0001_auth.sql','0002_library.sql','0003_progress.sql'])sqlite.exec(readFileSync(new URL(`../migrations/${name}`,import.meta.url),'utf8'));
  function prepare(sql,args=[]){return {bind:(...v)=>prepare(sql,v),first:async()=>sqlite.prepare(sql).get(...args)??null,run:async()=>sqlite.prepare(sql).run(...args),all:async()=>({results:sqlite.prepare(sql).all(...args)})};}
  const DB={prepare,batch:async stmts=>{sqlite.exec('BEGIN');try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
  const user=sqlite.prepare('INSERT INTO auth_users(sub,email,name,updated_at) VALUES (?,?,?,?)');
  user.run(sub,email,'Reader',now);user.run('other-sub',email,'Other account',now);
  const createSession=(subject)=>{const token=randomBytes(32).toString('base64url');sqlite.prepare('INSERT INTO auth_sessions(token_hash,sub,created_at,expires_at) VALUES (?,?,?,?)').run(createHash('sha256').update(token).digest('base64url'),subject,now,Date.now()+600000);return token;};
  const first=createSession(sub),second=createSession(sub),other=createSession('other-sub');
  const book=sqlite.prepare('INSERT INTO library_books(sub,hash,drive_id,file_name,file_size,title,author,imported_at,ready) VALUES (?,?,?,?,?,?,?,?,?)');
  const insert=(h,ready=1,owner=sub)=>book.run(owner,h,`${owner}-${h}`,`${h}.epub`,100,'Book','Author',now,ready);
  insert(hash);insert(reserved,0);insert(otherHash,1,'other-sub');
  const env={DB,GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',GOOGLE_REDIRECT_URI:`${api}/auth/google/callback`,ALLOWED_EMAIL:email,TOKEN_ENCRYPTION_KEY:randomBytes(32).toString('base64url'),FRONTEND_URLS:`${origin}/epub-reader/`};
  const call=(path,{method='GET',body,token=first,from=origin}={})=>worker.fetch(new Request(`${api}${path}`,{method,headers:{Origin:from,...(token?{Authorization:`Bearer ${token}`}:{}) ,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}),env);
  const push=(body,token=first,h=hash)=>call(`/library/books/${h}/progress`,{method:'POST',body,token});
  return {sqlite,first,second,other,call,push,insert,close:()=>sqlite.close()};
}
async function expect(response,status=200){const r=await response;assert.equal(r.status,status);return r.json();}

test('phase 06 private progress',async t=>{
  await t.test('reject unauthorized, unapproved origins and access to a different subject or incomplete upload',async()=>{
    const f=fixture();try{
      await expect(f.call('/library/progress',{token:null}),401);
      await expect(f.call('/library/progress',{from:'https://other.example'}),403);
      await expect(f.push(data(pos()),f.first,reserved),404);
      await expect(f.push(data(pos()),f.first,otherHash),404);
      await expect(f.push(data(pos()),f.other,hash),404);
      assert.deepEqual(await expect(f.call('/library/progress',{token:f.other})),{books:[],next:null});
      assert.deepEqual(await expect(f.call('/library/progress')),{books:[],next:null});
    }finally{f.close();}
  });
  await t.test('initial reading, second device, stale retry and deliberate backwards movement',async()=>{
    const f=fixture();try{
      assert.deepEqual(await expect(f.push(data())),data());
      const a=pos(now,'event-a',.7),b=pos(now+100,'event-b',.2);
      assert.deepEqual(await expect(f.push(data(a))),data(a));
      assert.deepEqual(await expect(f.push(data(),f.second)),data(a));
      assert.deepEqual(await expect(f.push(data(b),f.second)),data(b));
      assert.deepEqual(await expect(f.push(data(a))),data(b));
      assert.deepEqual(await expect(f.push(data(b),f.second)),data(b));
      assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM library_progress').get().n,1);
      assert.deepEqual(await expect(f.call('/library/progress')),{books:[{hash,...data(b)}],next:null});
    }finally{f.close();}
  });
  await t.test('offline actions use original timestamps, not arrival time; deterministic ties and finish amendment',async()=>{
    const f=fixture();try{
      const a=pos(now,'event-z',.99),older=pos(now-500,'event-old',.8),tie=pos(now,'event-a',.9);
      await expect(f.push(data(a)));assert.deepEqual(await expect(f.push(data(older),f.second)),data(a));
      assert.deepEqual(await expect(f.push(data(tie),f.second)),data(a));
      const amended={...a,id:'event-z-a',progress:1,status:'finished',finishedAt:now};
      assert.deepEqual(await expect(f.push(data(amended))),data(amended));
      assert.deepEqual(await expect(f.push(data(a))),data(amended));
      assert.deepEqual(await expect(f.push(data({...amended,progress:.1}))),data(amended)); // immutable event replay
    }finally{f.close();}
  });
  await t.test('narration advances independently of position and is not reset by another device',async()=>{
    const f=fixture();try{
      const a=pos(now,'event-a',.4),b=pos(now+100,'event-b',.5),n=narr(now+200),older=narr(now-100,'voice-old');
      await expect(f.push(data(a,n)));
      assert.deepEqual(await expect(f.push(data(b,older),f.second)),data(b,n));
      assert.deepEqual(await expect(f.push(data(null,narr(now+300,'voice-b')))),data(b,narr(now+300,'voice-b')));
      assert.deepEqual(await expect(f.push(data(),f.second)),data(b,narr(now+300,'voice-b')));
    }finally{f.close();}
  });
  await t.test('reject invalid progress and timestamps, preference fields, and oversized payloads without altering data',async()=>{
    const f=fixture();try{
      const a=pos();await expect(f.push(data(a)));
      for(const body of [data({...a,progress:1.5}),data({...a,currentCfi:'invalid'}),data({...a,at:Date.now()+3600000}),data({...a,ttsVoiceURI:'private'}),data({...a,status:'unknown'}),data(null,{...narr(),charIndex:-1}),{...data(a),settings:{ttsRate:1.5}},data({...a,currentCfi:`epubcfi(${'a'.repeat(30000)})`})])await expect(f.push(body),400);
      assert.deepEqual(await expect(f.push(data())),data(a));
      const row=f.sqlite.prepare('SELECT * FROM library_progress').get();assert.ok(!JSON.stringify(row).includes('ttsVoiceURI'));assert.ok(!JSON.stringify(row).includes('ttsRate'));
    }finally{f.close();}
  });
  await t.test('pagination is account scoped and excludes incomplete library entries',async()=>{
    const f=fixture();try{
      for(let i=0;i<34;i++){const h=i.toString(16).padStart(64,'0');f.insert(h);await expect(f.push(data(pos(now,`event-${i}`)),f.first,h));}
      await expect(f.push(data(pos()),f.other,otherHash));
      await expect(f.push(data(pos()),f.first,hash));
      const a=await expect(f.call('/library/progress'));assert.equal(a.books.length,30);assert.ok(a.next);
      const b=await expect(f.call(`/library/progress?after=${a.next}`));assert.equal(b.books.length,5);assert.equal(b.next,null);
      assert.equal(new Set([...a.books,...b.books].map(x=>x.hash)).size,35);
      assert.ok(![...a.books,...b.books].some(x=>x.hash===otherHash||x.hash===reserved));
      await expect(f.call('/library/progress?after=bad'),400);
    }finally{f.close();}
  });
});
