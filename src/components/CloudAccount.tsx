import { useEffect, useState } from 'react';
import { beginGoogleLogin, endCloudSession, initializeAuth, CLOUD_AUTH_EVENT, type CloudState } from '../cloud/auth';
import { Modal } from './Modal';
import { Icon } from './Icon';
import {ArchiveMark} from './ArchiveBrand';

function GoogleMark() {
  return <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.8 6.1-14.9Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.6l-6.6-5c-1.8 1.2-4.2 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.9a12 12 0 0 1 0-7.8v-5.2H5.8a20 20 0 0 0 0 18.2Z"/><path fill="#EA4335" d="M24 11.7c3 0 5.7 1 7.8 3.1l5.8-5.7A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.8 14.9l6.8 5.2c1.6-4.8 6.1-8.4 11.4-8.4Z"/></svg>;
}
export function CloudAccount() {
  const [state, setState] = useState<CloudState>({ kind: 'checking' });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const refresh = () => { void initializeAuth().then(next => {
      if (!active) return;
      setState(next);
      if (next.kind === 'signed-out' && next.message) setOpen(true);
    }); };
    refresh();
    window.addEventListener('online', refresh);
    window.addEventListener('storage', refresh);
    window.addEventListener(CLOUD_AUTH_EVENT, refresh);
    return () => { active = false; window.removeEventListener('online', refresh); window.removeEventListener('storage', refresh); window.removeEventListener(CLOUD_AUTH_EVENT, refresh); };
  }, []);
  const act = async (action: 'login' | 'logout') => {
    setBusy(true); setError('');
    try {
      if (action === 'login') { await beginGoogleLogin(); return; }
      await endCloudSession();
      setState({ kind: 'signed-out' });
    } catch (e) { setError(e instanceof Error ? e.message : 'No s’ha pogut completar l’operació.'); }
    finally { setBusy(false); }
  };
  const connected = state.kind === 'signed-in';
  return <>
    <button className={`archive-account-button${connected ? ' is-connected' : ''}`} type="button" title={connected ? 'Compte connectat' : 'Compte The Archive'} aria-label="Compte The Archive" onClick={() => {setError('');setOpen(true);}}>
      {state.kind === 'signed-in' ? <span className="archive-account-initial">{state.user.name.trim().charAt(0).toUpperCase() || 'A'}</span> : <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17.5H6a4 4 0 0 1-.6-7.95A6.2 6.2 0 0 1 17.4 8a4.8 4.8 0 0 1 .8 9.5H17"/><path d="M12 12v8m-3-5 3-3 3 3"/></svg>}
      {connected && <span className="archive-account-dot"/>}
    </button>
    <Modal open={open} title="El teu compte" onClose={() => {if (!busy) setOpen(false);}}>
      <div className="archive-account-panel">
        <span className="archive-account-emblem"><ArchiveMark/></span>
        <p className="eyebrow">THE ARCHIVE · BIBLIOTECA PRIVADA</p>
        {state.kind === 'signed-in' ? <>
          <h3>{state.user.name}</h3><p className="archive-account-email">{state.user.email}</p>
          <div className="archive-account-status"><Icon name="check" size={17}/> Sessió verificada amb Google</div>
          <p>La biblioteca es sincronitza automàticament. Els EPUB es descarreguen quan els obres. El punt de lectura i de narració es comparteix entre dispositius. També es comparteixen les estadístiques, els favorits, les estanteries personals, els gèneres (amb el servidor V4), les etiquetes i els punts de llibre.</p>
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => void act('logout')}>{busy ? 'Tancant…' : 'Tanca la sessió'}</button>
        </> : state.kind === 'checking' ? <><h3>Verificant la sessió…</h3><p>Connectant amb el servidor de The Archive.</p></> : <>
          <h3>La teva biblioteca. A tot arreu.</h3>
          <p>Inicia sessió amb el compte de Google autoritzat per sincronitzar la biblioteca privada al núvol. Pots seguir utilitzant la biblioteca local sense iniciar sessió.</p>
          {state.kind === 'offline' && <p className="archive-account-notice">{state.message}</p>}
          {state.kind === 'signed-out' && state.message && <p className="archive-account-notice" role="status">{state.message}</p>}
          <button type="button" className="archive-google-button" disabled={busy} onClick={() => void act('login')}><GoogleMark/>{busy ? 'Connectant…' : 'Continua amb Google'}</button>
          {state.kind === 'offline' && <button className="button button--secondary" type="button" disabled={busy} onClick={() => {setBusy(true);void initializeAuth().then(setState).finally(() => setBusy(false));}}>Comprova la sessió</button>}
          <small>Només els fitxers gestionats per The Archive. No s’envien les preferències locals.</small>
        </>}
        {error && <p className="archive-account-notice" role="alert">{error}</p>}
      </div>
    </Modal>
  </>;
}
