import { db } from '../db';
import type { BookRecord, CollectionRecord } from '../types';
import { createId } from '../utils/id';
import { bookKey, collectionKey, compareOrganization, legacyBookEvents, legacyCollectionEvent, organizationPatch, parseOrganizationKey, sameOrganizationValue, validOrganizationEvent, type BookOrganizationField, type OrganizationEvent, type OrganizationValue } from './organizationModel';

export const ORGANIZATION_CHANGED_EVENT='folio-organization-changed';
function changed(){window.dispatchEvent(new Event(ORGANIZATION_CHANGED_EVENT));}
async function recordAction(key:string,value:OrganizationValue):Promise<void> {
  const previous=await db.organization.get(key);
  const event:OrganizationEvent={key,value,at:Math.max(Date.now(),(previous?.at??0)+1),id:createId('org')};
  if(!validOrganizationEvent(event))throw new Error('Dades no valides. Revisa la longitud del nom, les etiquetes o les col·leccions.');
  await db.organization.put(event);
}
// These helpers run inside the caller's IndexedDB transaction. Remote winners
// and local mutations are serialized and never rewrite EPUB bytes or progress.
export async function mergeOrganizationInTransaction(incoming:OrganizationEvent[],preferServer=false):Promise<void> {
  for(const event of incoming){
    if(!validOrganizationEvent(event))throw new Error('Invalid organization event');
    const local=await db.organization.get(event.key);
    const comparison=compareOrganization(event,local);
    if(comparison>0||(preferServer&&comparison===0&&!sameOrganizationValue(event.value,local?.value)))await db.organization.put(event);
  }
}
export async function seedOrganizationInTransaction():Promise<void> {
  const existing=new Set((await db.organization.toArray()).map(e=>e.key));
  const pending:OrganizationEvent[]=[];
  for(const collection of await db.collections.toArray()){
    const event=legacyCollectionEvent(collection);
    if(event&&!existing.has(event.key))pending.push(event);
  }
  for(const book of await db.books.toArray()) {
    for(const event of legacyBookEvents(book))if(!existing.has(event.key))pending.push(event);
  }
  if(pending.length)await db.organization.bulkPut(pending);
}
export async function projectOrganizationInTransaction():Promise<void> {
  const events=new Map((await db.organization.toArray()).map(e=>[e.key,e]));
  for(const event of events.values()){
    const key=parseOrganizationKey(event.key);
    if(key?.kind!=='collection')continue;
    const current=await db.collections.get(key.collectionId);
    if(event.value===null){if(current)await db.collections.delete(key.collectionId);continue;}
    if(typeof event.value!=='object'||Array.isArray(event.value))continue;
    const collection:CollectionRecord={id:key.collectionId,...event.value};
    if(!current||current.name!==collection.name||current.createdAt!==collection.createdAt)await db.collections.put(collection);
  }
  for(const book of await db.books.toArray()){
    const patch=organizationPatch(book,events);
    if(Object.keys(patch).length)await db.books.update(book.id,patch);
  }
}
export async function seedOrganization():Promise<void>{
  await db.transaction('rw',[db.organization,db.books,db.collections],seedOrganizationInTransaction);
}
export async function mergeOrganization(events:OrganizationEvent[],stillAuthorized:()=>boolean):Promise<void>{
  await db.transaction('rw',[db.organization,db.books,db.collections],async()=>{
    if(!stillAuthorized())throw new Error('Session changed');
    await seedOrganizationInTransaction();
    await mergeOrganizationInTransaction(events,true);
    await projectOrganizationInTransaction();
    if(!stillAuthorized())throw new Error('Session changed');
  });
}
type BookPatch=Partial<Pick<BookRecord,'title'|'author'|'coverBlob'|'favorite'|'tags'|'collectionIds'|'bookmarkCfi'|'genre'|'subjects'|'description'>>;
async function edit(bookId:string,build:(book:BookRecord)=>BookPatch):Promise<void>{
  await db.transaction('rw',[db.books,db.organization,db.collections],async()=>{
    const book=await db.books.get(bookId);if(!book)throw new Error('No s’ha trobat el llibre.');
    const patch=build(book);
    const fields:[keyof BookPatch,BookOrganizationField][]=[['genre','genre'],['favorite','favorite'],['tags','tags'],['collectionIds','membership'],['bookmarkCfi','bookmark']];
    for(const [property,field] of fields){
      if(!(property in patch))continue;
      let value=patch[property] as OrganizationValue|undefined;
      if(field==='membership'&&Array.isArray(value)){
        const valid:string[]=[];
        for(const id of value)if(await db.collections.get(id))valid.push(id);
        value=Array.from(new Set(valid));patch.collectionIds=value;
      }
      if(sameOrganizationValue(value,book[property as keyof BookRecord]))continue;
      await recordAction(bookKey(book.hash,field),value??null);
    }
    await db.books.update(bookId,patch);
  });
  changed();
}
export async function toggleFavorite(bookId:string):Promise<void>{await edit(bookId,book=>({favorite:!book.favorite}));}
export async function saveBookDetails(bookId:string,patch:BookPatch):Promise<void>{await edit(bookId,()=>patch);}
export async function toggleBookBookmark(bookId:string,cfi:string):Promise<'added'|'removed'|'replaced'> {
  let action:'added'|'removed'|'replaced'='added';
  await edit(bookId,book=>{
    if(book.bookmarkCfi===cfi){action='removed';return {bookmarkCfi:undefined};}
    action=book.bookmarkCfi?'replaced':'added';return {bookmarkCfi:cfi};
  });
  return action;
}
export async function addOrganizationCollection(name:string):Promise<{id:string;existing:boolean}>{
  const result=await db.transaction('rw',[db.collections,db.organization],async()=>{
    const clean=name.trim();
    const duplicate=await db.collections.filter(c=>c.name.toLocaleLowerCase('ca')===clean.toLocaleLowerCase('ca')).first();
    if(duplicate)return {id:duplicate.id,existing:true};
    const id=createId('collection'),createdAt=Date.now();
    await recordAction(collectionKey(id),{name:clean,createdAt});
    await db.collections.add({id,name:clean,createdAt});
    return {id,existing:false};
  });
  changed();return result;
}
export async function renameOrganizationCollection(id:string,name:string):Promise<void>{
  await db.transaction('rw',[db.collections,db.organization],async()=>{
    const collection=await db.collections.get(id);if(!collection)throw new Error('La col·lecció ja no existeix.');
    const clean=name.trim();
    if(clean===collection.name)return;
    const duplicate=await db.collections.filter(c=>c.id!==id&&c.name.toLocaleLowerCase('ca')===clean.toLocaleLowerCase('ca')).first();
    if(duplicate)throw new Error('Ja existeix una col·lecció amb aquest nom.');
    await recordAction(collectionKey(id),{name:clean,createdAt:collection.createdAt});
    await db.collections.update(id,{name:clean});
  });
  changed();
}
export async function deleteOrganizationCollection(id:string):Promise<void>{
  await db.transaction('rw',[db.collections,db.books,db.organization],async()=>{
    if(!await db.collections.get(id))return;
    await recordAction(collectionKey(id),null);
    await db.collections.delete(id);
    const books=await db.books.where('collectionIds').equals(id).toArray();
    for(const book of books)await db.books.update(book.id,{collectionIds:book.collectionIds.filter(x=>x!==id)});
  });
  changed();
}

// Bulk shelf assignment is atomic and only changes membership. A book can
// appear on many shelves while preserving its original EPUB and progress.
export async function saveShelfMembers(id:string,selectedIds:string[],initialIds:string[]=[]):Promise<void>{
  const selected=new Set(selectedIds),initial=new Set(initialIds);
  await db.transaction('rw',[db.books,db.collections,db.organization],async()=>{
    if(!await db.collections.get(id))throw new Error('L’estanteria ja no existeix.');
    for(const book of await db.books.toArray()){
      const has=book.collectionIds.includes(id),want=selected.has(book.id);
      if(has===want||initial.has(book.id)===want)continue;
      const collectionIds=want?[...book.collectionIds,id]:book.collectionIds.filter(x=>x!==id);
      await recordAction(bookKey(book.hash,'membership'),collectionIds);
      await db.books.update(book.id,{collectionIds});
    }
  });
  changed();
}
export async function assignGenre(bookIds:string[],genre:string):Promise<void>{
  const clean=genre.trim(), value=clean||null;
  await db.transaction('rw',[db.books,db.organization],async()=>{
    for(const id of new Set(bookIds)){
      const book=await db.books.get(id);
      if(!book||(book.genre??'')===clean)continue;
      await recordAction(bookKey(book.hash,'genre'),value);
      await db.books.update(id,{genre:clean||undefined});
    }
  });
  changed();
}
export async function createShelfWithBooks(name:string,selectedIds:string[]):Promise<string>{
  const id=createId('collection'),clean=name.trim(),createdAt=Date.now();
  await db.transaction('rw',[db.books,db.collections,db.organization],async()=>{
    if(await db.collections.filter(c=>c.name.toLocaleLowerCase('ca')===clean.toLocaleLowerCase('ca')).first())throw new Error('Ja existeix una estanteria amb aquest nom.');
    await recordAction(collectionKey(id),{name:clean,createdAt});
    await db.collections.add({id,name:clean,createdAt});
    for(const bookId of new Set(selectedIds)){
      const book=await db.books.get(bookId);if(!book)continue;
      const collectionIds=[...book.collectionIds,id];
      await recordAction(bookKey(book.hash,'membership'),collectionIds);
      await db.books.update(bookId,{collectionIds});
    }
  });
  changed();return id;
}
