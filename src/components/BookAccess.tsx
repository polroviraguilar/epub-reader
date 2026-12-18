import {ArchiveMark} from './ArchiveBrand';
import { useEffect, useState } from 'react';
import { holdProgress, PROGRESS_CHANGED_EVENT, progressErrorMessage, syncBookProgress } from '../cloud/progress';
import { CLOUD_AUTH_EVENT, hasCloudSession } from '../cloud/auth';
import { ensureLocalEpub } from '../cloud/library';
import { ReaderPage } from './ReaderPage';
import type { ToastMessage } from '../types';
interface Props {bookId:string;resumeBookmark?:boolean;onBack:()=>void;addToast:(text:string,kind?:ToastMessage['kind'])=>void}
export function BookAccess(props:Props) {
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const [remoteAhead,setRemoteAhead]=useState(false);
  const [error,setError]=useState('');const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true,opening=true;let deadline:number|undefined;setState('loading');setRemoteAhead(false);
    const release=holdProgress(props.bookId);
    void (async()=>{
      try {
        await ensureLocalEpub(props.bookId);
        if(!active)return;
        // A cached book must never be blocked by a slow connection. Once
        // the reader opens, a late cloud answer may notify but cannot relocate it.
        const pull=syncBookProgress(props.bookId,{allowPull:true,isActive:()=>active&&opening});
        const limit=new Promise<void>(resolve=>{deadline=window.setTimeout(resolve,1500);});
        void pull.then(result=>{if(active&&result.remoteAhead)setRemoteAhead(true);}).catch(e=>{if(active&&opening)props.addToast(progressErrorMessage(e),'warning');});
        await Promise.race([pull.catch(()=>undefined),limit]);
        opening=false;window.clearTimeout(deadline);
        if(active)setState('ready');
      } catch(e){if(active){setError(e instanceof Error?e.message:'No s’ha pogut obrir el llibre.');setState('error');}}
    })();
    return()=>{active=false;opening=false;window.clearTimeout(deadline);release();};
  },[props.bookId,attempt,props.addToast]);
  useEffect(()=>{
    if(state!=='ready')return;
    let active=true,busy=false,queued=false,failed=false,retryAt=0,failures=0;
    let timer:number|undefined;
    const refresh=async(keepalive=false)=>{
      if(!active||!navigator.onLine||!hasCloudSession())return;
      if(busy){queued=true;return;}
      if(!keepalive&&Date.now()<retryAt)return;
      busy=true;
      try {
        const result=await syncBookProgress(props.bookId,{keepalive});
        if(active)setRemoteAhead(result.remoteAhead);
        failed=false;failures=0;retryAt=0;
      }catch(e){failures++;retryAt=Date.now()+Math.min(120_000,5000*2**Math.min(failures-1,5));if(active&&!failed){failed=true;props.addToast(progressErrorMessage(e),'warning');}}
      finally{busy=false;if(queued&&active){queued=false;void refresh();}}
    };
    const schedule=(event:Event)=>{
      if((event as CustomEvent<string>).detail!==props.bookId)return;
      if(timer!==undefined)return;
      timer=window.setTimeout(()=>{timer=undefined;void refresh();},1800);
    };
    const foreground=()=>{if(document.visibilityState==='visible')void refresh();else void refresh(true);};
    const online=()=>{retryAt=0;void refresh();};const pagehide=()=>void refresh(true);
    const interval=window.setInterval(()=>{if(!document.hidden)void refresh();},15_000);
    window.addEventListener(PROGRESS_CHANGED_EVENT,schedule);window.addEventListener('online',online);window.addEventListener('focus',online);window.addEventListener(CLOUD_AUTH_EVENT,online);window.addEventListener('pagehide',pagehide);
    document.addEventListener('visibilitychange',foreground);
    void refresh();
    return()=>{
      active=false;window.clearTimeout(timer);window.clearInterval(interval);
      window.removeEventListener(PROGRESS_CHANGED_EVENT,schedule);window.removeEventListener('online',online);window.removeEventListener('focus',online);window.removeEventListener(CLOUD_AUTH_EVENT,online);window.removeEventListener('pagehide',pagehide);document.removeEventListener('visibilitychange',foreground);
      // Let ReaderPage finish its local writes first. The library also
      // runs a full synchronization on mount, even if this request fails.
      window.setTimeout(()=>{void syncBookProgress(props.bookId,{keepalive:true}).catch(()=>undefined);},200);
    };
  },[state,props.bookId,props.addToast]);
  if(state==='ready')return <ReaderPage {...props} remoteAhead={remoteAhead}/>;
  return <main className="archive-download-screen" role="status"><div className="archive-download-box"><ArchiveMark/><p className="eyebrow">THE ARCHIVE · LECTURA</p>{state==='loading'?<><div className="archive-download-spinner"/><h1>Preparant el llibre.</h1><p>Si encara no és al dispositiu, es descarregarà des del núvol.</p></>:<><h1>No s’ha pogut obrir.</h1><p>{error}</p><button className="button button--primary" onClick={()=>setAttempt(a=>a+1)}>Torna-ho a provar</button></>}<button className="button button--ghost" onClick={props.onBack}>Torna a la biblioteca</button></div></main>;
}
