import {useEffect,useMemo,useState} from 'react';
import {createShelfWithBooks,assignGenre,saveShelfMembers} from '../cloud/organizationLocal';
import type {BookRecord,CollectionRecord} from '../types';
import {BookCover} from './BookCover';
import {Icon} from './Icon';
import {Modal} from './Modal';
import {genreKey,UNCLASSIFIED} from '../utils/genres';

type Props={mode:'genre'|'shelf';books:BookRecord[];collections:CollectionRecord[];genres:string[];shelf?:CollectionRecord;onClose:()=>void;onSaved:(message:string)=>void};
export function ShelfOrganizer({mode,books,collections,genres,shelf,onClose,onSaved}:Props){
  const [name,setName]=useState(shelf?.name??'');
  const [initialIds]=useState(()=>books.filter(b=>shelf&&b.collectionIds.includes(shelf.id)).map(b=>b.id));
  const [selected,setSelected]=useState<Set<string>>(()=>new Set(initialIds));
  const [query,setQuery]=useState('');
  const [onlyUnclassified,setOnlyUnclassified]=useState(mode==='genre');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{setOnlyUnclassified(mode==='genre');},[mode]);
  const filtered=useMemo(()=>books.filter(b=>(!onlyUnclassified||!b.genre)&&[b.title,b.author,b.genre].some(v=>v?.toLocaleLowerCase('ca').includes(query.toLocaleLowerCase('ca').trim()))).sort((a,b)=>a.title.localeCompare(b.title,'ca')),[books,onlyUnclassified,query]);
  const toggle=(id:string)=>setSelected(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;});
  const save=async()=>{
    if(busy)return;
    setBusy(true);setError('');
    try{
      if(mode==='genre'){
        const canonical=genres.find(g=>genreKey(g)===genreKey(name))??name.trim();
        await assignGenre([...selected],canonical);
        onSaved('S’ha actualitzat el gènere dels llibres.');
      }else{
        if(shelf)await saveShelfMembers(shelf.id,[...selected],initialIds);
        else {
          if(collections.some(c=>c.name.toLocaleLowerCase('ca')===name.trim().toLocaleLowerCase('ca')))throw new Error('Ja existeix una estanteria amb aquest nom.');
          await createShelfWithBooks(name.trim(),[...selected]);
        }
        onSaved(shelf?'S’han desat els llibres de l’estanteria.':'S’ha creat l’estanteria.');
      }
      onClose();
    }catch(e){setError(e instanceof Error?e.message:'No s’han pogut desar els canvis.');}
    finally{setBusy(false);}
  };
  return <Modal open wide title={mode==='genre'?'Classifica llibres':shelf?`Edita «${shelf.name}»`:'Nova estanteria'} onClose={()=>{if(!busy)onClose();}} footer={<><span className="organizer-count">{selected.size} seleccionats</span><button className="button button--ghost" disabled={busy} onClick={onClose}>Cancel·la</button><button className="button button--primary" disabled={busy||(mode==='shelf'&&!name.trim())||(mode==='genre'&&!selected.size)} onClick={()=>void save()}>{busy?'Desant…':mode==='genre'?'Assigna el gènere':shelf?'Desa':'Crea estanteria'}</button></>}>
    {error&&<p role="alert" className="organizer-error">{error}</p>}
    {!shelf&&<label className="field"><span>{mode==='genre'?'Gènere literari (buit per desclassificar)':'Nom de l’estanteria'}</span><input autoFocus value={name} onChange={e=>setName(e.target.value)} maxLength={mode==='genre'?120:150} list={mode==='genre'?'organizer-genres':undefined} placeholder={mode==='genre'?'Fantasia':'Cosmere'}/>{mode==='genre'&&<datalist id="organizer-genres">{genres.map(g=><option key={g} value={g}/>)}</datalist>}</label>}
    <div className="organizer-tools"><label className="search-field"><Icon name="search" size={17}/><input aria-label="Cerca llibres per seleccionar" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Cerca llibres"/></label>{mode==='genre'&&<label className="organizer-check"><input type="checkbox" checked={onlyUnclassified} onChange={e=>setOnlyUnclassified(e.target.checked)}/>Sense classificar</label>}<button className="text-button" onClick={()=>setSelected(current=>new Set([...current,...filtered.map(b=>b.id)]))}>Selecciona visibles</button><button className="text-button" onClick={()=>setSelected(new Set())}>Neteja</button></div>
    <div className="organizer-books">{filtered.map(b=><label key={b.id} className={`organizer-book${selected.has(b.id)?' selected':''}`}><input type="checkbox" checked={selected.has(b.id)} onChange={()=>toggle(b.id)}/><BookCover blob={b.coverBlob} title={b.title}/><span><strong>{b.title}</strong><small>{b.author} · {b.genre??UNCLASSIFIED}</small></span></label>)}{!filtered.length&&<p className="muted">No hi ha llibres que coincideixin.</p>}</div>
  </Modal>;
}
