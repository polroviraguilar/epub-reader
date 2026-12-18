import {useEffect,useState,type CSSProperties} from 'react';
import {Icon} from './Icon';
const KEY='the-archive.ambient.v1';
export function initAmbient(){
  let enabled=true;
  try{enabled=localStorage.getItem(KEY)!=='off';}catch{/* local preference only */}
  document.documentElement.dataset.ambient=enabled?'on':'off';
}
export function AmbientButton({menu=false}:{menu?:boolean}={}){
  const [enabled,setEnabled]=useState(()=>document.documentElement.dataset.ambient!=='off');
  useEffect(()=>{
    const refresh=()=>setEnabled(document.documentElement.dataset.ambient!=='off');
    window.addEventListener('archive-ambient',refresh);return()=>window.removeEventListener('archive-ambient',refresh);
  },[]);
  return <button type="button" className={`${menu?'archive-ambient-menu':'icon-button'} archive-ambient-toggle${enabled?' is-active':''}`} title={enabled?'Atura la llum animada del foc':'Activa la llum animada del foc'} aria-label="Llum animada del foc" aria-pressed={enabled} onClick={()=>{
    const next=!enabled;document.documentElement.dataset.ambient=next?'on':'off';try{localStorage.setItem(KEY,next?'on':'off');}catch{/* optional */}setEnabled(next);window.dispatchEvent(new Event('archive-ambient'));
  }}><Icon name="flame" size={19}/>{menu&&(enabled?'Atura el foc animat':'Activa el foc animat')}</button>;
}
// Pure CSS light and sparse embers. No timers, audio, canvas or remote resources.
const embers=[{x:3,d:0,t:7.8},{x:8,d:-3,t:9.6},{x:11,d:-5,t:7.4},{x:17,d:-2,t:10.1},{x:23,d:-8,t:11},{x:30,d:-4,t:8.4},{x:36,d:-7,t:9},{x:46,d:-1,t:10.7}];
export function Firelight({reader=false}:{reader?:boolean}){
  return <div className={`firelight${reader?' firelight-reader':''}`} aria-hidden="true"><div className="firelight-warm"/><div className="firelight-bounce"/>{embers.map((e,i)=><i key={i} style={{'--ember-x':`${e.x}%`,'--ember-delay':`${e.d}s`,'--ember-time':`${e.t}s`,'--ember-drift':`${i%2===0?-14:19}px`} as CSSProperties}/>)}</div>;
}

// Reflected candlelight covers the entire room, including shelves after scrolling.
// Kept separate from the hearth so the effect never disappears below the hero.
export function CandleAtmosphere(){
  return <div className="archive-candle-atmosphere" aria-hidden="true"><i/><i/><i/></div>;
}
