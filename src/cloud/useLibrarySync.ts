import { useCallback, useEffect, useRef, useState } from 'react';
import { ORGANIZATION_CHANGED_EVENT } from './organizationLocal';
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
    let changeTimer:number|undefined;
    const changed=()=>{window.clearTimeout(changeTimer);changeTimer=window.setTimeout(refresh,1500);};
    window.addEventListener(ORGANIZATION_CHANGED_EVENT,changed);
    window.addEventListener(CLOUD_AUTH_EVENT,refresh);
    window.addEventListener('online',refresh);window.addEventListener('offline',refresh);window.addEventListener('storage',refresh);window.addEventListener('focus',foreground);
    document.addEventListener('visibilitychange',foreground);
    const timer=window.setInterval(foreground,60_000);
    return ()=>{mounted.current=false;window.clearTimeout(changeTimer);window.removeEventListener(ORGANIZATION_CHANGED_EVENT,changed);window.clearInterval(timer);window.removeEventListener(CLOUD_AUTH_EVENT,refresh);window.removeEventListener('online',refresh);window.removeEventListener('offline',refresh);window.removeEventListener('storage',refresh);window.removeEventListener('focus',foreground);document.removeEventListener('visibilitychange',foreground);};
  },[refresh]);
  return {result,busy,refresh};
}
