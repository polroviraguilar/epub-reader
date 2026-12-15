import type { AppSettings, ReaderPreferences, ShortcutMap } from './types';

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  fontSize: 115,
  fontFamily: 'Georgia, "Times New Roman", serif',
  lineHeight: 1.72,
  margin: 44,
  textAlign: 'start',
  theme: 'sepia',
  flow: 'paginated',
  ttsVoiceURI: '',
  ttsRate: 1,
  ttsVolume: 1,
  ttsPitch: 1,
  cursorEnabled: true,
  cursorGranularity: 'sentence',
  translationLanguage: 'ca'
};

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  nextPage: ['ArrowRight', ' '],
  previousPage: ['ArrowLeft'],
  scrollUp: ['ArrowUp'],
  scrollDown: ['ArrowDown'],
  bookmark: ['b'],
  search: ['f'],
  ttsPlayPause: ['p'],
  ttsStop: ['s'],
  toggleCursor: ['c'],
  openAppearance: ['m'],
  openToc: ['i'],
  close: ['Escape'],
  fontIncrease: ['+', '='],
  fontDecrease: ['-', '_'],
  cycleTheme: ['d']
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  id: 'global',
  reader: DEFAULT_READER_PREFERENCES,
  shortcuts: DEFAULT_SHORTCUTS,
  libraryView: 'grid',
  preferenceScope: 'global'
};
