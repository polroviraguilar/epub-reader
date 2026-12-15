import { useEffect, useRef, useState } from 'react';
import { exportBackup, importBackup } from '../utils/backup';
import { downloadBlob } from '../utils/download';
import {
  formatBytes,
  getStorageSummary,
  requestPersistentStorage,
  type StorageSummary
} from '../utils/storage';
import { Icon } from './Icon';
import { Modal } from './Modal';

interface BackupModalProps {
  open: boolean;
  onClose: () => void;
  onMessage: (message: string, kind?: 'success' | 'warning' | 'error' | 'info') => void;
}

export function BackupModal({ open, onClose, onMessage }: BackupModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [storage, setStorage] = useState<StorageSummary>();

  useEffect(() => {
    if (!open) return;
    void getStorageSummary().then(setStorage).catch(() => undefined);
  }, [open]);

  const exportData = async () => {
    setBusy(true);
    try {
      const blob = await exportBackup();
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `lector-epub-copia-${date}.zip`);
      onMessage('S’ha exportat la còpia de seguretat.');
    } catch (error) {
      console.error(error);
      onMessage(error instanceof Error ? error.message : 'No s’ha pogut exportar la còpia.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const restoreData = async (file: File) => {
    setBusy(true);
    try {
      const result = await importBackup(file);
      const newBooks = result.importedBooks === 1 ? '1 llibre nou' : `${result.importedBooks} llibres nous`;
      const restoredBooks = result.duplicateBooks === 1
        ? '1 llibre existent restaurat'
        : `${result.duplicateBooks} llibres existents restaurats`;
      const newSessions = result.importedSessions === 1 ? '1 sessió nova' : `${result.importedSessions} sessions noves`;
      onMessage(`Còpia importada: ${newBooks}, ${restoredBooks} i ${newSessions}.`);
      setStorage(await getStorageSummary());
    } catch (error) {
      console.error(error);
      onMessage(error instanceof Error ? error.message : 'No s’ha pogut importar la còpia.', 'error');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const persist = async () => {
    const granted = await requestPersistentStorage();
    setStorage(await getStorageSummary());
    onMessage(
      granted
        ? 'El navegador ha concedit emmagatzematge persistent.'
        : 'El navegador no ha concedit emmagatzematge persistent.',
      granted ? 'success' : 'warning'
    );
  };

  return (
    <Modal open={open} title="Còpies i emmagatzematge" onClose={onClose}>
      <div className="backup-grid">
        <section className="settings-card">
          <Icon name="download" size={28} />
          <h3>Exporta una còpia</h3>
          <p>Inclou els EPUB, portades, progrés, punts de llibre, preferències, col·leccions i estadístiques. Si algun llibre només és al núvol, es descarregarà abans d’exportar.</p>
          <button className="button button--primary" type="button" onClick={() => void exportData()} disabled={busy}>
            Exporta el fitxer ZIP
          </button>
        </section>
        <section className="settings-card">
          <Icon name="upload" size={28} />
          <h3>Importa una còpia</h3>
          <p>Combina les dades amb la biblioteca actual. Si un EPUB ja existeix, en restaura el progrés sense duplicar el fitxer.</p>
          <button className="button button--secondary" type="button" onClick={() => inputRef.current?.click()} disabled={busy}>
            Selecciona una còpia
          </button>
          <input
            ref={inputRef}
            className="visually-hidden"
            type="file"
            accept=".zip,application/zip"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void restoreData(file);
            }}
          />
        </section>
      </div>
      <section className="storage-panel">
        <div>
          <h3>Emmagatzematge local</h3>
          <p>
            {storage
              ? `${formatBytes(storage.usage)} utilitzats de ${formatBytes(storage.quota)} disponibles.`
              : 'Calculant l’espai utilitzat…'}
          </p>
          <p className="muted">
            {storage?.persisted
              ? 'Les dades tenen protecció d’emmagatzematge persistent.'
              : 'El navegador podria esborrar dades locals si necessita espai.'}
          </p>
        </div>
        {!storage?.persisted ? (
          <button className="button button--secondary" type="button" onClick={() => void persist()}>
            Protegeix les dades
          </button>
        ) : null}
      </section>
    </Modal>
  );
}
