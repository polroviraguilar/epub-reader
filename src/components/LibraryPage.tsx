import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, ensureAppSettings } from '../db';
import type { BookRecord, LibraryView, ReadingStatus, SortKey, ToastMessage } from '../types';
import { importEpubFiles } from '../utils/importBooks';
import { formatDate } from '../utils/time';
import { BackupModal } from './BackupModal';
import { BookCard } from './BookCard';
import { BookCover } from './BookCover';
import { ProgressBar } from './ProgressBar';
import { BookEditorModal } from './BookEditorModal';
import { BookRow } from './BookRow';
import { CollectionManagerModal } from './CollectionManagerModal';
import { Icon } from './Icon';
import { CloudAccount } from './CloudAccount';
import { hasCloudSession } from '../cloud/auth';
import { ensureLocalEpub } from '../cloud/library';
import { toggleFavorite } from '../cloud/organizationLocal';
import { bookKey } from '../cloud/organizationModel';
import { useLibrarySync } from '../cloud/useLibrarySync';
import { Modal } from './Modal';
import { ShortcutEditorModal } from './ShortcutEditorModal';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface LibraryPageProps {
  onOpenBook: (bookId: string) => void;
  onOpenStats: () => void;
  addToast: (text: string, kind?: ToastMessage['kind']) => void;
}

type StatusFilter = 'all' | ReadingStatus;

export function LibraryPage({ onOpenBook, onOpenStats, addToast }: LibraryPageProps) {
  const sync = useLibrarySync();
  const books = useLiveQuery(() => db.books.toArray(), [], []);
  const collections = useLiveQuery(() => db.collections.orderBy('name').toArray(), [], []);
  const settings = useLiveQuery(async () => (await db.settings.get('global')) ?? ensureAppSettings(), []);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [offlineOnly,setOfflineOnly]=useState(false);
  const [downloading,setDownloading]=useState<Set<string>>(new Set());
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [collectionFilter, setCollectionFilter] = useState('all');
  useEffect(() => {
    if (collectionFilter !== 'all' && !collections.some(c => c.id === collectionFilter)) setCollectionFilter('all');
  }, [collections, collectionFilter]);
  const [sortKey, setSortKey] = useState<SortKey>('lastReadAt');
  const [sortAscending, setSortAscending] = useState(false);
  const [view, setView] = useState<LibraryView>('grid');
  const [isDragging, setIsDragging] = useState(false);
  const [importState, setImportState] = useState<{ completed: number; total: number; fileName: string }>();
  const [editingBook, setEditingBook] = useState<BookRecord>();
  const [deletingBook, setDeletingBook] = useState<BookRecord>();
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent>();

  useEffect(() => {
    if (settings?.libraryView) setView(settings.libraryView);
  }, [settings?.libraryView]);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const visibleBooks = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('ca');
    const collator = new Intl.Collator('ca', { sensitivity: 'base', numeric: true });
    const filtered = books.filter((book) => {
      if (
        normalizedQuery &&
        !book.title.toLocaleLowerCase('ca').includes(normalizedQuery) &&
        !book.author.toLocaleLowerCase('ca').includes(normalizedQuery) &&
        !book.tags.some(tag => tag.toLocaleLowerCase('ca').includes(normalizedQuery))
      ) {
        return false;
      }
      if (statusFilter !== 'all' && book.status !== statusFilter) return false;
      if (offlineOnly && !book.fileBlob.size) return false;
      if (favoritesOnly && !book.favorite) return false;
      if (collectionFilter !== 'all' && !book.collectionIds.includes(collectionFilter)) return false;
      return true;
    });

    return filtered.sort((left, right) => {
      let result = 0;
      if (sortKey === 'title' || sortKey === 'author') {
        result = collator.compare(left[sortKey], right[sortKey]);
      } else {
        const leftValue = left[sortKey] ?? 0;
        const rightValue = right[sortKey] ?? 0;
        result = Number(leftValue) - Number(rightValue);
      }
      return sortAscending ? result : -result;
    });
  }, [books, collectionFilter, favoritesOnly, offlineOnly, query, sortAscending, sortKey, statusFilter]);

  const resumeBook = useMemo(() => books.filter(book => book.status === 'reading').sort((a,b) => (b.lastReadAt ?? b.importedAt) - (a.lastReadAt ?? a.importedAt))[0], [books]);
  const featuredBook = resumeBook ?? [...books].sort((a,b) => b.importedAt - a.importedAt)[0];
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!toolsOpen) return;
    const outside = (event: PointerEvent) => {
      if (!toolsRef.current?.contains(event.target as Node)) setToolsOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setToolsOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [toolsOpen]);

  const downloadForOffline=async (book:BookRecord)=>{
    setDownloading(current=>new Set(current).add(book.id));
    try {await ensureLocalEpub(book.id);addToast('Llibre descarregat. Ja el pots llegir sense connexió.');}
    catch(e){addToast(e instanceof Error?e.message:'No s’ha pogut descarregar el llibre.','error');}
    finally{setDownloading(current=>{const next=new Set(current);next.delete(book.id);return next;});}
  };
  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setImportState({ completed: 0, total: files.length, fileName: files[0]?.name ?? '' });
    const summary = await importEpubFiles(files, (completed, total, fileName) => {
      setImportState({ completed, total, fileName });
    });
    setImportState(undefined);
    sync.refresh();

    if (summary.imported > 0) {
      addToast(`${summary.imported} ${summary.imported === 1 ? 'llibre importat' : 'llibres importats'}.`);
    }
    if (summary.duplicates.length > 0) {
      addToast(
        `${summary.duplicates.length} ${summary.duplicates.length === 1 ? 'duplicat omès' : 'duplicats omesos'}.`,
        'warning'
      );
    }
    if (summary.invalid.length > 0) {
      addToast(
        `No s’han pogut importar: ${summary.invalid.slice(0, 3).join(', ')}${summary.invalid.length > 3 ? '…' : ''}`,
        'error'
      );
    }
  };

  const deleteBook = async () => {
    if (!deletingBook) return;
    if (deletingBook.cloudSynced || hasCloudSession() || sync.busy) {
      addToast('L’eliminació de llibres al núvol es protegirà fins que el progrés i les estadístiques estiguin sincronitzats.', 'warning');
      setDeletingBook(undefined); return;
    }
    await db.transaction('rw', [db.books, db.bookSettings, db.sessions, db.organization], async () => {
      await db.books.delete(deletingBook.id);
      await db.bookSettings.delete(deletingBook.id);
      await db.sessions.where('bookId').equals(deletingBook.id).delete();
      await db.organization.bulkDelete((['favorite','tags','membership','bookmark'] as const).map(field=>bookKey(deletingBook.hash,field)));
    });
    addToast(`S’ha eliminat «${deletingBook.title}».`);
    setDeletingBook(undefined);
  };

  const changeView = async (nextView: LibraryView) => {
    setView(nextView);
    await db.settings.update('global', { libraryView: nextView });
  };

  const install = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') addToast('S’ha iniciat la instal·lació de l’aplicació.');
    setInstallPrompt(undefined);
  };

  return (
    <div
      className="app-shell folio-library"
      onDragEnter={(event) => {
        event.preventDefault();
        dragDepth.current += 1;
        setIsDragging(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        event.preventDefault();
        dragDepth.current -= 1;
        if (dragDepth.current <= 0) {
          dragDepth.current = 0;
          setIsDragging(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current = 0;
        setIsDragging(false);
        void handleFiles(event.dataTransfer.files);
      }}
    >
      <aside className="folio-rail" aria-label="Navegació de la biblioteca">
        <button className="folio-brand" type="button" onClick={() => {setOfflineOnly(false);setQuery(''); setStatusFilter('all'); setFavoritesOnly(false); setCollectionFilter('all'); window.scrollTo({top:0,behavior:'smooth'});}} aria-label="Folio, biblioteca">
          <span className="folio-mark" aria-hidden="true"><i/><i/><i/></span><span className="folio-wordmark">folio<span>.</span><small>LECTOR EPUB</small></span>
        </button>
        <div className="rail-nav">
          <p className="rail-caption">Biblioteca</p>
          <button type="button" className={`rail-link${!offlineOnly && !favoritesOnly && statusFilter === 'all' && collectionFilter === 'all' ? ' is-active' : ''}`} onClick={() => {setOfflineOnly(false);setFavoritesOnly(false);setStatusFilter('all');setCollectionFilter('all');setQuery('');}}><Icon name="library"/><span>Tots els llibres</span><small>{books.length}</small></button>
          <button type="button" className={`rail-link${!offlineOnly && !favoritesOnly && statusFilter === 'reading' ? ' is-active' : ''}`} onClick={() => {setOfflineOnly(false);setFavoritesOnly(false);setStatusFilter('reading');setCollectionFilter('all');setQuery('');}}><Icon name="book"/><span>En lectura</span></button>
          <button type="button" className={`rail-link${!offlineOnly && favoritesOnly ? ' is-active' : ''}`} onClick={() => {setOfflineOnly(false);setFavoritesOnly(true);setStatusFilter('all');setCollectionFilter('all');setQuery('');}}><Icon name="heart"/><span>Favorits</span></button>
          <button type="button" className={`rail-link${!offlineOnly && !favoritesOnly && statusFilter === 'finished' ? ' is-active' : ''}`} onClick={() => {setOfflineOnly(false);setFavoritesOnly(false);setStatusFilter('finished');setCollectionFilter('all');setQuery('');}}><Icon name="check"/><span>Acabats</span></button>
          <button type="button" className={`rail-link${offlineOnly?' is-active':''}`} onClick={()=>{setOfflineOnly(true);setFavoritesOnly(false);setStatusFilter('all');setCollectionFilter('all');setQuery('');}}><Icon name="download"/><span>Sense connexió</span><small>{books.filter(b=>b.fileBlob.size>0).length}</small></button>
          <button type="button" className="rail-link" onClick={onOpenStats}><Icon name="stats"/><span>Estadístiques</span></button>
        </div>
        <div className="rail-collections">
          <div className="rail-caption rail-collection-heading">Col·leccions <button className="icon-button" type="button" onClick={() => setCollectionsOpen(true)} title="Gestiona col·leccions" aria-label="Gestiona col·leccions"><Icon name="plus" size={17}/></button></div>
          {collections.map(c => <button key={c.id} type="button" className={`rail-link${collectionFilter === c.id ? ' is-active' : ''}`} onClick={() => {setOfflineOnly(false);setCollectionFilter(c.id);setStatusFilter('all');setFavoritesOnly(false);setQuery('');}}><Icon name="folder" size={18}/><span>{c.name}</span></button>)}
          {collections.length === 0 && <button className="rail-link rail-empty" type="button" onClick={() => setCollectionsOpen(true)}><Icon name="plus" size={17}/><span>Nova col·lecció</span></button>}
        </div>
        <div className="rail-foot"><span className="rail-dot"/><div><strong>Biblioteca privada</strong><small>{sync.busy ? 'Sincronitzant…' : sync.result.kind === 'local' ? 'Mode local · V3' : sync.result.kind === 'ready' ? 'Biblioteca al núvol' : sync.result.kind === 'offline' ? 'Sense connexió' : 'Sincronització pendent'}</small></div></div>
      </aside>
      <header className="app-header folio-topbar">
        <div className="topbar-context"><span>El teu espai</span><Icon name="chevron-right" size={15}/><strong>Biblioteca</strong></div>
        <nav className="header-actions" aria-label="Accions principals">
          <CloudAccount/>
          {installPrompt ? <button className="button button--ghost" type="button" onClick={() => void install()} title="Instal·la" aria-label="Instal·la"><Icon name="install" size={18}/><span>Instal·la</span></button> : null}
          <div className="library-tools" ref={toolsRef}>
            <button className="icon-button topbar-settings" type="button" onClick={() => setToolsOpen(v => !v)} aria-expanded={toolsOpen} aria-label="Eines de biblioteca" title="Eines"><Icon name="settings" size={21}/></button>
            {toolsOpen && <div className="library-tools-menu" onKeyDown={event => { if (event.key === 'Escape') setToolsOpen(false); }}>
              <button type="button" onClick={() => {setToolsOpen(false); setCollectionsOpen(true);}}><Icon name="folder"/> Col·leccions</button>
              <button type="button" onClick={() => {setToolsOpen(false); setShortcutsOpen(true);}}><Icon name="settings"/> Dreceres</button>
              <button type="button" onClick={() => {setToolsOpen(false); setBackupOpen(true);}}><Icon name="download"/> Còpia de seguretat</button>
              <button type="button" disabled={sync.busy} onClick={() => {setToolsOpen(false);sync.refresh();}}><Icon name="upload"/> Sincronitza ara</button>
            </div>}
          </div>
          <button className="button button--primary topbar-import" type="button" onClick={() => inputRef.current?.click()}><Icon name="plus" size={21}/> <span>Importa EPUB</span></button>
          <input ref={inputRef} className="visually-hidden" type="file" accept=".epub,application/epub+zip" multiple onChange={(event) => {if (event.target.files) void handleFiles(event.target.files); event.currentTarget.value = '';}}/>
        </nav>
      </header>
      <main className="library-main">
        {(sync.result.kind==='offline'||sync.result.kind==='error'||sync.result.kind==='pending') && <div className="folio-offline-notice" role="status"><Icon name={sync.result.kind==='offline'?'download':'warning'} size={18}/><span>{sync.result.message}</span>{sync.result.kind!=='offline' && <button className="text-button" type="button" disabled={sync.busy} onClick={sync.refresh}>Reintenta</button>}</div>}
        <section className="library-heading">
          <div><p className="eyebrow">BIBLIOTECA PERSONAL</p><h1>La teva biblioteca<span className="heading-dot">.</span></h1></div>
          <span className="library-count">{books.length} {books.length === 1 ? 'llibre' : 'llibres'} · {books.filter(b => b.status === 'reading').length} en lectura</span>
        </section>
        {featuredBook && !query.trim() && statusFilter === 'all' && !favoritesOnly && !offlineOnly && collectionFilter === 'all' && <section className="resume-hero" aria-label={resumeBook ? 'Continua llegint' : 'Lectura destacada'}>
          <div className="hero-art" aria-hidden="true"><BookCover blob={featuredBook.coverBlob} title={featuredBook.title}/></div>
          <div className="resume-content"><p className="eyebrow"><span className="hero-indicator"/>{resumeBook ? 'CONTINUA LLEGINT' : 'A LA TEVA BIBLIOTECA'}</p><h2>{featuredBook.title}</h2><p>{featuredBook.author}</p>
          <div className="resume-progress"><ProgressBar value={featuredBook.progress} label={`${Math.round(featuredBook.progress * 100)}%`}/></div>
          <button className="button button--primary hero-cta" type="button" onClick={() => onOpenBook(featuredBook.id)}><Icon name="book" size={18}/> {resumeBook ? 'Reprèn la lectura' : 'Obre el llibre'}<Icon name="chevron-right" size={17}/></button></div>
          <button className="resume-cover" type="button" onClick={() => onOpenBook(featuredBook.id)} aria-label={`Obre ${featuredBook.title}`}><BookCover blob={featuredBook.coverBlob} title={featuredBook.title}/></button>
        </section>}
        {books.length > 0 && <div className="library-section-title"><h2>{offlineOnly?'Disponibles sense connexió':favoritesOnly ? 'Favorits' : collectionFilter !== 'all' ? collections.find(c => c.id === collectionFilter)?.name ?? 'Col·lecció' : statusFilter === 'reading' ? 'En lectura' : statusFilter === 'finished' ? 'Acabats' : statusFilter === 'not-started' ? 'Pendents' : 'Tots els llibres'}</h2><span>{visibleBooks.length} {visibleBooks.length === 1 ? 'llibre' : 'llibres'}</span></div>}
        {books.length > 0 ? (
          <section className="library-toolbar" aria-label="Filtres de la biblioteca">
            <label className="search-field">
              <Icon name="search" size={19} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cerca per títol, autor o etiqueta"
                aria-label="Cerca per títol, autor o etiqueta"
              />
              {query ? (
                <button className="icon-button" type="button" onClick={() => setQuery('')} aria-label="Neteja la cerca">
                  <Icon name="close" size={16} />
                </button>
              ) : null}
            </label>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)} aria-label="Filtra per estat">
              <option value="all">Tots els estats</option>
              <option value="not-started">No començats</option>
              <option value="reading">En lectura</option>
              <option value="finished">Acabats</option>
            </select>
            <select value={collectionFilter} onChange={(event) => setCollectionFilter(event.target.value)} aria-label="Filtra per col·lecció">
              <option value="all">Totes les col·leccions</option>
              {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
            </select>
            <button
              className={`button button--filter${favoritesOnly ? ' is-active' : ''}`}
              type="button"
              onClick={() => setFavoritesOnly((current) => !current)}
              aria-pressed={favoritesOnly}
            >
              <Icon name={favoritesOnly ? 'heart-filled' : 'heart'} size={18} /> Favorits
            </button>
            <div className="sort-control">
              <select value={sortKey} onChange={(event) => setSortKey(event.target.value as SortKey)} aria-label="Ordena per">
                <option value="title">Títol</option>
                <option value="author">Autor</option>
                <option value="importedAt">Data d’importació</option>
                <option value="lastReadAt">Última lectura</option>
                <option value="progress">Progrés</option>
              </select>
              <button className="icon-button" type="button" onClick={() => setSortAscending((current) => !current)} aria-label="Canvia el sentit de l’ordre">
                <Icon name={sortAscending ? 'arrow-up' : 'arrow-down'} size={18} />
              </button>
            </div>
            <div className="segmented-control" aria-label="Visualització">
              <button className={view === 'grid' ? 'is-active' : ''} type="button" onClick={() => void changeView('grid')} aria-label="Graella">
                <Icon name="grid" size={18} />
              </button>
              <button className={view === 'list' ? 'is-active' : ''} type="button" onClick={() => void changeView('list')} aria-label="Llista">
                <Icon name="list" size={18} />
              </button>
            </div>
          </section>
        ) : null}

        {books.length === 0 ? (
          <section className="empty-library">
            <div className="empty-book-art" aria-hidden="true"><div/><div/><div><span className="folio-mark"><i/><i/><i/></span></div></div>
            <p className="eyebrow">EL PRINCIPI D’UNA HISTÒRIA</p><h2>Un món per descobrir.</h2>
            <p>Afegeix els teus EPUB i converteix aquest espai en la teva biblioteca personal.</p>
            <button className="button button--primary" type="button" onClick={() => inputRef.current?.click()}><Icon name="plus" size={19}/> Importa el primer llibre</button><small>També pots arrossegar-hi els fitxers.</small>
          </section>
        ) : visibleBooks.length === 0 ? (
          <section className="empty-results">
            <Icon name="search" size={36} />
            <h2>No hi ha resultats</h2>
            <p>Revisa la cerca o elimina algun filtre.</p>
            <button
              className="button button--secondary"
              type="button"
              onClick={() => {
                setOfflineOnly(false);
                setQuery('');
                setStatusFilter('all');
                setFavoritesOnly(false);
                setCollectionFilter('all');
              }}
            >
              Neteja els filtres
            </button>
          </section>
        ) : view === 'grid' ? (
          <section className="book-grid">
            {visibleBooks.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                downloading={downloading.has(book.id)}
                onDownload={() => void downloadForOffline(book)}
                onOpen={() => onOpenBook(book.id)}
                onToggleFavorite={() => void toggleFavorite(book.id).catch(() => addToast('No s’ha pogut actualitzar el favorit.', 'error'))}
                onEdit={() => setEditingBook(book)}
                onDelete={() => setDeletingBook(book)}
              />
            ))}
          </section>
        ) : (
          <section className="book-list">
            <div className="book-list__header">
              <span>Llibre</span><span>Progrés</span><span>Estat</span><span>Última activitat</span><span>Accions</span>
            </div>
            {visibleBooks.map((book) => (
              <BookRow
                key={book.id}
                book={book}
                downloading={downloading.has(book.id)}
                onDownload={() => void downloadForOffline(book)}
                onOpen={() => onOpenBook(book.id)}
                onToggleFavorite={() => void toggleFavorite(book.id).catch(() => addToast('No s’ha pogut actualitzar el favorit.', 'error'))}
                onEdit={() => setEditingBook(book)}
                onDelete={() => setDeletingBook(book)}
              />
            ))}
          </section>
        )}
      </main>

      <footer className="app-footer">
        <span>folio. · Lector EPUB V3</span>
        <button type="button" className={`folio-sync-status folio-sync-status--${sync.result.kind}`} onClick={sync.refresh} disabled={sync.busy} title="Sincronitza ara" aria-live="polite"><span className={sync.busy?'folio-sync-indicator is-busy':'folio-sync-indicator'}/>{sync.busy?'Sincronitzant la biblioteca…':sync.result.message}</button>
        <span>{books.length > 0 ? `Última importació: ${formatDate(Math.max(...books.map((book) => book.importedAt)))}` : 'Preparat per funcionar sense connexió'}</span>
      </footer>

      {isDragging ? (
        <div className="drop-overlay">
          <div><Icon name="upload" size={48} /><strong>Deixa anar els EPUB</strong><span>Pots importar-ne diversos alhora</span></div>
        </div>
      ) : null}

      {importState ? (
        <div className="import-progress" role="status">
          <span>Important {importState.fileName}</span>
          <progress value={importState.completed} max={Math.max(1, importState.total)} />
          <small>{importState.completed} de {importState.total}</small>
        </div>
      ) : null}

      <BookEditorModal
        book={editingBook}
        collections={collections}
        open={Boolean(editingBook)}
        onClose={() => setEditingBook(undefined)}
        onSaved={(message) => addToast(message)}
      />
      <CollectionManagerModal
        open={collectionsOpen}
        collections={collections}
        onClose={() => setCollectionsOpen(false)}
        onMessage={(message) => addToast(message)}
      />
      <BackupModal open={backupOpen} onClose={() => {setBackupOpen(false);sync.refresh();}} onMessage={addToast} />
      {settings ? (
        <ShortcutEditorModal
          open={shortcutsOpen}
          shortcuts={settings.shortcuts}
          onClose={() => setShortcutsOpen(false)}
          onSaved={() => addToast('S’han desat les dreceres.')}
        />
      ) : null}
      <Modal
        open={Boolean(deletingBook)}
        title="Elimina el llibre"
        onClose={() => setDeletingBook(undefined)}
        footer={
          <>
            <button className="button button--ghost" type="button" onClick={() => setDeletingBook(undefined)}>Cancel·la</button>
            <button className="button button--danger" type="button" onClick={() => void deleteBook()}>Elimina definitivament</button>
          </>
        }
      >
        <p>Vols eliminar <strong>{deletingBook?.title}</strong>? També s’eliminaran el progrés, el punt de llibre, les preferències pròpies i les estadístiques d’aquest llibre. Si està sincronitzat o tens una sessió al núvol, l’eliminació està temporalment protegida.</p>
      </Modal>
    </div>
  );
}
