import { DEFAULT_READER_PREFERENCES } from '../defaultSettings';
import type { BookSettings, ReaderPreferences } from '../types';

export function mergeReaderPreferences(
  globalPreferences?: Partial<ReaderPreferences>,
  bookSettings?: BookSettings
): ReaderPreferences {
  return {
    ...DEFAULT_READER_PREFERENCES,
    ...globalPreferences,
    ...(bookSettings?.reader ?? {})
  };
}
