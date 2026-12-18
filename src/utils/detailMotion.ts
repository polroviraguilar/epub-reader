/** All detail layers share one absolute time axis (CSS variables in detail-motion.css).
 * Unlike a second, independent close animation, reversing these filling animations
 * from the current playhead works even when the user closes during opening. */
export const detailMotionTiming=Object.freeze({
  duration:1280,
  closeSpeed:1.35,
  frontHidden:31,
  coverOpen:44,
  firstLeafStart:45,
  lastLeafEnd:86,
  contentStart:87
});
export const detailMotionPrefix='detail-volume-';

type RunningAnimation=Pick<Animation,'currentTime'|'playbackRate'|'play'|'finished'> & {animationName?:string};
type MotionClock<T>={set:(fn:()=>void,delay:number)=>T;clear:(id:T)=>void};

/** Reverse the real CSS animation objects, retaining their current time.
 * Returns a cleanup function; the callback is once-only, with a bounded fallback.
 * If CSS motion is not running (or reduced motion is enabled), close immediately. */
export function reverseDetailMotion<T>(
  animations:readonly RunningAnimation[],
  reducedMotion:boolean,
  onFinished:()=>void,
  clock:MotionClock<T>
):()=>void{
  const layers=animations.filter(animation=>animation.animationName?.startsWith(detailMotionPrefix));
  const pose=layers.find(animation=>animation.animationName==='detail-volume-pose'||animation.animationName==='detail-volume-mobile-pose');
  const elapsed=typeof pose?.currentTime==='number'?Math.max(0,Math.min(detailMotionTiming.duration,pose.currentTime)):0;
  let active=true;
  let timeout:T|undefined;
  const finish=()=>{
    if(!active)return;
    active=false;
    if(timeout!==undefined)clock.clear(timeout);
    onFinished();
  };
  if(reducedMotion||!pose||elapsed<12){finish();return()=>{};}
  try{
    // One timestamp for the cover, leaves, contents, whole volume and backdrop.
    // Setting time after play prevents a finished animation jumping to a new end.
    for(const animation of layers){
      animation.playbackRate=-detailMotionTiming.closeSpeed;
      animation.play();
      animation.currentTime=elapsed;
    }
    const promises=layers.map(animation=>animation.finished);
    timeout=clock.set(finish,Math.ceil(elapsed/detailMotionTiming.closeSpeed)+180);
    void Promise.allSettled(promises).then(finish);
  }catch{finish();}
  return()=>{active=false;if(timeout!==undefined)clock.clear(timeout);};
}
