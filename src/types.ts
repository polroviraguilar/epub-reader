export type ReadingStatus = 'not-started' | 'reading' | 'finished';
export type LibraryView = 'grid' | 'list';
export type SortKey = 'title' | 'author' | 'importedAt' | 'lastReadAt' | 'progress';
export type ReaderTheme = 'light' | 'dark' | 'sepia';
export type ReaderFlow = 'paginated' | 'scrolled';
export type TextAlignment = 'start' | 'justify' | 'center' | 'end';
export type CursorGranularity = 'word' | 'sentence' | 'paragraph';
export type PreferenceScope = 'global' | 'book';

export interface ProgressStamp { at: number; id: string }

export interface NarrationPosition {
  href?: string;
  blockIndex: number;
  charIndex: number;
  savedAt: number;
}

export interface BookRecord {
  id: string;
  hash: string;
  fileName: string;
  fileBlob: Blob;
  fileSize: number;
  /** Confirmed in the private cloud catalogue; no effect on reading metadata. */
  cloudSynced?: boolean;
  coverBlob?: Blob;
  title: string;
  author: string;
  importedAt: number;
  lastReadAt?: number;
  progress: number;
  status: ReadingStatus;
  currentCfi?: string;
  bookmarkCfi?: string;
  locations?: string;
  readingSpeedWpm?: number;
  favorite: boolean;
  collectionIds: string[];
  tags: string[];
  /** Primary literary classification; independent from user shelves. */
  genre?: string;
  /** Optional metadata from the actual EPUB; suggestions are never a genre assignment. */
  subjects?: string[];
  description?: string;
  startedAt?: number;
  finishedAt?: number;
  narrationPosition?: NarrationPosition;
  /** Event stamps, not device preferences. Optional for V2/older backups. */
  positionStamp?: ProgressStamp;
  narrationStamp?: ProgressStamp;
}

export interface CollectionRecord {
  id: string;
  name: string;
  createdAt: number;
}

export interface ReaderPreferences {
  fontSize: number;
  fontFamily: string;
  lineHeight: number;
  margin: number;
  textAlign: TextAlignment;
  theme: ReaderTheme;
  flow: ReaderFlow;
  ttsVoiceURI: string;
  ttsRate: number;
  ttsVolume: number;
  ttsPitch: number;
  cursorEnabled: boolean;
  cursorGranularity: CursorGranularity;
  translationLanguage: string;
}

export type ShortcutAction =
  | 'nextPage'
  | 'previousPage'
  | 'scrollUp'
  | 'scrollDown'
  | 'bookmark'
  | 'search'
  | 'ttsPlayPause'
  | 'ttsStop'
  | 'toggleCursor'
  | 'openAppearance'
  | 'openToc'
  | 'close'
  | 'fontIncrease'
  | 'fontDecrease'
  | 'cycleTheme';

export type ShortcutMap = Record<ShortcutAction, string[]>;

export interface AppSettings {
  id: 'global';
  reader: ReaderPreferences;
  shortcuts: ShortcutMap;
  libraryView: LibraryView;
  preferenceScope: PreferenceScope;
}

export interface BookSettings {
  bookId: string;
  reader: Partial<ReaderPreferences>;
}

export interface ReadingSession {
  id: string;
  bookId: string;
  startedAt: number;
  endedAt?: number;
  durationMs: number;
  ttsMs: number;
  startProgress: number;
  endProgress: number;
}

export interface TocItem {
  id?: string;
  href: string;
  label: string;
  subitems?: TocItem[];
}

export interface SearchResult {
  cfi: string;
  excerpt: string;
  href: string;
  chapterLabel: string;
}

export interface ImportSummary {
  imported: number;
  duplicates: string[];
  invalid: string[];
}

export interface ToastMessage {
  id: string;
  kind: 'success' | 'warning' | 'error' | 'info';
  text: string;
}
