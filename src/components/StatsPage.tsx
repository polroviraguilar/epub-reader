import {useLibrarySync} from '../cloud/useLibrarySync';
import {hasCloudSession} from '../cloud/auth';
import {useMemo,useState,type CSSProperties} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../db';
import {formatDate,formatDuration} from '../utils/time';
import {buildJournal,chartCeiling,chronicleDays} from '../utils/journal';
import {Brand,ThemeButton} from './ArchiveBrand';
import {AmbientButton,Firelight} from './Firelight';
import {ReadingConstellation} from './ReadingConstellation';
import {Icon} from './Icon';
import {ProgressBar} from './ProgressBar';
import {BookCover} from './BookCover';
import type {BookRecord} from '../types';

interface StatsPageProps {onBack:()=>void;onOpenBook:(bookId:string,book?:BookRecord)=>void}
const dateLabel=(date:number)=>new Intl.DateTimeFormat('ca-ES',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(date);
const clock=(date:number)=>new Intl.DateTimeFormat('ca-ES',{hour:'2-digit',minute:'2-digit'}).format(date);
const monthLabel=(date:number)=>new Intl.DateTimeFormat('ca-ES',{month:'short'}).format(date);
const pct=(value:number,total:number)=>total>0?value/total*100:0;
const time=(ms:number)=>ms>0&&ms<30000?'< 1 min':formatDuration(ms);
const percent=(value:number)=>Math.round(value*100);

export function StatsPage({onBack,onOpenBook}:StatsPageProps){
  const sync=useLibrarySync();
  const books=useLiveQuery(()=>db.books.toArray(),[],[]);
  const sessions=useLiveQuery(()=>db.sessions.orderBy('startedAt').reverse().toArray(),[],[]);
  const [period,setPeriod]=useState(30);
  const [chosen,setChosen]=useState('');
  const [heatDay,setHeatDay]=useState('');
  const [sessionLimit,setSessionLimit]=useState(6);
  const [historyBook,setHistoryBook]=useState('');
  const [showBooks,setShowBooks]=useState(false);
  const stats=useMemo(()=>buildJournal(books,sessions),[books,sessions]);
  const bookMap=useMemo(()=>new Map(books.map(b=>[b.id,b])),[books]);
  const sortedBooks=useMemo(()=>books.slice().sort((a,b)=>(b.lastReadAt??0)-(a.lastReadAt??0)),[books]);
  const history=useMemo(()=>sessions.filter(s=>!historyBook||s.bookId===historyBook),[sessions,historyBook]);
  const chronicles=useMemo(()=>chronicleDays(history.slice(0,sessionLimit)),[history,sessionLimit]);
  const historyBooks=useMemo(()=>[...new Set(sessions.map(s=>s.bookId))].map(id=>({id,title:bookMap.get(id)?.title??'Llibre eliminat'})).sort((a,b)=>a.title.localeCompare(b.title,'ca')),[sessions,bookMap]);
  const days=stats.days(period),ceiling=chartCeiling(days);
  const selected=days.find(d=>d.key===chosen)??days[days.length-1]!;
  const periodDuration=days.reduce((a,d)=>a+d.duration,0);
  const finish=pct(stats.status.finished,books.length),reading=pct(stats.status.reading,books.length);
  const listen=pct(stats.tts,stats.duration);
  const selectedHeat=stats.calendar.find(d=>d?.key===heatDay);
  const maxCal=Math.max(1,...stats.calendar.map(d=>d?.duration??0));
  const topGenres=stats.genres.slice(0,6),genreMax=Math.max(1,...topGenres.map(g=>g.duration));
  const calendarMonth=(week:number)=>{const d=stats.calendar[week*7],prev=stats.calendar[(week-1)*7];return d&&(!prev||new Date(prev.date).getMonth()!==new Date(d.date).getMonth())?monthLabel(d.date):'';};
  return <div className="app-shell stats-shell archive-journal chronicle-shell">
    <header className="app-header archive-stats-header"><Brand onClick={onBack}/><div className="header-actions"><AmbientButton/><ThemeButton/><button className="button button--secondary" type="button" onClick={onBack}><Icon name="chevron-left" size={18}/> Biblioteca</button></div></header>
    <main className="stats-main archive-journal-main chronicle-main">
      <section className="chronicle-hero" aria-labelledby="chronicle-title">
        <Firelight/>
        <div className="chronicle-hero-copy"><h1 id="chronicle-title">Crònica de lectura</h1><p className="chronicle-total-label">Temps total de lectura</p><strong className="chronicle-grand-total">{time(stats.duration)}</strong><span className="chronicle-total-caption">{sessions.length} {sessions.length===1?'sessió':'sessions'} · {stats.activeDays} {stats.activeDays===1?'dia actiu':'dies actius'}</span><button className="button chronicle-jump" onClick={()=>document.getElementById('reading-record')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}>Obre el registre <Icon name="arrow-down" size={16}/></button></div>
        <div className="chronicle-seals" aria-label="Resum de lectura">
          <div className="chronicle-seal"><span className="seal-icon"><Icon name="calendar" size={19}/></span><strong>{time(stats.today)}</strong><span>Avui</span></div>
          <div className="chronicle-seal"><span className="seal-icon"><Icon name="flame" size={20}/></span><strong>{stats.streak}</strong><span>{stats.streak===1?'Dia de ratxa':'Dies de ratxa'}</span></div>
          <div className="chronicle-seal"><span className="seal-icon"><Icon name="book" size={20}/></span><strong>{stats.status.finished}<small>/{books.length}</small></strong><span>Llibres acabats</span></div>
          <div className="chronicle-seal"><span className="seal-icon"><Icon name="speaker" size={19}/></span><strong>{time(stats.tts)}</strong><span>Amb narració</span></div>
        </div>
      </section>
      <section className="chronicle-observatory">
        <div className="observatory-activity">
          <div className="journal-panel-head"><div><h2>Ritme de lectura</h2><p>{time(periodDuration)} els últims {period} dies</p></div><div className="journal-period" aria-label="Període del gràfic">{[7,14,30].map(n=><button key={n} aria-pressed={period===n} onClick={()=>{setPeriod(n);setChosen('');}}>{n} d</button>)}</div></div>
          <div className="observatory-selected" aria-live="polite"><span>{dateLabel(selected.date)}</span><strong>{time(selected.duration)}</strong>{selected.tts>0&&<small>{time(selected.tts)} amb veu</small>}</div>
          <ReadingConstellation days={days} ceiling={ceiling} selected={selected} onSelect={setChosen}/>
          <div className="journal-legend"><span><i className="legend-gold"/> Temps total</span><span><i className="legend-green"/> Dins del total: narració</span></div>
          {!periodDuration&&<p className="journal-empty-inline">No hi ha activitat en aquest període.</p>}
        </div>
        <div className="observatory-collection">
          <h2>La col·lecció</h2>
          <div className="archive-orbit" role="img" aria-label={`${stats.status.finished} acabats, ${stats.status.reading} en lectura, ${stats.status.pending} pendents`} style={{'--finished':`${finish}%`,'--reading-end':`${finish+reading}%`} as CSSProperties}><div className="archive-orbit-ring"><div><Icon name="book" size={22}/><strong>{Math.round(finish)}%</strong><span>Acabats</span></div></div></div>
          <div className="journal-status-list">{([['finished','Acabats',stats.status.finished],['reading','En lectura',stats.status.reading],['pending','Pendents',stats.status.pending]] as const).map(([key,text,count])=><div key={key}><i className={`journal-dot ${key}`}/><span>{text}</span><strong>{count}</strong></div>)}</div>
        </div>
      </section>

      <section id="reading-record" className="chronicle-record">
        <header className="chronicle-record-head"><div><h2>Registre de lectures</h2><p>{history.length} {history.length===1?'sessió registrada':'sessions registrades'}</p></div><label className="chronicle-filter"><span>Llibre</span><select value={historyBook} onChange={e=>{setHistoryBook(e.target.value);setSessionLimit(6);}}><option value="">Tots els llibres</option>{historyBooks.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}</select></label></header>
        <div className="chronicle-manuscript">
          {chronicles.length?chronicles.map(day=><section className="record-day" key={day.key}>
            <div className="record-day-heading"><span className="record-datestamp"><strong>{new Date(day.date).getDate()}</strong><small>{monthLabel(day.date)}</small></span><div><h3>{dateLabel(day.date)}</h3><span>{day.sessions.length} {day.sessions.length===1?'entrada visible':'entrades visibles'} · {time(day.duration)} registrats en aquestes entrades</span></div></div>
            <div className="record-entries">{day.sessions.map(s=>{const book=bookMap.get(s.bookId),delta=s.endProgress-s.startProgress,voice=pct(s.ttsMs,s.durationMs);return <article className="record-entry" key={s.id}>
              <div className="record-entry-top"><time dateTime={new Date(s.startedAt).toISOString()}>{clock(s.startedAt)}</time><span>{s.endedAt?'Sessió tancada':'Sessió registrada'}</span><span className="record-seal" title={s.ttsMs?'Amb narració':'Sense narració'}><Icon name={s.ttsMs?'speaker':'book'} size={18}/></span></div>
              <div className="record-book">{book?<button className="record-book-cover" onClick={()=>onOpenBook(book.id,book)} aria-label={`Obre ${book.title}`}><BookCover blob={book.coverBlob} title={book.title}/></button>:<span className="record-missing"><Icon name="book" size={26}/></span>}<div><h4>{book?.title??'Llibre eliminat'}</h4>{book&&<p>{book.author}</p>}<strong className="record-duration">{time(s.durationMs)}</strong></div></div>
              <div className="record-progress-caption"><span>{percent(s.startProgress)}% → {percent(s.endProgress)}%</span><strong>{delta>0?'+':''}{Math.round(delta*100)}%</strong></div>
              <div className="record-progress-track" aria-label={`Del ${percent(s.startProgress)}% al ${percent(s.endProgress)}%`}><i style={{width:`${pct(s.startProgress,1)}%`}}/><b style={{left:`${Math.min(s.startProgress,s.endProgress)*100}%`,width:`${Math.abs(delta)*100}%`}}/><em style={{left:`${s.endProgress*100}%`}}/></div>
              <div className="record-mode"><span><Icon name={s.ttsMs?'speaker':'book'} size={14}/>{s.ttsMs?time(s.ttsMs)+' amb narració':'Lectura sense veu'}</span>{s.ttsMs>0&&<span>{Math.round(voice)}% de la sessió</span>}</div>
            </article>;})}</div>
          </section>):<div className="record-empty"><Icon name="book" size={36}/><h3>El registre encara és en blanc</h3><p>Quan llegeixis, cada sessió quedarà escrita aquí amb el llibre, la durada i el teu progrés real.</p><button className="button" onClick={onBack}>Torna a la biblioteca</button></div>}
          {history.length>sessionLimit&&<button className="record-more" onClick={()=>setSessionLimit(n=>n+12)}>Mostra més entrades <Icon name="arrow-down" size={17}/></button>}
          {sessionLimit>6&&<button className="record-more" onClick={()=>setSessionLimit(6)}>Mostra només les últimes sis <Icon name="arrow-up" size={17}/></button>}
        </div>
      </section>

      <div className="chronicle-insights">
        <section className="journal-panel journal-habits chronicle-insight"><div className="journal-panel-head"><div><h2>Constel·lació de lectures</h2><p>Últimes 12 setmanes</p></div><strong className="journal-habit-count">{stats.calendar.filter(d=>d&&d.duration>0).length}<small> dies actius</small></strong></div>
          <div className="journal-calendar" aria-label="Calendari de lectura de les últimes dotze setmanes"><div className="journal-weekdays"><span>Dl</span><span>Dc</span><span>Dv</span><span>Dg</span></div><div className="journal-calendar-content"><div className="journal-months">{Array.from({length:12},(_,w)=><span key={w}>{calendarMonth(w)}</span>)}</div><div className="journal-heat">{stats.calendar.map((d,i)=>d?<button type="button" aria-label={`${dateLabel(d.date)}: ${time(d.duration)}`} key={d.key} title={`${dateLabel(d.date)} · ${time(d.duration)}`} data-level={d.duration===0?0:Math.min(4,Math.max(1,Math.ceil(d.duration/maxCal*4)))} aria-pressed={d.key===heatDay} onClick={()=>setHeatDay(d.key)}/>:<span key={`future-${i}`} className="future"/>)}</div></div></div>
          {selectedHeat&&<p className="journal-heat-readout" role="status">{dateLabel(selectedHeat.date)} · <strong>{time(selectedHeat.duration)}</strong></p>}<div className="journal-legend heat-legend">Menys {Array.from({length:5},(_,i)=><i key={i} data-level={i}/>)} Més</div>
        </section>
        <section className="journal-panel chronicle-insight chronicle-voice"><div className="journal-panel-head"><div><h2>Lectura i veu</h2><p>Temps registrat</p></div><Icon name="speaker" size={24}/></div><div className="voice-medallion" style={{'--voice':`${listen}%`,'--voice-track':stats.duration?'var(--archive-gold)':'var(--archive-pending)'} as CSSProperties}><div><strong>{Math.round(listen)}%</strong><span>amb veu</span></div></div><div className="journal-status-list"><div><i className="journal-dot reading"/><span>Sense veu</span><strong>{time(stats.visual)}</strong></div><div><i className="journal-dot finished"/><span>Amb narració</span><strong>{time(stats.tts)}</strong></div></div></section>
        <section className="journal-panel chronicle-insight chronicle-genres"><div className="journal-panel-head"><div><h2>Gèneres més llegits</h2><p>Temps registrat per gènere</p></div></div>{topGenres.length?topGenres.map(g=><div className="journal-genre" key={g.name}><div><span>{g.name}</span><strong>{time(g.duration)}</strong></div><div className="journal-genre-track"><i style={{width:`${pct(g.duration,genreMax)}%`}}/></div></div>):<p className="journal-empty-inline">Classifica els llibres per veure els teus gèneres.</p>}</section>
        <section className="journal-panel chronicle-insight chronicle-books"><div className="journal-panel-head"><div><h2>Progrés per llibre</h2><p>{books.length} {books.length===1?'llibre':'llibres'} a la col·lecció</p></div></div>{books.length?<div className="chronicle-book-grid">{sortedBooks.slice(0,showBooks?undefined:6).map(book=><button key={book.id} className="chronicle-book-tile" onClick={()=>onOpenBook(book.id,book)}><BookCover blob={book.coverBlob} title={book.title}/><div><strong>{book.title}</strong><span>{book.author}</span><ProgressBar value={book.progress} label={`${percent(book.progress)}%`} compact/><small>{time(stats.byBook.get(book.id)??0)} · {book.finishedAt?'Final: '+formatDate(book.finishedAt):'Inici: '+formatDate(book.startedAt)}</small></div></button>)}</div>:<p className="journal-empty-inline">Encara no hi ha llibres.</p>}{books.length>6&&<button className="text-button journal-more" onClick={()=>setShowBooks(v=>!v)}>{showBooks?'Mostra menys':'Veure tots els llibres'}<Icon name="arrow-down" size={16}/></button>}</section>
      </div>
      <footer className="journal-footer"><span>The Archive · V4.0.4</span><span>La narració ja està inclosa en el temps total.</span><span role="status">{sync.busy?'Sincronitzant…':sync.result.message}{hasCloudSession()&&<button className="text-button" disabled={sync.busy} onClick={sync.refresh}>Sincronitza</button>}</span></footer>
    </main>
  </div>;
}
