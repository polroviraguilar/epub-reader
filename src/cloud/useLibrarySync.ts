import { useCallback, useEffect, useRef, useState } from 'react';
import { CLOUD_AUTH_EVENT } from './auth';
import { syncLibrary, type LibrarySyncResult } from './library';
export function useLibrarySync() {
  const [result,setResult]=useState<LibrarySyncResult>({kind:'local',count:0,pending:0,message:'Biblioteca local'});
  const [busy,setBusy]=useState(false);
  const mounted=useRef(false);
  const refresh=useCallback(()=>{
    if(!mounted.current)return;
    setBusy(true);
    void syncLibrary().then(value=>{if(mounted.current)setResult(value);}).finally(()=>{if(mounted.current)setBusy(false);});
  },[]);
  useEffect(()=>{
    mounted.current=true;
    const foreground=()=>{if(document.visibilityState==='visible')refresh();};
    refresh();
    window.addEventListener(CLOUD_AUTH_EVENT,refresh);
    window.addEventListener('online',refresh);window.addEventListener('offline',refresh);window.addEventListener('storage',refresh);window.addEventListener('focus',foreground);
    document.addEventListener('visibilitychange',foreground);
    const timer=window.setInterval(foreground,60_000);
    return ()=>{mounted.current=false;window.clearInterval(timer);window.removeEventListener(CLOUD_AUTH_EVENT,refresh);window.removeEventListener('online',refresh);window.removeEventListener('offline',refresh);window.removeEventListener('storage',refresh);window.removeEventListener('focus',foreground);document.removeEventListener('visibilitychange',foreground);};
  },[refresh]);
  return {result,busy,refresh};
}
