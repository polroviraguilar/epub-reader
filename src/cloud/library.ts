import { db } from '../db';
import type { BookRecord } from '../types';
import { sha256 } from '../utils/hash';
import { CloudApiError, cloudFetch, captureCloudSession } from './auth';
import { syncAllProgress } from './progress';
import { syncOrganization } from './organization';
import { syncStats } from './stats';

const MAX_EPUB = 20 * 1024 * 1024;
const MAX_THUMB = 24 * 1024;
const HASH = /^[a-f0-9]{64}$/;
const MIME = 'application/epub+zip';
interface CloudBook { hash: string; title: string; author: string; fileName: string; fileSize: number; importedAt: number; thumbnail: string | null }
interface Catalogue { books: CloudBook[]; next: string | null }
interface Reserve { ready: boolean; book: CloudBook }
export interface LibrarySyncResult { kind: 'local' | 'offline' | 'ready' | 'pending' | 'error'; count: number; pending: number; message: string }
const messages: Record<string,string> = {
  unauthorized:'La sessió ha caducat. Torna a iniciar sessió amb Google.',
  drive_reauthorize:'Cal renovar l’autorització de Google Drive. Torna a iniciar sessió amb Google.',
  drive_denied:'Google Drive ha denegat l’operació. Comprova els permisos o l’espai disponible.',
  drive_busy:'Google Drive ha limitat temporalment les peticions. Ho tornarem a provar.',
  drive_folder_missing:'La carpeta de The Archive no està disponible a Drive. No s’ha modificat cap llibre local.',
  drive_file_missing:'El fitxer no està disponible a Google Drive. La còpia local es conserva si existeix.',
  drive_file_mismatch:'El fitxer de Drive no coincideix amb el catàleg. No s’ha sobreescrit la còpia local.',
  file_mismatch:'El fitxer no coincideix amb el seu identificador. No s’ha sincronitzat.',
  file_too_large:'Aquest EPUB supera el límit provisional de 20 MiB. Es conserva localment.',
  book_not_found:'Aquest llibre no està disponible al núvol.',
  invalid_metadata:'Les dades del llibre no són vàlides per sincronitzar-lo.',
};
export function cloudLibraryMessage(error:unknown):string {
  return error instanceof CloudApiError ? messages[error.code] ?? 'No s’ha pogut connectar amb la biblioteca al núvol.' : error instanceof Error && error.name==='AbortError' ? 'La connexió ha trigat massa. Es tornarà a provar.' : 'No s’ha pogut completar l’operació. Comprova la connexió i torna-ho a provar.';
}
function validBook(b:unknown): b is CloudBook {
  if(!b||typeof b!=='object') return false;
  const v=b as CloudBook;
  return typeof v.hash==='string'&&HASH.test(v.hash)&&typeof v.title==='string'&&typeof v.author==='string'&&typeof v.fileName==='string'&&Number.isSafeInteger(v.fileSize)&&v.fileSize>0&&v.fileSize<=MAX_EPUB&&Number.isSafeInteger(v.importedAt)&&(v.thumbnail===null||typeof v.thumbnail==='string'&&v.thumbnail.length<=MAX_THUMB&&/^\/9j\/[A-Za-z0-9+/=]+$/.test(v.thumbnail));
}
function coverFromThumbnail(thumb:string|null):Blob|undefined {
  if(!thumb)return;
  try { return new Blob([Uint8Array.from(atob(thumb),c=>c.charCodeAt(0))],{type:'image/jpeg'}); } catch { return undefined; }
}
async function thumbnail(blob?:Blob):Promise<string|null> {
  if(!blob?.size)return null;
  const url=URL.createObjectURL(blob);
  try {
    const image=new Image();
    await new Promise<void>((resolve,reject)=>{ image.onload=()=>resolve();image.onerror=()=>reject(new Error('Invalid cover'));image.src=url; });
    if(!image.naturalWidth||!image.naturalHeight)return null;
    const canvas=document.createElement('canvas');
    const ratio=Math.min(1,256/image.naturalWidth,384/image.naturalHeight);
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio)); canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext('2d'); if(!ctx)return null;
    ctx.fillStyle='#eee';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.78,.62,.45,.28,.16]) {
      const data=canvas.toDataURL('image/jpeg',quality).split(',')[1];
      if(data&&data.length<=MAX_THUMB&&data.startsWith('/9j/'))return data;
    }
  } catch { /* Missing/unsupported cover is not a failed EPUB upload. */ }
  finally { URL.revokeObjectURL(url); }
  return null;
}
async function catalog(authorized:()=>boolean):Promise<CloudBook[]> {
  const result:CloudBook[]=[]; let cursor:string|null=null;
  for(let page=0;page<100;page++) {
    if(!authorized())throw new CloudApiError('unauthorized',401);
    const response=await cloudFetch(`/library/books${cursor?`?after=${encodeURIComponent(cursor)}`:''}`);
    const data=await response.json() as Catalogue;
    if(!Array.isArray(data.books)||!data.books.every(validBook)||data.next!==null&&(!HASH.test(data.next)||cursor!==null&&data.next<=cursor)) throw new Error('Invalid catalogue');
    result.push(...data.books);cursor=data.next;if(!cursor)return result;
  }
  throw new Error('Catalogue too large');
}
async function mergeBook(book:CloudBook,authorized:()=>boolean):Promise<void> {
  // Match by EPUB content hash, never by title or a device-local ID. Local
  // progress, collection IDs, settings, original covers and history are untouched.
  await db.transaction('rw',db.books,async()=>{
    if(!authorized())throw new CloudApiError('unauthorized',401);
    const existing=await db.books.where('hash').equals(book.hash).first();
    if(!authorized())throw new CloudApiError('unauthorized',401);
    if(existing) { if(!existing.cloudSynced) await db.books.update(existing.id,{cloudSynced:true}); return; }
    await db.books.add({ id:`cloud-${book.hash}`,hash:book.hash,fileName:book.fileName,fileBlob:new Blob([],{type:MIME}),fileSize:book.fileSize,coverBlob:coverFromThumbnail(book.thumbnail),title:book.title,author:book.author,importedAt:book.importedAt,progress:0,status:'not-started',favorite:false,collectionIds:[],tags:[],cloudSynced:true });
  });
}
async function upload(book:BookRecord,authorized:()=>boolean):Promise<void> {
  if(book.fileBlob.size<1||book.fileBlob.size>MAX_EPUB)throw new CloudApiError('file_too_large',413);
  if(book.fileBlob.size!==book.fileSize||!HASH.test(book.hash))throw new CloudApiError('file_mismatch',409);
  const body:CloudBook={hash:book.hash,title:book.title.slice(0,300)||'Sense títol',author:book.author.slice(0,300)||'Autor desconegut',fileName:book.fileName.slice(0,250)||`${book.hash}.epub`,fileSize:book.fileBlob.size,importedAt:book.importedAt,thumbnail:await thumbnail(book.coverBlob)};
  if(!authorized())throw new CloudApiError('unauthorized',401);
  const reserved=await (await cloudFetch('/library/books/reserve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json() as Reserve;
  if(typeof reserved.ready!=='boolean'||!validBook(reserved.book)||reserved.book.hash!==book.hash)throw new Error('Invalid reservation');
  if(!authorized())throw new CloudApiError('unauthorized',401);
  const completed=reserved.ready?reserved:await (await cloudFetch(`/library/books/${book.hash}/upload`,{method:'POST',headers:{'Content-Type':MIME},body:book.fileBlob})).json() as Reserve;
  if(completed.ready!==true||!validBook(completed.book)||completed.book.hash!==book.hash)throw new Error('Incomplete upload');
  await mergeBook(completed.book,authorized);
}
let inFlight:Promise<LibrarySyncResult>|undefined;
export function syncLibrary():Promise<LibrarySyncResult> {
  if(!inFlight)inFlight=syncImpl().finally(()=>{inFlight=undefined;});return inFlight;
}
async function syncImpl():Promise<LibrarySyncResult> {
  const authorized=captureCloudSession();
  if(!authorized)return {kind:'local',count:0,pending:0,message:'Biblioteca local · Inicia sessió per sincronitzar'};
  if(!navigator.onLine)return {kind:'offline',count:0,pending:0,message:'Sense connexió · Canvis locals conservats'};
  let count=0,pending=0;
  try {
    const remote=await catalog(authorized); const hashes=new Set(remote.map(b=>b.hash));count=remote.length;
    for(const b of remote) await mergeBook(b,authorized);
    const local=await db.books.toArray();
    const missing=local.filter(b=>b.cloudSynced&&!hashes.has(b.hash));
    const unsynced=local.filter(b=>!b.cloudSynced&&b.fileBlob.size>0&&!hashes.has(b.hash));
    const oversized=unsynced.filter(b=>b.fileBlob.size>MAX_EPUB).length;
    const candidates=unsynced.filter(b=>b.fileBlob.size<=MAX_EPUB);
    const localOnly=oversized?` · ${oversized} EPUB només locals (>20 MiB)`:'';
    pending=candidates.length+missing.length;
    let errorMessage='';
    // A small batch bounds foreground network work; remaining uploads retry on
    // the next scheduled pass. Oversize files remain local without blocking others.
    let attempts=0;
    for(const b of candidates) {
      if(b.fileBlob.size!==b.fileSize||!HASH.test(b.hash)){errorMessage=messages.file_mismatch!;continue;}
      if(attempts>=5)break;attempts++;
      try { await upload(b,authorized);count++;pending--; }
      catch(e) { errorMessage=cloudLibraryMessage(e);if(!(e instanceof CloudApiError)||!['file_mismatch','invalid_metadata','file_too_large'].includes(e.code))break; }
    }
    if(!authorized())throw new CloudApiError('unauthorized',401);
    const reading=await syncAllProgress();
    if(reading.error&&!errorMessage)errorMessage=reading.error;
    if(!authorized())throw new CloudApiError('unauthorized',401);
    const organization=await syncOrganization();
    if(organization.error&&!errorMessage)errorMessage=organization.error;
    if(!authorized())throw new CloudApiError('unauthorized',401);
    const stats=await syncStats();
    if(stats.error&&!errorMessage)errorMessage=stats.error;
    if(missing.length)errorMessage='Hi ha llibres locals absents del catàleg. Es conserven; no es tornaran a pujar automàticament.';
    const total=pending+reading.pending+organization.pending+stats.pending;
    if(errorMessage)return {kind:'error',count,pending:total,message:errorMessage};
    if(total)return {kind:'pending',count,pending:total,message:`Canvis pendents de sincronitzar${localOnly}`};
    return {kind:'ready',count,pending:0,message:`Biblioteca, progrés i estadístiques sincronitzats · ${count} ${count===1?'llibre':'llibres'}${localOnly}`};
  } catch(e) {return {kind:'error',count,pending,message:cloudLibraryMessage(e)};}
}
const downloads=new Map<string,Promise<void>>();
export function ensureLocalEpub(id:string):Promise<void> {
  const existing=downloads.get(id);if(existing)return existing;
  const promise=downloadImpl(id).finally(()=>downloads.delete(id));downloads.set(id,promise);return promise;
}
async function downloadImpl(id:string):Promise<void> {
  const book=await db.books.get(id);if(!book)throw new Error('No s’ha trobat aquest llibre.');
  if(book.fileBlob.size>0)return;
  const authorized=captureCloudSession();
  if(!authorized)throw new Error('Inicia sessió amb Google per descarregar aquest llibre.');
  if(!navigator.onLine)throw new Error('Aquest llibre encara no està descarregat. Necessites connexió la primera vegada.');
  try {
    const response=await cloudFetch(`/library/books/${book.hash}/download`);
    const buffer=await response.arrayBuffer();
    if(buffer.byteLength!==book.fileSize||await sha256(buffer)!==book.hash)throw new CloudApiError('file_mismatch',409);
    await db.transaction('rw',db.books,async()=>{
      const current=await db.books.get(id);
      if(!authorized())throw new CloudApiError('unauthorized',401);
      if(!current||current.hash!==book.hash||current.fileSize!==book.fileSize)throw new CloudApiError('file_mismatch',409);
      if(!current.fileBlob.size)await db.books.update(id,{fileBlob:new Blob([buffer],{type:MIME})});
    });
  } catch(e) { throw new Error(cloudLibraryMessage(e)); }
}
