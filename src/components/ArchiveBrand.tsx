import {useState} from 'react';
import {Icon} from './Icon';
// New visual identity starts in the castle's night theme. EPUB preferences are untouched.
const KEY='the-archive.library.theme.v2';
function getTheme(){try{return localStorage.getItem(KEY)==='light'?'light':'dark';}catch{return 'dark';}}
function applyTheme(theme:'dark'|'light'){document.documentElement.dataset.libraryTheme=theme;document.querySelector('meta[name=theme-color]')?.setAttribute('content',theme==='dark'?'#100f0d':'#eee8db');}
export function initializeLibraryTheme(){applyTheme(getTheme());}
export function ArchiveMark(){return <img className="archive-mark" src={`${import.meta.env.BASE_URL}icons/archive-emblem-192.png`} width={192} height={192} alt="" decoding="async" aria-hidden="true"/>;}
export function Brand({onClick}:{onClick:()=>void}){return <button className="v4-brand archive-brand" onClick={onClick} aria-label="The Archive, biblioteca"><ArchiveMark/><span><small>THE</small>ARCHIVE</span></button>;}
export function ThemeButton(){
  const [theme,setTheme]=useState(getTheme);
  return <button className="icon-button v4-theme-button" title={theme==='dark'?'Mode clar':'Mode nocturn'} aria-label={theme==='dark'?'Activa el mode clar':'Activa el mode nocturn'} onClick={()=>{const next=theme==='dark'?'light':'dark';setTheme(next);applyTheme(next);try{localStorage.setItem(KEY,next);}catch{/* preference only */}}}>
    {theme==='dark'?<Icon name="sun" size={20}/>:<Icon name="moon" size={19}/>}</button>;
}
