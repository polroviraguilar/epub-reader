import { db } from '../db';
import type { BookRecord, NarrationPosition, ProgressStamp } from '../types';
import { createId } from '../utils/id';
import { cloudFetch, CloudApiError, captureCloudSession } from './auth';
import { EMPTY_PROGRESS, compareStamp, mergeProgressPatch, needsPush, narrationOf, positionOf, remoteAhead, snapshotOf, validProgress, type ProgressSnapshot } from './progressModel';

export const PROGRESS_CHANGED_EVENT='folio-progress-changed';
const HASH=/^[a-f0-9]{64}$/;
const activeBooks=new Map<string,number>();
export function holdProgress(bookId:string):()=>void {
  activeBooks.set(bookId,(activeBooks.get(bookId)??0)+1);
  return ()=>{const count=(activeBooks.get(bookId)??1)-1;if(count>0)activeBooks.set(bookId,count);else activeBooks.delete(bookId);};
}
let lastEventAt=0;
export function observeProgressStamps(book:BookRecord):void {
  const local=snapshotOf(book);
  lastEventAt=Math.max(lastEventAt,local.position?.at??0,local.narration?.at??0);
}
export function newProgressStamp():ProgressStamp {
  // Capture the time of the real reading action, not the later upload/retry.
  const at=Math.max(Date.now(),lastEventAt+1);lastEventAt=at;
  return {at,id:createId('event')};
}
function changed(bookId:string) {window.dispatchEvent(new CustomEvent(PROGRESS_CHANGED_EVENT,{detail:bookId}));}
export async function saveReadingPosition(bookId:string, cfi:string, progress:number, stamp:ProgressStamp, finished:boolean):Promise<void> {
  let saved=false;
  await db.transaction('rw',db.books,async()=>{
    const book=await db.books.get(bookId);if(!book)return;
    if(compareStamp(stamp,positionOf(book))<=0)return;
    await db.books.update(bookId,{currentCfi:cfi,progress,status:finished?'finished':'reading',lastReadAt:stamp.at,startedAt:book.startedAt??stamp.at,finishedAt:book.finishedAt??(finished?stamp.at:undefined),positionStamp:stamp});saved=true;
  });
  if(saved)changed(bookId);
}
// Mapping/finish confirmation can improve the same event, but must never turn
// a recalculation into a more recent reading action or amend a remote winner.
export async function amendReadingPosition(bookId:string, cfi:string, event:ProgressStamp, patch:{progress?:number;finished?:boolean}):Promise<void> {
  let saved=false;
  await db.transaction('rw',db.books,async()=>{
    const book=await db.books.get(bookId);const current=book?.positionStamp;
    if(!book||book.currentCfi!==cfi||!current||current.at!==event.at||!(current.id===event.id||current.id.startsWith(`${event.id}-`)))return;
    const next:Partial<BookRecord>={};
    if(patch.progress!==undefined&&book.progress!==patch.progress)next.progress=patch.progress;
    if(patch.finished&&book.status!=='finished'){next.status='finished';next.finishedAt=book.finishedAt??event.at;}
    if(!Object.keys(next).length||current.id.length>=98)return;
    next.positionStamp={at:event.at,id:`${current.id}-a`};
    await db.books.update(bookId,next);saved=true;
  });
  if(saved)changed(bookId);
}
export async function saveNarrationPosition(bookId:string,position:NarrationPosition,stamp:ProgressStamp):Promise<void> {
  let saved=false;
  await db.transaction('rw',db.books,async()=>{
    const book=await db.books.get(bookId);if(!book)return;
    if(compareStamp(stamp,narrationOf(book))<=0)return;
    await db.books.update(bookId,{narrationPosition:position,narrationStamp:stamp});saved=true;
  });
  if(saved)changed(bookId);
}
export function progressErrorMessage(error:unknown):string {
  if(error instanceof CloudApiError){
    if(error.code==='unauthorized')return 'La sessió ha caducat. El progrés es conserva localment.';
    if(error.code==='invalid_progress')return 'No s’ha pogut validar el progrés. Comprova la data i hora del dispositiu.';
    if(error.code==='book_not_found')return 'El llibre encara no està disponible al núvol.';
  }
  return 'No s’ha pogut sincronitzar el progrés. Es conserva al dispositiu i es tornarà a provar.';
}
interface BookProgress extends ProgressSnapshot {hash:string}
async function catalogueProgress(authorized:()=>boolean):Promise<Map<string,ProgressSnapshot>> {
  const result=new Map<string,ProgressSnapshot>();let after:string|null=null;
  for(let page=0;page<200;page++){
    if(!authorized())throw new CloudApiError('unauthorized',401);
    const response=await cloudFetch(`/library/progress${after?`?after=${encodeURIComponent(after)}`:''}`);
    const data=await response.json() as {books:BookProgress[];next:string|null};
    if(!Array.isArray(data.books)||!data.books.every(b=>b&&HASH.test(b.hash)&&validProgress(b))||data.next!==null&&(typeof data.next!=='string'||!HASH.test(data.next)||(after!==null&&data.next<=after)))throw new Error('Invalid progress catalogue');
    for(const book of data.books)result.set(book.hash,{position:book.position,narration:book.narration});
    after=data.next;if(!after)return result;
  }
  throw new Error('Progress catalogue too large');
}
async function mergeBookProgress(bookId:string,remote:ProgressSnapshot,allowPull:()=>boolean,authorized:()=>boolean):Promise<{remoteAhead:boolean;pending:boolean}> {
  return db.transaction('rw',db.books,async()=>{
    const current=await db.books.get(bookId);
    if(!current||!authorized())return {remoteAhead:false,pending:false};
    const local=snapshotOf(current);const ahead=remoteAhead(local,remote);
    // Observe remote stamps without changing the displayed position. The next
    // actual local reading action can then follow even a slightly faster clock.
    lastEventAt=Math.max(lastEventAt,remote.position?.at??0,remote.narration?.at??0);
    // Never change a live rendition underneath the reader. A remote winner
    // is applied when returning to the library or before opening the book.
    if(!allowPull()&&activeBooks.has(bookId))return {remoteAhead:ahead,pending:needsPush(local,remote)};
    const patch=mergeProgressPatch(current,remote);
    if(Object.keys(patch).length)await db.books.update(bookId,patch);
    return {remoteAhead:false,pending:needsPush(snapshotOf({...current,...patch}),remote)};
  });
}
export async function syncBookProgress(bookId:string,options:{allowPull?:boolean;isActive?:()=>boolean;keepalive?:boolean}={}):Promise<{remoteAhead:boolean;pending:boolean}> {
  const authorized=captureCloudSession();
  if(!authorized||!navigator.onLine)return {remoteAhead:false,pending:false};
  const book=await db.books.get(bookId);
  if(!authorized()||!book?.cloudSynced)return {remoteAhead:false,pending:false};
  const response=await cloudFetch(`/library/books/${book.hash}/progress`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(snapshotOf(book)),keepalive:options.keepalive});
  const remote:unknown=await response.json();if(!validProgress(remote))throw new Error('Invalid remote progress');
  return mergeBookProgress(bookId,remote,()=>Boolean(options.allowPull&&(!options.isActive||options.isActive())),authorized);
}
export async function syncAllProgress():Promise<{pending:number;error?:string}> {
  const authorized=captureCloudSession();
  if(!authorized||!navigator.onLine)return {pending:0};
  let pending=0;let error:string|undefined;
  try {
    const remote=await catalogueProgress(authorized);const books=(await db.books.toArray()).filter(b=>b.cloudSynced);
    let attempts=0;
    for(const book of books){
      try {
        if(!authorized())throw new CloudApiError('unauthorized',401);
        const winner=remote.get(book.hash)??EMPTY_PROGRESS;
        await mergeBookProgress(book.id,winner,()=>false,authorized);
        const current=await db.books.get(book.id);if(!current)continue;
        if(needsPush(snapshotOf(current),winner)){
          if(attempts>=20){pending++;continue;}attempts++;
          if(!authorized())throw new CloudApiError('unauthorized',401);
          const result=await syncBookProgress(book.id);if(result.pending)pending++;
        }
      }catch(e){pending++;error??=progressErrorMessage(e);}
    }
  }catch(e){error=progressErrorMessage(e);}
  return {pending,error};
}
