import {useEffect,useRef,useState} from 'react';
import type {BookRecord} from '../types';
import {OpeningLeaves} from './BookDetails';
import {ArchiveMark} from './ArchiveBrand';
import {Icon} from './Icon';
import {scheduleJourney} from '../utils/journey';

export type JourneyBook=Pick<BookRecord,'id'|'title'|'author'|'coverBlob'>;

interface Props{
  book:JourneyBook;
  onEnter:(id:string)=>void;
  onFinish:()=>void;
  onCancel:()=>void;
}

/** The visual hand-off uses a fixed, bounded timeline. Never touches EPUB bytes,
 * reading progress, or any of the reader's navigation methods. */
export function BookJourney({book,onEnter,onFinish,onCancel}:Props){
  const [entered,setEntered]=useState(false);
  const surface=useRef<HTMLDivElement>(null);
  const cancel=useRef<HTMLButtonElement>(null);
  const committed=useRef(false);
  const cancelNow=useRef<()=>void>(()=>{});
  useEffect(()=>{
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    cancel.current?.focus({preventScroll:true});
    const enter=()=>{
      if(committed.current)return;
      committed.current=true;setEntered(true);surface.current?.focus({preventScroll:true});onEnter(book.id);
    };
    const timeline=scheduleJourney({set:(fn,delay)=>window.setTimeout(fn,delay),clear:id=>window.clearTimeout(id)},enter,onFinish);
    cancelNow.current=()=>{if(timeline.cancel())onCancel();};
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!committed.current){e.preventDefault();e.stopPropagation();cancelNow.current();}
      else if(e.key==='Tab'){e.preventDefault();(committed.current?surface.current:cancel.current)?.focus();}
    };
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    const motionChange=()=>{if(motion.matches)timeline.finish();};
    document.addEventListener('keydown',key,true);
    motion.addEventListener('change',motionChange);
    if(motion.matches)timeline.finish();
    return()=>{
      timeline.dispose();cancelNow.current=()=>{};
      document.removeEventListener('keydown',key,true);
      motion.removeEventListener('change',motionChange);
      // The book modal owns its original scroll lock. When navigation has
      // happened it has unmounted, so don't reapply that modal's old lock.
      document.body.style.overflow=committed.current?'':previousOverflow;
    };
  },[book.id,onEnter,onFinish,onCancel]);
  return <div ref={surface} tabIndex={-1} className={`book-journey${entered?' has-entered':''}`} role="dialog" aria-modal="true" aria-label={`Obrint ${book.title}`}>
    <div className="journey-room" aria-hidden="true"/>
    <div className="journey-book" aria-hidden="true">
      <div className="journey-spread">
        <div className="journey-page journey-title-page"><ArchiveMark/><strong>{book.title}</strong><span>{book.author}</span><i/></div>
        <div className="journey-page journey-destination-page"><div className="journey-paper-rule"/><div className="journey-paper-glow"/></div>
      </div>
      <OpeningLeaves book={book}/>
    </div>
    <div className="journey-darkness" aria-hidden="true"/>
    {!entered&&<button ref={cancel} type="button" className="journey-cancel" onClick={()=>cancelNow.current()}><Icon name="close" size={17}/> Cancel·la</button>}
    <span className="visually-hidden" role="status">Obrint el llibre {book.title}</span>
  </div>;
}
