import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, ensureAppSettings } from '../db';
import type { BookRecord, CollectionRecord, LibraryView, ReadingStatus, SortKey, ToastMessage } from '../types';
import { importEpubFiles } from '../utils/importBooks';
import { formatDate } from '../utils/time';
import { BackupModal } from './BackupModal';
import { Shelf } from './Shelf';
import { BookDetails } from './BookDetails';
import { ShelfOrganizer } from './ShelfOrganizer';
import { genreChoices, genreGroups,genreKey,UNCLASSIFIED } from '../utils/genres';
import { Brand,ThemeButton } from './ArchiveBrand';
import {AmbientButton,Firelight,CandleAtmosphere} from './Firelight';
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
  onOpenBook: (bookId: string, book?: BookRecord, bookmark?:boolean) => void;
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
  const [genreFilter,setGenreFilter]=useState<string|null>(null);
  const [authorFilter,setAuthorFilter]=useState('');
  const [detailId,setDetailId]=useState<string>();
  const [organizer,setOrganizer]=useState<{mode:'shelf'|'genre';shelf?:CollectionRecord}>();
  const genres=useMemo(()=>genreChoices(books),[books]);
  const allGroups=useMemo(()=>genreGroups(books),[books]);
  const authors=useMemo(()=>[...new Set(books.map(b=>b.author))].sort((a,b)=>a.localeCompare(b,'ca')),[books]);
  const selectedBook=books.find(b=>b.id===detailId);
  const resetFilters=()=>{setQuery('');setStatusFilter('all');setFavoritesOnly(false);setOfflineOnly(false);setGenreFilter(null);setAuthorFilter('');setCollectionFilter('all');};
  const filtered=Boolean(query.trim()||statusFilter!=='all'||offlineOnly||favoritesOnly||collectionFilter!=='all'||genreFilter!==null||authorFilter);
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
        !book.tags.some(tag => tag.toLocaleLowerCase('ca').includes(normalizedQuery)) &&
        !book.genre?.toLocaleLowerCase('ca').includes(normalizedQuery) &&
        !collections.some(c=>book.collectionIds.includes(c.id)&&c.name.toLocaleLowerCase('ca').includes(normalizedQuery))
      ) {
        return false;
      }
      if (statusFilter !== 'all' && book.status !== statusFilter) return false;
      if(genreFilter!==null&&genreKey(book.genre)!==genreFilter)return false;
      if(authorFilter&&book.author!==authorFilter)return false;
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
  }, [books, collections, genreFilter, authorFilter, collectionFilter, favoritesOnly, offlineOnly, query, sortAscending, sortKey, statusFilter]);

  const recentBooks=useMemo(()=>books.filter(b=>b.status==='reading').sort((a,b)=>(b.lastReadAt??b.importedAt)-(a.lastReadAt??a.importedAt)).slice(0,4),[books]);
  const primaryReading=recentBooks[0];
  const grouped=useMemo(()=>genreGroups(visibleBooks),[visibleBooks]);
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
      await db.organization.bulkDelete((['favorite','tags','membership','bookmark','genre'] as const).map(field=>bookKey(deletingBook.hash,field)));
    });
    addToast(`S’ha eliminat «${deletingBook.title}».`);
    setDeletingBook(undefined);
    setDetailId(undefined);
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
      className="app-shell archive-v4-library"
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
      <CandleAtmosphere/>
      <header className="app-header archive-v4-header">
        <Brand onClick={()=>{resetFilters();window.scrollTo({top:0,behavior:'smooth'});}}/>
        <label className="search-field v4-header-search"><Icon name="search" size={18}/><input aria-label="Cerca llibres, autors o estanteries" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Cerca a la teva biblioteca"/>{query&&<button className="icon-button" aria-label="Neteja la cerca" onClick={()=>setQuery('')}><Icon name="close" size={15}/></button>}</label>
        <nav className="header-actions" aria-label="Accions principals">
          <button className="button v4-stats-button" onClick={onOpenStats} title="Estadístiques"><Icon name="stats" size={19}/><span>Estadístiques</span></button>
          <AmbientButton/><ThemeButton/>
          <div className="library-tools" ref={toolsRef}>
            <button className="icon-button topbar-settings" onClick={()=>setToolsOpen(v=>!v)} aria-expanded={toolsOpen} aria-label="Eines i configuració" title="Eines i configuració"><Icon name="settings" size={21}/></button>
            {toolsOpen&&<div className="library-tools-menu">
              <AmbientButton menu/>
              <button onClick={()=>{setToolsOpen(false);setCollectionsOpen(true);}}><Icon name="folder"/>Gestiona estanteries</button>
              <button onClick={()=>{setToolsOpen(false);setOrganizer({mode:'genre'});}}><Icon name="edit"/>Classifica llibres</button>
              <button onClick={()=>{setToolsOpen(false);setShortcutsOpen(true);}}><Icon name="settings"/>Dreceres de teclat</button>
              <button onClick={()=>{setToolsOpen(false);setBackupOpen(true);}}><Icon name="download"/>Còpies de seguretat</button>
              {installPrompt&&<button onClick={()=>{setToolsOpen(false);void install();}}><Icon name="install"/>Instal·la l’aplicació</button>}
              <button disabled={sync.busy} onClick={()=>{setToolsOpen(false);sync.refresh();}}><Icon name="upload"/>Sincronitza ara</button>
            </div>}
          </div>
          <CloudAccount/>
          <button className="button button--primary topbar-import" type="button" onClick={()=>inputRef.current?.click()}><Icon name="plus" size={19}/><span>Importa EPUB</span></button>
          <input ref={inputRef} className="visually-hidden" type="file" accept=".epub,application/epub+zip" multiple onChange={e=>{if(e.target.files)void handleFiles(e.target.files);e.currentTarget.value='';}}/>
        </nav>
      </header>
      <main className="library-main v4-main">
        {(sync.result.kind==='offline'||sync.result.kind==='error'||sync.result.kind==='pending')&&<div className="archive-offline-notice" role="status"><Icon name={sync.result.kind==='offline'?'download':'warning'} size={18}/><span>{sync.result.message}</span>{sync.result.kind!=='offline'&&<button className="text-button" disabled={sync.busy} onClick={sync.refresh}>Reintenta</button>}</div>}
        {!filtered && <section className="archive-hero castle-entrance" aria-labelledby="archive-title">
          <Firelight/>
          <div className="archive-hero-copy">
            <h1 id="archive-title">The Archive<span>La teva biblioteca</span></h1>
            <div className="archive-hero-ledger">
              <div><strong>{books.length}</strong><span>{books.length===1?'Llibre':'Llibres'}</span></div>
              <div><strong>{allGroups.filter(g=>g.key!=='').length}</strong><span>Gèneres</span></div>
              <div><strong>{books.filter(b=>b.status==='finished').length}</strong><span>Acabats</span></div>
            </div>
            <div className="archive-hero-actions">
              <button className="button button--primary" onClick={()=>books.length?setOrganizer({mode:'shelf'}):inputRef.current?.click()}><Icon name="plus" size={18}/>{books.length?'Nova estanteria':'Importa EPUB'}</button>
              {!books.length&&<button className="archive-hero-secondary" onClick={()=>setBackupOpen(true)}>Restaura una còpia <Icon name="chevron-right" size={16}/></button>}
            </div>
          </div>
          {primaryReading&&<article className="archive-resume">
            <button className="physical-book archive-resume-cover" onClick={()=>setDetailId(primaryReading.id)} aria-label={`Fitxa de ${primaryReading.title}`}><BookCover blob={primaryReading.coverBlob} title={primaryReading.title}/><span className="physical-spine"/></button>
            <div className="archive-resume-copy"><span className="archive-resume-label">CONTINUA LLEGINT</span><h2>{primaryReading.title}</h2><p>{primaryReading.author}</p><ProgressBar value={primaryReading.progress} label={`${Math.round(primaryReading.progress*100)}%`}/><button className="archive-resume-action" onClick={()=>onOpenBook(primaryReading.id,primaryReading)}>Reprèn la lectura <Icon name="chevron-right" size={17}/></button></div>
          </article>}
        </section>}
        {filtered&&<div className="archive-filter-heading"><h1>La teva biblioteca</h1><button className="button button--secondary new-shelf-button" onClick={()=>setOrganizer({mode:'shelf'})}><Icon name="plus" size={18}/> Nova estanteria</button></div>}
        {recentBooks.length>1&&!filtered&&<section className="v4-continue-section"><h2>També estàs llegint</h2><div className="v4-continue">
          {recentBooks.slice(1).map(book=><article key={book.id} className="continue-card"><div className="continue-backdrop" aria-hidden="true"><BookCover blob={book.coverBlob} title={book.title}/></div><button className="physical-book continue-cover" onClick={()=>setDetailId(book.id)} aria-label={`Fitxa de ${book.title}`}><BookCover blob={book.coverBlob} title={book.title}/><span className="physical-spine"/></button><div className="continue-copy"><h3>{book.title}</h3><span>{book.author}</span><ProgressBar value={book.progress} label={`${Math.round(book.progress*100)}%`}/><button className="resume-read" onClick={()=>onOpenBook(book.id,book)}>Reprèn <Icon name="chevron-right" size={15}/></button></div></article>)}
        </div></section>}
        {books.length>0&&<section className="v4-filters" aria-label="Filtres de la biblioteca">
          <div className="v4-filter-top"><div className="v4-status-filters">
            {([['all','Tots'],['reading','En lectura'],['finished','Acabats'],['not-started','Pendents']] as const).map(([key,label])=><button key={key} className={`v4-filter-chip${statusFilter===key?' active':''}`} aria-pressed={statusFilter===key} onClick={()=>setStatusFilter(key)}>{label}</button>)}
            <button className={`v4-filter-chip${favoritesOnly?' active':''}`} aria-pressed={favoritesOnly} onClick={()=>setFavoritesOnly(v=>!v)}><Icon name={favoritesOnly?'heart-filled':'heart'} size={15}/>Favorits</button>
            <button className={`v4-filter-chip${offlineOnly?' active':''}`} aria-pressed={offlineOnly} onClick={()=>setOfflineOnly(v=>!v)}><Icon name="download" size={15}/>Offline</button>
          </div><div className="segmented-control" aria-label="Visualització"><button className={view==='grid'?'is-active':''} aria-label="Estanteries" onClick={()=>void changeView('grid')}><Icon name="library" size={17}/></button><button className={view==='list'?'is-active':''} aria-label="Llista" onClick={()=>void changeView('list')}><Icon name="list" size={17}/></button></div></div>
          <div className="v4-filter-bottom">
            <label><span>Gènere</span><select aria-label="Filtra per gènere" value={genreFilter===null?'all':`g:${genreFilter}`} onChange={e=>setGenreFilter(e.target.value==='all'?null:e.target.value.slice(2))}><option value="all">Tots els gèneres</option>{allGroups.map(g=><option key={g.key} value={`g:${g.key}`}>{g.name}</option>)}</select></label>
            <label><span>Estanteria</span><select aria-label="Filtra per estanteria" value={collectionFilter} onChange={e=>setCollectionFilter(e.target.value)}><option value="all">Totes</option>{collections.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label><span>Autor</span><select aria-label="Filtra per autor" value={authorFilter} onChange={e=>setAuthorFilter(e.target.value)}><option value="">Tots els autors</option>{authors.map(a=><option key={a} value={a}>{a}</option>)}</select></label>
            <label className="v4-order"><span>Ordenació</span><div className="sort-control"><select aria-label="Ordena per" value={sortKey} onChange={e=>setSortKey(e.target.value as SortKey)}><option value="lastReadAt">Última lectura</option><option value="title">Títol</option><option value="author">Autor</option><option value="importedAt">Importació</option><option value="progress">Progrés</option></select><button className="icon-button" aria-label="Canvia el sentit de l’ordre" onClick={()=>setSortAscending(v=>!v)}><Icon name={sortAscending?'arrow-up':'arrow-down'} size={16}/></button></div></label>
            {filtered&&<button className="text-button clear-filters" onClick={resetFilters}><Icon name="close" size={14}/>Neteja filtres</button>}
          </div>
        </section>}
        {books.length===0?<section className="archive-empty-note"><Icon name="book" size={25}/><div><h2>Comença la teva col·lecció</h2><p>Arrossega els EPUB aquí o importa'ls des del menú superior. Podràs classificar-los per gènere i crear les teves pròpies estanteries.</p></div><button className="button button--secondary" onClick={()=>setOrganizer({mode:'shelf'})}><Icon name="plus" size={16}/> Crea una estanteria</button></section>:
        visibleBooks.length===0?<section className="v4-empty no-results"><Icon name="search" size={32}/><h2>No hi ha resultats</h2><button className="button button--secondary" onClick={resetFilters}>Neteja els filtres</button></section>:
        view==='list'?<section className="book-list v4-book-list"><div className="book-list__header"><span>Llibre</span><span>Progrés</span><span>Estat</span><span>Última activitat</span><span>Accions</span></div>{visibleBooks.map(book=><BookRow key={book.id} book={book} downloading={downloading.has(book.id)} onDownload={()=>void downloadForOffline(book)} onOpen={()=>setDetailId(book.id)} onToggleFavorite={()=>void toggleFavorite(book.id).catch(()=>addToast('No s’ha pogut actualitzar el favorit.','error'))} onEdit={()=>setEditingBook(book)} onDelete={()=>setDeletingBook(book)}/>)}</section>:
        <>
          <div className="v4-section-heading"><h2>{collectionFilter==='all'?'Estanteries per gènere':collections.find(c=>c.id===collectionFilter)?.name??'Estanteria'}</h2><span>{visibleBooks.length} llibres</span>{collectionFilter==='all'&&<button className="text-button" onClick={()=>setOrganizer({mode:'genre'})}><Icon name="edit" size={15}/>Classifica llibres</button>}</div>
          <div className="archive-shelves">{collectionFilter!=='all'?<Shelf expanded title={collections.find(c=>c.id===collectionFilter)?.name??'Estanteria'} books={visibleBooks} onSelect={book=>setDetailId(book.id)} onManage={()=>setOrganizer({mode:'shelf',shelf:collections.find(c=>c.id===collectionFilter)})}/>:grouped.map(group=><Shelf expanded={genreFilter!==null} key={group.key||UNCLASSIFIED} title={group.name} books={group.books} onSelect={book=>setDetailId(book.id)} onManage={group.key===''?()=>setOrganizer({mode:'genre'}):undefined} onExpand={genreFilter===null?()=>setGenreFilter(group.key):undefined}/>)}</div>
        </>}
        {view==='grid'&&collectionFilter==='all'&&collections.length>0&&<section className="v4-personal-shelves"><div className="v4-section-heading"><h2>Les teves estanteries</h2><button className="text-button" onClick={()=>setCollectionsOpen(true)}>Gestiona totes <Icon name="chevron-right" size={15}/></button></div><div className="archive-shelves">{collections.map(c=>({c,items:visibleBooks.filter(b=>b.collectionIds.includes(c.id))})).filter(({items})=>!filtered||items.length>0).map(({c,items})=><Shelf key={c.id} title={c.name} books={items} onSelect={book=>setDetailId(book.id)} onManage={()=>setOrganizer({mode:'shelf',shelf:c})} onExpand={()=>setCollectionFilter(c.id)}/>)}</div></section>}
      </main>
      <footer className="app-footer v4-footer"><span>The Archive · V4.0.5</span><button className={`archive-sync-status archive-sync-status--${sync.result.kind}`} onClick={sync.refresh} disabled={sync.busy} aria-live="polite"><span className={sync.busy?'archive-sync-indicator is-busy':'archive-sync-indicator'}/>{sync.busy?'Sincronitzant…':sync.result.message}</button><span>{books.length? `Importació: ${formatDate(Math.max(...books.map(b=>b.importedAt)))}`:'Lectura sense connexió'}</span></footer>
      {selectedBook&&!editingBook&&!deletingBook&&<BookDetails key={selectedBook.id} book={selectedBook} collections={collections} downloading={downloading.has(selectedBook.id)} onClose={()=>setDetailId(undefined)} onRead={()=>onOpenBook(selectedBook.id,selectedBook)} onBookmark={()=>onOpenBook(selectedBook.id,selectedBook,true)} onFavorite={()=>void toggleFavorite(selectedBook.id).catch(()=>addToast('No s’ha pogut actualitzar el favorit.','error'))} onDownload={()=>void downloadForOffline(selectedBook)} onEdit={()=>setEditingBook(selectedBook)} onDelete={()=>setDeletingBook(selectedBook)}/>}
      {organizer&&<ShelfOrganizer key={organizer.shelf?.id??organizer.mode} {...organizer} books={books} collections={collections} genres={genres} onClose={()=>setOrganizer(undefined)} onSaved={addToast}/>}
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
        genres={genres}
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
