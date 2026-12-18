import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const load=async path=>{const {outputText}=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});return import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));};
const {genreGroups,genreChoices,genreKey}=await load('../../src/utils/genres.ts');
const {bookmarkTop}=await load('../../src/utils/bookmarkGeometry.ts');
test('genre shelves are mutually primary, case insensitive, and preserve unclassified records',()=>{
 const books=[{id:'one',genre:'Fantasia',collectionIds:['cosmere']},{id:'two',genre:'fantasia',collectionIds:['cosmere']},{id:'three',genre:'Ciència-ficció',collectionIds:[]},{id:'four',collectionIds:['custom']}];
 const groups=genreGroups(books);
 assert.equal(groups.length,3);assert.equal(groups.find(x=>x.key==='fantasia').books.length,2);assert.equal(groups.at(-1).name,'Sense classificar');
 assert.equal(new Set(groups.flatMap(g=>g.books.map(b=>b.id))).size,books.length);
 assert.equal(genreKey(' Fantasia '),'fantasia');assert(genreChoices(books).includes('fantasia'));
});
test('physical bookmark maps an actual visible iframe range and hides outside its page/scroll viewport',()=>{
 const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
 const viewer={getBoundingClientRect:()=>rect(100,100,700,600)};
 const paper={getBoundingClientRect:()=>rect(100,75,700,650)};
 const make=(r,frame=rect(100,100,1400,600))=>({startContainer:{ownerDocument:{defaultView:{frameElement:{getBoundingClientRect:()=>frame}}}},getBoundingClientRect:()=>r});
 assert.equal(bookmarkTop(make(rect(70,170,0,20)),viewer,paper),195);
 assert.equal(bookmarkTop(make(rect(770,170,0,20)),viewer,paper),undefined);
 assert.equal(bookmarkTop(make(rect(70,170,0,20),rect(100,-400,700,1200)),viewer,paper),undefined);
 assert.equal(bookmarkTop(undefined,viewer,paper),undefined);
});
