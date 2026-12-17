import type { LibrarySyncResult } from './library';

export interface SyncState { result: LibrarySyncResult; busy: boolean }
type Timer = ReturnType<typeof setTimeout>;
interface Dependencies {
  run: () => Promise<LibrarySyncResult>;
  available: () => 'online' | 'offline' | 'local';
  visible: () => boolean;
  setTimer: (fn:()=>void,delay:number)=>Timer;
  clearTimer: (timer:Timer)=>void;
}
const localResult:LibrarySyncResult={kind:'local',count:0,pending:0,message:'Biblioteca local · Inicia sessió per sincronitzar'};
const offlineResult:LibrarySyncResult={kind:'offline',count:0,pending:0,message:'Sense connexió · Canvis locals conservats'};

// One foreground pipeline. The database is the durable queue; a timer is
// merely a retry trigger. No mutation is discarded when a request fails.
export function createSyncCoordinator(deps:Dependencies) {
  let state:SyncState={result:localResult,busy:false};
  const listeners=new Set<()=>void>();
  let timer:Timer|undefined, running=false, queued=false, started=false, failures=0, generation=0;
  let retryBlocked=false, suspensions=0;
  const idleWaiters=new Set<()=>void>();
  const publish=(next:SyncState)=>{state=next;listeners.forEach(f=>f());};
  const clear=()=>{if(timer!==undefined)deps.clearTimer(timer);timer=undefined;};
  const schedule=(delay:number)=>{clear();if(started&&!suspensions)timer=deps.setTimer(()=>{timer=undefined;retryBlocked=false;void run();},delay);};
  function unavailable(mode:'offline'|'local') {
    clear();retryBlocked=false;queued=false;
    publish({busy:false,result:mode==='offline'?offlineResult:localResult});
  }
  async function run() {
    if(!started||suspensions)return;
    const mode=deps.available();
    if(mode!=='online'){unavailable(mode);return;}
    if(running){queued=true;return;}
    if(!deps.visible()){schedule(60_000);return;}
    clear();running=true;queued=false;
    const serial=generation;
    publish({...state,busy:true});
    let result:LibrarySyncResult;
    try{result=await deps.run();}
    catch{result={kind:'error',count:0,pending:0,message:'Sincronització pendent. Els canvis locals es conserven.'};}
    running=false;idleWaiters.forEach(resolve=>resolve());idleWaiters.clear();
    if(suspensions){publish({...state,busy:false});return;}
    if(!started)return;
    if(deps.available()!=='online'){unavailable(deps.available()==='offline'?'offline':'local');return;}
    if(serial!==generation){schedule(0);return;}
    publish({result,busy:false});
    if(result.kind==='error'){
      failures++;retryBlocked=true;
      schedule(Math.min(300_000,10_000*2**Math.min(failures-1,5)));
    }else{
      failures=0;retryBlocked=false;
      schedule(queued?1000:result.kind==='pending'?3000:60_000);
    }
  }
  return {
    getSnapshot:()=>state,
    subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};},
    start(){if(started)return;started=true;void run();},
    stop(){started=false;generation++;clear();},
    // Explicit refresh and connectivity/auth change bypass backoff. An event
    // during an in-flight pass always causes a further pass.
    refresh(){retryBlocked=false;failures=0;void run();},
    connectionChanged(){generation++;retryBlocked=false;failures=0;void run();},
    changed(){if(!started||suspensions)return;if(running){queued=true;return;}if(!retryBlocked)schedule(1200);},
    foreground(){if(!retryBlocked)void run();},
    // Migration preview may coexist with a pass already in flight, but the
    // transaction must wait for that pass. No new passes start until release.
    suspend(){
      suspensions++;generation++;clear();
      const idle=running?new Promise<void>(resolve=>idleWaiters.add(resolve)):Promise.resolve();
      let released=false;
      return {idle,release(){
        if(released)return;released=true;suspensions--;
        if(!suspensions){retryBlocked=false;failures=0;void run();}
      }};
    }
  };
}
