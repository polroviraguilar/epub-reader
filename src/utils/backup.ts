import JSZip from 'jszip';
import { db } from '../db';
import type {
  BookRecord,
  ReadingSession
} from '../types';
import { createId } from './id';
import { ensureLocalEpub } from '../cloud/library';
import { backupProgressPatch, compareStamp, positionOf, narrationOf } from '../cloud/progressModel';
import { collectionKey, legacyBookEvents, parseOrganizationKey, validOrganizationEvent, type OrganizationEvent } from '../cloud/organizationModel';
import { mergeOrganizationInTransaction, projectOrganizationInTransaction, seedOrganization, seedOrganizationInTransaction } from '../cloud/organizationLocal';

import { sha256 } from './hash';
import { CLOUD_EPUB_LIMIT, parseBackupManifest, validLegacyOrganization, sessionFingerprint, newerLocalSession, type BackupBook, type BackupManifest } from './backupModel';

interface PreparedBackupBook {
  backup: BackupBook;
  fileBlob: Blob;
  coverBlob?: Blob;
}
export interface BackupPreview {
  exportedAt: number;
  bookCount: number;
  newBooks: number;
  duplicateBooks: number;
  cachedCopies: number;
  damagedCopies: number;
  bytesToStore: number;
  sessionCount: number;
  readingMs:number;
  collectionCount: number;
  oversized: string[];
  legacyOrganizationWarnings: string[];
  localOnlySessions: number;
  hasPreferences: boolean;
  readingConflicts: {title:string;local:number;backup:number;winner:'local'|'backup'}[];
}
export interface PreparedBackup {
  manifest:BackupManifest;
  books:PreparedBackupBook[];
  sessionCollisionIds:Map<string,string>;
  repairHashes:Set<string>;
  preview:BackupPreview;
}
export interface BackupImportSummary {
  importedBooks: number;
  duplicateBooks: number;
  recoveredFiles: number;
  repairedFiles: number;
  updatedPositions: number;
  preservedPositions: number;
  importedSessions: number;
  updatedSessions: number;
  existingSessions: number;
  totalBooks: number;
  totalSessions: number;
  totalReadingMs:number;
  totalCollections: number;
  preferencesImported: boolean;
}
export async function exportBackup(): Promise<Blob> {
  // A complete backup must never silently contain zero-byte cloud placeholders.
  for (const book of await db.books.toArray()) {
    if (book.fileBlob.size === 0) await ensureLocalEpub(book.id);
  }
  await seedOrganization();
  const [books, collections, settings, bookSettings, sessions, organization] = await db.transaction('r', [db.books, db.collections, db.settings, db.bookSettings, db.sessions, db.organization], () => Promise.all([
    db.books.toArray(),
    db.collections.toArray(),
    db.settings.toArray(),
    db.bookSettings.toArray(),
    db.sessions.toArray(),
    db.organization.toArray()
  ]));

  const zip = new JSZip();
  const backupBooks: BackupBook[] = [];

  for (const book of books) {
    const { fileBlob, coverBlob, cloudSynced: _cloudSynced, ...metadata } = book;
    if (!fileBlob.size) throw new Error(`Falta descarregar ${book.title}.`);
    const epubPath = `books/${book.id}.epub`;
    const buffer=await fileBlob.arrayBuffer();
    if(buffer.byteLength!==book.fileSize||await sha256(buffer)!==book.hash)throw new Error(`El fitxer de «${book.title}» no coincideix amb el seu hash. No s’ha creat la còpia.`);
    zip.file(epubPath, buffer);
    let coverPath: string | undefined;
    if (coverBlob) {
      coverPath = `covers/${book.id}`;
      zip.file(coverPath, await coverBlob.arrayBuffer());
    }
    backupBooks.push({ ...metadata, epubPath, coverPath });
  }

  const manifest: BackupManifest = {
    format: 'lector-epub-local-backup',
    version: 1,
    exportedAt: Date.now(),
    books: backupBooks,
    collections,
    settings,
    bookSettings,
    sessions,
    organization
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

const MIME='application/epub+zip';
async function verifyEpub(buffer:ArrayBuffer,title:string):Promise<void> {
  try {
    const epub=await JSZip.loadAsync(buffer);
    if(!epub.file('META-INF/container.xml'))throw Error();
  } catch {throw new Error(`«${title}» no és un EPUB amb una estructura ZIP vàlida.`);}
}
function checkEntry(entry:JSZip.JSZipObject|null,path:string):JSZip.JSZipObject {
  if(!entry||entry.dir||entry.unsafeOriginalName!==undefined&&entry.unsafeOriginalName!==path)throw new Error(`Falta un fitxer vàlid a la còpia: ${path}`);
  return entry;
}
export async function prepareBackup(file:Blob,onProgress?:(done:number,total:number,title:string)=>void):Promise<PreparedBackup>{
  // No writes occur during this stage. Validate the entire archive including
  // actual EPUB bytes before allowing the user to confirm the transaction.
  const zip=await JSZip.loadAsync(await file.arrayBuffer());
  const manifestEntry=checkEntry(zip.file('manifest.json'),'manifest.json');
  const manifest=parseBackupManifest(JSON.parse(await manifestEntry.async('string')));
  const books:PreparedBackupBook[]=[];
  let i=0;
  onProgress?.(0,manifest.books.length,'Comprovant els fitxers');
  for(const backup of manifest.books){
    onProgress?.(i,manifest.books.length,backup.title);
    const buffer=await checkEntry(zip.file(backup.epubPath),backup.epubPath).async('arraybuffer');
    if(buffer.byteLength!==backup.fileSize||await sha256(buffer)!==backup.hash)throw Error(`El fitxer de «${backup.title}» no coincideix amb la mida o el SHA-256 del manifest. No s’ha importat res.`);
    await verifyEpub(buffer,backup.title);
    let coverBlob:Blob|undefined;
    if(backup.coverPath){
      const cover=await checkEntry(zip.file(backup.coverPath),backup.coverPath).async('arraybuffer');
      coverBlob=new Blob([cover]);
    }
    books.push({backup,fileBlob:new Blob([buffer],{type:MIME}),coverBlob});
    i++;onProgress?.(i,manifest.books.length,backup.title);
  }
  const hashes=new Map(manifest.books.map(b=>[b.id,b.hash]));
  const sessionCollisionIds=new Map<string,string>();
  for(const s of manifest.sessions){
    const value=new TextEncoder().encode(`${hashes.get(s.bookId)}|${s.id}|${s.startedAt}`);
    sessionCollisionIds.set(s.id,`session-${await sha256(value.buffer)}`);
  }
  const existing=await db.books.toArray();
  const repairHashes=new Set<string>();
  const byHash=new Map(existing.map(b=>[b.hash,b]));
  const preview:BackupPreview={
    exportedAt:manifest.exportedAt,bookCount:books.length,newBooks:0,duplicateBooks:0,cachedCopies:0,damagedCopies:0,bytesToStore:0,
    sessionCount:manifest.sessions.length,readingMs:manifest.sessions.reduce((sum,s)=>sum+s.durationMs,0),collectionCount:manifest.collections.length,oversized:[],legacyOrganizationWarnings:[],
    localOnlySessions:0,hasPreferences:manifest.settings.length>0||manifest.bookSettings.length>0,readingConflicts:[]
  };
  const max=Date.now()+300000;
  preview.localOnlySessions=manifest.sessions.filter(s=>s.startedAt>max||s.endedAt!==undefined&&s.endedAt>max||s.durationMs>max-s.startedAt).length;
  for(const book of books){
    const b=book.backup,current=byHash.get(b.hash);
    if(book.fileBlob.size>CLOUD_EPUB_LIMIT)preview.oversized.push(b.title);
    if(!validLegacyOrganization(b))preview.legacyOrganizationWarnings.push(b.title);
    if(!current){preview.newBooks++;preview.bytesToStore+=book.fileBlob.size+(book.coverBlob?.size??0);}
    else {
      preview.duplicateBooks++;
      if(!current.fileBlob.size){preview.cachedCopies++;preview.bytesToStore+=book.fileBlob.size;}
      else if(current.fileBlob.size!==b.fileSize||await sha256(await current.fileBlob.arrayBuffer())!==b.hash){preview.damagedCopies++;repairHashes.add(b.hash);preview.bytesToStore+=book.fileBlob.size;}
      if(!current.coverBlob)preview.bytesToStore+=book.coverBlob?.size??0;
      const incoming=positionOf({...b,fileBlob:book.fileBlob});
      const local=positionOf(current);
      if(incoming&&local&&(incoming.currentCfi!==local.currentCfi||incoming.progress!==local.progress)){
        preview.readingConflicts.push({title:b.title,local:local.progress,backup:incoming.progress,winner:compareStamp(incoming,local)>0?'backup':'local'});
      }
    }
  }
  for(const c of manifest.collections){
    if(!validOrganizationEvent({key:collectionKey(c.id),at:0,id:'legacy',value:{name:c.name,createdAt:c.createdAt}}))preview.legacyOrganizationWarnings.push(`Col·lecció: ${c.name}`);
  }
  return {manifest,books,sessionCollisionIds,repairHashes,preview};
}

export async function applyPreparedBackup(prepared:PreparedBackup,options:{restorePreferences?:boolean}={}):Promise<BackupImportSummary>{
  const {manifest,books:preparedBooks}=prepared;
  const summary:BackupImportSummary={
    importedBooks:0,duplicateBooks:0,recoveredFiles:0,repairedFiles:0,updatedPositions:0,preservedPositions:0,importedSessions:0,
    updatedSessions:0,existingSessions:0,totalBooks:0,totalSessions:0,totalReadingMs:0,totalCollections:0,preferencesImported:false
  };
  await db.transaction('rw',[db.books,db.collections,db.settings,db.bookSettings,db.sessions,db.organization],async()=>{
    // Re-read local state at commit time. A preview never grants permission to
    // overwrite a more recent change received after it was generated.
    await seedOrganizationInTransaction();
    const existingBooks=await db.books.toArray();
    const hashToBook=new Map(existingBooks.map(b=>[b.hash,b]));
    const occupiedBookIds=new Set(existingBooks.map(b=>b.id));
    const bookIdMap=new Map<string,string>();
    const existingCollections=await db.collections.toArray();
    const byCollectionId=new Map(existingCollections.map(c=>[c.id,c]));
    const byCollectionName=new Map(existingCollections.map(c=>[c.name.trim().toLocaleLowerCase('ca'),c]));
    const collectionIdMap=new Map<string,string>();
    const stampedCollections=new Set((manifest.organization??[]).filter(e=>e.key.startsWith('c:')).map(e=>e.key));
    const legacyOrganization:OrganizationEvent[]=[];
    for(const collection of manifest.collections){
      const key=collectionKey(collection.id),recorded=await db.organization.get(key);
      // A stable collection ID identifies the same collection even if it has
      // since been renamed. Tombstones always win. Legacy names reuse an
      // existing same-name collection only when there is no explicit stamp.
      if(recorded||byCollectionId.has(collection.id)){collectionIdMap.set(collection.id,collection.id);continue;}
      const nameKey=collection.name.trim().toLocaleLowerCase('ca');
      const sameName=byCollectionName.get(nameKey);
      if(sameName&&!stampedCollections.has(key)){collectionIdMap.set(collection.id,sameName.id);continue;}
      await db.collections.add(collection);
      byCollectionId.set(collection.id,collection);byCollectionName.set(nameKey,collection);
      collectionIdMap.set(collection.id,collection.id);
    }
    const remapMembership=(ids:string[])=>Array.from(new Set(ids.map(id=>collectionIdMap.get(id)??id)));
    for(const {backup,fileBlob,coverBlob} of preparedBooks){
      const {epubPath:_epubPath,coverPath:_coverPath,id:backupId,hash:backupHash,cloudSynced:_cloudSynced,...metadata}=backup;
      const mappedCollectionIds=remapMembership(backup.collectionIds);
      const duplicate=hashToBook.get(backupHash);
      if(duplicate){
        const incoming:BookRecord={...metadata,id:duplicate.id,hash:backupHash,fileBlob,coverBlob,collectionIds:mappedCollectionIds};
        const readingPatch=backupProgressPatch(duplicate,incoming);
        // Do not replace current title, author, artwork, device preferences
        // or bytes. Fill only missing file/cache information.
        const patch:Partial<BookRecord>={...readingPatch};
        if(!duplicate.fileBlob.size){patch.fileBlob=fileBlob;patch.fileSize=fileBlob.size;summary.recoveredFiles++;}
        else if(prepared.repairHashes.has(backupHash)||duplicate.fileBlob.size!==fileBlob.size){patch.fileBlob=fileBlob;patch.fileSize=fileBlob.size;summary.repairedFiles++;}
        if(!duplicate.coverBlob&&coverBlob)patch.coverBlob=coverBlob;
        if(!duplicate.description&&incoming.description)patch.description=incoming.description;
        if(!duplicate.subjects?.length&&incoming.subjects?.length)patch.subjects=incoming.subjects;
        if(!duplicate.locations&&incoming.locations)patch.locations=incoming.locations;
        if(!duplicate.readingSpeedWpm&&incoming.readingSpeedWpm)patch.readingSpeedWpm=incoming.readingSpeedWpm;
        if(Object.keys(readingPatch).length)summary.updatedPositions++;
        if((positionOf(incoming)&&compareStamp(positionOf(incoming),positionOf(duplicate))<0)||(narrationOf(incoming)&&compareStamp(narrationOf(incoming),narrationOf(duplicate))<0))summary.preservedPositions++;
        if(Object.keys(patch).length)await db.books.update(duplicate.id,patch);
        legacyOrganization.push(...legacyBookEvents(incoming));
        bookIdMap.set(backupId,duplicate.id);summary.duplicateBooks++;
        continue;
      }
      const id=occupiedBookIds.has(backupId)?createId('book'):backupId;
      const imported:BookRecord={...metadata,id,hash:backupHash,fileBlob,coverBlob,collectionIds:mappedCollectionIds};
      await db.books.add(imported);
      occupiedBookIds.add(id);hashToBook.set(backupHash,imported);bookIdMap.set(backupId,id);summary.importedBooks++;
    }
    await mergeOrganizationInTransaction(legacyOrganization);
    if(manifest.organization){
      const events:OrganizationEvent[]=[];
      for(const event of manifest.organization){
        const key=parseOrganizationKey(event.key);
        if(!key)continue;
        if(key.kind==='collection'){
          events.push({...event,key:collectionKey(collectionIdMap.get(key.collectionId)??key.collectionId)});
        }else if(hashToBook.has(key.hash)){
          const value=key.field==='membership'&&Array.isArray(event.value)?remapMembership(event.value):event.value;
          events.push({...event,value});
        }
      }
      await mergeOrganizationInTransaction(events);
    }
    await seedOrganizationInTransaction();
    await projectOrganizationInTransaction();

    if(options.restorePreferences){
      for(const bookSetting of manifest.bookSettings){
        const bookId=bookIdMap.get(bookSetting.bookId);
        if(bookId){
          await db.bookSettings.put({...bookSetting,bookId});
          summary.preferencesImported=true;
        }
      }
      for(const setting of manifest.settings){await db.settings.put(setting);summary.preferencesImported=true;}
    }

    const currentSessions=await db.sessions.toArray();
    const byId=new Map(currentSessions.map(s=>[s.id,s]));
    const fingerprints=new Set(currentSessions.map(sessionFingerprint));
    for(const session of manifest.sessions){
      const bookId=bookIdMap.get(session.bookId);
      if(!bookId)throw Error('No s’ha pogut assignar una sessió al llibre corresponent.');
      let mapped:ReadingSession={...session,bookId};
      let existing=byId.get(mapped.id);
      if(existing&&(existing.bookId!==bookId||existing.startedAt!==mapped.startedAt)){
        // Stable across repeated imports. Never create a new random ID for
        // every replay of an old session whose original ID is occupied.
        mapped={...mapped,id:prepared.sessionCollisionIds.get(session.id)!};
        existing=byId.get(mapped.id);
        if(existing&&(existing.bookId!==bookId||existing.startedAt!==mapped.startedAt))throw Error('Conflicte d’identificador de sessió.');
      }
      if(existing){
        if(newerLocalSession(mapped,existing)){
          await db.sessions.put(mapped);byId.set(mapped.id,mapped);fingerprints.add(sessionFingerprint(mapped));summary.updatedSessions++;
        }else summary.existingSessions++;
        continue;
      }
      const fingerprint=sessionFingerprint(mapped);
      if(fingerprints.has(fingerprint)){summary.existingSessions++;continue;}
      await db.sessions.add(mapped);byId.set(mapped.id,mapped);fingerprints.add(fingerprint);summary.importedSessions++;
    }
    // Final sanity check remains inside the same transaction. On failure
    // IndexedDB rolls back the entire import, including organization events.
    for(const b of preparedBooks){
      const saved=await db.books.get(bookIdMap.get(b.backup.id)!);
      if(!saved||saved.hash!==b.backup.hash||!saved.fileBlob.size)throw Error('No s’ha pogut verificar un llibre importat.');
    }
    summary.totalBooks=await db.books.count();
    const allSessions=await db.sessions.toArray();
    summary.totalSessions=allSessions.length;summary.totalReadingMs=allSessions.reduce((sum,s)=>sum+s.durationMs,0);
    summary.totalCollections=await db.collections.count();
  });
  return summary;
}

// Programmatic compatibility: older callers still have a one-shot import,
// while the interface explicitly previews and confirms.
export async function importBackup(file:File,options:{restorePreferences?:boolean}={}):Promise<BackupImportSummary>{
  return applyPreparedBackup(await prepareBackup(file),options);
}
