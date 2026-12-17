// Phase 06. Reading data never leaves D1 for Google Drive. Only the two
// explicitly allowed snapshots are accepted; no device preferences or sessions.
const HASH = /^[a-f0-9]{64}$/;
const EVENT = /^[A-Za-z0-9_-]{1,100}$/;
const STATUSES = new Set(['not-started','reading','finished']);
const MAX_BODY = 24 * 1024;
const MAX_FUTURE = 5 * 60_000;
const PAGE_SIZE = 30;
const time = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max;
const text = (v, max) => typeof v === 'string' && v.length <= max && !/[\x00-\x1f\x7f]/.test(v);
const nullableTime = (v,max) => v === null || time(v,max);
const nullableCfi = v => v === null || (text(v,8192) && v.startsWith('epubcfi(') && v.endsWith(')'));
function keys(v, allowed) { return v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(k=>allowed.includes(k)); }
function position(v,max) {
  if(v===null)return null;
  if(!keys(v,['at','id','currentCfi','progress','status','lastReadAt','startedAt','finishedAt']) || !time(v.at,max) || typeof v.id!=='string' || !EVENT.test(v.id) || !nullableCfi(v.currentCfi) || !Number.isFinite(v.progress) || v.progress<0 || v.progress>1 || !STATUSES.has(v.status) || !nullableTime(v.lastReadAt,max) || !nullableTime(v.startedAt,max) || !nullableTime(v.finishedAt,max)) throw new Error('invalid_progress');
  return {at:v.at,id:v.id,currentCfi:v.currentCfi,progress:v.progress,status:v.status,lastReadAt:v.lastReadAt,startedAt:v.startedAt,finishedAt:v.finishedAt};
}
function narration(v,max) {
  if(v===null)return null;
  if(!keys(v,['at','id','href','blockIndex','charIndex','savedAt']) || !time(v.at,max) || typeof v.id!=='string' || !EVENT.test(v.id) || (v.href!==null&&!text(v.href,2048)) || !Number.isSafeInteger(v.blockIndex) || v.blockIndex<0 || v.blockIndex>10_000_000 || !Number.isSafeInteger(v.charIndex) || v.charIndex<0 || v.charIndex>10_000_000 || !time(v.savedAt,max)) throw new Error('invalid_progress');
  return {at:v.at,id:v.id,href:v.href,blockIndex:v.blockIndex,charIndex:v.charIndex,savedAt:v.savedAt};
}
async function read(request) {
  if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json') || !request.body)throw new Error('invalid_progress');
  const length=request.headers.get('Content-Length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BODY))throw new Error('invalid_progress');
  const reader=request.body.getReader(), chunks=[];let size=0;
  try {while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();throw new Error('invalid_progress');}chunks.push(value);}}
  finally {reader.releaseLock();}
  const v=JSON.parse(await new Blob(chunks).text());
  if(!keys(v,['position','narration'])||!('position' in v)||!('narration' in v))throw new Error('invalid_progress');
  const max=Date.now()+MAX_FUTURE;
  return {position:position(v.position,max),narration:narration(v.narration,max)};
}
function result(row) {
  return {position:row?.position_json?JSON.parse(row.position_json):null,narration:row?.narration_json?JSON.parse(row.narration_json):null};
}
const select = 'SELECT p.hash,p.position_json,p.narration_json FROM library_progress p JOIN library_books b ON b.sub=p.sub AND b.hash=p.hash AND b.ready=1';
function upsert(env,sub,hash,kind,value) {
  // kind is an internal literal, not a request value. Last actual event wins,
  // regardless of progress direction; equal timestamps use an immutable ID.
  return env.DB.prepare(`INSERT INTO library_progress(sub,hash,${kind}_at,${kind}_id,${kind}_json) VALUES (?,?,?,?,?)
    ON CONFLICT(sub,hash) DO UPDATE SET ${kind}_at=excluded.${kind}_at,${kind}_id=excluded.${kind}_id,${kind}_json=excluded.${kind}_json
    WHERE library_progress.${kind}_at IS NULL OR excluded.${kind}_at>library_progress.${kind}_at OR (excluded.${kind}_at=library_progress.${kind}_at AND excluded.${kind}_id>library_progress.${kind}_id)`)
    .bind(sub,hash,value.at,value.id,JSON.stringify(value));
}
export function isProgressPath(path) {
  return path==='/library/progress'||/^\/library\/books\/[^/]+\/progress$/.test(path);
}
export async function progressRoute(request,env,url,origin,current,respond) {
  if(!current)return respond({error:'unauthorized'},401,origin);
  const sub=current.user.id;
  try {
    if(request.method==='GET'&&url.pathname==='/library/progress') {
      const after=url.searchParams.get('after');
      if(after!==null&&!HASH.test(after))return respond({error:'invalid_progress'},400,origin);
      const rows=(await env.DB.prepare(`${select} WHERE p.sub=? AND p.hash>? ORDER BY p.hash LIMIT ?`).bind(sub,after??'',PAGE_SIZE+1).all()).results;
      const page=rows.slice(0,PAGE_SIZE);
      return respond({books:page.map(row=>({hash:row.hash,...result(row)})),next:rows.length>PAGE_SIZE?page[page.length-1].hash:null},200,origin);
    }
    const match=url.pathname.match(/^\/library\/books\/([^/]+)\/progress$/);
    if(!match||request.method!=='POST')return respond({error:'not_found'},404,origin);
    const hash=match[1];
    if(!HASH.test(hash))return respond({error:'invalid_progress'},400,origin);
    let data;
    try {data=await read(request);}catch{return respond({error:'invalid_progress'},400,origin);}
    const book=await env.DB.prepare('SELECT hash FROM library_books WHERE sub=? AND hash=? AND ready=1').bind(sub,hash).first();
    if(!book)return respond({error:'book_not_found'},404,origin);
    const stmts=[];
    if(data.position)stmts.push(upsert(env,sub,hash,'position',data.position));
    if(data.narration)stmts.push(upsert(env,sub,hash,'narration',data.narration));
    if(stmts.length)await env.DB.batch(stmts);
    const row=await env.DB.prepare(`${select} WHERE p.sub=? AND p.hash=?`).bind(sub,hash).first();
    return respond(result(row),200,origin);
  } catch {return respond({error:'progress_unavailable'},503,origin);}
}
