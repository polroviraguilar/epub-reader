import type { BookRecord, CollectionRecord, ProgressStamp } from '../types';

export type BookOrganizationField = 'favorite' | 'tags' | 'membership' | 'bookmark' | 'genre';
export type OrganizationValue = boolean | string[] | string | null | {name: string; createdAt: number};
export interface OrganizationEvent extends ProgressStamp { key: string; value: OrganizationValue }
export const COLLECTION_ID = /^[A-Za-z0-9_-]{1,100}$/;
const HASH = /^[a-f0-9]{64}$/;
const EVENT = /^[A-Za-z0-9_-]{1,100}$/;
const time = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max && !/[\x00-\x1f\x7f]/.test(v);
export function parseOrganizationKey(key: string): {kind:'collection';collectionId:string} | {kind:'book';hash:string;field:BookOrganizationField} | null {
  const match = /^b:([a-f0-9]{64}):(favorite|tags|membership|bookmark|genre)$/.exec(key);
  if (match && match[0]===key) return {kind:'book', hash:match[1]!, field:match[2] as BookOrganizationField};
  const collection = /^c:([A-Za-z0-9_-]{1,100})$/.exec(key);
  return collection && collection[0]===key ? {kind:'collection',collectionId:collection[1]!} : null;
}
export function bookKey(hash:string,field:BookOrganizationField):string {return `b:${hash}:${field}`;}
export function collectionKey(id:string):string {return `c:${id}`;}
function uniqueList(v:unknown,limit:number,valid:(entry:unknown)=>boolean):v is string[] {
  return Array.isArray(v)&&v.length<=limit&&v.every(valid)&&new Set(v).size===v.length;
}
export function validOrganizationEvent(v:unknown):v is OrganizationEvent {
  if(!v||typeof v!=='object'||Array.isArray(v))return false;
  const e=v as OrganizationEvent;
  if(Object.keys(e).length!==4||!Object.keys(e).every(k=>['key','at','id','value'].includes(k))||typeof e.key!=='string'||!time(e.at)||!text(e.id,100)||!EVENT.test(e.id))return false;
  const key=parseOrganizationKey(e.key);if(!key)return false;
  if(key.kind==='collection'){
    if(e.value===null)return true;
    if(!e.value||typeof e.value!=='object'||Array.isArray(e.value))return false;
    const c=e.value;
    return Object.keys(c).length===2&&text(c.name,150)&&c.name.trim()===c.name&&c.name.length>0&&time(c.createdAt);
  }
  switch(key.field){
    case 'genre':return e.value===null||text(e.value,120)&&e.value.trim()===e.value&&e.value.length>0;
    case 'favorite':return typeof e.value==='boolean';
    case 'tags':return uniqueList(e.value,64,x=>text(x,128)&&x.trim()===x&&x.length>0);
    case 'membership':return uniqueList(e.value,128,x=>text(x,100)&&COLLECTION_ID.test(x));
    case 'bookmark':return e.value===null||text(e.value,8192)&&e.value.startsWith('epubcfi(')&&e.value.endsWith(')');
  }
}
export function compareOrganization(a:OrganizationEvent,b?:OrganizationEvent):number {
  if(!b)return 1;
  // Collection IDs are never reused. Removing a collection is terminal for
  // that ID: a disconnected rename must not resurrect it.
  if(a.key===b.key&&a.key.startsWith('c:')&&(a.value===null)!==(b.value===null))return a.value===null?1:-1;
  return a.at!==b.at?(a.at>b.at?1:-1):a.id===b.id?0:a.id>b.id?1:-1;
}
export function sameOrganizationValue(a:unknown,b:unknown):boolean {return JSON.stringify(a)===JSON.stringify(b);}
// The original data has no timestamps for organization. Legacy records never
// win over an explicit action (including clearing a favourite or bookmark).
export function legacyBookEvents(book:BookRecord):OrganizationEvent[] {
  if(!HASH.test(book.hash))return [];
  const values:[BookOrganizationField,OrganizationValue][]=[];
  if(book.genre)values.push(['genre',book.genre]);
  if(book.favorite)values.push(['favorite',true]);
  if(book.tags?.length)values.push(['tags',Array.from(new Set(book.tags))]);
  if(book.collectionIds?.length)values.push(['membership',Array.from(new Set(book.collectionIds))]);
  if(book.bookmarkCfi)values.push(['bookmark',book.bookmarkCfi]);
  return values.map(([field,value])=>({key:bookKey(book.hash,field),at:0,id:'legacy',value})).filter(validOrganizationEvent);
}
export function legacyCollectionEvent(collection:CollectionRecord):OrganizationEvent|null {
  const e={key:collectionKey(collection.id),at:0,id:'legacy',value:{name:collection.name,createdAt:collection.createdAt}};
  return validOrganizationEvent(e)?e:null;
}
export function organizationPatch(book:BookRecord,events:Map<string,OrganizationEvent>):Partial<BookRecord> {
  const patch:Partial<BookRecord>={};
  const genre=events.get(bookKey(book.hash,'genre'));
  if(genre&&(genre.value===null||typeof genre.value==='string')&&(genre.value??undefined)!==book.genre)patch.genre=genre.value??undefined;
  const favorite=events.get(bookKey(book.hash,'favorite'));
  const tags=events.get(bookKey(book.hash,'tags'));
  const membership=events.get(bookKey(book.hash,'membership'));
  const bookmark=events.get(bookKey(book.hash,'bookmark'));
  if(favorite&&typeof favorite.value==='boolean'&&favorite.value!==book.favorite)patch.favorite=favorite.value;
  if(tags&&Array.isArray(tags.value)&&!sameOrganizationValue(tags.value,book.tags))patch.tags=tags.value;
  const ids=(membership&&Array.isArray(membership.value)?membership.value:book.collectionIds).filter(id=>events.get(collectionKey(id))?.value!==null);
  if(!sameOrganizationValue(ids,book.collectionIds))patch.collectionIds=ids;
  if(bookmark&&(bookmark.value===null||typeof bookmark.value==='string')){
    const cfi=bookmark.value??undefined;
    if(cfi!==book.bookmarkCfi)patch.bookmarkCfi=cfi;
  }
  return patch;
}
