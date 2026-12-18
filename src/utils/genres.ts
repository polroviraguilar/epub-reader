import type { BookRecord } from '../types';
const collator = new Intl.Collator('ca', {sensitivity:'base',numeric:true});
export const COMMON_GENRES = ['Fantasia','Ciència-ficció','Novel·la històrica','Misteri i thriller','Romàntica','Terror','Aventures','No-ficció','Assaig','Biografia','Poesia','Clàssics','Juvenil','Altres'];
export const UNCLASSIFIED = 'Sense classificar';
export const genreKey = (genre?:string) => genre?.trim().toLocaleLowerCase('ca') || '';
export function genreGroups(books:BookRecord[]) {
  const groups = new Map<string,{key:string;name:string;books:BookRecord[]}>();
  for (const book of books) {
    const key=genreKey(book.genre), group=groups.get(key);
    if(group) group.books.push(book);
    else groups.set(key,{key,name:book.genre?.trim()||UNCLASSIFIED,books:[book]});
  }
  return [...groups.values()].sort((a,b)=>a.key===''?1:b.key===''?-1:collator.compare(a.name,b.name));
}
export function genreChoices(books:BookRecord[]) {
  const byKey=new Map(COMMON_GENRES.map(name=>[genreKey(name),name]));
  for(const book of books)if(book.genre?.trim())byKey.set(genreKey(book.genre),book.genre.trim());
  return [...byKey.values()].sort(collator.compare);
}
