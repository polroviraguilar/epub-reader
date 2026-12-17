import type { BookRecord } from '../types';
import { formatDate } from '../utils/time';
import { statusLabel } from '../utils/status';
import { BookCover } from './BookCover';
import { Icon } from './Icon';
import { ProgressBar } from './ProgressBar';

interface BookRowProps {
  book: BookRecord;
  downloading:boolean;
  onDownload:()=>void;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function BookRow({ book, downloading, onDownload, onOpen, onToggleFavorite, onEdit, onDelete }: BookRowProps) {
  return (
    <article className="book-row">
      <button className="book-row__cover" type="button" onClick={onOpen} aria-label={`Obre ${book.title}`}>
        <BookCover blob={book.coverBlob} title={book.title} />
      </button>
      <div className="book-row__title">
        <button className="book-title-button" type="button" onClick={onOpen}>{book.title}</button>
        <span>{book.author}{downloading?' · Descarregant…':book.fileBlob.size?' · Disponible offline':' · Al núvol'}</span>
      </div>
      <div className="book-row__progress">
        <ProgressBar value={book.progress} label={`${Math.round(book.progress * 100)}%`} compact />
      </div>
      <span className={`status-pill status-pill--${book.status}`}>{statusLabel(book.status)}</span>
      <span className="book-row__date">{formatDate(book.lastReadAt ?? book.importedAt)}</span>
      <div className="book-row__actions">
        {book.cloudSynced&&!book.fileBlob.size && <button type="button" className="icon-button" disabled={downloading} onClick={onDownload} title="Descarrega per llegir offline" aria-label="Descarrega per llegir offline"><Icon name="download" size={18}/></button>}
        <button
          className={`icon-button${book.favorite ? ' is-active' : ''}`}
          type="button"
          onClick={onToggleFavorite}
          aria-label={book.favorite ? 'Treu dels favorits' : 'Marca com a favorit'}
        >
          <Icon name={book.favorite ? 'heart-filled' : 'heart'} />
        </button>
        <button className="icon-button" type="button" onClick={onEdit} aria-label="Edita">
          <Icon name="edit" size={18} />
        </button>
        <button className="icon-button danger" type="button" onClick={onDelete} aria-label="Elimina">
          <Icon name="trash" size={18} />
        </button>
      </div>
    </article>
  );
}
