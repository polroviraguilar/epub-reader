import type {BookRecord, ReadingSession} from '../types';
import {localDayKey} from './time';
import {genreKey,UNCLASSIFIED} from './genres';

export type JournalDay={key:string;date:number;duration:number;tts:number};
function dayAt(timestamp:number,offset=0){const date=new Date(timestamp);date.setHours(0,0,0,0);date.setDate(date.getDate()+offset);return date;}
export function buildJournal(books:BookRecord[],sessions:ReadingSession[],now=Date.now()){
  const byDay=new Map<string,{duration:number;tts:number}>();
  const byBook=new Map<string,number>();
  const totals={duration:0,tts:0};
  for(const s of sessions){
    const duration=Math.max(0,s.durationMs),tts=Math.min(duration,Math.max(0,s.ttsMs));
    totals.duration+=duration;totals.tts+=tts;
    const key=localDayKey(s.startedAt),current=byDay.get(key)??{duration:0,tts:0};
    current.duration+=duration;current.tts+=tts;byDay.set(key,current);
    byBook.set(s.bookId,(byBook.get(s.bookId)??0)+duration);
  }
  const today=localDayKey(now);
  const day=(offset:number):JournalDay=>{const d=dayAt(now,offset),key=localDayKey(d.getTime());return {key,date:d.getTime(),...(byDay.get(key)??{duration:0,tts:0})};};
  const days=(n:number)=>Array.from({length:n},(_,i)=>day(i-n+1));
  let offset=byDay.get(today)?.duration?0:-1,streak=0;
  while(day(offset).duration>0){streak++;offset--;}
  // Monday-aligned 12-week calendar; future days in current week have no data.
  const weekday=(dayAt(now).getDay()+6)%7;
  const calendar=Array.from({length:84},(_,i)=>{
    const offset=i-77-weekday;
    return offset>0?null:day(offset);
  });
  const status={finished:0,reading:0,pending:0};
  const genres=new Map<string,{name:string;duration:number;count:number}>();
  for(const b of books){
    if(b.status==='finished')status.finished++;else if(b.status==='reading')status.reading++;else status.pending++;
    const key=genreKey(b.genre),record=genres.get(key)??{name:b.genre?.trim()||UNCLASSIFIED,duration:0,count:0};
    record.count++;record.duration+=byBook.get(b.id)??0;genres.set(key,record);
  }
  return {
    ...totals,visual:totals.duration-totals.tts,today:byDay.get(today)?.duration??0,
    streak,activeDays:[...byDay.values()].filter(d=>d.duration>0).length,
    status,days,calendar,byBook,genres:[...genres.values()].sort((a,b)=>b.duration-a.duration||b.count-a.count||a.name.localeCompare(b.name,'ca')),
  };
}
export function chartCeiling(days:JournalDay[]){
  const minutes=Math.max(0,...days.map(d=>d.duration/60000));
  const step=[5,10,15,20,30,60,90,120,180,240,360,480,720,1440].find(s=>s*3>=minutes)??Math.ceil(minutes/180)*60;
  return step*3*60000;
}

export function chronicleDays(sessions:ReadingSession[]){
  const groups=new Map<string,{key:string;date:number;duration:number;tts:number;sessions:ReadingSession[]}>();
  for(const s of [...sessions].sort((a,b)=>b.startedAt-a.startedAt||a.id.localeCompare(b.id))){
    const key=localDayKey(s.startedAt),group=groups.get(key)??{key,date:s.startedAt,duration:0,tts:0,sessions:[]};
    group.sessions.push(s);group.duration+=Math.max(0,s.durationMs);group.tts+=Math.min(Math.max(0,s.durationMs),Math.max(0,s.ttsMs));groups.set(key,group);
  }
  return [...groups.values()];
}
