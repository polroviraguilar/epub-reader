import { db } from '../db';
import type { ReadingSession } from '../types';
import { cloudFetch, hasCloudSession } from './auth';
type Remote = Omit<ReadingSession,'bookId'|'endedAt'> & {hash:string;endedAt:number|null};
function newer(a:Remote,b:Remote){return a.durationMs>b.durationMs || (a.durationMs===b.durationMs&&a.endedAt!==null&&b.endedAt===null);}
let running:Promise<void>|undefined;
export function syncStats():Promise<void>{
 if(!running)running=run().finally(()=>{running=undefined;});return running;
}
async function run(){
 if(!hasCloudSession()||!navigator.onLine)return;
 const books=(await db.books.toArray()).filter(b=>b.cloudSynced);
 const byId=new Map(books.map(b=>[b.id,b.hash]));const byHash=new Map(books.map(b=>[b.hash,b.id]));
 const remote=new Map<string,Remote>();let after:string|null=null;
 do {const response=await cloudFetch('/library/sessions'+(after?'?after='+encodeURIComponent(after):''));const data=await response.json() as {sessions:Remote[];next:string|null};if(!Array.isArray(data.sessions)||data.next!==null&&(typeof data.next!=='string'||(after!==null&&data.next<=after)))throw Error('Invalid sessions');for(const s of data.sessions)remote.set(s.id,s);after=data.next;}while(after);
 for(const s of remote.values()){
  const bookId=byHash.get(s.hash);if(!bookId)continue;
  await db.transaction('rw',db.sessions,async()=>{if(!hasCloudSession())return;const local=await db.sessions.get(s.id);if(local&&local.bookId!==bookId)return; if(!local||newer(s,{...local,hash:s.hash,endedAt:local.endedAt??null})){const {hash,endedAt,...rest}=s;void hash;await db.sessions.put({...rest,bookId,endedAt:endedAt??undefined});}});
 }
 for(const local of await db.sessions.toArray()){
  const hash=byId.get(local.bookId);if(!hash||!hasCloudSession())continue;
  const {bookId,endedAt,...rest}=local;void bookId;const s:Remote={...rest,hash,endedAt:endedAt??null};const old=remote.get(s.id);
  if(!old||old.hash===hash&&newer(s,old))await cloudFetch('/library/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(s)});
 }
}
