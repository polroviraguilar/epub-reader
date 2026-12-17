import type { ReadingSession } from '../types';
export type RemoteSession=Omit<ReadingSession,'bookId'|'endedAt'> & {hash:string;endedAt:number|null};
export function newerSession(a:RemoteSession,b:RemoteSession):boolean {
 return a.durationMs>b.durationMs || (a.durationMs===b.durationMs&&a.endedAt!==null&&b.endedAt===null);
}
export function validRemoteSession(s:unknown):s is RemoteSession {
 if(!s||typeof s!=='object')return false;
 const v=s as RemoteSession;
 const time=(n:number)=>Number.isSafeInteger(n)&&n>=0;
 return Object.keys(v).every(k=>['id','hash','startedAt','endedAt','durationMs','ttsMs','startProgress','endProgress'].includes(k))
 && typeof v.id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v.id)&&typeof v.hash==='string'&&/^[a-f0-9]{64}$/.test(v.hash)
 && time(v.startedAt)&&(v.endedAt===null||time(v.endedAt)&&v.endedAt>=v.startedAt)
 && time(v.durationMs)&&time(v.ttsMs)&&v.ttsMs<=v.durationMs
 && [v.startProgress,v.endProgress].every(p=>Number.isFinite(p)&&p>=0&&p<=1);
}
