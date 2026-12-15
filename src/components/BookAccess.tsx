import { useEffect, useState } from 'react';
import { ensureLocalEpub } from '../cloud/library';
import { ReaderPage } from './ReaderPage';
import type { ToastMessage } from '../types';
interface Props {bookId:string;onBack:()=>void;addToast:(text:string,kind?:ToastMessage['kind'])=>void}
export function BookAccess(props:Props) {
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const [error,setError]=useState('');const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;setState('loading');
    void ensureLocalEpub(props.bookId).then(()=>{if(active)setState('ready');}).catch(e=>{if(active){setError(e instanceof Error?e.message:'No s’ha pogut obrir el llibre.');setState('error');}});
    return()=>{active=false;};
  },[props.bookId,attempt]);
  if(state==='ready')return <ReaderPage {...props}/>;
  return <main className="folio-download-screen" role="status"><div className="folio-download-box"><span className="folio-mark" aria-hidden="true"><i/><i/><i/></span><p className="eyebrow">FOLIO · LECTURA</p>{state==='loading'?<><div className="folio-download-spinner"/><h1>Preparant el llibre.</h1><p>Si encara no és al dispositiu, es descarregarà des del núvol.</p></>:<><h1>No s’ha pogut obrir.</h1><p>{error}</p><button className="button button--primary" onClick={()=>setAttempt(a=>a+1)}>Torna-ho a provar</button></>}<button className="button button--ghost" onClick={props.onBack}>Torna a la biblioteca</button></div></main>;
}
