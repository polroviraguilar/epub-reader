import { startCloudSync, requestCloudSync } from './cloud/useLibrarySync';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LibraryPage } from './components/LibraryPage';
import { BookAccess } from './components/BookAccess';
import { StatsPage } from './components/StatsPage';
import { ToastHost } from './components/ToastHost';
import {BookJourney,type JourneyBook} from './components/BookJourney';
import {keepJourney,shouldAnimateJourney} from './utils/journey';
import type { ToastMessage } from './types';
import { createId } from './utils/id';

type Screen = 'library' | 'stats';

function routeFromHash(): { screen: Screen; bookId?: string } {
  const match = window.location.hash.match(/^#\/book\/(.+)$/);
  if (match?.[1]) return { screen: 'library', bookId: decodeURIComponent(match[1]) };
  if (window.location.hash === '#/stats') return { screen: 'stats' };
  return { screen: 'library' };
}

export default function App() {
  const initialRoute = routeFromHash();
  const [screen, setScreen] = useState<Screen>(initialRoute.screen);
  const [bookId, setBookId] = useState<string | undefined>(initialRoute.bookId);
  const [resumeBookmark,setResumeBookmark]=useState(false);
  const journeyFocus=useRef<HTMLElement|null>(null);
  const [journey,setJourney] = useState<JourneyBook|null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const storage = navigator.storage;
    if (!storage?.persist || !storage.persisted) return;

    void storage
      .persisted()
      .then((persisted) => (persisted ? true : storage.persist()))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const handler = () => {
      const route = routeFromHash();
      setScreen(route.screen);
      setBookId(route.bookId);
      setJourney(current=>keepJourney(current,route.bookId));
    };
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);

  const addToast = useCallback((text: string, kind: ToastMessage['kind'] = 'success') => {
    const id = createId('toast');
    setToasts((current) => [...current, { id, text, kind }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 5_000);
  }, []);

  useEffect(startCloudSync, []);
  useEffect(() => { requestCloudSync(); }, [screen, bookId]);

  const enterBook = useCallback((id:string) => {
    window.location.hash = `#/book/${encodeURIComponent(id)}`;
  },[]);
  const finishJourney=useCallback(()=>{journeyFocus.current=null;setJourney(null);},[]);
  const cancelJourney=useCallback(()=>{
    const previous=journeyFocus.current;journeyFocus.current=null;setJourney(null);
    if(previous?.isConnected)requestAnimationFrame(()=>previous.focus({preventScroll:true}));
  },[]);
  const openBook = (id:string,book?:JourneyBook,bookmark=false) => {
    if(journey)return;
    setResumeBookmark(bookmark);
    if(book&&shouldAnimateJourney(true,window.matchMedia('(prefers-reduced-motion: reduce)').matches)){
      journeyFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
      setJourney({id,title:book.title,author:book.author,coverBlob:book.coverBlob});
    }else enterBook(id);
  };

  const openStats = () => {
    window.location.hash = '#/stats';
  };

  const backToLibrary = () => {
    window.location.hash = '#/library';
  };

  return (
    <>
      <div className="archive-route" inert={!!journey}>
      {bookId ? (
        <BookAccess key={bookId} bookId={bookId} resumeBookmark={resumeBookmark} onBack={backToLibrary} addToast={addToast} />
      ) : screen === 'stats' ? (
        <StatsPage onBack={backToLibrary} onOpenBook={openBook} />
      ) : (
        <LibraryPage onOpenBook={openBook} onOpenStats={openStats} addToast={addToast} />
      )}
      </div>
      {journey&&<BookJourney key={journey.id} book={journey} onEnter={enterBook} onFinish={finishJourney} onCancel={cancelJourney}/>}
      <ToastHost
        toasts={toasts}
        onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))}
      />
    </>
  );
}
