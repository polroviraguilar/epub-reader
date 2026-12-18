import type { AppSettings, BookRecord, BookSettings, CollectionRecord, ReadingSession, ReaderPreferences } from '../types';
import { DEFAULT_APP_SETTINGS, DEFAULT_READER_PREFERENCES } from '../defaultSettings';
import { snapshotOf, validStamp } from '../cloud/progressModel';
import { bookKey, validOrganizationEvent, type OrganizationEvent } from '../cloud/organizationModel';
import { validRemoteSession } from '../cloud/statsModel';

export interface BackupBook extends Omit<BookRecord, 'fileBlob' | 'coverBlob'> {
  epubPath: string;
  coverPath?: string;
}
export interface BackupManifest {
  format: 'lector-epub-local-backup';
  version: 1;
  exportedAt: number;
  books: BackupBook[];
  collections: CollectionRecord[];
  settings: AppSettings[];
  bookSettings: BookSettings[];
  sessions: ReadingSession[];
  organization?: OrganizationEvent[];
}
const ROW_ID=/^[A-Za-z0-9_-]{1,100}$/;
const HASH=/^[a-f0-9]{64}$/;
export const CLOUD_EPUB_LIMIT=20*1024*1024;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const time=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const text=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const id=(v:unknown):v is string=>typeof v==='string'&&ROW_ID.test(v);
const optionalTime=(v:unknown)=>v===undefined||time(v);
const numberRange=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const safePath=(v:unknown):v is string=>typeof v==='string'&&v.length<=1024&&!v.startsWith('/')&&!v.includes('\\')&&v.split('/').every(p=>p&&p!=='.'&&p!=='..')&&!/[\x00-\x1f\x7f]/.test(v);
function fail(message:string):never {throw new Error(message);}
function optionalArray(v:unknown,label:string):unknown[] {
  if(v===undefined)return [];
  if(!Array.isArray(v))fail(`La llista de ${label} de la còpia no és vàlida.`);
  return v;
}
function unique<T>(items:T[],key:(item:T)=>string,label:string){
  const keys=items.map(key);if(new Set(keys).size!==keys.length)fail(`La còpia conté ${label} duplicats.`);
}
const validCfi=(v:unknown)=>v===undefined||(typeof v==='string'&&v.length<=8192&&v.startsWith('epubcfi(')&&v.endsWith(')')&&!/[\x00-\x1f\x7f]/.test(v));
function validateBook(raw:unknown,index:number):BackupBook {
  const label=`Llibre ${index+1}${object(raw)&&typeof raw.title==='string'?`: ${raw.title.slice(0,100)}`:''}`;
  if(!object(raw))fail(`${label}: registre no vàlid.`);
  if(!id(raw.id)||typeof raw.hash!=='string'||!HASH.test(raw.hash)||!safePath(raw.epubPath)||raw.coverPath!==undefined&&!safePath(raw.coverPath)||
    typeof raw.fileName!=='string'||!raw.fileName||typeof raw.title!=='string'||!raw.title.trim()||typeof raw.author!=='string'||!time(raw.fileSize)||raw.fileSize===0||!time(raw.importedAt)||
    !numberRange(raw.progress,0,1)||!['not-started','reading','finished'].includes(String(raw.status))||typeof raw.favorite!=='boolean'||
    !Array.isArray(raw.collectionIds)||!raw.collectionIds.every(id)||!Array.isArray(raw.tags)||!raw.tags.every(t=>typeof t==='string')||
    (raw.genre!==undefined&&(!text(raw.genre,120)||!raw.genre.trim()||raw.genre.trim()!==raw.genre))||!validCfi(raw.currentCfi)||!validCfi(raw.bookmarkCfi)||!optionalTime(raw.lastReadAt)||!optionalTime(raw.startedAt)||!optionalTime(raw.finishedAt)||
    (raw.locations!==undefined&&typeof raw.locations!=='string')||(raw.readingSpeedWpm!==undefined&&!numberRange(raw.readingSpeedWpm,0,10000))||
    (raw.positionStamp!==undefined&&!validStamp(raw.positionStamp))||(raw.narrationStamp!==undefined&&!validStamp(raw.narrationStamp))||
    (raw.narrationPosition!==undefined&&!object(raw.narrationPosition)))fail(`${label}: metadades o progrés no vàlids.`);
  if(raw.narrationStamp!==undefined&&raw.narrationPosition===undefined)fail(`${label}: falta la posició de narració.`);
  // Copy known fields only; ignore old cloudSynced flags and unknown fields.
  const b:BackupBook={
    id:raw.id as string,hash:raw.hash as string,fileName:raw.fileName as string,fileSize:raw.fileSize as number,
    title:raw.title as string,author:raw.author as string,importedAt:raw.importedAt as number,
    progress:raw.progress as number,status:raw.status as BookRecord['status'],favorite:raw.favorite as boolean,
    collectionIds:Array.from(new Set(raw.collectionIds as string[])),tags:Array.from(new Set(raw.tags as string[])),
    genre:raw.genre as string|undefined,subjects:Array.isArray(raw.subjects)?raw.subjects.filter(s=>text(s,120)&&s.trim()).slice(0,16) as string[]:undefined,description:typeof raw.description==='string'?raw.description.slice(0,3000):undefined,currentCfi:raw.currentCfi as string|undefined,bookmarkCfi:raw.bookmarkCfi as string|undefined,lastReadAt:raw.lastReadAt as number|undefined,
    startedAt:raw.startedAt as number|undefined,finishedAt:raw.finishedAt as number|undefined,locations:raw.locations as string|undefined,
    readingSpeedWpm:raw.readingSpeedWpm as number|undefined,narrationPosition:raw.narrationPosition as BookRecord['narrationPosition'],
    positionStamp:raw.positionStamp as BookRecord['positionStamp'],narrationStamp:raw.narrationStamp as BookRecord['narrationStamp'],
    epubPath:raw.epubPath as string,coverPath:raw.coverPath as string|undefined
  };
  if(b.narrationPosition) {
    const n=b.narrationPosition;
    b.narrationPosition={href:n.href,blockIndex:n.blockIndex,charIndex:n.charIndex,savedAt:n.savedAt};
  }
  try {
    const snap=snapshotOf({...b,fileBlob:new Blob()});
    const future=Date.now()+300000;
    if((snap.position&&snap.position.at>future)||(snap.narration&&snap.narration.at>future))throw Error();
  } catch {fail(`${label}: posició de lectura o narració no vàlida. Revisa també l’hora del dispositiu.`);}
  // Legacy organization can be larger than the cloud contract. Retain the
  // values locally and report the limitation instead of silently truncating.
  return b;
}

export function validLegacyOrganization(b:BackupBook):boolean{
  return ([['genre',b.genre??null],['tags',b.tags],['membership',b.collectionIds],['bookmark',b.bookmarkCfi??null]] as const).every(([field,value])=>
    validOrganizationEvent({key:bookKey(b.hash,field),id:'legacy',at:0,value}));
}

function validateCollection(raw:unknown):CollectionRecord{
  if(!object(raw)||!id(raw.id)||typeof raw.name!=='string'||!raw.name.trim()||!time(raw.createdAt))fail('La còpia conté una col·lecció no vàlida.');
  return {id:raw.id as string,name:raw.name.trim(),createdAt:raw.createdAt};
}
function validateSession(raw:unknown,books:Map<string,BackupBook>):ReadingSession{
  if(!object(raw)||!id(raw.bookId)||!books.has(raw.bookId))fail('La còpia conté una sessió sense el llibre corresponent.');
  const s:ReadingSession={id:raw.id as string,bookId:raw.bookId,startedAt:raw.startedAt as number,endedAt:(raw.endedAt??undefined) as number|undefined,durationMs:raw.durationMs as number,ttsMs:raw.ttsMs as number,startProgress:raw.startProgress as number,endProgress:raw.endProgress as number};
  const {bookId,endedAt,...rest}=s;
  if(!validRemoteSession({...rest,hash:books.get(bookId)!.hash,endedAt:endedAt??null}))fail('La còpia conté una sessió de lectura no vàlida.');
  return s;
}
export function normalizeReaderPreferences(value:unknown):Partial<ReaderPreferences>{
  if(!object(value))return {};
  const out:Partial<ReaderPreferences>={};
  if(numberRange(value.fontSize,50,300))out.fontSize=value.fontSize as number;
  if(text(value.fontFamily,512)&&value.fontFamily.trim())out.fontFamily=value.fontFamily;
  if(numberRange(value.lineHeight,0.8,4))out.lineHeight=value.lineHeight as number;
  if(numberRange(value.margin,0,200))out.margin=value.margin as number;
  if(['start','justify','center','end'].includes(String(value.textAlign)))out.textAlign=value.textAlign as ReaderPreferences['textAlign'];
  if(['light','dark','sepia'].includes(String(value.theme)))out.theme=value.theme as ReaderPreferences['theme'];
  if(['paginated','scrolled'].includes(String(value.flow)))out.flow=value.flow as ReaderPreferences['flow'];
  if(text(value.ttsVoiceURI,1024))out.ttsVoiceURI=value.ttsVoiceURI;
  if(numberRange(value.ttsRate,0.1,10))out.ttsRate=value.ttsRate as number;
  if(numberRange(value.ttsVolume,0,1))out.ttsVolume=value.ttsVolume as number;
  if(numberRange(value.ttsPitch,0,2))out.ttsPitch=value.ttsPitch as number;
  if(typeof value.cursorEnabled==='boolean')out.cursorEnabled=value.cursorEnabled;
  if(['word','sentence','paragraph'].includes(String(value.cursorGranularity)))out.cursorGranularity=value.cursorGranularity as ReaderPreferences['cursorGranularity'];
  if(text(value.translationLanguage,30)&&value.translationLanguage.trim())out.translationLanguage=value.translationLanguage;
  return out;
}
function validateSettings(raw:unknown):AppSettings{
  if(!object(raw)||raw.id!=='global')fail('La configuració global de la còpia no és vàlida.');
  const settings=structuredClone(DEFAULT_APP_SETTINGS);
  settings.reader={...DEFAULT_READER_PREFERENCES,...normalizeReaderPreferences(raw.reader)};
  if(raw.libraryView==='grid'||raw.libraryView==='list')settings.libraryView=raw.libraryView;
  if(raw.preferenceScope==='book'||raw.preferenceScope==='global')settings.preferenceScope=raw.preferenceScope;
  if(object(raw.shortcuts)){
    for(const action of Object.keys(settings.shortcuts) as (keyof AppSettings['shortcuts'])[]){
      const keys=raw.shortcuts[action];if(Array.isArray(keys)&&keys.length<=10&&keys.every(k=>typeof k==='string'&&k.length>0&&k.length<=80))settings.shortcuts[action]=keys;
    }
  }
  return settings;
}
export function parseBackupManifest(value:unknown):BackupManifest {
  if(!object(value)||value.format!=='lector-epub-local-backup'||value.version!==1)fail('El format de la còpia no és compatible. Selecciona un ZIP complet exportat des de The Archive o una versió anterior del lector.');
  if(!Array.isArray(value.books)||!time(value.exportedAt))fail('La còpia no conté un manifest vàlid.');
  const books=value.books.map(validateBook);unique(books,b=>b.id,'identificadors de llibre');unique(books,b=>b.hash,'hashos de llibre');
  unique(books.flatMap(b=>[b.epubPath,...(b.coverPath?[b.coverPath]:[])]),p=>p,'fitxers de llibre');
  const bookMap=new Map(books.map(b=>[b.id,b]));
  const collections=optionalArray(value.collections,'col·leccions').map(validateCollection);unique(collections,c=>c.id,'identificadors de col·lecció');
  const settings=optionalArray(value.settings,'preferències').map(validateSettings);unique(settings,s=>s.id,'registres de configuració');
  const bookSettings:BookSettings[]=optionalArray(value.bookSettings,'preferències per llibre').map(raw=>{
    if(!object(raw)||!id(raw.bookId)||!bookMap.has(raw.bookId)||!object(raw.reader))fail('La còpia conté preferències sense un llibre corresponent.');
    return {bookId:raw.bookId,reader:normalizeReaderPreferences(raw.reader)};
  });unique(bookSettings,s=>s.bookId,'registres de preferències per llibre');
  const sessions=optionalArray(value.sessions,'sessions').map(s=>validateSession(s,bookMap));unique(sessions,s=>s.id,'identificadors de sessió');
  const org=optionalArray(value.organization,'organització');
  if(!org.every(validOrganizationEvent))fail('La còpia conté dades d’organització no vàlides.');
  const organization=org as OrganizationEvent[];unique(organization,e=>e.key,'registres d’organització');
  const availableCollections=new Set(collections.map(c=>c.id));
  for(const c of organization)if(c.key.startsWith('c:'))availableCollections.add(c.key.slice(2));
  for(const book of books)for(const cid of book.collectionIds)if(!availableCollections.has(cid))fail(`Falta una col·lecció referenciada per «${book.title}».`);
  return {format:'lector-epub-local-backup',version:1,exportedAt:value.exportedAt,books,collections,settings,bookSettings,sessions,...(value.organization!==undefined?{organization}:{})};
}

export const sessionFingerprint=(s:ReadingSession)=>[s.bookId,s.startedAt,s.endedAt??'',s.durationMs,s.ttsMs,s.startProgress,s.endProgress].join('|');
export const newerLocalSession=(a:ReadingSession,b:ReadingSession)=>a.durationMs>b.durationMs||a.durationMs===b.durationMs&&a.endedAt!==undefined&&b.endedAt===undefined;
