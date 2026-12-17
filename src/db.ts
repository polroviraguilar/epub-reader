import Dexie, { type EntityTable } from 'dexie';
import type { OrganizationEvent } from './cloud/organizationModel';
import { DEFAULT_APP_SETTINGS } from './defaultSettings';
import type {
  AppSettings,
  BookRecord,
  BookSettings,
  CollectionRecord,
  ReadingSession
} from './types';

class ReaderDatabase extends Dexie {
  books!: EntityTable<BookRecord, 'id'>;
  collections!: EntityTable<CollectionRecord, 'id'>;
  settings!: EntityTable<AppSettings, 'id'>;
  bookSettings!: EntityTable<BookSettings, 'bookId'>;
  sessions!: EntityTable<ReadingSession, 'id'>;
  organization!: EntityTable<OrganizationEvent, 'key'>;

  constructor() {
    super('lector-epub-local');

    this.version(1).stores({
      books:
        'id, &hash, title, author, importedAt, lastReadAt, progress, status, favorite, *collectionIds, *tags',
      collections: 'id, &name, createdAt',
      settings: 'id',
      bookSettings: 'bookId',
      sessions: 'id, bookId, startedAt, endedAt'
    });

    // Collections have stable IDs. Concurrent creation of two equally named
    // collections must not block synchronization of either record.
    this.version(2).stores({
      collections: 'id, name, createdAt',
      organization: 'key'
    });

    this.on('populate', async (transaction) => {
      await transaction.table('settings').add(structuredClone(DEFAULT_APP_SETTINGS));
    });
  }
}

export const db = new ReaderDatabase();

export async function ensureAppSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('global');
  if (existing) return existing;
  const settings = structuredClone(DEFAULT_APP_SETTINGS);
  await db.settings.put(settings);
  return settings;
}
