import { syncStats } from '../cloud/stats';
import { hasCloudSession } from '../cloud/auth';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { computeReadingStreak, formatDate, formatDateTime, formatDuration, localDayKey, startOfToday } from '../utils/time';
import { Icon } from './Icon';
import { ProgressBar } from './ProgressBar';

interface StatsPageProps {
  onBack: () => void;
  onOpenBook: (bookId: string) => void;
}

export function StatsPage({ onBack, onOpenBook }: StatsPageProps) {
  const [syncMessage,setSyncMessage]=useState('');
  const books = useLiveQuery(() => db.books.toArray(), [], []);
  const sessions = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().toArray(), [], []);

  const stats = useMemo(() => {
    const totalReadMs = sessions.reduce((sum, session) => sum + session.durationMs, 0);
    const totalTtsMs = sessions.reduce((sum, session) => sum + session.ttsMs, 0);
    const today = startOfToday();
    const todayReadMs = sessions
      .filter((session) => session.startedAt >= today)
      .reduce((sum, session) => sum + session.durationMs, 0);
    const finishedBooks = books.filter((book) => book.status === 'finished').length;
    const streak = computeReadingStreak(
      sessions.filter((session) => session.durationMs > 0).map((session) => session.startedAt)
    );

    const days = Array.from({ length: 14 }, (_, index) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (13 - index));
      const key = localDayKey(date.getTime());
      const value = sessions
        .filter((session) => localDayKey(session.startedAt) === key)
        .reduce((sum, session) => sum + session.durationMs, 0);
      return {
        key,
        label: new Intl.DateTimeFormat('ca-ES', { weekday: 'short', day: 'numeric' }).format(date),
        value
      };
    });
    const maxDay = Math.max(1, ...days.map((day) => day.value));

    return { totalReadMs, totalTtsMs, todayReadMs, finishedBooks, streak, days, maxDay };
  }, [books, sessions]);

  const bookMap = useMemo(() => new Map(books.map((book) => [book.id, book])), [books]);

  return (
    <div className="app-shell stats-shell">
      <header className="app-header folio-stats-header">
        <button className="folio-brand" type="button" onClick={onBack} aria-label="Folio, biblioteca"><span className="folio-mark" aria-hidden="true"><i/><i/><i/></span><span className="folio-wordmark">folio<span>.</span><small>LECTOR EPUB</small></span></button>
        <button className="button button--ghost" type="button" onClick={onBack}><Icon name="chevron-left" size={18}/> Torna a la biblioteca</button>
      </header>
      <main className="stats-main">
        <section className="library-heading">
          <div>
            <p className="eyebrow">EL TEU RITME</p>
            <h1>La teva activitat<span className="heading-dot">.</span></h1>
            <p>El temps que has dedicat a llegir, en perspectiva.</p>
            {hasCloudSession() && <button className="button button--ghost" onClick={() => {setSyncMessage('Sincronitzant…');void syncStats().then(()=>setSyncMessage(navigator.onLine?'Estadístiques actualitzades':'Sense connexió')).catch(()=>setSyncMessage('No s’ha pogut sincronitzar. Les dades locals es conserven.'));}}>Sincronitza estadístiques</button>}
            <p role="status">{syncMessage}</p>
          </div>
        </section>

        <section className="stat-card-grid">
          <article className="stat-card stat-card--lead"><Icon name="clock" /><span>Temps total</span><strong>{formatDuration(stats.totalReadMs)}</strong></article>
          <article className="stat-card"><Icon name="calendar" /><span>Avui</span><strong>{formatDuration(stats.todayReadMs)}</strong></article>
          <article className="stat-card"><Icon name="check" /><span>Llibres acabats</span><strong>{stats.finishedBooks}</strong></article>
          <article className="stat-card"><Icon name="stats" /><span>Ratxa actual</span><strong>{stats.streak} {stats.streak === 1 ? 'dia' : 'dies'}</strong></article>
          <article className="stat-card"><Icon name="speaker" /><span>Temps escoltat</span><strong>{formatDuration(stats.totalTtsMs)}</strong></article>
        </section>

        <section className="stats-panel">
          <div className="panel-heading">
            <div><p className="eyebrow">Últims 14 dies</p><h2>Temps de lectura diari</h2></div>
          </div>
          <div className="activity-chart" aria-label="Temps de lectura dels últims catorze dies">
            {stats.days.map((day) => (
              <div className="activity-column" key={day.key} title={`${day.label}: ${formatDuration(day.value)}`}>
                <div className="activity-bar-track"><span style={{ height: `${Math.max(day.value > 0 ? 8 : 0, (day.value / stats.maxDay) * 100)}%` }} /></div>
                <small>{day.label}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="stats-panel">
          <div className="panel-heading"><div><p className="eyebrow">Biblioteca</p><h2>Progrés per llibre</h2></div></div>
          {books.length === 0 ? <p className="muted">Encara no hi ha cap llibre.</p> : (
            <div className="book-stats-list">
              {books
                .slice()
                .sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0))
                .map((book) => (
                  <button className="book-stat-row" type="button" key={book.id} onClick={() => onOpenBook(book.id)}>
                    <div><strong>{book.title}</strong><span>{book.author}</span></div>
                    <ProgressBar value={book.progress} label={`${Math.round(book.progress * 100)}%`} compact />
                    <dl>
                      <div><dt>Inici</dt><dd>{formatDate(book.startedAt)}</dd></div>
                      <div><dt>Final</dt><dd>{formatDate(book.finishedAt)}</dd></div>
                    </dl>
                  </button>
                ))}
            </div>
          )}
        </section>

        <section className="stats-panel">
          <div className="panel-heading"><div><p className="eyebrow">Historial</p><h2>Sessions de lectura</h2></div></div>
          {sessions.length === 0 ? (
            <div className="empty-compact"><Icon name="clock" size={28} /><p>Les sessions apareixeran aquí quan tanquis un llibre després de llegir.</p></div>
          ) : (
            <div className="session-table-wrap">
              <table className="session-table">
                <thead><tr><th>Llibre</th><th>Inici</th><th>Durada</th><th>Avanç</th><th>Veu</th></tr></thead>
                <tbody>
                  {sessions.map((session) => {
                    const book = bookMap.get(session.bookId);
                    const delta = Math.max(0, session.endProgress - session.startProgress);
                    return (
                      <tr key={session.id}>
                        <td>{book?.title ?? 'Llibre eliminat'}</td>
                        <td>{formatDateTime(session.startedAt)}</td>
                        <td>{formatDuration(session.durationMs)}</td>
                        <td>{delta > 0 ? `+${Math.round(delta * 100)}%` : '—'}</td>
                        <td>{session.ttsMs > 0 ? formatDuration(session.ttsMs) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
