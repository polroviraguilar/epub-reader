import type { TocItem } from '../types';
import { Icon } from './Icon';

interface ReaderTocPanelProps {
  items: TocItem[];
  currentHref?: string;
  onSelect: (href: string) => void;
  onPreviousChapter: () => void;
  onNextChapter: () => void;
}

function TocBranch({ items, currentHref, onSelect, depth = 0 }: { items: TocItem[]; currentHref?: string; onSelect: (href: string) => void; depth?: number }) {
  return (
    <ul className="toc-list" style={{ '--toc-depth': depth } as React.CSSProperties}>
      {items.map((item, index) => (
        <li key={`${item.href}-${index}`}>
          <button className={currentHref && item.href.split('#')[0] === currentHref.split('#')[0] ? 'is-active' : ''} type="button" onClick={() => onSelect(item.href)}>{item.label}</button>
          {item.subitems?.length ? <TocBranch items={item.subitems} currentHref={currentHref} onSelect={onSelect} depth={depth + 1} /> : null}
        </li>
      ))}
    </ul>
  );
}

export function ReaderTocPanel({ items, currentHref, onSelect, onPreviousChapter, onNextChapter }: ReaderTocPanelProps) {
  return (
    <div className="reader-panel-content toc-panel-content">
      <div className="chapter-nav-buttons">
        <button className="button button--small" type="button" onClick={onPreviousChapter}><Icon name="chevron-left" size={17} /> Capítol anterior</button>
        <button className="button button--small" type="button" onClick={onNextChapter}>Següent <Icon name="chevron-right" size={17} /></button>
      </div>
      {items.length > 0 ? <TocBranch items={items} currentHref={currentHref} onSelect={onSelect} /> : <p className="muted">Aquest EPUB no conté un índex navegable.</p>}
    </div>
  );
}
