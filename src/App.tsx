import { syncOrganization } from './cloud/organization';
import { ORGANIZATION_CHANGED_EVENT } from './cloud/organizationLocal';
import { syncStats } from './cloud/stats';
import { CLOUD_AUTH_EVENT } from './cloud/auth';
import { useCallback, useEffect, useState } from 'react';
import { LibraryPage } from './components/LibraryPage';
import { BookAccess } from './components/BookAccess';
import { StatsPage } from './components/StatsPage';
import { ToastHost } from './components/ToastHost';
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

  useEffect(() => {
    const refresh = () => { void syncStats().catch(() => undefined); };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener(CLOUD_AUTH_EVENT, refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); window.removeEventListener(CLOUD_AUTH_EVENT, refresh); };
  }, [screen, bookId]);

  useEffect(() => {
    // LibraryPage already synchronizes organization as part of its catalogue.
    if (!bookId && screen === 'library') return;
    let timer: number | undefined;
    const refresh = () => { void syncOrganization(); };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 1200);
    };
    refresh();
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener(ORGANIZATION_CHANGED_EVENT, schedule);
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener(CLOUD_AUTH_EVENT, refresh);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener(ORGANIZATION_CHANGED_EVENT, schedule);
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener(CLOUD_AUTH_EVENT, refresh);
    };
  }, [screen, bookId]);

  const openBook = (id: string) => {
    window.location.hash = `#/book/${encodeURIComponent(id)}`;
  };

  const openStats = () => {
    window.location.hash = '#/stats';
  };

  const backToLibrary = () => {
    window.location.hash = '#/library';
  };

  return (
    <>
      {bookId ? (
        <BookAccess key={bookId} bookId={bookId} onBack={backToLibrary} addToast={addToast} />
      ) : screen === 'stats' ? (
        <StatsPage onBack={backToLibrary} onOpenBook={openBook} />
      ) : (
        <LibraryPage onOpenBook={openBook} onOpenStats={openStats} addToast={addToast} />
      )}
      <ToastHost
        toasts={toasts}
        onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))}
      />
    </>
  );
}
