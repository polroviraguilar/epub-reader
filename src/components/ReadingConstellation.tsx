import {useEffect,useRef} from 'react';
import {formatDuration} from '../utils/time';
import type {JournalDay} from '../utils/journal';
const label=(at:number)=>new Intl.DateTimeFormat('ca-ES',{weekday:'long',day:'numeric',month:'long'}).format(at);
const short=(at:number)=>new Intl.DateTimeFormat('ca-ES',{day:'numeric',month:'short'}).format(at);
export function ReadingConstellation({days,ceiling,selected,onSelect}:{days:JournalDay[];ceiling:number;selected:JournalDay;onSelect:(key:string)=>void}){
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const el=canvas.current;if(!el)return;
    const paint=()=>{
      const rect=el.getBoundingClientRect();const w=rect.width,h=rect.height;if(w<=0||h<=0)return;
      const dpr=Math.min(window.devicePixelRatio||1,2);
      el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);const ctx=el.getContext('2d');if(!ctx)return;
      ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
      const left=16,right=left,top=15,bottom=h-20;
      const x=(i:number)=>left+i*(w-left-right)/(Math.max(1,days.length-1));
      const y=(v:number)=>bottom-Math.max(0,Math.min(1,v/ceiling))*(bottom-top);
      const css=getComputedStyle(el),gold=css.getPropertyValue('--chart-gold').trim()||'#e4bc75',green=css.getPropertyValue('--chart-green').trim()||'#88bea5';
      ctx.lineWidth=1;ctx.strokeStyle=css.getPropertyValue('--chart-grid').trim()||'#dbc4972b';
      for(let i=0;i<4;i++){const gy=top+(bottom-top)*i/3;ctx.beginPath();ctx.setLineDash([2,5]);ctx.moveTo(left,gy);ctx.lineTo(w-right,gy);ctx.stroke();}
      ctx.setLineDash([]);
      const gradient=ctx.createLinearGradient(0,top,0,bottom);gradient.addColorStop(0,'rgba(201,153,83,.36)');gradient.addColorStop(1,'rgba(201,153,83,.01)');
      ctx.beginPath();ctx.moveTo(x(0),bottom);days.forEach((day,i)=>ctx.lineTo(x(i),y(day.duration)));ctx.lineTo(x(days.length-1),bottom);ctx.closePath();ctx.fillStyle=gradient;ctx.fill();
      const line=(key:'duration'|'tts',color:string)=>{
        ctx.beginPath();days.forEach((day,i)=>i===0?ctx.moveTo(x(i),y(day[key])):ctx.lineTo(x(i),y(day[key])));ctx.strokeStyle=color;ctx.lineWidth=key==='duration'?2.1:1.55;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke();
      };
      line('duration',gold);if(days.some(d=>d.tts>0))line('tts',green);
      days.forEach((day,i)=>{
        const selectedPoint=day.key===selected.key;
        if(selectedPoint){ctx.beginPath();ctx.strokeStyle=gold;ctx.globalAlpha=.35;ctx.setLineDash([3,5]);ctx.moveTo(x(i),top);ctx.lineTo(x(i),bottom);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;}
        if(!day.duration&&!selectedPoint)return;
        ctx.beginPath();ctx.arc(x(i),y(day.duration),selectedPoint?6:3,0,Math.PI*2);ctx.fillStyle=gold;ctx.shadowColor=gold;ctx.shadowBlur=selectedPoint?16:7;ctx.fill();ctx.shadowBlur=0;
        if(selectedPoint){ctx.beginPath();ctx.arc(x(i),y(day.duration),10,0,Math.PI*2);ctx.strokeStyle=gold;ctx.globalAlpha=.7;ctx.lineWidth=1;ctx.stroke();ctx.globalAlpha=1;}
      });
    };
    const obs=new ResizeObserver(paint);obs.observe(el);const theme=new MutationObserver(paint);theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-library-theme']});paint();
    return()=>{obs.disconnect();theme.disconnect();};
  },[days,ceiling,selected.key]);
  return <div className="constellation-graph"><div className="constellation-axis">{[1,2/3,1/3,0].map((p,i)=><span key={i}>{formatDuration(p*ceiling)}</span>)}</div><div className="constellation-plot"><canvas ref={canvas} aria-hidden="true"/><div className="constellation-hitbox" style={{gridTemplateColumns:`repeat(${days.length}, minmax(0,1fr))`}}>{days.map(d=><button type="button" key={d.key} aria-label={`${label(d.date)} · ${formatDuration(d.duration)} totals, ${formatDuration(d.tts)} narrats`} aria-pressed={d.key===selected.key} title={`${label(d.date)} · ${formatDuration(d.duration)}`} onClick={()=>onSelect(d.key)}/>)}</div></div><div className="constellation-dates">{days.filter((_,i)=>i===0||i===Math.floor((days.length-1)/2)||i===days.length-1).map(d=><span key={d.key}>{short(d.date)}</span>)}</div></div>;
}
