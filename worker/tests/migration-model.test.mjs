import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL('../../src/utils/backupModel.ts',import.meta.url))],bundle:true,format:'esm',platform:'node',write:false});
const {parseBackupManifest,normalizeReaderPreferences,newerLocalSession,sessionFingerprint,validLegacyOrganization}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const now=Date.now()-60000,hash='a'.repeat(64);
const book={id:'book-a',hash,fileName:'a.epub',fileSize:5,title:'A',author:'Author',importedAt:now,progress:.4,status:'reading',currentCfi:'epubcfi(/6/2!/4/2:10)',lastReadAt:now,bookmarkCfi:'epubcfi(/6/2!/4/2:5)',narrationPosition:{href:'ch.xhtml',blockIndex:2,charIndex:3,savedAt:now},favorite:true,collectionIds:['collection-a'],tags:['fantasia'],epubPath:'books/book-a.epub',cloudSynced:true};
const s={id:'session-a',bookId:'book-a',startedAt:now-60000,endedAt:now,durationMs:60000,ttsMs:2000,startProgress:.1,endProgress:.4};
const manifest={format:'lector-epub-local-backup',version:1,exportedAt:now,books:[book],collections:[{id:'collection-a',name:'A',createdAt:now}],sessions:[s],settings:[{id:'global',reader:{ttsRate:2,theme:'dark'},shortcuts:{nextPage:['ArrowRight']}}],bookSettings:[{bookId:'book-a',reader:{ttsRate:1.5}}]};
test('V2 manifest accepted with legacy dates, optional settings, local preferences and no cloud trust',()=>{
 const m=parseBackupManifest(manifest);assert.equal(m.books[0].progress,.4);assert.equal(m.books[0].narrationPosition.charIndex,3);
 assert.equal(m.books[0].cloudSynced,undefined);assert.equal(m.settings[0].reader.ttsRate,2);assert.equal(m.settings[0].reader.theme,'dark');
 assert.ok(m.settings[0].reader.fontSize);assert.equal(m.bookSettings[0].reader.ttsRate,1.5);
 assert.equal(m.sessions[0].durationMs,60000);
 const minimal=parseBackupManifest({...manifest,collections:undefined,sessions:undefined,settings:undefined,bookSettings:undefined,books:[{...book,collectionIds:[]}]});
 assert.deepEqual(minimal.sessions,[]);assert.deepEqual(minimal.settings,[]);
});
test('reject corrupt format, duplicated IDs/hash/paths, invalid progress and incomplete references',()=>{
 for(const bad of [{...manifest,version:2},{...manifest,books:[book,book]},{...manifest,books:[book,{...book,id:'book-b',hash:'b'.repeat(64)}]},{...manifest,books:[{...book,epubPath:'../a.epub'}]},{...manifest,books:[{...book,progress:2}]},{...manifest,books:[{...book,narrationPosition:{...book.narrationPosition,charIndex:-1}}]},{...manifest,collections:[]},{...manifest,sessions:[{...s,bookId:'missing'}]},{...manifest,sessions:[{...s,ttsMs:60001}]},{...manifest,bookSettings:[{bookId:'missing',reader:{}}]}])assert.throws(()=>parseBackupManifest(bad));
});
test('preferences are normalized to known keys; legacy oversized organization is flagged but not truncated',()=>{
 const p=normalizeReaderPreferences({ttsRate:2,ttsVolume:8,fontSize:125,theme:'unknown',ttsVoiceURI:'voice',evil:'x'});
 assert.deepEqual(p,{fontSize:125,ttsVoiceURI:'voice',ttsRate:2});
 const legacy=parseBackupManifest({...manifest,books:[{...book,tags:['x'.repeat(129)]}]}).books[0];
 assert.equal(legacy.tags[0].length,129);assert.equal(validLegacyOrganization(legacy),false);
});
test('session fingerprints and checkpoint ordering protect duplicate statistics',()=>{
 assert.equal(sessionFingerprint(s),sessionFingerprint({...s,id:'other'}));
 assert.equal(newerLocalSession({...s,durationMs:500},s),false);
 assert.equal(newerLocalSession(s,{...s,endedAt:undefined}),true);
 assert.equal(newerLocalSession({...s,durationMs:60001},s),true);
});
test('V4 backup includes primary genre and stamped organization, while V3 manifests remain importable',()=>{
 const event={key:`b:${hash}:genre`,id:'event-v4',at:now,value:'Fantasia'};
 const modern=parseBackupManifest({...manifest,books:[{...book,genre:'Fantasia'}],organization:[event]});
 assert.equal(modern.books[0].genre,'Fantasia');
 assert.deepEqual(modern.organization,[event]);
 assert.equal(parseBackupManifest(manifest).books[0].genre,undefined);
 assert.throws(()=>parseBackupManifest({...manifest,books:[{...book,genre:'x'.repeat(121)}]}));
});
