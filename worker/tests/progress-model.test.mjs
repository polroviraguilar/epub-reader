// Pure client synchronization model; compile the actual TS module using the
// existing TypeScript dev dependency, without a separate Node loader.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../../src/cloud/progressModel.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {snapshotOf,mergeProgressPatch,compareStamp,needsPush,remoteAhead,validProgress,shouldPersistRelocation,EMPTY_PROGRESS,backupProgressPatch}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));

const time=1700000000000;
const book=(patch={})=>({id:'local-id',hash:'a'.repeat(64),fileName:'book.epub',fileBlob:new Blob(['epub']),fileSize:4,title:'Book',author:'Author',importedAt:time,progress:0,status:'not-started',favorite:true,collectionIds:['collection'],tags:['tag'],bookmarkCfi:'epubcfi(/6/2!/4)',readingSpeedWpm:230,locations:'local-map',cloudSynced:true,...patch});
const reading=(at,progress,id='event-a')=>book({currentCfi:`epubcfi(/6/2!/4/2:${Math.round(progress*100)})`,progress,status:'reading',lastReadAt:at,startedAt:time,positionStamp:{at,id}});
test('client model: untouched books have no writeable progress, legacy dates do not use import time of today',()=>{
  assert.deepEqual(snapshotOf(book()),EMPTY_PROGRESS);
  const legacy=book({progress:.7,status:'reading',lastReadAt:time+10,currentCfi:'epubcfi(/6/2!/4)'});
  assert.equal(snapshotOf(legacy).position.at,time+10);assert.equal(snapshotOf(legacy).position.id,'legacy');
  assert.ok(validProgress(snapshotOf(legacy)));
});
test('client model: remote winner is applied without touching EPUB, local preferences or library metadata',()=>{
  const local=reading(time+20,.8),remote=reading(time+30,.3,'event-b');
  const patch=mergeProgressPatch(local,snapshotOf(remote));
  assert.equal(patch.progress,.3);assert.equal(patch.currentCfi,remote.currentCfi);assert.deepEqual(patch.positionStamp,remote.positionStamp);
  for(const field of ['fileBlob','fileSize','title','favorite','collectionIds','tags','bookmarkCfi','readingSpeedWpm','locations','cloudSynced'])assert.ok(!(field in patch));
  assert.ok(remoteAhead(snapshotOf(local),snapshotOf(remote)));assert.ok(!needsPush(snapshotOf({...local,...patch}),snapshotOf(remote)));
});
test('client model: old snapshot never overwrites newer action even if it has higher progress; retries are idempotent',()=>{
  const latest=reading(time+30,.2,'event-b'),old=reading(time+20,.9);
  assert.deepEqual(mergeProgressPatch(latest,snapshotOf(old)),{});
  assert.deepEqual(mergeProgressPatch(latest,snapshotOf(latest)),{});
  assert.ok(needsPush(snapshotOf(latest),snapshotOf(old)));
  assert.equal(compareStamp({at:time,id:'event-b'},{at:time,id:'event-a'}),1);
});
test('client model: narrator updates independently and outgoing data excludes voice preferences',()=>{
  const local=reading(time+30,.4),voice=book({narrationPosition:{href:'chapter.xhtml',blockIndex:2,charIndex:42,savedAt:time+50},narrationStamp:{at:time+50,id:'voice-b'}});
  const patch=mergeProgressPatch(local,snapshotOf(voice));assert.equal(patch.narrationPosition.charIndex,42);assert.ok(!('progress' in patch));
  const payload=snapshotOf({...local,...patch,ttsRate:2,ttsVoiceURI:'private'});assert.deepEqual(Object.keys(payload),['position','narration']);assert.ok(!JSON.stringify(payload).includes('ttsRate'));assert.ok(!JSON.stringify(payload).includes('ttsVoiceURI'));
});
test('client model: restoring a saved CFI and layout changes are not navigation; actual forward/backward actions are',()=>{
  const base={first:false,untouched:false,userNavigation:false,visible:true,changedCfi:true};
  assert.equal(shouldPersistRelocation({...base,first:true,userNavigation:true}),false);
  assert.equal(shouldPersistRelocation({...base,first:true,untouched:true}),true);
  assert.equal(shouldPersistRelocation(base),false);
  assert.equal(shouldPersistRelocation({...base,userNavigation:true}),true);
  assert.equal(shouldPersistRelocation({...base,userNavigation:true,visible:false}),false);
  assert.equal(shouldPersistRelocation({...base,userNavigation:true,changedCfi:false}),false);
});

test('client model: backup import preserves more recent and equal-event positions; newer legacy reading can migrate',()=>{
  const existing=reading(time+30,.4),older=reading(time+20,.9),equal=reading(time+30,.1);
  assert.deepEqual(backupProgressPatch(existing,older),{});assert.deepEqual(backupProgressPatch(existing,equal),{});
  const newer=book({progress:.7,status:'reading',lastReadAt:time+40,currentCfi:'epubcfi(/6/2!/4/2:70)'});
  assert.equal(backupProgressPatch(existing,newer).progress,.7);
});
