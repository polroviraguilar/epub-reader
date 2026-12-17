import type { BookRecord, NarrationPosition, ProgressStamp, ReadingStatus } from '../types';

export interface PositionSnapshot extends ProgressStamp {
  currentCfi: string | null;
  progress: number;
  status: ReadingStatus;
  lastReadAt: number | null;
  startedAt: number | null;
  finishedAt: number | null;
}
export interface NarrationSnapshot extends ProgressStamp {
  href: string | null;
  blockIndex: number;
  charIndex: number;
  savedAt: number;
}
export interface ProgressSnapshot { position: PositionSnapshot | null; narration: NarrationSnapshot | null }
export const EMPTY_PROGRESS: ProgressSnapshot = { position: null, narration: null };
const EVENT = /^[A-Za-z0-9_-]{1,100}$/;
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isNullableTime = (v: unknown): v is number | null => v === null || isTime(v);
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max && !/[\x00-\x1f\x7f]/.test(v);
const isCfi = (v: unknown): v is string => isText(v,8192) && v.startsWith('epubcfi(') && v.endsWith(')');
export const validStamp = (v: unknown): v is ProgressStamp => {
  if(!v || typeof v !== 'object')return false;
  const s=v as ProgressStamp;
  return isTime(s.at)&&typeof s.id==='string'&&EVENT.test(s.id);
};
function validPosition(v: unknown): v is PositionSnapshot {
  if(!validStamp(v))return false;
  const p=v as PositionSnapshot;
  return (p.currentCfi===null||isCfi(p.currentCfi))&&Number.isFinite(p.progress)&&p.progress>=0&&p.progress<=1&&['not-started','reading','finished'].includes(p.status)&&isNullableTime(p.lastReadAt)&&isNullableTime(p.startedAt)&&isNullableTime(p.finishedAt);
}
function validNarration(v: unknown): v is NarrationSnapshot {
  if(!validStamp(v))return false;
  const n=v as NarrationSnapshot;
  return (n.href===null||isText(n.href,2048))&&Number.isSafeInteger(n.blockIndex)&&n.blockIndex>=0&&n.blockIndex<=10_000_000&&Number.isSafeInteger(n.charIndex)&&n.charIndex>=0&&n.charIndex<=10_000_000&&isTime(n.savedAt);
}
export function validProgress(v: unknown): v is ProgressSnapshot {
  if(!v||typeof v!=='object')return false;
  const p=v as ProgressSnapshot;
  return (p.position===null||validPosition(p.position))&&(p.narration===null||validNarration(p.narration));
}
const timeOrNull=(value:unknown)=>isTime(value)?value:null;
export function positionOf(book: BookRecord): PositionSnapshot | null {
  const p=book.progress;
  const hasState=!!book.currentCfi||p>0||book.status!=='not-started'||book.lastReadAt!==undefined||book.startedAt!==undefined||book.finishedAt!==undefined;
  const stamp=validStamp(book.positionStamp)?book.positionStamp:hasState?{at:Math.max(timeOrNull(book.lastReadAt)??0,timeOrNull(book.finishedAt)??0,timeOrNull(book.startedAt)??0)||timeOrNull(book.importedAt)||0,id:'legacy'}:null;
  if(!stamp)return null;
  const snapshot: PositionSnapshot = {at:stamp.at,id:stamp.id,currentCfi:book.currentCfi??null,progress:p,status:book.status,lastReadAt:timeOrNull(book.lastReadAt),startedAt:timeOrNull(book.startedAt),finishedAt:timeOrNull(book.finishedAt)};
  if(!validPosition(snapshot))throw new Error('Invalid local reading position');
  return snapshot;
}
export function narrationOf(book: BookRecord): NarrationSnapshot | null {
  const n=book.narrationPosition;if(!n)return null;
  const stamp=validStamp(book.narrationStamp)?book.narrationStamp:{at:n.savedAt,id:'legacy'};
  const snapshot: NarrationSnapshot={at:stamp.at,id:stamp.id,href:n.href??null,blockIndex:n.blockIndex,charIndex:n.charIndex,savedAt:n.savedAt};
  if(!validNarration(snapshot))throw new Error('Invalid local narration position');
  return snapshot;
}
export function snapshotOf(book: BookRecord): ProgressSnapshot {return {position:positionOf(book),narration:narrationOf(book)};}
export function compareStamp(a: ProgressStamp | null,b: ProgressStamp | null): number {
  if(!a)return b?-1:0;if(!b)return 1;
  return a.at===b.at?(a.id===b.id?0:a.id>b.id?1:-1):a.at>b.at?1:-1;
}
export function needsPush(local:ProgressSnapshot,remote:ProgressSnapshot):boolean {
  return compareStamp(local.position,remote.position)>0||compareStamp(local.narration,remote.narration)>0;
}
export function remoteAhead(local:ProgressSnapshot,remote:ProgressSnapshot):boolean {
  return compareStamp(remote.position,local.position)>0||compareStamp(remote.narration,local.narration)>0;
}
export function positionPatch(p:PositionSnapshot):Partial<BookRecord> {
  return {currentCfi:p.currentCfi??undefined,progress:p.progress,status:p.status,lastReadAt:p.lastReadAt??undefined,startedAt:p.startedAt??undefined,finishedAt:p.finishedAt??undefined,positionStamp:{at:p.at,id:p.id}};
}
export function narrationPatch(n:NarrationSnapshot):Partial<BookRecord> {
  const narrationPosition:NarrationPosition={href:n.href??undefined,blockIndex:n.blockIndex,charIndex:n.charIndex,savedAt:n.savedAt};
  return {narrationPosition,narrationStamp:{at:n.at,id:n.id}};
}
// Incoming winners are applied field-by-field only for the two separate
// reading streams. No favourites, marks, settings or sessions in this phase.
export function mergeProgressPatch(book:BookRecord, remote:ProgressSnapshot):Partial<BookRecord> {
  const local=snapshotOf(book);const patch:Partial<BookRecord>={};
  if(remote.position&&compareStamp(remote.position,local.position)>=0) {
    if(JSON.stringify(local.position)!==JSON.stringify(remote.position)||!validStamp(book.positionStamp))Object.assign(patch,positionPatch(remote.position));
  }
  if(remote.narration&&compareStamp(remote.narration,local.narration)>=0) {
    if(JSON.stringify(local.narration)!==JSON.stringify(remote.narration)||!validStamp(book.narrationStamp))Object.assign(patch,narrationPatch(remote.narration));
  }
  return patch;
}

// Backup imports prefer the currently stored value on equal event stamps.
// A duplicate EPUB must not restore an older reading or narration position.
export function backupProgressPatch(existing:BookRecord,incoming:BookRecord):Partial<BookRecord> {
  const p=positionOf(incoming),n=narrationOf(incoming);
  return {...(p&&compareStamp(p,positionOf(existing))>0?positionPatch(p):{}),...(n&&compareStamp(n,narrationOf(existing))>0?narrationPatch(n):{})};
}

// First open of an untouched book is a real start; restoration/reflow of an
// existing CFI is not. Backward and forward user navigation are equivalent.
export function shouldPersistRelocation(input:{first:boolean;untouched:boolean;userNavigation:boolean;visible:boolean;changedCfi:boolean}):boolean {
  return input.first ? input.untouched : input.userNavigation&&input.visible&&input.changedCfi;
}
