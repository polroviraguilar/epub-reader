import { useEffect, useState } from 'react';
import { holdProgress, PROGRESS_CHANGED_EVENT, progressErrorMessage, syncBookProgress } from '../cloud/progress';
import { hasCloudSession } from '../cloud/auth';
import { ensureLocalEpub } from '../cloud/library';
import { ReaderPage } from './ReaderPage';
import type { ToastMessage } from '../types';
interface Props {bookId:string;onBack:()=>void;addToast:(text:string,kind?:ToastMessage['kind'])=>void}
export function BookAccess(props:Props) {
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const [error,setError]=useState('');const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;setState('loading');
    const release=holdProgress(props.bookId);
    void (async()=>{
      try {
        await ensureLocalEpub(props.bookId);
        if(!active)return;
        // Pull the latest cloud CFI before the rendition ever opens. A
        // network failure does not prevent offline reading of a local EPUB.
        try {await syncBookProgress(props.bookId,{allowPull:true,isActive:()=>active});}
        catch(e){if(active)props.addToast(progressErrorMessage(e),'warning');}
        if(active)setState('ready');
      } catch(e){if(active){setError(e instanceof Error?e.message:'No s’ha pogut obrir el llibre.');setState('error');}}
    })();
    return()=>{active=false;release();};
  },[props.bookId,attempt,props.addToast]);
  useEffect(()=>{
    if(state!=='ready')return;
    let active=true,busy=false,warned=false,failed=false;
    let timer:number|undefined;
    const refresh=async(keepalive=false)=>{
      if(!active||busy||!navigator.onLine||!hasCloudSession())return;
      busy=true;
      try {
        const result=await syncBookProgress(props.bookId,{keepalive});
        if(active&&result.remoteAhead&&!warned){warned=true;props.addToast('Un altre dispositiu té un punt de lectura més recent. Torna a la biblioteca i reobre el llibre per reprendre’l.','info');}
        if(!result.remoteAhead)warned=false;
        failed=false;
      }catch(e){if(active&&!failed){failed=true;props.addToast(progressErrorMessage(e),'warning');}}
      finally{busy=false;}
    };
    const schedule=(event:Event)=>{
      if((event as CustomEvent<string>).detail!==props.bookId)return;
      if(timer!==undefined)return;
      timer=window.setTimeout(()=>{timer=undefined;void refresh();},1800);
    };
    const foreground=()=>{if(document.visibilityState==='visible')void refresh();else void refresh(true);};
    const online=()=>void refresh();const pagehide=()=>void refresh(true);
    const interval=window.setInterval(()=>{if(!document.hidden)void refresh();},15_000);
    window.addEventListener(PROGRESS_CHANGED_EVENT,schedule);window.addEventListener('online',online);window.addEventListener('focus',online);window.addEventListener('pagehide',pagehide);
    document.addEventListener('visibilitychange',foreground);
    return()=>{
      active=false;window.clearTimeout(timer);window.clearInterval(interval);
      window.removeEventListener(PROGRESS_CHANGED_EVENT,schedule);window.removeEventListener('online',online);window.removeEventListener('focus',online);window.removeEventListener('pagehide',pagehide);document.removeEventListener('visibilitychange',foreground);
      // Let ReaderPage finish its local writes first. The library also
      // runs a full synchronization on mount, even if this request fails.
      window.setTimeout(()=>{void syncBookProgress(props.bookId,{keepalive:true}).catch(()=>undefined);},200);
    };
  },[state,props.bookId,props.addToast]);
  if(state==='ready')return <ReaderPage {...props}/>;
  return <main className="folio-download-screen" role="status"><div className="folio-download-box"><span className="folio-mark" aria-hidden="true"><i/><i/><i/></span><p className="eyebrow">FOLIO · LECTURA</p>{state==='loading'?<><div className="folio-download-spinner"/><h1>Preparant el llibre.</h1><p>Si encara no és al dispositiu, es descarregarà des del núvol.</p></>:<><h1>No s’ha pogut obrir.</h1><p>{error}</p><button className="button button--primary" onClick={()=>setAttempt(a=>a+1)}>Torna-ho a provar</button></>}<button className="button button--ghost" onClick={props.onBack}>Torna a la biblioteca</button></div></main>;
}
