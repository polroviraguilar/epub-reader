import { useSyncExternalStore } from 'react';
import { ORGANIZATION_CHANGED_EVENT } from './organizationLocal';
import { CLOUD_AUTH_EVENT, hasCloudSession } from './auth';
import { syncLibrary } from './library';
import { createSyncCoordinator } from './syncCoordinator';
export const STATS_CHANGED_EVENT='folio-stats-changed';
const coordinator=createSyncCoordinator({
  run:syncLibrary,
  available:()=>!navigator.onLine?'offline':!hasCloudSession()?'local':'online',
  visible:()=>!document.hidden,
  setTimer:(fn,delay)=>setTimeout(fn,delay),
  clearTimer:timer=>clearTimeout(timer)
});
export function startCloudSync():()=>void {
  const change=()=>coordinator.changed();
  const connection=()=>coordinator.connectionChanged();
  const foreground=()=>{if(!document.hidden)coordinator.foreground();};
  const storage=(event:StorageEvent)=>{if(event.key===null||event.key==='folio.auth.v1.session')connection();};
  window.addEventListener(ORGANIZATION_CHANGED_EVENT,change);
  window.addEventListener(STATS_CHANGED_EVENT,change);
  window.addEventListener(CLOUD_AUTH_EVENT,connection);
  window.addEventListener('online',connection);window.addEventListener('offline',connection);
  window.addEventListener('storage',storage);window.addEventListener('focus',foreground);
  document.addEventListener('visibilitychange',foreground);
  coordinator.start();
  return ()=>{
    coordinator.stop();
    window.removeEventListener(ORGANIZATION_CHANGED_EVENT,change);
    window.removeEventListener(STATS_CHANGED_EVENT,change);
    window.removeEventListener(CLOUD_AUTH_EVENT,connection);
    window.removeEventListener('online',connection);window.removeEventListener('offline',connection);
    window.removeEventListener('storage',storage);window.removeEventListener('focus',foreground);
    document.removeEventListener('visibilitychange',foreground);
  };
}
export function useLibrarySync() {
  const state=useSyncExternalStore(coordinator.subscribe,coordinator.getSnapshot);
  return {...state,refresh:coordinator.refresh};
}
export function requestCloudSync(){coordinator.changed();}

export function suspendCloudSync(){return coordinator.suspend();}
