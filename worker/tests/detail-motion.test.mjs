import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import postcss from 'postcss';
import ts from 'typescript';

const source=readFileSync(new URL('../../src/utils/detailMotion.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {detailMotionTiming:timing,reverseDetailMotion}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
function fakeClock(){
  let now=0,id=0;const jobs=new Map();
  return {set(fn,delay){jobs.set(++id,{fn,at:now+delay});return id;},clear(i){jobs.delete(i);},
    advance(ms){const end=now+ms;while(true){const next=[...jobs].filter(([,job])=>job.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;jobs.delete(next[0]);now=next[1].at;next[1].fn();}now=end;}};
}
function animation(animationName,currentTime){
  let resolve,reject;const finished=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {animationName,currentTime,playbackRate:1,played:0,play(){this.played++;},finished,resolve,reject};
}
const tick=async()=>{await Promise.resolve();await Promise.resolve();};
test('all detail layers reverse together from the actual current playhead, not the end',async()=>{
  for(const time of [365,timing.duration]){
    const clock=fakeClock();let closed=0;
    const pose=animation('detail-volume-pose',time),cover=animation('detail-volume-cover',time-2),leaf=animation('detail-volume-first-leaf',time+3);
    const unrelated=animation('journey-zoom',77);
    reverseDetailMotion([pose,cover,leaf,unrelated],false,()=>closed++,clock);
    for(const layer of [pose,cover,leaf]){
      assert.equal(layer.currentTime,time);
      assert.equal(layer.playbackRate,-timing.closeSpeed);
      assert.equal(layer.played,1);
    }
    assert.equal(unrelated.played,0);assert.equal(closed,0);
    pose.resolve();cover.resolve();await tick();assert.equal(closed,0);
    leaf.resolve();await tick();assert.equal(closed,1);
    clock.advance(10000);assert.equal(closed,1);
  }
});
test('timeout fallback and unmount cleanup never call the close callback twice',async()=>{
  const clock=fakeClock();let closed=0;
  const pose=animation('detail-volume-mobile-pose',timing.duration);
  const cleanup=reverseDetailMotion([pose],false,()=>closed++,clock);
  clock.advance(500);assert.equal(closed,0);
  clock.advance(1500);assert.equal(closed,1);
  pose.resolve();await tick();assert.equal(closed,1);cleanup();
  const next=animation('detail-volume-pose',600);
  const cancel=reverseDetailMotion([next],false,()=>closed++,clock);
  cancel();next.resolve();await tick();clock.advance(10000);assert.equal(closed,1);
});
test('reduced motion, missing animation and barely started animation close immediately',()=>{
  let closed=0;const clock=fakeClock();
  const pose=animation('detail-volume-pose',1200);
  reverseDetailMotion([pose],true,()=>closed++,clock);assert.equal(pose.played,0);assert.equal(closed,1);
  reverseDetailMotion([],false,()=>closed++,clock);assert.equal(closed,2);
  reverseDetailMotion([animation('detail-volume-pose',3)],false,()=>closed++,clock);assert.equal(closed,3);
  clock.advance(5000);assert.equal(closed,3);
});
test('the actual CSS exposes no front cover or catalogue cover art during either turning leaf',()=>{
  const root=postcss.parse(readFileSync(new URL('../../src/detail-motion.css',import.meta.url),'utf8'));
  const keys=new Map();root.walkAtRules('keyframes',r=>keys.set(r.params,r));
  const declarations=(name,at)=>{
    const rule=keys.get(name).nodes.find(r=>r.type==='rule'&&r.selector.split(',').map(p=>p.trim()).includes(at+'%'));
    assert.ok(rule,`${name} at ${at}%`);return Object.fromEntries(rule.nodes.filter(n=>n.type==='decl').map(n=>[n.prop,n.value]));
  };
  assert.ok(timing.frontHidden<timing.coverOpen);
  assert.ok(timing.coverOpen<timing.firstLeafStart);
  assert.ok(timing.lastLeafEnd<timing.contentStart);
  assert.equal(declarations('detail-volume-front',timing.frontHidden).visibility,'hidden');
  assert.equal(declarations('detail-volume-cover',timing.coverOpen).visibility,'hidden');
  assert.equal(declarations('detail-volume-first-leaf',timing.firstLeafStart).transform,'rotateY(0)');
  assert.equal(declarations('detail-volume-last-leaf',timing.lastLeafEnd).visibility,'hidden');
  assert.equal(declarations('detail-volume-content',timing.contentStart).opacity,'0');
  assert.equal(declarations('detail-volume-content',86.99).visibility,'hidden');
  assert.equal(declarations('detail-volume-content',100).visibility,'visible');
  const css=root.toString();
  assert.ok(css.includes('--detail-volume-duration:'+timing.duration+'ms'));
  assert.ok(css.includes('@media(prefers-reduced-motion:reduce)'));
  assert.ok(css.includes('.open-volume .turn-cover-front'));
  assert.ok(css.includes('.open-volume .volume-title-content'));
});
