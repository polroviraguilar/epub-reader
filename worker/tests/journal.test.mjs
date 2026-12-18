import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL('../../src/utils/journal.ts',import.meta.url))],bundle:true,format:'esm',platform:'node',write:false});
const {buildJournal,chartCeiling,chronicleDays}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const now=new Date(2026,11,17,13).getTime();
const minute=60000;
const today=now-60*minute;
const yesterday=new Date(2026,11,16,15).getTime();
const books=[{id:'one',status:'reading',genre:'Fantasia'},{id:'two',status:'finished',genre:'fantasia'},{id:'three',status:'not-started'}];
const sessions=[{bookId:'one',startedAt:today,durationMs:35*minute,ttsMs:12*minute},{bookId:'two',startedAt:yesterday,durationMs:20*minute,ttsMs:5*minute},{bookId:'one',startedAt:today,durationMs:10*minute,ttsMs:0}];
test('journal counts real sessions once and narration is a subset',()=>{
 const j=buildJournal(books,sessions,now);
 assert.equal(j.duration,65*minute);assert.equal(j.tts,17*minute);assert.equal(j.visual,48*minute);
 assert.equal(j.today,45*minute);assert.equal(j.activeDays,2);assert.equal(j.streak,2);
 assert.deepEqual(j.status,{finished:1,reading:1,pending:1});
 assert.equal(j.byBook.get('one'),45*minute);
 assert.equal(j.genres[0].count,2);assert.equal(j.genres[0].duration,65*minute);
 const days=j.days(14);assert.equal(days.length,14);assert.equal(days.at(-1).duration,45*minute);assert.equal(days.at(-2).duration,20*minute);
 assert.ok(chartCeiling(days)>=45*minute);
 assert.equal(j.calendar.length,84);assert.equal(j.calendar.filter(d=>d?.duration>0).length,2);
 assert.equal(j.calendar.filter(d=>!d).length,3); // Thursday -> three future days.
});
test('journal empty state, no synthetic activity, future calendar cells and stable axis',()=>{
 const j=buildJournal([],[],now);assert.equal(j.duration,0);assert.equal(j.streak,0);assert.equal(j.activeDays,0);assert.equal(j.genres.length,0);
 assert.ok(j.days(30).every(d=>d.duration===0));assert.ok(chartCeiling(j.days(7))>0);
 assert.equal(j.calendar.filter(d=>d?.duration>0).length,0);
});
test('streak can continue from yesterday; audio values never exceed recorded time',()=>{
 const j=buildJournal(books,[{bookId:'one',startedAt:yesterday,durationMs:10*minute,ttsMs:15*minute}],now);
 assert.equal(j.today,0);assert.equal(j.streak,1);assert.equal(j.tts,10*minute);assert.equal(j.visual,0);
});

test('chronicle groups real sessions by local starting date and keeps exact original records',()=>{
 const a={id:'a',bookId:'one',startedAt:today,durationMs:35*minute,ttsMs:12*minute,startProgress:.1,endProgress:.3};
 const b={id:'b',bookId:'two',startedAt:yesterday,durationMs:20*minute,ttsMs:5*minute,startProgress:.4,endProgress:.4};
 const c={id:'c',bookId:'one',startedAt:today+minute,durationMs:10*minute,ttsMs:0,startProgress:.3,endProgress:.35};
 const input=[b,a,c],grouped=chronicleDays(input);assert.equal(grouped.length,2);assert.equal(grouped[0].duration,45*minute);assert.equal(grouped[0].tts,12*minute);assert.deepEqual(grouped[0].sessions,[c,a]);assert.deepEqual(grouped[1].sessions,[b]);assert.deepEqual(input,[b,a,c]);assert.deepEqual(chronicleDays([]),[]);
});
