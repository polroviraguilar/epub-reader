import {AmbientButton,Firelight} from './Firelight';
import {ArchiveMark} from './ArchiveBrand';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import ePub, {EpubCFI} from 'epubjs';
import paperTexture from '../assets/paper-grain.png';
import ribbonImage from '../assets/bookmark-ribbon.png';
import {bookmarkTop} from '../utils/bookmarkGeometry';
import { db, ensureAppSettings } from '../db';
import { DEFAULT_SHORTCUTS } from '../defaultSettings';
import { mergeReaderPreferences } from '../utils/preferences';
import { createId } from '../utils/id';
import { amendReadingPosition, newProgressStamp, observeProgressStamps, saveNarrationPosition, saveReadingPosition } from '../cloud/progress';
import { STATS_CHANGED_EVENT, useLibrarySync } from '../cloud/useLibrarySync';
import { saveBookDetails } from '../cloud/organizationLocal';
import { shouldPersistRelocation } from '../cloud/progressModel';
import {
  buildNarrationBlocks,
  clearNarrationHighlight,
  highlightNarration,
  narrationPositionFromPoint,
  type NarrationBlock
} from '../utils/narration';
import type {
  AppSettings,
  BookRecord,
  PreferenceScope,
  ProgressStamp,
  ReaderPreferences,
  SearchResult,
  ShortcutAction,
  ToastMessage,
  TocItem
} from '../types';
import { BookCover } from './BookCover';
import { Icon } from './Icon';
import { ReaderAppearancePanel } from './ReaderAppearancePanel';
import { ReaderSearchPanel } from './ReaderSearchPanel';
import { ReaderTocPanel } from './ReaderTocPanel';
import { ReaderVoicePanel } from './ReaderVoicePanel';

interface ReaderPageProps {
  bookId: string;
  remoteAhead?: boolean;
  resumeBookmark?: boolean;
  onBack: () => void;
  addToast: (text: string, kind?: ToastMessage['kind']) => void;
}

type ReaderPanel = 'toc' | 'search' | 'appearance' | 'voice' | null;
type TtsState = 'idle' | 'playing' | 'paused';

type EpubBook = ReturnType<typeof ePub>;
type EpubRendition = ReturnType<EpubBook['renderTo']>;

interface ReadingPositionSample {
  href: string;
  page: number;
  total: number;
  at: number;
  wordCount: number;
}

const DEFAULT_READING_SPEED_WPM = 220;

function countWords(text: string): number {
  return text.trim().match(/\S+/g)?.length ?? 0;
}

function formatRemainingReadingTime(minutes?: number): string {
  if (minutes === undefined || !Number.isFinite(minutes)) return 'Calculant temps…';
  if (minutes <= 0.25) return '< 1 min de capítol';
  const rounded = Math.max(1, Math.ceil(minutes));
  if (rounded < 60) return `${rounded} min de capítol`;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest > 0 ? `${hours} h ${rest} min de capítol` : `${hours} h de capítol`;
}

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function normalizeHref(value?: string): string {
  return (value ?? '').split('#')[0] ?? '';
}

function findChapterLabel(items: TocItem[], href?: string): string | undefined {
  const normalized = normalizeHref(href);
  for (const item of items) {
    if (normalizeHref(item.href) === normalized) return item.label;
    const nested = item.subitems ? findChapterLabel(item.subitems, href) : undefined;
    if (nested) return nested;
  }
  return undefined;
}

function applyReaderPreferences(rendition: EpubRendition, preferences: ReaderPreferences): void {
  const themes = rendition.themes;
  const grain='url('+new URL(paperTexture,window.location.href).href+')';
  themes.register('pra-light', {
    body: { color: '#282723', background: '#fcfaf5', 'background-image':grain },
    a: { color: '#77613d' },
    '::selection': { background: '#e5d7af' }
  });
  themes.register('pra-sepia', {
    body: { color: '#373029', background: '#f5ebd8', 'background-image':grain },
    a: { color: '#86673f' },
    '::selection': { background: '#dfc99e' }
  });
  themes.register('pra-dark', {
    body: { color: '#e1ded7', background: '#252522', 'background-image':grain },
    a: { color: '#e1c68e' },
    img: { opacity: '0.92' },
    '::selection': { background: '#62513b' }
  });
  themes.select(`pra-${preferences.theme}`);
  themes.fontSize(`${preferences.fontSize}%`);
  themes.font(preferences.fontFamily);
  themes.override('line-height', String(preferences.lineHeight), true);
  themes.override('text-align', preferences.textAlign, true);
  themes.override('padding-left', `min(${preferences.margin}px, 7vw)`, true);
  themes.override('padding-right', `min(${preferences.margin}px, 7vw)`, true);
  themes.override('box-sizing', 'border-box', true);
}

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return Boolean(
    element &&
      (element.tagName === 'INPUT' ||
        element.tagName === 'TEXTAREA' ||
        element.tagName === 'SELECT' ||
        element.isContentEditable)
  );
}

function keyMatches(settings: AppSettings | undefined, action: ShortcutAction, key: string): boolean {
  const configured = settings?.shortcuts[action] ?? DEFAULT_SHORTCUTS[action];
  return configured.some((candidate) =>
    candidate.length === 1 && key.length === 1
      ? candidate.toLocaleLowerCase('ca') === key.toLocaleLowerCase('ca')
      : candidate === key
  );
}

function currentContents(rendition: EpubRendition | undefined, href?: string): any | undefined {
  if (!rendition) return undefined;
  const value = (rendition as any).getContents?.();
  const contents = Array.isArray(value) ? value : value ? [value] : [];
  const normalized = normalizeHref(href);
  return (
    contents.find((entry: any) => normalizeHref(entry?.section?.href) === normalized) ??
    contents[contents.length - 1]
  );
}

export function ReaderPage({ bookId, onBack, addToast, remoteAhead, resumeBookmark }: ReaderPageProps) {
  const sync = useLibrarySync();
  const record = useLiveQuery(() => db.books.get(bookId), [bookId], null);
  const appSettings = useLiveQuery(async () => (await db.settings.get('global')) ?? ensureAppSettings(), []);
  const bookSettings = useLiveQuery(() => db.bookSettings.get(bookId), [bookId]);
  const viewerRef = useRef<HTMLDivElement>(null);
  const paperRef=useRef<HTMLDivElement>(null);
  const clickedCfiRef=useRef<string|undefined>(undefined);
  const initialBookmarkRef=useRef(resumeBookmark);
  const selectedCfiRef=useRef<string|undefined>(undefined);
  const readerRootRef = useRef<HTMLDivElement>(null);
  const epubBookRef = useRef<EpubBook | undefined>(undefined);
  const renditionRef = useRef<EpubRendition | undefined>(undefined);
  const currentCfiRef = useRef<string | undefined>(undefined);
  const currentHrefRef = useRef<string | undefined>(undefined);
  const progressRef = useRef(0);
  const locationsReadyRef = useRef(false);
  const readingSpeedWpmRef = useRef<number | undefined>(undefined);
  const readingPositionSampleRef = useRef<ReadingPositionSample | undefined>(undefined);
  const chapterWordCountsRef = useRef(new Map<string, number>());
  const preferencesRef = useRef<ReaderPreferences>(mergeReaderPreferences());
  const keyboardHandlerRef = useRef<(event: KeyboardEvent) => void>(() => undefined);
  const positionSaveTimer = useRef<number | undefined>(undefined);
  const narrationSaveTimer = useRef<number | undefined>(undefined);
  const searchHighlightRef = useRef<string | undefined>(undefined);
  const navigationUntilRef = useRef(0);
  const narrationPendingRef = useRef<(() => void) | undefined>(undefined);
  const markNavigation = () => { navigationUntilRef.current = Date.now() + 6_000; };
  const ttsStateRef = useRef<TtsState>('idle');
  const ttsBlocksRef = useRef<NarrationBlock[]>([]);
  const ttsHrefRef = useRef<string | undefined>(undefined);
  const ttsBlockIndexRef = useRef(0);
  const ttsCharIndexRef = useRef(0);
  const ttsUtteranceRef = useRef<SpeechSynthesisUtterance | undefined>(undefined);
  const ttsGenerationRef = useRef(0);
  const sessionReadMsRef = useRef(0);
  const sessionTtsMsRef = useRef(0);
  const narrationScrollFrameRef =
  useRef<number | undefined>(undefined);

const narrationScrollSequenceRef =
  useRef(0);

  const [preferences, setPreferences] = useState<ReaderPreferences>(() => mergeReaderPreferences());
  const [panel, setPanel] = useState<ReaderPanel>(null);
  const [toc, setToc] = useState<TocItem[]>([]);
  const [currentCfi, setCurrentCfi] = useState<string>();
  const [currentHref, setCurrentHref] = useState<string>();
  const [chapterLabel, setChapterLabel] = useState('');
  const [progress, setProgress] = useState(0);
  const [seekPercent, setSeekPercent] = useState(0);
  const [locationsReady, setLocationsReady] = useState(false);
  const [readingSpeedWpm, setReadingSpeedWpm] = useState<number>();
  const [chapterRemainingMinutes, setChapterRemainingMinutes] = useState<number>();
  const [loadingMessage, setLoadingMessage] = useState('Obrint el llibre…');
  const [readerError, setReaderError] = useState<string>();
  const [focusMode, setFocusMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [activeSearchIndex, setActiveSearchIndex] = useState(-1);
  const [selectedText, setSelectedText] = useState('');
  const [ribbonTop,setRibbonTop]=useState<number>();
  const [placingRibbon,setPlacingRibbon]=useState(false);
  const [pageTurn,setPageTurn]=useState<{id:number;direction:'next'|'previous'}>();
  const pageTurnId=useRef(0);
  const [ttsState, setTtsState] = useState<TtsState>('idle');
  const [ttsProgress, setTtsProgress] = useState(0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [readerGeneration, setReaderGeneration] = useState(0);

  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const scope: PreferenceScope = appSettings?.preferenceScope ?? 'global';

  useEffect(() => {
    const merged = mergeReaderPreferences(appSettings?.reader, bookSettings);
    preferencesRef.current = merged;
    setPreferences(merged);
  }, [appSettings?.reader, bookSettings]);

  useEffect(() => {
    const speed = record?.readingSpeedWpm;
    if (typeof speed === 'number' && Number.isFinite(speed) && speed > 0) {
      readingSpeedWpmRef.current = speed;
      setReadingSpeedWpm(speed);
    }
  }, [record?.id, record?.readingSpeedWpm]);

  const updateChapterReadingEstimate = (location: any, href: string): void => {
    const displayed = location?.start?.displayed;
    const page = Number(displayed?.page);
    const total = Number(displayed?.total);
    const normalizedHref = normalizeHref(href);

    if (
      !normalizedHref ||
      !Number.isFinite(page) ||
      !Number.isFinite(total) ||
      page < 1 ||
      total < 1
    ) {
      setChapterRemainingMinutes(undefined);
      readingPositionSampleRef.current = undefined;
      return;
    }

    let wordCount = chapterWordCountsRef.current.get(normalizedHref);
    if (!wordCount) {
      const contents = currentContents(renditionRef.current, href);
      const text = contents?.document?.body?.innerText ?? contents?.document?.body?.textContent ?? '';
      wordCount = countWords(text);
      if (wordCount > 0) chapterWordCountsRef.current.set(normalizedHref, wordCount);
    }

    if (!wordCount || wordCount <= 0) {
      setChapterRemainingMinutes(undefined);
      readingPositionSampleRef.current = undefined;
      return;
    }

    const now = Date.now();
    const previous = readingPositionSampleRef.current;
    let effectiveSpeed = readingSpeedWpmRef.current;

    if (
      previous &&
      previous.href === normalizedHref &&
      previous.total === total &&
      page === previous.page + 1 &&
      !document.hidden &&
      ttsStateRef.current !== 'playing'
    ) {
      const elapsedMs = now - previous.at;
      const wordsRead = previous.wordCount / previous.total;
      const sampleWpm = wordsRead / (elapsedMs / 60_000);

      if (elapsedMs >= 3_000 && elapsedMs <= 300_000 && sampleWpm >= 70 && sampleWpm <= 900) {
        const nextSpeed = effectiveSpeed
          ? effectiveSpeed * 0.8 + sampleWpm * 0.2
          : sampleWpm;
        effectiveSpeed = clamp(nextSpeed, 70, 700);
        readingSpeedWpmRef.current = effectiveSpeed;
        setReadingSpeedWpm(effectiveSpeed);
        void db.books.update(bookId, { readingSpeedWpm: Math.round(effectiveSpeed) });
      }
    }

    const remainingPages = Math.max(0, total - page + 1);
    const remainingWords = wordCount * (remainingPages / total);
    const speedForEstimate = effectiveSpeed ?? DEFAULT_READING_SPEED_WPM;
    setChapterRemainingMinutes(remainingWords / speedForEstimate);

    if (
      !previous ||
      previous.href !== normalizedHref ||
      previous.total !== total ||
      previous.page !== page
    ) {
      readingPositionSampleRef.current = {
        href: normalizedHref,
        page,
        total,
        at: now,
        wordCount
      };
    }
  };

  const cancelNarrationScrollAnimation = (): void => {
  /*
   * Invalidem l’animació actual.
   * Si hi havia un requestAnimationFrame pendent,
   * també el cancel·lem.
   */
  narrationScrollSequenceRef.current += 1;

  if (
    narrationScrollFrameRef.current !== undefined
  ) {
    window.cancelAnimationFrame(
      narrationScrollFrameRef.current
    );

    narrationScrollFrameRef.current = undefined;
  }
};

const animateNarrationScroll = (
  container: HTMLElement,
  targetScrollTop: number
): void => {
  /*
   * Una animació nova substitueix l’anterior.
   * Això evita que diversos moviments smooth
   * se superposin quan la veu avança de pressa.
   */
  cancelNarrationScrollAnimation();

  const startScrollTop = container.scrollTop;
  const distance =
    targetScrollTop - startScrollTop;

  if (Math.abs(distance) < 2) {
    return;
  }

  const sequence =
    narrationScrollSequenceRef.current;

  const startedAt =
    window.performance.now();

  /*
   * Moviment ràpid però progressiu.
   * Mai dura més de 220 ms.
   */
  const duration = Math.min(
    220,
    Math.max(
      120,
      Math.abs(distance) * 0.18
    )
  );

  const animate = (currentTime: number): void => {
    if (
      sequence !==
      narrationScrollSequenceRef.current
    ) {
      return;
    }

    const progress = Math.min(
      1,
      (currentTime - startedAt) / duration
    );

    /*
     * Ease-out cúbic:
     * comença ràpid i acaba suaument.
     */
    const easedProgress =
      1 - Math.pow(1 - progress, 3);

    container.scrollTop =
      startScrollTop +
      distance * easedProgress;

    if (progress < 1) {
      narrationScrollFrameRef.current =
        window.requestAnimationFrame(
          animate
        );
    } else {
      narrationScrollFrameRef.current =
        undefined;
    }
  };

  narrationScrollFrameRef.current =
    window.requestAnimationFrame(
      animate
    );
};

  useEffect(() => {
    preferencesRef.current = preferences;
    const rendition = renditionRef.current;
    if (rendition) { navigationUntilRef.current = 0; applyReaderPreferences(rendition, preferences); }
    if (!preferences.cursorEnabled) {
      const content = currentContents(renditionRef.current, currentHrefRef.current);
      clearNarrationHighlight(content?.document);
    }
  }, [preferences]);

  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
      const nextVoices = window.speechSynthesis.getVoices().slice().sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
      setVoices(nextVoices);
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
  }, [ttsSupported]);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!record) return;
    const sessionId = createId('session');
    const startedAt = Date.now();
    const startProgress = record.progress;
    sessionReadMsRef.current = 0;
    sessionTtsMsRef.current = 0;
    let ended = false;
    let tickCount = 0;

    const persist = async (finish: boolean, notify=false) => {
      if (ended || sessionReadMsRef.current < 1_000) return;
      if(finish)ended=true;
      await db.sessions.put({
        id: sessionId,
        bookId,
        startedAt,
        endedAt: finish ? Date.now() : undefined,
        durationMs: sessionReadMsRef.current,
        ttsMs: sessionTtsMsRef.current,
        startProgress,
        endProgress: progressRef.current
      });
      if(notify)window.dispatchEvent(new Event(STATS_CHANGED_EVENT));
    };

    const interval = window.setInterval(() => {
      if (!document.hidden) {
        sessionReadMsRef.current += 1_000;
        if (ttsStateRef.current === 'playing') sessionTtsMsRef.current += 1_000;
      }
      tickCount += 1;
      if (tickCount % 15 === 0) void persist(false).catch(()=>undefined);
    }, 1_000);

    const flush=()=>{void persist(false,true).catch(()=>undefined);};
    const visibility=()=>{if(document.hidden)flush();};
    window.addEventListener('pagehide',flush);
    document.addEventListener('visibilitychange',visibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide',flush);
      document.removeEventListener('visibilitychange',visibility);
      void persist(true,true).catch(()=>undefined);
    };
  }, [bookId, record?.id]);

  useEffect(() => {
    if (!viewerRef.current || !record) return;
    let cancelled = false;
    let resizeObserver: ResizeObserver | undefined;
    let resizeTimer: number | undefined;
    setLoadingMessage('Obrint el llibre…');
    setReaderError(undefined);
    navigationUntilRef.current = 0;
    const inputEvents = new AbortController();
    const viewer = viewerRef.current;
    viewer.innerHTML = '';
    const noteInput = () => {clickedCfiRef.current=undefined;markNavigation();};
    const noteScrollKey = (event: Event) => {
      if (['PageUp','PageDown','ArrowUp','ArrowDown','Home','End',' '].includes((event as KeyboardEvent).key)) markNavigation();
    };
    const listenerOptions = {capture:true, passive:true, signal:inputEvents.signal};
    viewer.addEventListener('wheel',noteInput,listenerOptions);
    viewer.addEventListener('touchmove',noteInput,listenerOptions);
    viewer.addEventListener('pointerdown',noteInput,listenerOptions);
    const boundDocuments = new WeakSet<Document>();

    const initialize = async () => {
      try {
        const stored = await db.books.get(bookId);
        if (!stored || cancelled) return;
        // Observe the state pulled before opening so new local actions sort
        // after any known winner, even if the device clock is slightly behind.
        try {observeProgressStamps(stored);} catch { /* Older invalid metadata must not prevent opening the EPUB. */ }
        let firstRelocation = true;
        let lastAction: {cfi:string;stamp:ProgressStamp}|undefined;
        const saveFailure = () => addToast('No s’ha pogut desar el punt de lectura al dispositiu.','error');
        const confirmFinish = (action:{cfi:string;stamp:ProgressStamp}) => {
          window.clearTimeout(positionSaveTimer.current);
          positionSaveTimer.current = window.setTimeout(() => {
            if(!cancelled && currentCfiRef.current===action.cfi && progressRef.current>=0.995) void amendReadingPosition(bookId,action.cfi,action.stamp,{finished:true}).catch(saveFailure);
          },1_500);
        };

        const storedProgress = clamp(Number.isFinite(stored.progress) ? stored.progress : 0);
        progressRef.current = storedProgress;
        setProgress(storedProgress);
        setSeekPercent(Math.round(storedProgress * 100));
        locationsReadyRef.current = false;
        setLocationsReady(false);
        readingPositionSampleRef.current = undefined;
        chapterWordCountsRef.current.clear();

        const buffer = await stored.fileBlob.arrayBuffer();
        const epubBook = ePub(buffer);
        epubBookRef.current = epubBook;
        await epubBook.ready;
        if (cancelled) return;

        const navigation = await epubBook.loaded.navigation;
        const tocItems = ((navigation as any)?.toc ?? []) as TocItem[];
        setToc(tocItems);

        if (stored.locations) {
          try {
            epubBook.locations.load(stored.locations);
            locationsReadyRef.current = true;
            setLocationsReady(true);
          } catch (error) {
            console.warn('No s’ha pogut carregar el mapa de progrés desat. Es recalcularà en segon pla.', error);
          }
        }
        if (cancelled) return;

        const options: Record<string, unknown> = {
          width: '100%',
          height: '100%',
          flow: preferencesRef.current.flow === 'scrolled' ? 'scrolled' : 'paginated',
          spread: 'none'
        };
        if (preferencesRef.current.flow === 'scrolled') options.manager = 'continuous';
        const rendition = epubBook.renderTo(viewer, options);
        renditionRef.current = rendition;
        applyReaderPreferences(rendition, preferencesRef.current);

        /*
 * Quan la finestra o el contenidor del lector canvien
 * de mida, EPUB.js ha de recalcular les columnes.
 *
 * Sense això, en vista paginada pot conservar l'amplada
 * anterior i deixar el text tallat lateralment.
 */
resizeObserver =
  new ResizeObserver(() => {
    window.clearTimeout(
      resizeTimer
    );

    resizeTimer =
      window.setTimeout(() => {
        if (cancelled) {
          return;
        }

        const width =
          viewer.clientWidth;

        const height =
          viewer.clientHeight;

        if (
          width <= 0 ||
          height <= 0
        ) {
          return;
        }

        try {
          navigationUntilRef.current = 0;
          rendition.resize(
            width,
            height
          );
        } catch (error) {
          console.warn(
            'No s’ha pogut recalcular el lector EPUB.',
            error
          );
        }
      }, 150);
  });

resizeObserver.observe(viewer);

        const relocatedHandler = (location: any) => {
          if (!location?.start?.cfi) return;
          if(cancelled)return;
          const cfi = location.start.cfi as string;
          const previousCfi = currentCfiRef.current;
          const isFirst = firstRelocation;
          firstRelocation = false;
          const href = (location.start.href ?? '') as string;
          const reportedProgress = Number(location.start.percentage);
          let nextProgress = Number.isFinite(reportedProgress)
            ? reportedProgress
            : progressRef.current;

          if (locationsReadyRef.current) {
            try {
              const mappedProgress = epubBook.locations.percentageFromCfi(cfi);
              if (Number.isFinite(mappedProgress)) nextProgress = mappedProgress;
            } catch {
              // Alguns EPUB no generen una correspondència exacta per a totes les posicions.
            }
          }

          nextProgress = clamp(Number.isFinite(nextProgress) ? nextProgress : storedProgress);
          currentCfiRef.current = cfi;
          currentHrefRef.current = href;
          progressRef.current = nextProgress;
          setCurrentCfi(cfi);
          setCurrentHref(href);
          setProgress(nextProgress);
          setSeekPercent(Math.round(nextProgress * 100));
          setChapterLabel(findChapterLabel(tocItems, href) ?? '');
          window.requestAnimationFrame(() => {
            if (!cancelled) updateChapterReadingEstimate(location, href);
          });

          if (ttsStateRef.current === 'idle' && normalizeHref(ttsHrefRef.current) !== normalizeHref(href)) {
            ttsBlocksRef.current = [];
            ttsHrefRef.current = undefined;
            ttsBlockIndexRef.current = 0;
            ttsCharIndexRef.current = 0;
            setTtsProgress(0);
          }

          // EPUB.js also relocates when a saved CFI is restored or a layout
          // changes. These are not new reading actions on another device.
          if(!shouldPersistRelocation({first:isFirst,untouched:!stored.currentCfi&&!stored.startedAt&&stored.status==='not-started',userNavigation:navigationUntilRef.current>=Date.now(),visible:!document.hidden,changedCfi:previousCfi!==cfi}))return;
          window.clearTimeout(positionSaveTimer.current);
          const action = {cfi,stamp:newProgressStamp()};
          lastAction=action;
          // Persist immediately in IndexedDB. Network uploads are throttled
          // separately, so closing the reader does not lose a page to a timer.
          // Keep the original finish confirmation for the end of the book.
          void saveReadingPosition(bookId,cfi,nextProgress,action.stamp,nextProgress>=0.995&&Boolean(stored.finishedAt)).catch(saveFailure);
          if(nextProgress>=0.995)confirmFinish(action);
        };

        rendition.on('relocated', relocatedHandler);
        rendition.on('selected', (cfiRange: string, contents: any) => {
          const text = contents?.window?.getSelection?.()?.toString?.().trim?.() ?? '';
          if (text) {
            try{const cfi=new EpubCFI(cfiRange);cfi.collapse(true);selectedCfiRef.current=cfi.toString();}catch{selectedCfiRef.current=undefined;}
            setSelectedText(text);
          }
        });
        rendition.on('click', (event: MouseEvent, contents: any) => {
        if ((event.target as Element | null)?.closest?.('a[href]')) markNavigation();
        /*
        * Només reaccionem al botó principal del ratolí.
        * Així evitem problemes amb el clic dret.
        */
        if (event.button !== 0) {
          return;
        }

        const target = event.target as HTMLElement | null;

        /*
        * No modifiquem la narració quan l'usuari clica
        * un enllaç o un control interactiu de l'EPUB.
        */
        if (
          target?.closest(
            'a, button, input, textarea, select'
          )
        ) {
          return;
        }

        /*
        * Si l'usuari està seleccionant text amb el ratolí,
        * no interpretem l'acció com un canvi de narració.
        */
        const selection =
          contents?.window?.getSelection?.();

        if (
          selection &&
          !selection.isCollapsed
        ) {
          return;
        }

        const document =
          contents?.document as Document | undefined;

        if (!document) {
          return;
        }

        /*
        * Tornem a construir els blocs del capítol visible.
        */
        try {
          const doc = document as Document & {caretPositionFromPoint?: (x:number,y:number)=>{offsetNode:Node;offset:number}|null};
          const caret = doc.caretPositionFromPoint?.(event.clientX,event.clientY);
          const range = caret ? doc.createRange() : doc.caretRangeFromPoint?.(event.clientX,event.clientY);
          if(caret && range){range.setStart(caret.offsetNode,caret.offset);range.collapse(true);}
          clickedCfiRef.current=range?.startContainer.nodeType===3?contents.cfiFromRange(range):undefined;
        } catch { clickedCfiRef.current=undefined; }
        if(!ttsSupported)return;
        const blocks =
          buildNarrationBlocks(document);

        /*
        * Calculem el paràgraf i el caràcter exacte
        * corresponents al punt clicat.
        */
        const position =
          narrationPositionFromPoint(
            document,
            blocks,
            event.clientX,
            event.clientY
          );

        if (!position) {
          return;
        }

        /*
        * Recordem si la narració estava reproduint-se.
        * Si estava activa, després del clic continuarà
        * immediatament des del nou punt.
        */
        const wasPlaying =
          ttsStateRef.current === 'playing';

        /*
        * Invalidem qualsevol narració anterior i la cancel·lem.
        */
        ttsGenerationRef.current += 1;
        window.speechSynthesis.cancel();

        /*
        * Guardem el nou capítol, bloc i caràcter.
        */
        ttsBlocksRef.current = blocks;
        ttsHrefRef.current =
          currentHrefRef.current;

        ttsBlockIndexRef.current =
          position.blockIndex;

        ttsCharIndexRef.current =
          position.charIndex;

        /*
        * Mostrem visualment el punt seleccionat.
        */
        const block =
          blocks[position.blockIndex];

        if (block) {
          highlightNarration(
            block,
            position.charIndex,
            preferencesRef.current.cursorGranularity,
            true
          );
        }

        /*
        * Actualitzem el percentatge de narració
        * i guardem la posició a IndexedDB.
        */
        updateNarrationProgress();
        persistNarrationPosition(true);

        /*
        * Si la narració ja estava activa,
        * reprenem immediatament des del punt clicat.
        */
        if (wasPlaying) {
          const generation =
            ttsGenerationRef.current + 1;

          ttsGenerationRef.current =
            generation;

          setNarrationState('playing');

          void speakNarrationBlock(generation);
        } else {
          /*
          * Si estava aturada o en pausa, deixem el nou
          * punt preparat perquè el pròxim Play comenci allà.
          */
          setNarrationState('idle');

          addToast(
            'Punt d’inici de la lectura en veu actualitzat.'
          );
        }
      });
        rendition.on('keyup', (event: KeyboardEvent) => keyboardHandlerRef.current(event));
        rendition.on('rendered', (_section: unknown, view: any) => {
          applyReaderPreferences(rendition, preferencesRef.current);
          const doc = view?.contents?.document as Document | undefined;
          if(doc&&!boundDocuments.has(doc)){
            boundDocuments.add(doc);
            doc.addEventListener('wheel',noteInput,listenerOptions);
            doc.addEventListener('touchmove',noteInput,listenerOptions);
            doc.addEventListener('keydown',noteScrollKey,listenerOptions);
          }
        });

        const bookmarkTarget=initialBookmarkRef.current?stored.bookmarkCfi:undefined;
        initialBookmarkRef.current=false;
        const target = bookmarkTarget ?? currentCfiRef.current ?? stored.currentCfi ?? (locationsReadyRef.current&&storedProgress>0 ? epubBook.locations.cfiFromPercentage(storedProgress) : undefined);
        setLoadingMessage('Renderitzant el contingut…');
        await rendition.display(target);
        if(bookmarkTarget)centerBookmark(bookmarkTarget);
        if (cancelled) return;
        setLoadingMessage('');

        if (!locationsReadyRef.current) {
          window.setTimeout(() => {
            if (cancelled) return;

            void (async () => {
              try {
                await epubBook.locations.generate(1_600);
                if (cancelled) return;

                locationsReadyRef.current = true;
                setLocationsReady(true);
                await db.books.update(bookId, { locations: epubBook.locations.save() });

                if(!lastAction&&!stored.currentCfi&&storedProgress>0){
                  const fallback=epubBook.locations.cfiFromPercentage(storedProgress);
                  if(fallback){navigationUntilRef.current=0;await rendition.display(fallback);if(cancelled)return;}
                }
                const liveCfi = currentCfiRef.current ?? stored.currentCfi;
                if (!liveCfi) return;

                const mappedProgress = epubBook.locations.percentageFromCfi(liveCfi);
                if (!Number.isFinite(mappedProgress)) return;

                const normalizedProgress = clamp(mappedProgress);
                progressRef.current = normalizedProgress;
                setProgress(normalizedProgress);
                setSeekPercent(Math.round(normalizedProgress * 100));
                // Recompute only the last local event at its original time.
                // Merely generating a map must not supersede another device.
                if(lastAction?.cfi===liveCfi){
                  await amendReadingPosition(bookId,liveCfi,lastAction.stamp,{progress:normalizedProgress});
                  if(normalizedProgress>=0.995)confirmFinish(lastAction);
                }
              } catch (error) {
                console.warn('No s’ha pogut generar el mapa de progrés de l’EPUB.', error);
              }
            })();
          }, 350);
        }
      } catch (error) {
        console.error(error);
        if (!cancelled) {
          setLoadingMessage('');
          setReaderError('No s’ha pogut obrir aquest EPUB. Pot estar malmès o utilitzar una característica no compatible amb EPUB.js.');
        }
      }
    };

    void initialize();

    return () => {
      cancelled = true;
      inputEvents.abort();
      cancelNarrationScrollAnimation();
      resizeObserver?.disconnect();
      window.clearTimeout(resizeTimer);
      window.clearTimeout(positionSaveTimer.current);
      ttsGenerationRef.current += 1;
      if (ttsSupported) window.speechSynthesis.cancel();
      const content = currentContents(renditionRef.current, currentHrefRef.current);
      clearNarrationHighlight(content?.document);
      try {
        renditionRef.current?.destroy();
      } catch {
        // El desmuntatge pot coincidir amb una càrrega cancel·lada.
      }
      try {
        epubBookRef.current?.destroy();
      } catch {
        // El llibre pot no haver acabat d'obrir-se.
      }
      renditionRef.current = undefined;
      epubBookRef.current = undefined;
      locationsReadyRef.current = false;
      readingPositionSampleRef.current = undefined;
      viewer.innerHTML = '';
    };
  }, [bookId, record?.id, preferences.flow, readerGeneration, ttsSupported]);

  useEffect(()=>{
    const cfi=record?.bookmarkCfi,viewer=viewerRef.current,paper=paperRef.current,rendition=renditionRef.current;
    setRibbonTop(undefined);
    if(!cfi||!viewer||!paper||!rendition||loadingMessage)return;
    let frame=0,disposed=false;
    const update=()=>{
      if(frame)cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        if(disposed)return;
        try{setRibbonTop(bookmarkTop(rendition.getRange(cfi),viewer,paper));}
        catch{setRibbonTop(undefined);}
      });
    };
    const observer=new ResizeObserver(update);observer.observe(viewer);
    viewer.addEventListener('scroll',update,true);
    window.addEventListener('resize',update);
    rendition.on('relocated',update);rendition.on('rendered',update);rendition.on('resized',update);
    update();
    return()=>{disposed=true;if(frame)cancelAnimationFrame(frame);observer.disconnect();viewer.removeEventListener('scroll',update,true);window.removeEventListener('resize',update);rendition.off('relocated',update);rendition.off('rendered',update);rendition.off('resized',update);};
  },[record?.bookmarkCfi,loadingMessage,readerGeneration,preferences.flow,preferences.fontSize,preferences.fontFamily,preferences.margin,preferences.lineHeight,preferences.textAlign,focusMode]);

  const updatePreference = <K extends keyof ReaderPreferences>(key: K, value: ReaderPreferences[K]) => {
    setPreferences((current) => ({ ...current, [key]: value }));
    void (async () => {
      if (scope === 'global') {
        const settings = (await db.settings.get('global')) ?? (await ensureAppSettings());
        await db.settings.update('global', { reader: { ...settings.reader, [key]: value } });
      } else {
        const existing = await db.bookSettings.get(bookId);
        await db.bookSettings.put({ bookId, reader: { ...(existing?.reader ?? {}), [key]: value } });
      }
    })();
  };

  const changeScope = (nextScope: PreferenceScope) => {
    void db.settings.update('global', { preferenceScope: nextScope });
  };

  const resetBookPreferences = async () => {
    await db.bookSettings.delete(bookId);
    addToast('S’ha restaurat la configuració global per a aquest llibre.');
  };

  const togglePanel = (nextPanel: Exclude<ReaderPanel, null>) => {
    setPanel((current) => (current === nextPanel ? null : nextPanel));
  };

  const turnPage=(direction:'next'|'previous')=>{clickedCfiRef.current=undefined;markNavigation();if(preferencesRef.current.flow==='paginated'){setPageTurn({id:++pageTurnId.current,direction});}void (direction==='next'?renditionRef.current?.next():renditionRef.current?.prev());};
  const nextPage=()=>turnPage('next');
  const previousPage=()=>turnPage('previous');

const scrollVertically = (
  direction: -1 | 1
) => {
  if (
    preferencesRef.current.flow !==
    'scrolled'
  ) {
    return;
  }

  /*
   * El moviment manual de l’usuari té prioritat
   * sobre l’autoscroll de la narració.
   */
  cancelNarrationScrollAnimation();
  markNavigation();

  const rendition =
    renditionRef.current as any;

  const container =
    rendition?.manager?.container as
      | HTMLElement
      | undefined;

  const distance =
    Math.max(
      160,
      (
        container?.clientHeight ??
        window.innerHeight
      ) * 0.78
    ) * direction;

  if (container?.scrollBy) {
    container.scrollBy({
      top: distance,
      behavior: 'smooth'
    });

    return;
  }

  const content = currentContents(
    renditionRef.current,
    currentHrefRef.current
  );

  content?.window?.scrollBy?.({
    top: distance,
    behavior: 'smooth'
  });
};

  const navigateChapter = async (direction: 'previous' | 'next') => {
    const book = epubBookRef.current as any;
    const rendition = renditionRef.current;
    if (!book || !rendition) return;
    const section = book.spine.get(currentHrefRef.current);
    const target = direction === 'next' ? section?.next?.() : section?.prev?.();
    if (target?.href) {markNavigation();await rendition.display(target.href);}
  };

  const goToPercentage = async (percentage: number) => {
    const book = epubBookRef.current;
    const rendition = renditionRef.current;
    if (!book || !rendition) return;
    if (!locationsReadyRef.current) {
      addToast('El mapa de progrés encara s’està preparant. Torna-ho a provar d’aquí a un moment.', 'info');
      return;
    }
    const value = clamp(percentage / 100);
    const cfi = book.locations.cfiFromPercentage(value);
    if (cfi) {markNavigation();await rendition.display(cfi);}
  };

  const toggleBookmark = async (target?:string) => {
    const cfi = target??clickedCfiRef.current??currentCfiRef.current;
    if (!cfi || !record) return;
    try {
      const action = record.bookmarkCfi ? 'replaced' : 'added';
      await saveBookDetails(bookId,{bookmarkCfi:cfi});
      clickedCfiRef.current=undefined;
      setPlacingRibbon(true);window.setTimeout(()=>setPlacingRibbon(false),550);
      addToast(action === 'replaced' ? 'S’ha substituït el punt de llibre.' : 'S’ha afegit el punt de llibre.');
    } catch { addToast('No s’ha pogut desar el punt de llibre.', 'error'); }
  };

  const removeBookmark=async()=>{try{await saveBookDetails(bookId,{bookmarkCfi:undefined});addToast('S’ha retirat el punt de llibre.');}catch{addToast('No s’ha pogut retirar el punt de llibre.','error');}};

  const placeSelectionBookmark=async()=>{const cfi=selectedCfiRef.current;if(!cfi)return;await toggleBookmark(cfi);selectedCfiRef.current=undefined;setSelectedText('');};

  function centerBookmark(cfi:string){
    if(preferencesRef.current.flow!=='scrolled')return;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const rendition=renditionRef.current;
      const container=(rendition as any)?.manager?.container as HTMLElement|undefined;
      if(!container||!rendition)return;
      try{
        const range=rendition.getRange(cfi);
        const frame=range?.startContainer.ownerDocument?.defaultView?.frameElement;
        if(!range||!frame)return;
        const rect=range.getBoundingClientRect();
        const viewport=container.getBoundingClientRect();
        container.scrollTop+=frame.getBoundingClientRect().top+rect.top-viewport.top-viewport.height/2;
      }catch{/* A missing chapter must not block reading. */}
    }));
  }
  const goToBookmark = async () => {
    if (record?.bookmarkCfi) {navigationUntilRef.current=0;await renditionRef.current?.display(record.bookmarkCfi);centerBookmark(record.bookmarkCfi);}
  };

  const performSearch = async () => {
    const book = epubBookRef.current as any;
    const query = searchQuery.trim();
    if (!book || !query || searchBusy) return;
    setSearchBusy(true);
    setSearchResults([]);
    setActiveSearchIndex(-1);
    try {
      const sections: any[] = book.spine?.spineItems ?? [];
      const results: SearchResult[] = [];
      for (const section of sections) {
        try {
          await section.load(book.load.bind(book));
          const matches = section.find(query) as Array<{ cfi: string; excerpt: string }>;
          const chapter = book.navigation?.get?.(section.href);
          for (const match of matches) {
            results.push({
              cfi: match.cfi,
              excerpt: match.excerpt,
              href: section.href,
              chapterLabel: chapter?.label ?? findChapterLabel(toc, section.href) ?? 'Capítol'
            });
            if (results.length >= 500) break;
          }
        } catch (error) {
          console.warn('No s’ha pogut cercar en una secció de l’EPUB.', error);
        } finally {
          section.unload?.();
        }
        if (results.length >= 500) break;
      }
      setSearchResults(results);
      if (results[0]) await selectSearchResult(results[0], 0);
    } finally {
      setSearchBusy(false);
    }
  };

  const selectSearchResult = async (result: SearchResult, index: number) => {
    const rendition = renditionRef.current as any;
    if (!rendition) return;
    if (searchHighlightRef.current) {
      try {
        rendition.annotations.remove(searchHighlightRef.current, 'highlight');
      } catch {
        // La vista anterior pot haver estat descarregada.
      }
    }
    markNavigation();
    await rendition.display(result.cfi);
    try {
      rendition.annotations.highlight(
        result.cfi,
        { source: 'search' },
        undefined,
        'pra-search-highlight',
        { fill: '#d69b55', 'fill-opacity': '0.38', 'mix-blend-mode': 'multiply' }
      );
      searchHighlightRef.current = result.cfi;
    } catch {
      // Saltar al CFI continua funcionant encara que l'anotació no es pugui crear.
    }
    setActiveSearchIndex(index);
  };

  const moveSearchResult = (delta: number) => {
    if (searchResults.length === 0) return;
    const next = (activeSearchIndex + delta + searchResults.length) % searchResults.length;
    const result = searchResults[next];
    if (result) void selectSearchResult(result, next);
  };

  const flushNarrationPosition = () => {
    window.clearTimeout(narrationSaveTimer.current);
    narrationSaveTimer.current=undefined;
    const pending=narrationPendingRef.current;
    narrationPendingRef.current=undefined;
    pending?.();
  };
  const persistNarrationPosition = (immediate = false) => {
    if(!ttsHrefRef.current||!ttsBlocksRef.current.length)return;
    const stamp=newProgressStamp();
    const position={href:ttsHrefRef.current,blockIndex:ttsBlockIndexRef.current,charIndex:ttsCharIndexRef.current,savedAt:stamp.at};
    narrationPendingRef.current=()=>{void saveNarrationPosition(bookId,position,stamp).catch(()=>addToast('No s’ha pogut desar el punt de narració.','error'));};
    // Throttle rather than repeatedly postponing every speech boundary.
    if(immediate)flushNarrationPosition();
    else if(narrationSaveTimer.current===undefined)narrationSaveTimer.current=window.setTimeout(flushNarrationPosition,500);
  };

  const setNarrationState = (next: TtsState) => {
    ttsStateRef.current = next;
    setTtsState(next);
  };

const getNarrationBlockCfi = (
  block: NarrationBlock
): string | undefined => {
  const rendition =
    renditionRef.current as any;

  if (!rendition) {
    return undefined;
  }

  const contentsList =
    rendition.getContents?.();

  const contents = Array.isArray(contentsList)
    ? contentsList.find(
        (item: any) =>
          item?.document ===
          block.element.ownerDocument
      )
    : undefined;

  if (!contents) {
    return undefined;
  }

  try {
    const document =
      block.element.ownerDocument;

    const range =
      document.createRange();

    range.selectNodeContents(
      block.element
    );

    range.collapse(true);

    return contents.cfiFromRange?.(
      range
    );
  } catch (error) {
    console.warn(
      'No s’ha pogut generar el CFI del fragment.',
      error
    );

    return undefined;
  }
};

const keepNarrationBlockVisible = async (
  block: NarrationBlock
): Promise<void> => {
  const rendition =
    renditionRef.current as any;

  if (!rendition) {
    return;
  }

  /*
   * VISTA VERTICAL CONTÍNUA
   */
  if (
    preferencesRef.current.flow === 'scrolled'
  ) {
    /*
     * Aquest és el contenidor que realment controla
     * el desplaçament vertical a EPUB.js.
     */
    const container =
      rendition.manager?.container as
        | HTMLElement
        | undefined;

    const contentsValue =
      rendition.getContents?.();

    const contentsList = Array.isArray(
      contentsValue
    )
      ? contentsValue
      : contentsValue
        ? [contentsValue]
        : [];

    /*
     * Busquem el Contents d’EPUB.js corresponent
     * al document que conté aquest paràgraf.
     */
    const contents = contentsList.find(
      (item: any) =>
        item?.document ===
        block.element.ownerDocument
    );

    const frameElement =
      contents?.window?.frameElement as
        | HTMLElement
        | null
        | undefined;

    /*
     * Fallback per si una versió o un EPUB concret
     * no exposa el contenidor o l’iframe.
     *
     * Utilitzem nearest i auto, no center/smooth,
     * per evitar salts forts.
     */
    if (!container || !frameElement) {
      markNavigation();
      block.element.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'auto'
      });

      return;
    }

    const containerRect =
      container.getBoundingClientRect();

    const frameRect =
      frameElement.getBoundingClientRect();

    const blockRect =
      block.element.getBoundingClientRect();

    /*
     * blockRect és relatiu a l’iframe.
     * frameRect és relatiu a la finestra principal.
     * Els combinem per obtenir la posició real.
     */
    const blockTop =
      frameRect.top + blockRect.top;

    const blockBottom =
      frameRect.top + blockRect.bottom;

    /*
     * Zona còmoda:
     * el fragment pot moure’s entre el 22% i el 76%
     * de l’alçada visible sense provocar scroll.
     */
    const safeTop =
      containerRect.top +
      containerRect.height * 0.22;

    const safeBottom =
      containerRect.top +
      containerRect.height * 0.76;

    const isInsideSafeArea =
      blockTop >= safeTop &&
      blockBottom <= safeBottom;

    if (isInsideSafeArea) {
      return;
    }

    /*
     * Quan cal moure la pantalla, situem l’inici
     * del paràgraf aproximadament al 36% de la vista.
     *
     * No el centrem exactament: així queda més text
     * disponible per sota, que és cap on avança la veu.
     */
    const desiredBlockTop =
      containerRect.top +
      containerRect.height * 0.36;

    const scrollDifference =
      blockTop - desiredBlockTop;

    const maximumScrollTop = Math.max(
      0,
      container.scrollHeight -
        container.clientHeight
    );

    const targetScrollTop = Math.min(
      maximumScrollTop,
      Math.max(
        0,
        container.scrollTop +
          scrollDifference
      )
    );

    markNavigation();
    animateNarrationScroll(
      container,
      targetScrollTop
    );

    return;
  }

  /*
   * VISTA PAGINADA
   *
   * En aquest mode continuem navegant mitjançant
   * el CFI d’EPUB.js, sense scrollIntoView.
   */
  const cfi =
    getNarrationBlockCfi(block);

  if (!cfi) {
    return;
  }

  try {
    markNavigation();
    await rendition.display(cfi);
  } catch (error) {
    console.warn(
      'No s’ha pogut mostrar el fragment narrat.',
      error
    );
  }
};

  const updateNarrationProgress = () => {
    const blocks = ttsBlocksRef.current;
    if (blocks.length === 0) {
      setTtsProgress(0);
      return;
    }
    const block = blocks[ttsBlockIndexRef.current];
    const within = block ? ttsCharIndexRef.current / Math.max(1, block.text.length) : 0;
    setTtsProgress(clamp((ttsBlockIndexRef.current + within) / blocks.length));
  };

  const prepareNarration = (forceStart = false): boolean => {
    const content = currentContents(renditionRef.current, currentHrefRef.current);
    const document = content?.document as Document | undefined;
    if (!document) return false;
    const blocks = buildNarrationBlocks(document);
    if (blocks.length === 0) return false;
    ttsBlocksRef.current = blocks;
    ttsHrefRef.current = currentHrefRef.current;

    const saved = record?.narrationPosition;
    if (!forceStart && saved && normalizeHref(saved.href) === normalizeHref(currentHrefRef.current)) {
      ttsBlockIndexRef.current = Math.min(saved.blockIndex, blocks.length - 1);
      ttsCharIndexRef.current = Math.min(saved.charIndex, blocks[ttsBlockIndexRef.current]?.text.length ?? 0);
    } else {
      ttsBlockIndexRef.current = 0;
      ttsCharIndexRef.current = 0;
    }
    updateNarrationProgress();
    return true;
  };

  const advanceNarrationChapter = async (generation: number) => {
    const book = epubBookRef.current as any;
    const rendition = renditionRef.current;
    const section = book?.spine?.get?.(currentHrefRef.current);
    const nextSection = section?.next?.();
    if (!rendition || !nextSection?.href || generation !== ttsGenerationRef.current) {
      setNarrationState('idle');
      setTtsProgress(1);
      persistNarrationPosition(true);
      return;
    }
    markNavigation();
    await rendition.display(nextSection.href);
    currentHrefRef.current = nextSection.href;
    await new Promise((resolve) => window.setTimeout(resolve, 180));
    if (generation !== ttsGenerationRef.current || ttsStateRef.current !== 'playing') return;
    if (!prepareNarration(true)) {
      setNarrationState('idle');
      return;
    }
    void speakNarrationBlock(generation);
  };

const speakNarrationBlock = async (
  generation: number
): Promise<void> => {
  if (
    !ttsSupported ||
    generation !== ttsGenerationRef.current ||
    ttsStateRef.current !== 'playing'
  ) {
    return;
  }

  const blocks = ttsBlocksRef.current;
  const index = ttsBlockIndexRef.current;

  if (index >= blocks.length) {
    await advanceNarrationChapter(generation);
    return;
  }

  const block = blocks[index];

  if (!block) {
    return;
  }

  const startOffset = Math.min(
    ttsCharIndexRef.current,
    block.text.length
  );

  if (startOffset >= block.text.length) {
    ttsBlockIndexRef.current += 1;
    ttsCharIndexRef.current = 0;

    await speakNarrationBlock(generation);
    return;
  }

  /*
   * Abans de començar a parlar, situem EPUB.js
   * a la pàgina que conté el fragment.
   */
  await keepNarrationBlockVisible(block);

  /*
   * Durant el canvi de pàgina l'usuari podria haver
   * aturat o substituït la narració.
   */
  if (
    generation !== ttsGenerationRef.current ||
    ttsStateRef.current !== 'playing'
  ) {
    return;
  }

  const utterance = new SpeechSynthesisUtterance(
    block.text.slice(startOffset)
  );

  const selectedVoice = voices.find(
    (voice) =>
      voice.voiceURI ===
      preferencesRef.current.ttsVoiceURI
  );

  if (selectedVoice) {
    utterance.voice = selectedVoice;
  }

  utterance.rate =
    preferencesRef.current.ttsRate;

  utterance.volume =
    preferencesRef.current.ttsVolume;

  utterance.pitch =
    preferencesRef.current.ttsPitch;

  ttsUtteranceRef.current = utterance;

  utterance.onstart = () => {
    if (
      generation !== ttsGenerationRef.current
    ) {
      return;
    }

    highlightNarration(
      block,
      startOffset,
      preferencesRef.current.cursorGranularity,
      preferencesRef.current.cursorEnabled
    );
  };

  utterance.onboundary = (event) => {
    if (
      generation !== ttsGenerationRef.current
    ) {
      return;
    }

    ttsCharIndexRef.current = Math.min(
      block.text.length,
      startOffset + event.charIndex
    );

    updateNarrationProgress();

    highlightNarration(
      block,
      ttsCharIndexRef.current,
      preferencesRef.current.cursorGranularity,
      preferencesRef.current.cursorEnabled
    );

    persistNarrationPosition();
  };

  utterance.onend = () => {
    if (
      generation !== ttsGenerationRef.current ||
      ttsStateRef.current !== 'playing'
    ) {
      return;
    }

    clearNarrationHighlight(
      block.element.ownerDocument
    );

    ttsBlockIndexRef.current += 1;
    ttsCharIndexRef.current = 0;

    updateNarrationProgress();
    persistNarrationPosition();

    void speakNarrationBlock(generation);
  };

  utterance.onerror = (event) => {
    if (
      generation !== ttsGenerationRef.current
    ) {
      return;
    }

    if (
      event.error !== 'canceled' &&
      event.error !== 'interrupted'
    ) {
      console.error(
        'Error de síntesi de veu:',
        event.error
      );

      setNarrationState('idle');

      addToast(
        'La veu del navegador ha interromput la lectura.',
        'warning'
      );
    }
  };

  window.speechSynthesis.speak(utterance);
};

  const playPauseNarration = () => {
    if (!ttsSupported) return;
    if (ttsStateRef.current === 'playing') {
      cancelNarrationScrollAnimation();
      window.speechSynthesis.pause();
      setNarrationState('paused');
      persistNarrationPosition(true);
      return;
    }
    if (ttsStateRef.current === 'paused') {
      window.speechSynthesis.resume();
      setNarrationState('playing');
      return;
    }

    if (
      ttsBlocksRef.current.length === 0 ||
      normalizeHref(ttsHrefRef.current) !== normalizeHref(currentHrefRef.current)
    ) {
      if (!prepareNarration(false)) {
        addToast('No s’ha trobat text llegible al capítol actual.', 'warning');
        return;
      }
    }
    const generation = ttsGenerationRef.current + 1;
    ttsGenerationRef.current = generation;
    window.speechSynthesis.cancel();
    setNarrationState('playing');
    speakNarrationBlock(generation);
  };

const stopNarration = () => {
  if (!ttsSupported) {
    return;
  }

  cancelNarrationScrollAnimation();

  ttsGenerationRef.current += 1;
  window.speechSynthesis.cancel();

  setNarrationState('idle');

  const content = currentContents(
    renditionRef.current,
    ttsHrefRef.current
  );

  clearNarrationHighlight(
    content?.document
  );

  persistNarrationPosition(true);
};

  useEffect(() => {
    const flush = () => flushNarrationPosition();
    const onVisibility = () => {if(document.hidden)flush();};
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('pagehide',flush);
    return () => {
      document.removeEventListener('visibilitychange',onVisibility);
      window.removeEventListener('pagehide',flush);
      flush();
      if (ttsSupported) window.speechSynthesis.cancel();
    };
  }, [ttsSupported]);

  const toggleFullscreen = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await readerRootRef.current?.requestFullscreen();
  };

  const cycleTheme = () => {
    const order: ReaderPreferences['theme'][] = ['light', 'dark', 'sepia'];
    const index = order.indexOf(preferencesRef.current.theme);
    updatePreference('theme', order[(index + 1) % order.length] ?? 'light');
  };

  keyboardHandlerRef.current = (event: KeyboardEvent) => {
    if (isTypingTarget(event.target)) return;
    if (keyMatches(appSettings, 'close', event.key)) {
      if (panel) setPanel(null);
      else if (focusMode) setFocusMode(false);
      else if (document.fullscreenElement) void document.exitFullscreen();
      return;
    }
    if (keyMatches(appSettings, 'nextPage', event.key)) {
      event.preventDefault();
      nextPage();
    } else if (keyMatches(appSettings, 'previousPage', event.key)) {
      event.preventDefault();
      previousPage();
    } else if (keyMatches(appSettings, 'scrollUp', event.key) && preferencesRef.current.flow === 'scrolled') {
      event.preventDefault();
      scrollVertically(-1);
    } else if (keyMatches(appSettings, 'scrollDown', event.key) && preferencesRef.current.flow === 'scrolled') {
      event.preventDefault();
      scrollVertically(1);
    } else if (keyMatches(appSettings, 'bookmark', event.key)) {
      event.preventDefault();
      void toggleBookmark();
    } else if (keyMatches(appSettings, 'search', event.key)) {
      event.preventDefault();
      setPanel('search');
    } else if (keyMatches(appSettings, 'ttsPlayPause', event.key)) {
      event.preventDefault();
      playPauseNarration();
    } else if (keyMatches(appSettings, 'ttsStop', event.key)) {
      event.preventDefault();
      stopNarration();
    } else if (keyMatches(appSettings, 'toggleCursor', event.key)) {
      event.preventDefault();
      updatePreference('cursorEnabled', !preferencesRef.current.cursorEnabled);
    } else if (keyMatches(appSettings, 'openAppearance', event.key)) {
      event.preventDefault();
      setPanel('appearance');
    } else if (keyMatches(appSettings, 'openToc', event.key)) {
      event.preventDefault();
      setPanel('toc');
    } else if (keyMatches(appSettings, 'fontIncrease', event.key)) {
      event.preventDefault();
      updatePreference('fontSize', Math.min(190, preferencesRef.current.fontSize + 5));
    } else if (keyMatches(appSettings, 'fontDecrease', event.key)) {
      event.preventDefault();
      updatePreference('fontSize', Math.max(70, preferencesRef.current.fontSize - 5));
    } else if (keyMatches(appSettings, 'cycleTheme', event.key)) {
      event.preventDefault();
      cycleTheme();
    }
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => keyboardHandlerRef.current(event);
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  const copySelection = async () => {
    try {
      await navigator.clipboard.writeText(selectedText);
      addToast('S’ha copiat el text seleccionat.');
    } catch {
      const area = document.createElement('textarea');
      area.value = selectedText;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      addToast('S’ha copiat el text seleccionat.');
    }
  };

  const openDictionary = () => {
    const query = selectedText.trim().slice(0, 300);
    window.open(`https://ca.wiktionary.org/w/index.php?search=${encodeURIComponent(query)}`, '_blank', 'noopener,noreferrer');
  };

  const openTranslation = () => {
    const text = selectedText.trim().slice(0, 5_000);
    window.open(
      `https://translate.google.com/?sl=auto&tl=${encodeURIComponent(preferences.translationLanguage)}&text=${encodeURIComponent(text)}&op=translate`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const panelTitle = panel === 'toc' ? 'Índex' : panel === 'search' ? 'Cerca' : panel === 'appearance' ? 'Personalització' : panel === 'voice' ? 'Lectura en veu alta' : '';
  const bookmarkAtCurrentPosition = Boolean(record?.bookmarkCfi&&(ribbonTop!==undefined||(currentCfi&&record.bookmarkCfi===currentCfi)));
  const percentage = Math.round(progress * 100);
  const chapterRemainingLabel = formatRemainingReadingTime(chapterRemainingMinutes);
  const chapterRemainingTitle = readingSpeedWpm
    ? `Estimació personalitzada segons la teva velocitat recent: ${Math.round(readingSpeedWpm)} paraules/min.`
    : 'Estimació inicial. Després de passar algunes pàgines s’ajustarà a la teva velocitat real de lectura.';
  const shellThemeClass = `reader-theme--${preferences.theme}`;

  if (record === null) {
    return <div className="reader-loading-page"><div className="spinner" /><p>Carregant el llibre…</p></div>;
  }
  if (record === undefined) {
    return <div className="reader-loading-page"><p>El llibre ja no existeix.</p><button className="button button--primary" type="button" onClick={onBack}>Torna a la biblioteca</button></div>;
  }

  return (
    <div ref={readerRootRef} className={`reader-shell ${shellThemeClass}${focusMode ? ' is-focus-mode' : ''}`}>
      <header className="reader-header">
        <button className="reader-back" type="button" onClick={onBack} aria-label="Torna a la biblioteca" title="Torna a la biblioteca"><ArchiveMark/><span>Biblioteca</span></button>
        <div className="reader-title"><BookCover blob={record.coverBlob} title={record.title}/><div><strong>{record.title}</strong><span>{chapterLabel || record.author}</span></div></div>
        <nav className="reader-toolbar" aria-label="Controls del lector">
          <button className={`icon-button${panel === 'toc' ? ' is-active' : ''}`} type="button" onClick={() => togglePanel('toc')} aria-label="Índex" title="Índex (I)"><Icon name="toc"/></button>
          <button className={`icon-button${panel === 'search' ? ' is-active' : ''}`} type="button" onClick={() => togglePanel('search')} aria-label="Cerca" title="Cerca (F)"><Icon name="search"/></button>
          <button className={`icon-button${bookmarkAtCurrentPosition ? ' is-active' : ''}`} type="button" onClick={() => void toggleBookmark()} aria-label="Desa el punt de llibre" title="Punt de llibre (B)"><Icon name={bookmarkAtCurrentPosition ? 'bookmark-filled' : 'bookmark'}/></button>
          {record.bookmarkCfi ? <button className="text-control bookmark-jump" type="button" onClick={() => void goToBookmark()} title="Ves al punt de llibre" aria-label="Ves al punt de llibre"><Icon name="chevron-right" size={16}/><span>Punt</span></button> : null}
          <span className="toolbar-separator"/>
          <AmbientButton/>
          <button className={`icon-button reader-aa${panel === 'appearance' ? ' is-active' : ''}`} type="button" onClick={() => togglePanel('appearance')} aria-label="Personalització" title="Personalització (M)">Aa</button>
          <button className={`icon-button${focusMode ? ' is-active' : ''}`} type="button" onClick={() => setFocusMode(current => !current)} aria-label="Mode de concentració" title="Mode de concentració"><Icon name="focus"/></button>
          <button className={`icon-button reader-fullscreen${isFullscreen ? ' is-active' : ''}`} type="button" onClick={() => void toggleFullscreen()} aria-label="Pantalla completa" title="Pantalla completa"><Icon name="fullscreen"/></button>
        </nav>
      </header>

      {panel ? (
        <aside className="reader-side-panel" aria-label={panelTitle}>
          <header><div><p className="reader-panel-kicker">EL TEU ESPAI DE LECTURA</p><h2>{panelTitle}</h2></div><button className="icon-button" type="button" onClick={() => setPanel(null)} aria-label="Tanca"><Icon name="close" /></button></header>
          {panel === 'toc' ? (
            <ReaderTocPanel
              items={toc}
              currentHref={currentHref}
              onSelect={(href) => {markNavigation();void renditionRef.current?.display(href);}}
              onPreviousChapter={() => void navigateChapter('previous')}
              onNextChapter={() => void navigateChapter('next')}
            />
          ) : null}
          {panel === 'search' ? (
            <ReaderSearchPanel
              query={searchQuery}
              results={searchResults}
              busy={searchBusy}
              activeIndex={Math.max(0, activeSearchIndex)}
              onQueryChange={setSearchQuery}
              onSearch={() => void performSearch()}
              onSelect={(result, index) => void selectSearchResult(result, index)}
              onPrevious={() => moveSearchResult(-1)}
              onNext={() => moveSearchResult(1)}
            />
          ) : null}
          {panel === 'appearance' ? (
            <ReaderAppearancePanel
              preferences={preferences}
              scope={scope}
              hasBookOverrides={Boolean(bookSettings && Object.keys(bookSettings.reader).length > 0)}
              onScopeChange={changeScope}
              onChange={updatePreference}
              onResetBook={() => void resetBookPreferences()}
            />
          ) : null}
          {panel === 'voice' ? (
            <ReaderVoicePanel
              preferences={preferences}
              voices={voices}
              state={ttsState}
              progress={ttsProgress}
              supported={ttsSupported}
              onPlayPause={playPauseNarration}
              onStop={stopNarration}
              onChange={updatePreference}
            />
          ) : null}
        </aside>
      ) : null}

      <main className={`reader-stage${panel ? ' has-panel' : ''}${preferences.flow === 'scrolled' ? ' is-scrolled' : ''}`}>
        <Firelight reader/>
        {preferences.flow === 'paginated' ? (
          <>
            <button className="page-arrow page-arrow--previous" type="button" onClick={previousPage} aria-label="Pàgina anterior"><Icon name="chevron-left" size={30} /></button>
            <button className="page-arrow page-arrow--next" type="button" onClick={nextPage} aria-label="Pàgina següent"><Icon name="chevron-right" size={30} /></button>
          </>
        ) : null}
        {remoteAhead && !focusMode && <div className="archive-reading-conflict" role="status"><Icon name="warning" size={18}/><span>Un altre dispositiu té un punt més recent. Reobre el llibre per reprendre’l, o continua llegint aquí.</span><button type="button" onClick={onBack}>Biblioteca</button></div>}
        <div ref={paperRef} className="reader-paper">
          <span className="reader-fire-edge" aria-hidden="true"/>
          <div className="reader-paper-header"><span>{record.title}</span><span>{chapterLabel||record.author}</span></div>
          <div ref={viewerRef} className="epub-viewer"/>
          {pageTurn&&preferences.flow==='paginated'&&<span key={pageTurn.id} className={`page-turn-light page-turn--${pageTurn.direction}`} aria-hidden="true"/>}
          <div className="reader-paper-footer"><span>{preferences.flow==='scrolled'?'Lectura contínua':'Lectura paginada'}</span><span>{percentage}%</span></div>
          {ribbonTop!==undefined&&record.bookmarkCfi&&<button key={record.bookmarkCfi} className={`physical-bookmark${placingRibbon?' is-placing':''}${(paperRef.current?.clientHeight??0)-ribbonTop<90?' is-upward':''}`} style={{top:ribbonTop}} onClick={()=>void removeBookmark()} aria-label="Retira el punt de llibre" title="Retira el punt de llibre"><img src={ribbonImage} alt="Punt de llibre de roba granat"/></button>}
        </div>
        {loadingMessage ? <div className="reader-loading-overlay"><div className="spinner" /><p>{loadingMessage}</p></div> : null}
        {readerError ? (
          <div className="reader-error"><Icon name="warning" size={36} /><h2>No s’ha pogut obrir el llibre</h2><p>{readerError}</p><button className="button button--primary" type="button" onClick={() => setReaderGeneration((value) => value + 1)}>Torna-ho a provar</button></div>
        ) : null}
      </main>

      <footer className="reader-footer">
        <div className="reader-transport" aria-label="Lectura en veu alta">
          <button className="reader-listen" type="button" onClick={playPauseNarration} aria-label={ttsState === 'playing' ? 'Pausa la veu' : 'Reprodueix la veu'} title="Veu (P)"><Icon name={ttsState === 'playing' ? 'pause' : 'play'} size={18}/></button>
          <div className="transport-label"><strong>{ttsState === 'playing' ? 'Reproduint' : ttsState === 'paused' ? 'En pausa' : 'Escolta'}</strong><small>Lectura en veu alta</small></div>
          {ttsState !== 'idle' ? <button className="icon-button" type="button" onClick={stopNarration} aria-label="Atura la veu" title="Atura (S)"><Icon name="stop" size={18}/></button> : null}
          <button className={`icon-button${panel === 'voice' ? ' is-active' : ''}`} type="button" onClick={() => togglePanel('voice')} aria-label="Opcions de veu" title="Opcions de veu"><Icon name="speaker" size={20}/></button>
        </div>
        <div className="reader-position"><div className="position-label"><span className="reader-percentage">{percentage}% llegit{sync.result.kind==='offline'?' · Offline':''}</span><span className="reader-reading-time" title={chapterRemainingTitle}>{chapterRemainingLabel}</span></div>
        <input
          className="reader-progress-slider"
          type="range"
          min="0"
          max="100"
          step="1"
          value={seekPercent}
          disabled={!locationsReady}
          onChange={(event) => setSeekPercent(Number(event.target.value))}
          onPointerUp={() => void goToPercentage(seekPercent)}
          onKeyUp={() => void goToPercentage(seekPercent)}
          aria-label="Progrés del llibre"
          title={locationsReady ? 'Progrés del llibre' : 'Preparant el mapa de progrés…'}
        />
        </div>
        <label className="percentage-input">
          <span>Ves a</span>
          <input
            type="number"
            min="0"
            max="100"
            value={seekPercent}
            disabled={!locationsReady}
            onChange={(event) => setSeekPercent(clamp(Number(event.target.value), 0, 100))}
            onBlur={() => void goToPercentage(seekPercent)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void goToPercentage(seekPercent);
              }
            }}
          />
          <span>%</span>
        </label>
      </footer>

      {selectedText ? (
        <div className="selection-toolbar">
          <span title={selectedText}>{selectedText.length > 70 ? `${selectedText.slice(0, 70)}…` : selectedText}</span>
          {selectedCfiRef.current&&<button type="button" onClick={()=>void placeSelectionBookmark()}><Icon name="bookmark" size={17}/>Marca aquí</button>}
          <button type="button" onClick={() => void copySelection()}><Icon name="copy" size={17} /> Copia</button>
          <button type="button" onClick={openDictionary}><Icon name="dictionary" size={17} /> Diccionari</button>
          <button type="button" onClick={openTranslation}><Icon name="translate" size={17} /> Tradueix</button>
          <button className="icon-button" type="button" onClick={() => setSelectedText('')} aria-label="Tanca"><Icon name="close" size={16} /></button>
        </div>
      ) : null}

      {focusMode ? (
        <button className="focus-exit" type="button" onClick={() => setFocusMode(false)}>Surt del mode de concentració</button>
      ) : null}
    </div>
  );
}
