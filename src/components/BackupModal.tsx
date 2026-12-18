import { useEffect, useRef, useState } from 'react';
import { exportBackup, prepareBackup, applyPreparedBackup, type PreparedBackup, type BackupImportSummary } from '../utils/backup';
import { downloadBlob } from '../utils/download';
import { formatBytes, getStorageSummary, requestPersistentStorage, type StorageSummary } from '../utils/storage';
import { formatDate, formatDuration } from '../utils/time';
import { suspendCloudSync } from '../cloud/useLibrarySync';
import { Icon } from './Icon';
import { Modal } from './Modal';

interface BackupModalProps {
  open: boolean;
  onClose: () => void;
  onMessage: (message: string, kind?: 'success' | 'warning' | 'error' | 'info') => void;
}
export function BackupModal({ open, onClose, onMessage }: BackupModalProps) {
  const inputRef=useRef<HTMLInputElement>(null);
  const pauseRef=useRef<ReturnType<typeof suspendCloudSync>|null>(null);
  const mounted=useRef(false);
  const [busy,setBusy]=useState(false);
  const [storage,setStorage]=useState<StorageSummary>();
  const [prepared,setPrepared]=useState<PreparedBackup>();
  const [result,setResult]=useState<BackupImportSummary>();
  const [fileName,setFileName]=useState('');
  const [operation,setOperation]=useState('');
  const [progress,setProgress]=useState<{done:number;total:number;title:string}>();
  const [restorePreferences,setRestorePreferences]=useState(false);
  const [error,setError]=useState('');
  const release=()=>{pauseRef.current?.release();pauseRef.current=null;};

  useEffect(()=>{
    mounted.current=true;
    return()=>{mounted.current=false;pauseRef.current?.release();pauseRef.current=null;};
  },[]);
  useEffect(()=>{
    if(!open)return;
    void getStorageSummary().then(setStorage).catch(()=>undefined);
  },[open]);

  const reset=()=>{
    setPrepared(undefined);setResult(undefined);setProgress(undefined);setError('');setFileName('');setRestorePreferences(false);
    if(inputRef.current)inputRef.current.value='';
    release();
  };
  const close=()=>{if(busy)return;reset();onClose();};
  const exportData=async()=>{
    setBusy(true);setError('');setOperation('Preparant la còpia completa…');
    try{
      const blob=await exportBackup();
      downloadBlob(blob,`lector-epub-copia-${new Date().toISOString().slice(0,10)}.zip`);
      onMessage('S’ha exportat la còpia de seguretat.');
    }catch(e){setError(e instanceof Error?e.message:'No s’ha pogut exportar la còpia.');}
    finally{setBusy(false);setOperation('');}
  };
  const analyze=async(file:File)=>{
    reset();
    pauseRef.current=suspendCloudSync();
    setBusy(true);setFileName(file.name);setOperation('Analitzant la còpia…');
    try{
      const plan=await prepareBackup(file,(done,total,title)=>{if(mounted.current)setProgress({done,total,title});});
      if(!mounted.current)return;
      setPrepared(plan);
      void getStorageSummary().then(setStorage).catch(()=>undefined);
    }catch(e){if(mounted.current){setError(e instanceof Error?e.message:'No s’ha pogut analitzar la còpia.');release();}}
    finally{if(mounted.current){setBusy(false);setOperation('');setProgress(undefined);if(inputRef.current)inputRef.current.value='';}}
  };
  const confirmImport=async()=>{
    if(!prepared||busy)return;
    setBusy(true);setError('');setOperation('Esperant que acabi la sincronització en curs…');
    try{
      await pauseRef.current?.idle;
      if(!mounted.current)return;
      setOperation('Important les dades en una única transacció…');
      const imported=await applyPreparedBackup(prepared,{restorePreferences});
      if(!mounted.current)return;
      setResult(imported);setPrepared(undefined);
      void getStorageSummary().then(setStorage).catch(()=>undefined);
      onMessage('Importació local completada. Comprova el resultat abans de reprendre la sincronització.');
    }catch(e){
      if(mounted.current)setError(e instanceof Error?e.message:'No s’ha pogut importar la còpia. No s’ha modificat la biblioteca.');
    }finally{if(mounted.current){setBusy(false);setOperation('');}}
  };
  const persist=async()=>{
    try{
      const granted=await requestPersistentStorage();
      setStorage(await getStorageSummary());
      onMessage(granted?'El navegador ha concedit emmagatzematge persistent.':'El navegador no ha concedit emmagatzematge persistent.',granted?'success':'warning');
    }catch{onMessage('No s’ha pogut comprovar la protecció de l’emmagatzematge.','warning');}
  };
  const p=prepared?.preview;
  const insufficient=!!(p&&storage?.quota&&p.bytesToStore>Math.max(0,storage.quota-storage.usage));
  return (
    <Modal open={open} title={result?'Resultat de la importació':p?'Revisa la còpia':'Còpies i emmagatzematge'} onClose={close} wide={Boolean(p||result)}
      footer={p?<><button className="button button--ghost" disabled={busy} onClick={reset}>Cancel·la</button><button className="button button--primary" disabled={busy||insufficient} onClick={()=>void confirmImport()}>Confirma la importació</button></>:result?<button className="button button--primary" onClick={close}>Tanca i reprèn la sincronització</button>:undefined}>
      {busy&&<div className="archive-migration-progress" role="status"><div className="spinner"/><div><strong>{operation}</strong>{progress&&<><small>{progress.title} · {progress.done} de {progress.total}</small><progress max={Math.max(1,progress.total)} value={progress.done}/></>}</div></div>}
      {error&&<div className="archive-migration-message is-error" role="alert"><Icon name="warning"/><div><strong>No s’ha completat l’operació</strong><p>{error}</p></div></div>}
      {result?<>
        <div className="archive-migration-message is-success"><Icon name="check" size={24}/><div><strong>Biblioteca local actualitzada</strong><p>Els llibres verificats i les dades s’han integrat. Aquest resultat encara no certifica que hagin pujat al núvol.</p></div></div>
        <div className="archive-migration-metrics">
          <div><strong>{result.importedBooks}</strong><span>Llibres nous</span></div>
          <div><strong>{result.duplicateBooks}</strong><span>Llibres existents</span></div>
          <div><strong>{result.recoveredFiles}</strong><span>EPUB descarregats de la còpia</span></div>
          <div><strong>{result.importedSessions}</strong><span>Sessions noves</span></div>
          <div><strong>{result.updatedSessions}</strong><span>Sessions actualitzades</span></div>
          <div><strong>{result.existingSessions}</strong><span>Sessions no duplicades</span></div>
        </div>
        {result.repairedFiles>0&&<p className="help-text">{result.repairedFiles} fitxers locals reparats amb els EPUB verificats de la còpia.</p>}
        <p className="help-text">{result.updatedPositions} llibres existents amb posicions actualitzades · {result.preservedPositions} amb alguna posició local més recent conservada.</p>
        <div className="archive-migration-totals"><strong>Biblioteca resultant</strong><span>{result.totalBooks} llibres · {result.totalCollections} col·leccions · {result.totalSessions} sessions · {formatDuration(result.totalReadingMs)} de lectura</span><small>{result.preferencesImported?'Preferències de la còpia restaurades localment.':'Preferències actuals conservades.'}</small></div>
        <p className="help-text">Es manté la sincronització en pausa mentre aquesta finestra és oberta. Per revisar la biblioteca abans de pujar-la, continua sense connexió i tanca aquesta finestra.</p>
      </>:p?<>
        <div className="archive-migration-file"><Icon name="check" size={24}/><div><strong>{fileName}</strong><small>Exportada el {formatDate(p.exportedAt)} · EPUB verificats per SHA-256</small></div></div>
        <div className="archive-migration-metrics">
          <div><strong>{p.bookCount}</strong><span>Llibres a la còpia</span></div>
          <div><strong>{p.newBooks}</strong><span>Llibres nous previstos</span></div>
          <div><strong>{p.duplicateBooks}</strong><span>Coincidències per hash</span></div>
          <div><strong>{p.cachedCopies}</strong><span>EPUB del núvol recuperats</span></div>
          <div><strong>{p.collectionCount}</strong><span>Col·leccions a la còpia</span></div>
          <div><strong>{p.sessionCount}</strong><span>Sessions a la còpia</span></div>
        </div>
        <p className="help-text">Lectura registrada a la còpia: {formatDuration(p.readingMs)}.</p>
        {p.damagedCopies>0&&<div className="archive-migration-warning">{p.damagedCopies} còpies locals no coincideixen amb el hash. Es repararan amb els fitxers verificats del ZIP.</div>}
        <div className="archive-migration-totals"><strong>Espai addicional estimat: {formatBytes(p.bytesToStore)}</strong><small>{storage?.quota?`${formatBytes(Math.max(0,storage.quota-storage.usage))} disponibles segons el navegador.`:'No es pot estimar la capacitat disponible.'}</small></div>
        {insufficient&&<p className="archive-migration-warning" role="alert">No sembla haver-hi prou espai. Allibera espai abans d’importar; no esborris la biblioteca actual.</p>}
        {p.oversized.length>0&&<div className="archive-migration-warning"><strong>{p.oversized.length} EPUB superen 20 MiB.</strong><p>Es conservaran localment però no es pujaran al núvol: {p.oversized.slice(0,5).join(', ')}{p.oversized.length>5?'…':''}.</p></div>}
        {p.legacyOrganizationWarnings.length>0&&<div className="archive-migration-warning">Hi ha {p.legacyOrganizationWarnings.length} registres antics fora dels límits del núvol. Les dades locals noves es conserven; alguns camps no es podran sincronitzar.</div>}
        {p.localOnlySessions>0&&<div className="archive-migration-warning">{p.localOnlySessions} sessions tenen dates o durades fora del contracte del servidor. Es conservaran localment.</div>}
        {p.readingConflicts.length>0&&<details className="archive-migration-conflicts"><summary>{p.readingConflicts.length} llibres amb posicions diferents</summary><div>{p.readingConflicts.map((c,i)=><div className="archive-migration-conflict-row" key={i}><strong>{c.title}</strong><span>Actual: {Math.round(c.local*100)}% · còpia: {Math.round(c.backup*100)}%</span><small>{c.winner==='backup'?'Posició de la còpia més recent':'Es conserva la posició actual'}</small></div>)}</div></details>}
        {p.hasPreferences&&<label className="archive-migration-option"><input type="checkbox" checked={restorePreferences} disabled={busy} onChange={e=>setRestorePreferences(e.target.checked)}/><span><strong>Restaura també les preferències de la còpia</strong><small>Inclou aparença, dreceres i veu. Només afecta aquest dispositiu. Per defecte es conserva la configuració actual.</small></span></label>}
        <p className="help-text">No s’ha importat res encara. Es conserven les metadades actuals dels duplicats i prevalen les posicions més recents. Els recomptes es recalculen en confirmar. Conserva una còpia de V3 abans de continuar.</p>
      </>:<>
        <div className="backup-grid">
          <section className="settings-card"><Icon name="download" size={28}/><h3>Exporta una còpia</h3><p>Inclou els EPUB, portades, progrés, punts de llibre, preferències, col·leccions i estadístiques. Si algun llibre només és al núvol, es descarregarà abans d’exportar.</p><button className="button button--primary" type="button" disabled={busy} onClick={()=>void exportData()}>Exporta el fitxer ZIP</button></section>
          <section className="settings-card"><Icon name="upload" size={28}/><h3>Importa o migra una còpia</h3><p>Compatible amb la còpia completa de V2. Comprova els fitxers i revisa què s’importarà abans de confirmar.</p><button className="button button--secondary" type="button" disabled={busy} onClick={()=>inputRef.current?.click()}>Selecciona una còpia</button><input ref={inputRef} className="visually-hidden" type="file" accept=".zip,application/zip" onChange={e=>{const file=e.target.files?.[0];if(file)void analyze(file);}}/></section>
        </div>
        <section className="storage-panel"><div><h3>Emmagatzematge local</h3><p>{storage?`${formatBytes(storage.usage)} utilitzats de ${formatBytes(storage.quota)} disponibles.`:'Calculant l’espai utilitzat…'}</p><p className="muted">{storage?.persisted?'Les dades tenen protecció d’emmagatzematge persistent.':'El navegador podria esborrar dades locals si necessita espai.'}</p></div>{!storage?.persisted&&<button className="button button--secondary" type="button" disabled={busy} onClick={()=>void persist()}>Protegeix les dades</button>}</section>
      </>}
    </Modal>
  );
}
