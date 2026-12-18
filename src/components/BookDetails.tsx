import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {detailMotionTiming,reverseDetailMotion} from '../utils/detailMotion';
import type {BookRecord,CollectionRecord} from '../types';
import {BookCover} from './BookCover';
import {ArchiveMark} from './ArchiveBrand';
import {Icon} from './Icon';
import {Modal} from './Modal';
import {ProgressBar} from './ProgressBar';
import {statusLabel} from '../utils/status';
import {formatDate} from '../utils/time';

type Props={book:BookRecord;collections:CollectionRecord[];downloading:boolean;onClose:()=>void;onRead:()=>void;onBookmark?:()=>void;onFavorite:()=>void;onDownload:()=>void;onEdit:()=>void;onDelete:()=>void};

/** A decorative hinged cover and separate paper leaves. Real controls are always
 * in the spread underneath; the animation is never involved in book state. */
export function OpeningLeaves({book}:{book:Pick<BookRecord,'coverBlob'|'title'|'author'>}){
  return <div className="book-opening-leaves" aria-hidden="true">
    <div className="book-turn-sheet sheet-last"><i/><i/></div>
    <div className="book-turn-sheet sheet-first"><i/><i/></div>
    <div className="book-turn-cover"><div className="turn-cover-front"><BookCover blob={book.coverBlob} title={book.title}/></div><div className="turn-cover-back"><ArchiveMark/></div></div>
  </div>;
}

export function BookDetails({book,collections,downloading,onClose,onRead,onBookmark,onFavorite,onDownload,onEdit,onDelete}:Props){
  const shelves=collections.filter(c=>book.collectionIds.includes(c.id));
  const volume=useRef<HTMLDivElement>(null);
  const closeRef=useRef(onClose);
  closeRef.current=onClose;
  const pendingClose=useRef(false);
  const cleanup=useRef<()=>void>(()=>{});
  const [closing,setClosing]=useState(false);
  useEffect(()=>()=>cleanup.current(),[]);

  const requestClose=()=>{
    if(pendingClose.current)return;
    pendingClose.current=true;setClosing(true);
    const backdrop=volume.current?.closest('.volume-backdrop');
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animations=typeof backdrop?.getAnimations==='function'?backdrop.getAnimations({subtree:true}):[];
    cleanup.current=reverseDetailMotion(animations,reduced,()=>closeRef.current(),{
      set:(fn,delay)=>window.setTimeout(fn,delay),clear:id=>window.clearTimeout(id)
    });
  };
  return <Modal open wide variant="book" title={`Fitxa de ${book.title}`} onClose={requestClose}>
    <div ref={volume} className="open-volume" style={{'--detail-volume-duration':`${detailMotionTiming.duration}ms`} as CSSProperties} aria-busy={closing}>
      <div className="volume-spread" inert={closing}>
        <section className="volume-page volume-title-page">
          <div className="volume-pagehead"><ArchiveMark/><span>The Archive</span></div>
          <div className="volume-title-content">
            <div className="physical-book volume-cover"><BookCover blob={book.coverBlob} title={book.title}/><span className="physical-spine"/>{book.bookmarkCfi&&<span className="cover-ribbon"/>}</div>
            <span className="detail-genre">{book.genre??'Sense classificar'}</span>
            <h2>{book.title}</h2><p className="detail-author">{book.author}</p>
          </div>
          <div className="volume-pagefoot" aria-hidden="true"/>
        </section>
        <section className="volume-page volume-data-page">
          <div className="volume-pagehead"><span>El teu exemplar</span></div>
          <div className="volume-data-scroll">
            <div className="detail-reading"><div><strong>{statusLabel(book.status)}</strong><span>{Math.round(book.progress*100)}%</span></div><ProgressBar value={book.progress} label={''}/>{book.lastReadAt&&<small>Última lectura: {formatDate(book.lastReadAt)}</small>}</div>
            <button type="button" className="button button--primary detail-read" onClick={onRead}><Icon name="book" size={19}/>{book.status==='not-started'?'Comença a llegir':book.status==='finished'?'Obre el llibre':'Continua llegint'}<Icon name="chevron-right" size={17}/></button>
            {book.bookmarkCfi&&onBookmark&&<button type="button" className="button button--ghost detail-bookmark" onClick={onBookmark}><Icon name="bookmark" size={18}/>Ves al punt de llibre</button>}
            <div className="detail-actions"><button type="button" className={`button button--secondary${book.favorite?' is-favorite':''}`} aria-pressed={book.favorite} onClick={onFavorite}><Icon name={book.favorite?'heart-filled':'heart'} size={18}/>{book.favorite?'Favorit':'Favorits'}</button>{!book.fileBlob.size?<button disabled={downloading} className="button button--secondary" type="button" onClick={onDownload}><Icon name="download" size={18}/>{downloading?'Descarregant…':'Offline'}</button>:<span className="detail-offline"><Icon name="check" size={16}/>Disponible offline</span>}<button type="button" className="button button--secondary" onClick={onEdit}><Icon name="edit" size={17}/>Edita</button></div>
            {book.description&&<section className="detail-description"><h3>Sobre el llibre</h3><p>{book.description}</p></section>}
            <dl className="detail-meta"><div><dt>Estanteries</dt><dd>{shelves.length?shelves.map(c=>c.name).join(' · '):'Cap estanteria personal'}</dd></div>{book.tags.length>0&&<div><dt>Etiquetes</dt><dd>{book.tags.join(' · ')}</dd></div>}<div><dt>Format</dt><dd>EPUB · {(book.fileSize/1024/1024).toFixed(2)} MB</dd></div>{book.bookmarkCfi&&<div><dt>Punt de llibre</dt><dd>Posició desada</dd></div>}</dl>
            <button type="button" className="text-button danger detail-delete" onClick={onDelete}><Icon name="trash" size={15}/>Elimina el llibre</button>
          </div>
          <div className="volume-pagefoot" aria-hidden="true"/>
        </section>
      </div>
      <OpeningLeaves book={book}/>
    </div>
  </Modal>;
}
