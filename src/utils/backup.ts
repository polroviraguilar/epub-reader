import JSZip from 'jszip';
import { db } from '../db';
import type {
  AppSettings,
  BookRecord,
  BookSettings,
  CollectionRecord,
  ReadingSession
} from '../types';
import { createId } from './id';
import { ensureLocalEpub } from '../cloud/library';
import { backupProgressPatch } from '../cloud/progressModel';
import { collectionKey, legacyBookEvents, parseOrganizationKey, validOrganizationEvent, type OrganizationEvent } from '../cloud/organizationModel';
import { mergeOrganizationInTransaction, projectOrganizationInTransaction, seedOrganization, seedOrganizationInTransaction } from '../cloud/organizationLocal';

interface BackupBook extends Omit<BookRecord, 'fileBlob' | 'coverBlob'> {
  epubPath: string;
  coverPath?: string;
}

interface BackupManifest {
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

interface PreparedBackupBook {
  backup: BackupBook;
  fileBlob: Blob;
  coverBlob?: Blob;
}

export interface BackupImportSummary {
  importedBooks: number;
  duplicateBooks: number;
  importedSessions: number;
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
    zip.file(epubPath, fileBlob);
    let coverPath: string | undefined;
    if (coverBlob) {
      coverPath = `covers/${book.id}`;
      zip.file(coverPath, coverBlob);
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

function assertManifest(value: unknown): asserts value is BackupManifest {
  if (!value || typeof value !== 'object') throw new Error('La còpia no conté un manifest vàlid.');
  const record = value as Partial<BackupManifest>;
  if (record.format !== 'lector-epub-local-backup' || record.version !== 1) {
    throw new Error('El format de la còpia no és compatible.');
  }
  if (!Array.isArray(record.books)) throw new Error('La còpia no conté la llista de llibres.');
  if (record.collections !== undefined && !Array.isArray(record.collections)) {
    throw new Error('La llista de col·leccions de la còpia no és vàlida.');
  }
  if (record.settings !== undefined && !Array.isArray(record.settings)) {
    throw new Error('La configuració de la còpia no és vàlida.');
  }
  if (record.bookSettings !== undefined && !Array.isArray(record.bookSettings)) {
    throw new Error('Les preferències dels llibres de la còpia no són vàlides.');
  }
  if (record.sessions !== undefined && !Array.isArray(record.sessions)) {
    throw new Error('Les sessions de lectura de la còpia no són vàlides.');
  }
  if(record.organization!==undefined&&(!Array.isArray(record.organization)||!record.organization.every(validOrganizationEvent))){
    throw new Error('Les dades d’organització de la còpia no són vàlides.');
  }
}

function sessionFingerprint(session: ReadingSession): string {
  return [
    session.bookId,
    session.startedAt,
    session.endedAt ?? '',
    session.durationMs,
    session.ttsMs,
    session.startProgress,
    session.endProgress
  ].join('|');
}

export async function importBackup(file: File): Promise<BackupImportSummary> {
  const zip = await JSZip.loadAsync(file);
  const manifestEntry = zip.file('manifest.json');
  if (!manifestEntry) throw new Error('No s’ha trobat manifest.json dins la còpia.');
  const manifestValue = JSON.parse(await manifestEntry.async('string')) as unknown;
  assertManifest(manifestValue);
  const manifest = manifestValue;

  // Descomprimim abans d'obrir la transacció d'IndexedDB. Això evita que una
  // operació ZIP llarga deixi la transacció inactiva a mig procés.
  const preparedBooks: PreparedBackupBook[] = [];
  for (const backup of manifest.books) {
    const epubEntry = zip.file(backup.epubPath);
    if (!epubEntry) throw new Error(`Falta el fitxer EPUB de ${backup.title}.`);
    const fileBlob = await epubEntry.async('blob');
    let coverBlob: Blob | undefined;
    if (backup.coverPath) {
      const coverEntry = zip.file(backup.coverPath);
      if (!coverEntry) throw new Error(`Falta la portada de ${backup.title}.`);
      coverBlob = await coverEntry.async('blob');
    }
    preparedBooks.push({ backup, fileBlob, coverBlob });
  }

  const summary: BackupImportSummary = {
    importedBooks: 0,
    duplicateBooks: 0,
    importedSessions: 0
  };

  await db.transaction(
    'rw',
    [db.books, db.collections, db.settings, db.bookSettings, db.sessions, db.organization],
    async () => {
      await seedOrganizationInTransaction();
      const existingBooks = await db.books.toArray();
      const hashToBook = new Map(existingBooks.map((book) => [book.hash, book]));
      const occupiedBookIds = new Set(existingBooks.map((book) => book.id));
      const bookIdMap = new Map<string, string>();

      const existingCollections = await db.collections.toArray();
      const collectionNameMap = new Map(
        existingCollections.map((collection) => [collection.name.trim().toLocaleLowerCase('ca'), collection])
      );
      const occupiedCollectionIds = new Set(existingCollections.map((collection) => collection.id));
      const collectionIdMap = new Map<string, string>();
      const stampedCollections = new Set((manifest.organization??[]).filter(event => event.key.startsWith('c:')).map(event=>event.key));
      const legacyOrganization: OrganizationEvent[] = [];

      for (const collection of manifest.collections ?? []) {
        // An older copy must not resurrect a collection removed on this device.
        const recorded = await db.organization.get(collectionKey(collection.id));
        if (recorded?.value===null || (stampedCollections.has(collectionKey(collection.id)) && occupiedCollectionIds.has(collection.id))) {
          collectionIdMap.set(collection.id, collection.id);
          continue;
        }
        const key = collection.name.trim().toLocaleLowerCase('ca');
        const existing = collectionNameMap.get(key);
        if (existing && !stampedCollections.has(collectionKey(collection.id))) {
          collectionIdMap.set(collection.id, existing.id);
          continue;
        }
        const id = occupiedCollectionIds.has(collection.id) ? createId('collection') : collection.id;
        const imported = { ...collection, id };
        await db.collections.put(imported);
        occupiedCollectionIds.add(id);
        collectionNameMap.set(key, imported);
        collectionIdMap.set(collection.id, id);
      }

      for (const prepared of preparedBooks) {
        const { backup, fileBlob, coverBlob } = prepared;
        const mappedCollectionIds = backup.collectionIds.map(
          (collectionId) => collectionIdMap.get(collectionId) ?? collectionId
        );
        const duplicate = hashToBook.get(backup.hash);
        const {
          epubPath: _epubPath,
          coverPath: _coverPath,
          id: backupId,
          hash: backupHash,
          cloudSynced: _cloudSynced,
          ...metadata
        } = backup;

        if (duplicate) {
          // A stale backup must not overwrite more recent synced reading data.
          const {currentCfi:_cfi,progress:_progress,status:_status,lastReadAt:_last,startedAt:_start,finishedAt:_finish,positionStamp:_ps,narrationPosition:_np,narrationStamp:_ns,favorite:_favorite,tags:_tags,collectionIds:_members,bookmarkCfi:_mark,...otherMetadata}=metadata;
          const incoming:BookRecord={...metadata,id:duplicate.id,hash:backupHash,fileBlob,coverBlob,collectionIds:mappedCollectionIds};
          const readingPatch=backupProgressPatch(duplicate,incoming);
          legacyOrganization.push(...legacyBookEvents(incoming));
          await db.books.update(duplicate.id, {
            ...otherMetadata,
            ...readingPatch,
            coverBlob,
            ...(duplicate.fileBlob.size === 0 ? {fileBlob: new Blob([fileBlob], {type: 'application/epub+zip'})} : {})
          });
          bookIdMap.set(backupId, duplicate.id);
          summary.duplicateBooks += 1;
          continue;
        }

        const id = occupiedBookIds.has(backupId) ? createId('book') : backupId;
        const importedBook: BookRecord = {
          ...metadata,
          id,
          hash: backupHash,
          fileBlob: new Blob([fileBlob], { type: 'application/epub+zip' }),
          coverBlob,
          collectionIds: mappedCollectionIds
        };
        await db.books.put(importedBook);
        occupiedBookIds.add(id);
        hashToBook.set(importedBook.hash, importedBook);
        bookIdMap.set(backupId, id);
        summary.importedBooks += 1;
      }

      // Restore real organization stamps and tombstones from newer backups.
      // Legacy values only seed a missing stream; equal stamps keep local data.
      await mergeOrganizationInTransaction(legacyOrganization);
      if (manifest.organization) {
        const events: OrganizationEvent[]=[];
        for (const event of manifest.organization) {
          const key=parseOrganizationKey(event.key);
          if(!key)continue;
          if(key.kind==='collection'){
            events.push({...event,key:collectionKey(collectionIdMap.get(key.collectionId)??key.collectionId)});
          }else if(hashToBook.has(key.hash)){
            const value=key.field==='membership'&&Array.isArray(event.value)
              ? Array.from(new Set(event.value.map(id=>collectionIdMap.get(id)??id))) : event.value;
            events.push({...event,value});
          }
        }
        await mergeOrganizationInTransaction(events);
      }
      await seedOrganizationInTransaction();
      await projectOrganizationInTransaction();

      for (const bookSetting of manifest.bookSettings ?? []) {
        const mappedBookId = bookIdMap.get(bookSetting.bookId);
        if (mappedBookId) await db.bookSettings.put({ ...bookSetting, bookId: mappedBookId });
      }

      const existingSessions = await db.sessions.toArray();
      const occupiedSessionIds = new Set(existingSessions.map((session) => session.id));
      const sessionFingerprints = new Set(existingSessions.map(sessionFingerprint));
      for (const session of manifest.sessions ?? []) {
        const mappedBookId = bookIdMap.get(session.bookId);
        if (!mappedBookId) continue;
        const mappedSession = { ...session, bookId: mappedBookId };
        const fingerprint = sessionFingerprint(mappedSession);
        if (sessionFingerprints.has(fingerprint)) continue;
        const existing = await db.sessions.get(session.id);
        if (existing?.bookId === mappedBookId) {
          if (mappedSession.durationMs > existing.durationMs || (mappedSession.durationMs === existing.durationMs && mappedSession.endedAt && !existing.endedAt)) await db.sessions.put(mappedSession);
          continue;
        }
        const id = occupiedSessionIds.has(session.id) ? createId('session') : session.id;
        const importedSession = { ...mappedSession, id };
        await db.sessions.put(importedSession);
        occupiedSessionIds.add(id);
        sessionFingerprints.add(sessionFingerprint(importedSession));
        summary.importedSessions += 1;
      }

      for (const setting of manifest.settings ?? []) {
        await db.settings.put(setting);
      }
    }
  );

  return summary;
}
