import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../../src/cloud/organizationModel.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {bookKey,collectionKey,compareOrganization,legacyBookEvents,legacyCollectionEvent,organizationPatch,validOrganizationEvent}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const hash='a'.repeat(64),book={id:'local-id',hash,favorite:false,tags:[],collectionIds:[],bookmarkCfi:undefined,progress:.4,readingSpeedWpm:230,locations:'local-map',fileBlob:new Blob(['epub'])};
const e=(key,value,at=100,id='event-a')=>({key,value,at,id});
const map=(...events)=>new Map(events.map(event=>[event.key,event]));
test('organization model: a new cloud placeholder produces no default writes',()=>{
  assert.deepEqual(legacyBookEvents(book),[]);
  const legacy=legacyBookEvents({...book,favorite:true,tags:['x'],collectionIds:['collection'],bookmarkCfi:'epubcfi(/6/2!/4)'});
  assert.equal(legacy.length,4);assert(legacy.every(x=>x.at===0&&validOrganizationEvent(x)));
  assert(compareOrganization(e(bookKey(hash,'favorite'),false),legacy[0])>0);
  assert(validOrganizationEvent(legacyCollectionEvent({id:'c1',name:'Novel·les',createdAt:100})));
});
test('organization model: projecting a remote field never overwrites unrelated fields, progress or preferences',()=>{
  const patch=organizationPatch(book,map(e(bookKey(hash,'favorite'),true),e(bookKey(hash,'bookmark'),'epubcfi(/6/2!/4)')));
  assert.deepEqual(patch,{favorite:true,bookmarkCfi:'epubcfi(/6/2!/4)'});
  const cleared=organizationPatch({...book,...patch},map(e(bookKey(hash,'favorite'),false),e(bookKey(hash,'bookmark'),null)));
  assert.deepEqual(cleared,{favorite:false,bookmarkCfi:undefined});
  for(const field of ['progress','fileBlob','readingSpeedWpm','locations','ttsVoiceURI'])assert(!(field in patch));
});
test('organization model: collection tombstone filters both legacy and stamped membership without deleting the book',()=>{
  const gone=e(collectionKey('gone'),null);
  assert(compareOrganization(gone,e(collectionKey('gone'),{name:'Rename',createdAt:1},9999))>0);
  const stored={...book,collectionIds:['gone','keep']};
  assert.deepEqual(organizationPatch(stored,map(gone)),{collectionIds:['keep']});
  assert.deepEqual(organizationPatch(book,map(gone,e(bookKey(hash,'membership'),['gone','keep']))),{collectionIds:['keep']});
  assert.deepEqual(organizationPatch({...book,collectionIds:['keep']},map(gone,e(bookKey(hash,'membership'),['gone','keep']))),{});
});
test('organization model: exact schema and deterministic event ordering',()=>{
  const a=e(bookKey(hash,'tags'),['x'],100,'a'),b=e(bookKey(hash,'tags'),['y'],100,'b');
  assert(validOrganizationEvent(a));assert(compareOrganization(b,a)>0);assert(compareOrganization(a,a)===0);
  assert(!validOrganizationEvent({...a,ttsRate:2}));assert(!validOrganizationEvent({...a,value:['x','x']}));
  assert(!validOrganizationEvent(e(bookKey(hash,'bookmark'),'not-cfi')));
});
test('V4 genre changes do not replace tags, membership, reading position or bookmark',()=>{
 const local={...book,genre:'Fantasia',collectionIds:['cosmere'],tags:['èpica'],bookmarkCfi:'epubcfi(/6/2!/4)'};
 const genre=e(bookKey(hash,'genre'),'Ciència-ficció',100);
 assert.deepEqual(organizationPatch(local,map(genre)),{genre:'Ciència-ficció'});
 assert.deepEqual(organizationPatch(local,map({...genre,value:null})),{genre:undefined});
 assert.equal(legacyBookEvents(local).find(x=>x.key===genre.key).value,'Fantasia');
 assert(validOrganizationEvent(genre));assert(!validOrganizationEvent({...genre,value:'  '}));assert(!validOrganizationEvent({...genre,value:['Fantasia']}));
});
