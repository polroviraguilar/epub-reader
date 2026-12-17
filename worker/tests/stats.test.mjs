import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {statsRoute,validSession} from '../stats.js';
const hash='a'.repeat(64), now=Date.now();
const s={id:'session-1',hash,startedAt:now-60000,endedAt:null,durationMs:1000,ttsMs:0,startProgress:0,endProgress:.1};
test('validation excludes preferences and impossible durations',()=>{assert(validSession(s));assert(!validSession({...s,voice:'x'}));assert(!validSession({...s,ttsMs:2000}));});
test('authenticated sessions are idempotent and older snapshots cannot replace newer ones',async()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE library_books(sub TEXT,hash TEXT,ready INTEGER,PRIMARY KEY(sub,hash));');db.exec(readFileSync(new URL('../migrations/0004_stats.sql',import.meta.url),'utf8'));db.prepare('INSERT INTO library_books VALUES(?,?,1)').run('u',hash);
 const env={DB:{prepare(sql){return {bind(...args){return {async first(){return db.prepare(sql).get(...args)},async run(){return db.prepare(sql).run(...args)},async all(){return {results:db.prepare(sql).all(...args)}}}}}}}};
 const url=new URL('https://example.com/library/sessions');const json=(data,status)=>({data,status});const call=(value,user='u')=>statsRoute(new Request(url,value?{method:'POST',body:JSON.stringify(value)}:{}),env,url,'x',user?{user:{id:user}}:null,json);
 assert.equal((await call(s,null)).status,401);assert.equal((await call(s,'other')).status,404);await call(s);await call({...s,durationMs:3000});await call(s);await call({...s,durationMs:3000,endedAt:now});await call({...s,durationMs:3000});const result=await call();assert.equal(result.data.sessions.length,1);assert.equal(result.data.sessions[0].durationMs,3000);assert.equal(result.data.sessions[0].endedAt,now);assert.equal((await call(null,'other')).data.sessions.length,0);
});
