import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import ts from 'typescript';

const source=readFileSync(new URL('../../src/utils/journey.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {journeyTiming,keepJourney,shouldAnimateJourney,scheduleJourney}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
function fakeClock(){
  let now=0,id=0;const jobs=new Map();
  return {set(fn,delay){jobs.set(++id,{fn,at:now+delay});return id;},clear(i){jobs.delete(i);},
    advance(ms){const end=now+ms;while(true){const next=[...jobs].filter(([,job])=>job.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;jobs.delete(next[0]);now=next[1].at;next[1].fn();}now=end;}};
}
test('journey enters only once during hand-off and finishes on a bounded timeline',()=>{
  const clock=fakeClock(),calls=[];const j=scheduleJourney(clock,()=>calls.push('enter'),()=>calls.push('finish'));
  clock.advance(journeyTiming.enter-1);assert.deepEqual(calls,[]);
  clock.advance(1);assert.deepEqual(calls,['enter']);assert.equal(j.cancel(),false);
  clock.advance(journeyTiming.end-journeyTiming.enter);assert.deepEqual(calls,['enter','finish']);
  j.finish();clock.advance(5000);assert.deepEqual(calls,['enter','finish']);
});
test('cancelling or unmounting a book journey prevents stale navigation',()=>{
  for(const stop of ['cancel','dispose']){
    const clock=fakeClock(),calls=[];const j=scheduleJourney(clock,()=>calls.push('enter'),()=>calls.push('finish'));
    clock.advance(500);j[stop]();clock.advance(5000);j.finish();assert.deepEqual(calls,[]);
  }
  const book={id:'a',title:'Book'};assert.equal(keepJourney(book,'a'),book);assert.equal(keepJourney(book,'b'),null);assert.equal(keepJourney(book),null);
});
test('reduced motion bypasses visual entry and can finish an already-started animation',()=>{
  assert.equal(shouldAnimateJourney(true,true),false);assert.equal(shouldAnimateJourney(false,false),false);assert.equal(shouldAnimateJourney(true,false),true);
  const clock=fakeClock(),calls=[];const j=scheduleJourney(clock,()=>calls.push('enter'),()=>calls.push('finish'));
  clock.advance(250);j.finish();clock.advance(5000);assert.deepEqual(calls,['enter','finish']);
});
test('browser, installed app and Apple shortcut share the exact brand name and emblem',()=>{
  const html=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
  const manifest=JSON.parse(readFileSync(new URL('../../public/manifest.webmanifest',import.meta.url),'utf8'));
  const appMark=readFileSync(new URL('../../src/components/ArchiveBrand.tsx',import.meta.url),'utf8');
  assert.match(html,/<title>The Archive<\/title>/);
  assert.match(html,/name="apple-mobile-web-app-title" content="The Archive"/);
  assert.equal(manifest.name,'The Archive');assert.equal(manifest.short_name,'The Archive');
  const icon=manifest.icons.find(x=>x.sizes==='192x192').src.replace(/^\.\//,'');
  assert.ok(html.includes('/'+icon));assert.ok(appMark.includes(icon));
  const large=readFileSync(new URL('../../public/icons/archive-emblem-512.png',import.meta.url));
  const mask=readFileSync(new URL('../../public/icons/archive-emblem-maskable.png',import.meta.url));
  assert.deepEqual(large,mask);
  for(const entry of manifest.icons){const png=readFileSync(new URL('../../public/'+entry.src,import.meta.url));const size=Number(entry.sizes.split('x')[0]);assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);}
});
test('real React volume and journey render real book metadata, controls and decorative leaves',async()=>{
  const cwd=fileURLToPath(new URL('../../',import.meta.url));
  const {outputFiles}=await build({stdin:{contents:`
    import React from 'react';
    import {renderToStaticMarkup} from 'react-dom/server';
    import {BookDetails} from './src/components/BookDetails.tsx';
    import {BookJourney} from './src/components/BookJourney.tsx';
    const book={id:'book',hash:'a'.repeat(64),fileBlob:new Blob(['epub']),fileSize:4,title:'Els secrets de la torre',author:'Escriptora',importedAt:1700000000000,progress:.42,status:'reading',favorite:true,collectionIds:['saga'],tags:['Màgia'],genre:'Fantasia',description:'Descripció de prova',bookmarkCfi:'epubcfi(/6/2!/4)'};
    const noop=()=>{};
    export const detail=renderToStaticMarkup(<BookDetails book={book} collections={[{id:'saga',name:'Saga',createdAt:0}]} downloading={false} onClose={noop} onRead={noop} onFavorite={noop} onDownload={noop} onEdit={noop} onDelete={noop}/>);
    export const remote=renderToStaticMarkup(<BookDetails book={{...book,fileBlob:new Blob([])}} collections={[]} downloading={false} onClose={noop} onRead={noop} onFavorite={noop} onDownload={noop} onEdit={noop} onDelete={noop}/>);
    export const journey=renderToStaticMarkup(<BookJourney book={book} onEnter={noop} onFinish={noop} onCancel={noop}/>);
  `,loader:'tsx',resolveDir:cwd},bundle:true,format:'cjs',platform:'node',jsx:'automatic',write:false,define:{'import.meta.env.BASE_URL':'"/"','process.env.NODE_ENV':'"production"'}});
  const module={exports:{}};
  new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
  const {detail,remote,journey}=module.exports;
  for(const token of ['modal-card--volume','role="dialog"','volume-title-page','volume-data-page','book-turn-cover','sheet-first','sheet-last','Els secrets de la torre','Escriptora','42%','Continua llegint','Favorit','Disponible offline','Edita','Descripció de prova','Saga','Màgia','Posició desada','Elimina el llibre','archive-emblem-192.png'])assert.ok(detail.includes(token),token);
  assert.ok(remote.includes('Offline'));assert.ok(!remote.includes('Disponible offline'));
  for(const token of ['book-journey','journey-destination-page','book-turn-cover','Els secrets de la torre','Cancel·la'])assert.ok(journey.includes(token),token);
});
