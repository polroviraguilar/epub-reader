import { db } from '../db';
import type { ReadingSession } from '../types';
import { cloudFetch, captureCloudSession } from './auth';
import { newerSession, validRemoteSession, type RemoteSession } from './statsModel';
type Result={pending:number;error?:string};
let running:Promise<Result>|undefined;
export function syncStats():Promise<Result>{
 if(!running)running=run().finally(()=>{running=undefined;});return running;
}
async function run():Promise<Result>{
 const authorized=captureCloudSession();
 if(!authorized||!navigator.onLine)return {pending:0};
 let pending=0;
 try {
  const books=(await db.books.toArray()).filter(b=>b.cloudSynced);
  const byId=new Map(books.map(b=>[b.id,b.hash]));const byHash=new Map(books.map(b=>[b.hash,b.id]));
  const remote=new Map<string,RemoteSession>();let after:string|null=null;
  for(let page=0;;page++){
   if(!authorized()||page>=200)throw Error('Session or catalogue changed');
   const response=await cloudFetch('/library/sessions'+(after?'?after='+encodeURIComponent(after):''));
   const data=await response.json() as {sessions:RemoteSession[];next:string|null};
   if(!Array.isArray(data.sessions)||data.sessions.length>100||!data.sessions.every(validRemoteSession))throw Error('Invalid sessions');
   let last:string=after??'';
   for(const s of data.sessions){if(s.id<=last)throw Error('Invalid cursor');remote.set(s.id,s);last=s.id;}
   if(data.next===null)break;
   if(data.next!==last||data.next===(after??''))throw Error('Invalid cursor');
   after=data.next;
  }
  for(const s of remote.values()){
   if(!authorized())throw Error('Session changed');
   const bookId=byHash.get(s.hash);if(!bookId)continue;
   await db.transaction('rw',db.sessions,async()=>{if(!authorized())return;const local=await db.sessions.get(s.id);if(!authorized())return;if(local&&local.bookId!==bookId)return; if(!local||newerSession(s,{...local,hash:s.hash,endedAt:local.endedAt??null})){const {hash,endedAt,...rest}=s;void hash;await db.sessions.put({...rest,bookId,endedAt:endedAt??undefined});}});
  }
  const unsent:RemoteSession[]=[];
  let invalid=false;
  for(const local of await db.sessions.toArray()){
   const hash=byId.get(local.bookId);if(!hash)continue;
   const {bookId,endedAt,...rest}=local;void bookId;const s:RemoteSession={...rest,hash,endedAt:endedAt??null};const old=remote.get(s.id);
   if(old&&old.hash!==hash){invalid=true;continue;}
   if(!old||newerSession(s,old)){if(validRemoteSession(s)&&s.startedAt<=Date.now()+300000&&(s.endedAt===null||s.endedAt<=Date.now()+300000)&&s.durationMs<=Date.now()+300000-s.startedAt)unsent.push(s);else invalid=true;}
  }
  pending=unsent.length;
  for(const s of unsent.slice(0,30)){
   if(!authorized())throw Error('Session changed');
   await cloudFetch('/library/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(s)});
   pending--;
  }
  return invalid?{pending,error:'Algunes sessions no es poden validar. Les dades locals es conserven.'}:{pending};
 }catch{return {pending,error:'Estadístiques pendents de sincronitzar. Les dades locals es conserven.'};}
}
