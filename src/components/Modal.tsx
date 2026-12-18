import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  variant?: 'book';
}

export function Modal({ open, title, onClose, children, footer, wide = false, variant }: ModalProps) {
  const panel=useRef<HTMLElement>(null);
  const close=useRef(onClose);
  close.current=onClose;
  useEffect(() => {
    if (!open) return;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const focusables=()=>Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')??[]).filter(el=>el.getClientRects().length>0&&!el.classList.contains('visually-hidden')&&(variant!=='book'||(!el.closest('[inert]')&&getComputedStyle(el).visibility!=='hidden')));
    const raf=requestAnimationFrame(()=>{
      if(!panel.current?.contains(document.activeElement)) (focusables()[0]??panel.current)?.focus();
    });
    const handler = (event: KeyboardEvent) => {
      if(event.defaultPrevented||panel.current?.closest('[inert]'))return;
      if(event.key==='Escape'){event.preventDefault();close.current();return;}
      if(event.key!=='Tab')return;
      const list=focusables(),first=list[0],last=list.at(-1);
      if(!first){event.preventDefault();panel.current?.focus();return;}
      if(event.shiftKey&&(document.activeElement===first||(variant==='book'&&document.activeElement===panel.current)||!panel.current?.contains(document.activeElement))){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&(document.activeElement===last||(variant==='book'&&document.activeElement===panel.current)||!panel.current?.contains(document.activeElement))){event.preventDefault();first.focus();}
    };
    document.addEventListener('keydown', handler);
    return () => {cancelAnimationFrame(raf);document.removeEventListener('keydown', handler);document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus();};
  }, [open,variant]);

  if (!open) return null;

  return (
    <div className={`modal-backdrop${variant==='book'?' volume-backdrop':''}`} role="presentation" onMouseDown={onClose}>
      <section ref={panel} tabIndex={-1}
        className={`modal-card${wide ? ' modal-card--wide' : ''}${variant==='book'?' modal-card--volume':''}`}
        role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}>
        <header className="modal-header">
          <h2>{title}</h2>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Tanca"><Icon name="close" /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-footer">{footer}</footer> : null}
      </section>
    </div>
  );
}
