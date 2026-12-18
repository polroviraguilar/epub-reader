import {useEffect,useRef,useState} from 'react';
import type {BookRecord} from '../types';
import {BookCover} from './BookCover';
import {Icon} from './Icon';

type Props={title:string;books:BookRecord[];onSelect:(book:BookRecord)=>void;onManage?:()=>void;onExpand?:()=>void;expanded?:boolean};
export function Shelf({title,books,onSelect,onManage,onExpand,expanded=false}:Props){
  const rail=useRef<HTMLDivElement>(null);
  const [scroll,setScroll]=useState({left:false,right:false});
  useEffect(()=>{
    const el=rail.current;if(!el)return;
    const update=()=>setScroll({left:el.scrollLeft>4,right:el.scrollLeft+el.clientWidth<el.scrollWidth-4});
    const observer=new ResizeObserver(update);observer.observe(el);
    el.addEventListener('scroll',update,{passive:true});update();
    return()=>{observer.disconnect();el.removeEventListener('scroll',update);};
  },[books.length]);
  const move=(direction:number)=>rail.current?.scrollBy({left:direction*(rail.current.clientWidth*.8),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  return <section className={`shelf-section${expanded?' shelf-expanded':''}${books.length>4?' shelf-wide':''}`} aria-label={title}>
    <header className="shelf-header"><div className="shelf-label"><h3>{title}</h3><span>{books.length} {books.length===1?'llibre':'llibres'}</span></div><div className="shelf-actions">{onManage&&<button className="text-button" onClick={onManage}><Icon name="edit" size={15}/>Gestiona</button>}{onExpand&&<button className="text-button" onClick={onExpand}>Veure tots <Icon name="chevron-right" size={14}/></button>}{!expanded&&<><button className="shelf-arrow" disabled={!scroll.left} onClick={()=>move(-1)} aria-label={`Desplaça ${title} a l’esquerra`}><Icon name="chevron-left" size={19}/></button><button className="shelf-arrow" disabled={!scroll.right} onClick={()=>move(1)} aria-label={`Desplaça ${title} a la dreta`}><Icon name="chevron-right" size={19}/></button></>}</div></header>
    <div className="shelf-bay"><div className="cabinet-interior" aria-hidden="true"><div className="cabinet-light"/><div className="cabinet-sill"/></div>
      <div className="shelf-rail" ref={rail}>
        {books.map(book=><article className="shelf-book" key={book.id}>
          <div className="shelf-book-space"><button className="physical-book" type="button" onClick={()=>onSelect(book)} aria-label={`Fitxa de ${book.title}`}>
            <BookCover blob={book.coverBlob} title={book.title}/>
            <span className="physical-spine" aria-hidden="true"/>
            {book.bookmarkCfi&&<span className="cover-ribbon" title="Amb punt de llibre"/>}
            {book.favorite&&<span className="shelf-favorite" title="Favorit"><Icon name="heart-filled" size={12}/></span>}
          </button></div>
          <div className="shelf-book-caption"><button type="button" onClick={()=>onSelect(book)} title={book.title}>{book.title}</button><span title={book.author}>{book.author}</span><div className="shelf-book-state"><span>{book.status==='finished'?'Acabat':book.status==='reading'?`${Math.round(book.progress*100)}% llegit`:'Pendent'}</span>{book.fileBlob.size>0?<span title="Disponible sense connexió"><Icon name="check" size={12}/></span>:<span title="Disponible al núvol"><Icon name="download" size={12}/></span>}</div>{book.status==='reading'&&<div className="shelf-progress" aria-hidden="true"><i style={{width:`${book.progress*100}%`}}/></div>}</div>
        </article>)}
        {!books.length&&<div className="shelf-empty">Encara no hi ha llibres en aquesta estanteria.</div>}
      </div>
      <div className="shelf-candlelight" aria-hidden="true"/>
    </div>
  </section>;
}
