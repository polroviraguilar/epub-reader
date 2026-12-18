// Fixed intervals shared by the transition coordinator and regression tests.
// The hash changes only after the cover and page-turn sequence reaches the
// darkened page; the animation is removed promptly even on a slow download.
export const journeyTiming=Object.freeze({enter:1280,end:1690});
export function keepJourney<T extends {id:string}>(journey:T|null,routeBookId?:string):T|null {
  return journey?.id===routeBookId?journey:null;
}
export function shouldAnimateJourney(hasBook:boolean,reducedMotion:boolean):boolean{
  return hasBook&&!reducedMotion;
}

type Clock<T>={set:(fn:()=>void,delay:number)=>T;clear:(id:T)=>void};
/** Cancellable hand-off with an at-most-once route change and finish. */
export function scheduleJourney<T>(clock:Clock<T>,onEnter:()=>void,onFinish:()=>void){
  let state:'pending'|'entered'|'done'|'cancelled'='pending';
  const enter=()=>{
    if(state!=='pending')return;
    state='entered';onEnter();
  };
  const finish=()=>{
    if(state==='done'||state==='cancelled')return;
    enter();state='done';clock.clear(first);clock.clear(last);onFinish();
  };
  const first=clock.set(enter,journeyTiming.enter);
  const last=clock.set(finish,journeyTiming.end);
  const dispose=()=>{state='cancelled';clock.clear(first);clock.clear(last);};
  return {finish,dispose,cancel:()=>{if(state!=='pending')return false;dispose();return true;}};
}
