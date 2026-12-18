import { useEffect, useRef, useState } from 'react';
import type { BookRecord } from '../types';
import { statusLabel } from '../utils/status';
import { BookCover } from './BookCover';
import { Icon } from './Icon';
import { ProgressBar } from './ProgressBar';

interface BookCardProps {
  book: BookRecord;
  downloading:boolean;
  onDownload:()=>void;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function BookCard({ book, downloading, onDownload, onOpen, onToggleFavorite, onEdit, onDelete }: BookCardProps) {
  const percentage = Math.round(book.progress * 100);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); };
  }, [menuOpen]);
  return (
    <article className={`book-card${menuOpen ? ' has-menu' : ''}`}>
      <button className="book-card__open" type="button" onClick={onOpen} aria-label={`Obre ${book.title}`}>
        <BookCover blob={book.coverBlob} title={book.title}/>
        <span className="card-play" aria-hidden="true"><Icon name="book" size={19}/></span>
        {book.cloudSynced && book.fileBlob.size === 0 && <span className="cover-cloud" title="Disponible al núvol · Descarrega en obrir"><Icon name="download" size={15}/></span>}
        {book.status === 'finished' && <span className="cover-finished" title="Acabat"><Icon name="check" size={15}/></span>}
      </button>
      <div className="book-card__body">
        <div className="book-card__heading">
          <div><button className="book-title-button" type="button" onClick={onOpen} title={book.title}>{book.title}</button><p title={book.author}>{book.author}</p></div>
          <div className="card-menu-anchor" ref={menuRef}>
            <button className="icon-button card-menu-trigger" type="button" onClick={() => setMenuOpen(v => !v)} aria-label={`Opcions de ${book.title}`} aria-expanded={menuOpen}><Icon name="more" size={20}/></button>
            {menuOpen && <div className="card-menu">
              <button type="button" onClick={() => {setMenuOpen(false);onToggleFavorite();}}><Icon name={book.favorite ? 'heart-filled' : 'heart'} size={17}/>{book.favorite ? 'Treu de favorits' : 'Afegeix a favorits'}</button>
              {book.cloudSynced && !book.fileBlob.size && <button type="button" disabled={downloading} onClick={()=>{setMenuOpen(false);onDownload();}}><Icon name="download" size={17}/>Descarrega per llegir offline</button>}
              <button type="button" onClick={() => {setMenuOpen(false);onEdit();}}><Icon name="edit" size={17}/>Edita el llibre</button>
              <button type="button" className="danger" onClick={() => {setMenuOpen(false);onDelete();}}><Icon name="trash" size={17}/>Elimina</button>
            </div>}
          </div>
        </div>
        <div className="card-status"><span className={`status-pill status-pill--${book.status}`}>{statusLabel(book.status)}</span>{book.favorite && <Icon name="heart-filled" size={13} className="card-favorite"/>}</div>
        <span className="archive-offline-label"><Icon name={book.fileBlob.size?'check':'download'} size={13}/>{downloading?'Descarregant…':book.fileBlob.size?'Disponible offline':'Al núvol'}</span>
        {book.status === 'reading' && <ProgressBar value={book.progress} label={`${percentage}%`} compact/>}
      </div>
    </article>
  );
}
