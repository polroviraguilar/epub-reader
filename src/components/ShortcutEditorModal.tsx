import { useEffect, useState } from 'react';
import { db } from '../db';
import { DEFAULT_SHORTCUTS } from '../defaultSettings';
import type { ShortcutAction, ShortcutMap } from '../types';
import { Modal } from './Modal';

const labels: Record<ShortcutAction, string> = {
  nextPage: 'Pàgina següent',
  previousPage: 'Pàgina anterior',
  scrollUp: 'Desplaça amunt',
  scrollDown: 'Desplaça avall',
  bookmark: 'Punt de llibre',
  search: 'Cerca dins del llibre',
  ttsPlayPause: 'Reprodueix o pausa la veu',
  ttsStop: 'Atura la veu',
  toggleCursor: 'Activa o desactiva el cursor',
  openAppearance: 'Obre la personalització',
  openToc: 'Obre l’índex',
  close: 'Tanca menús o pantalla completa',
  fontIncrease: 'Augmenta la lletra',
  fontDecrease: 'Redueix la lletra',
  cycleTheme: 'Canvia el tema'
};

const actions = Object.keys(labels) as ShortcutAction[];

function displayKey(key: string): string {
  if (key === ' ') return 'Espai';
  if (key === 'ArrowRight') return 'Fletxa dreta';
  if (key === 'ArrowLeft') return 'Fletxa esquerra';
  if (key === 'ArrowUp') return 'Fletxa amunt';
  if (key === 'ArrowDown') return 'Fletxa avall';
  if (key === 'Escape') return 'Esc';
  return key.length === 1 ? key.toLocaleUpperCase('ca') : key;
}

interface ShortcutEditorModalProps {
  open: boolean;
  shortcuts: ShortcutMap;
  onClose: () => void;
  onSaved: (shortcuts: ShortcutMap) => void;
}

export function ShortcutEditorModal({ open, shortcuts, onClose, onSaved }: ShortcutEditorModalProps) {
  const [draft, setDraft] = useState<ShortcutMap>(() => ({ ...structuredClone(DEFAULT_SHORTCUTS), ...structuredClone(shortcuts) }));
  const [capturing, setCapturing] = useState<ShortcutAction>();

  useEffect(() => {
    if (open) setDraft({ ...structuredClone(DEFAULT_SHORTCUTS), ...structuredClone(shortcuts) });
  }, [open, shortcuts]);

  useEffect(() => {
    if (!capturing) return;
    const handler = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setCapturing(undefined);
        return;
      }
      setDraft((current) => ({ ...current, [capturing]: [event.key] }));
      setCapturing(undefined);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [capturing]);

  const save = async () => {
    await db.settings.update('global', { shortcuts: draft });
    onSaved(draft);
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Dreceres de teclat"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="button button--ghost" type="button" onClick={() => setDraft(structuredClone(DEFAULT_SHORTCUTS))}>
            Restaura les dreceres
          </button>
          <button className="button button--primary" type="button" onClick={() => void save()}>Desa</button>
        </>
      }
    >
      <p className="modal-intro">Prem «Canvia» i, tot seguit, la tecla que vulguis assignar. Una tecla només activa l’acció quan no estàs escrivint en un camp.</p>
      <div className="shortcut-list">
        {actions.map((action) => (
          <div className="shortcut-row" key={action}>
            <span>{labels[action]}</span>
            <div className="key-list">
              {(draft[action] ?? DEFAULT_SHORTCUTS[action]).map((key) => <kbd key={key}>{displayKey(key)}</kbd>)}
            </div>
            <button
              className={`button button--small${capturing === action ? ' is-capturing' : ''}`}
              type="button"
              onClick={() => setCapturing(action)}
            >
              {capturing === action ? 'Prem una tecla…' : 'Canvia'}
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
