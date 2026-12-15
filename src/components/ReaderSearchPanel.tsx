import { useEffect, useRef } from 'react';
import type { SearchResult } from '../types';
import { Icon } from './Icon';

interface ReaderSearchPanelProps {
  query: string;
  results: SearchResult[];
  busy: boolean;
  activeIndex: number;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  onSelect: (result: SearchResult, index: number) => void;
  onPrevious: () => void;
  onNext: () => void;
}

export function ReaderSearchPanel({
  query,
  results,
  busy,
  activeIndex,
  onQueryChange,
  onSearch,
  onSelect,
  onPrevious,
  onNext
}: ReaderSearchPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);

  return (
    <div className="reader-panel-content search-panel-content">
      <form
        className="reader-search-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch();
        }}
      >
        <Icon name="search" size={18} />
        <input ref={inputRef} value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Paraula o frase" />
        <button className="button button--small" type="submit" disabled={busy || !query.trim()}>{busy ? 'Cercant…' : 'Cerca'}</button>
      </form>

      {results.length > 0 ? (
        <div className="search-result-nav">
          <span>{activeIndex + 1} de {results.length}</span>
          <div>
            <button className="icon-button" type="button" onClick={onPrevious} aria-label="Coincidència anterior"><Icon name="chevron-left" /></button>
            <button className="icon-button" type="button" onClick={onNext} aria-label="Coincidència següent"><Icon name="chevron-right" /></button>
          </div>
        </div>
      ) : null}

      <div className="search-results">
        {!busy && query.trim() && results.length === 0 ? <p className="muted">No hi ha coincidències. Prem «Cerca» després de canviar el text.</p> : null}
        {results.map((result, index) => (
          <button key={`${result.cfi}-${index}`} className={index === activeIndex ? 'is-active' : ''} type="button" onClick={() => onSelect(result, index)}>
            <strong>{result.chapterLabel}</strong>
            <span>{result.excerpt}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
