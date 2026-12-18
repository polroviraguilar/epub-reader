// Phase 08: strict, independent organization events, never reader settings.
const ID=/^[A-Za-z0-9_-]{1,100}$/;
const KEY=/^(c:[A-Za-z0-9_-]{1,100}|b:[a-f0-9]{64}:(favorite|tags|membership|bookmark|genre))$/;
const MAX_BODY=1024*1024;
const PAGE=30, BATCH=20;
const time=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const text=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
function uniqueList(v,max,valid){return Array.isArray(v)&&v.length<=max&&v.every(valid)&&new Set(v).size===v.length;}
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&Object.keys(v).every(k=>keys.includes(k));
export function validOrganizationEvent(e,now=Date.now()){
  const max=now+300000;
  if(!exact(e,['key','at','id','value'])||!text(e.key,110)||!KEY.test(e.key)||!time(e.at,max)||!text(e.id,100)||!ID.test(e.id))return false;
  const v=e.value;
  if(e.key.startsWith('c:'))return v===null||(exact(v,['name','createdAt'])&&text(v.name,150)&&v.name.trim()===v.name&&v.name.length>0&&time(v.createdAt,max));
  switch(e.key.split(':')[2]){
    case 'genre':return v===null||text(v,120)&&v.trim()===v&&v.length>0;
    case 'favorite':return typeof v==='boolean';
    case 'tags':return uniqueList(v,64,s=>text(s,128)&&s.trim()===s&&s.length>0);
    case 'membership':return uniqueList(v,128,s=>text(s,100)&&ID.test(s));
    case 'bookmark':return v===null||text(v,8192)&&v.startsWith('epubcfi(')&&v.endsWith(')');
    default:return false;
  }
}
async function read(request){
  if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')||!request.body)throw Error('invalid_organization');
  const length=request.headers.get('Content-Length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BODY))throw Error('invalid_organization');
  const reader=request.body.getReader(),chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();throw Error('invalid_organization');}chunks.push(value);}}
  finally{reader.releaseLock();}
  const data=JSON.parse(await new Blob(chunks).text());
  if(!exact(data,['events'])||!Array.isArray(data.events)||data.events.length<1||data.events.length>BATCH||!data.events.every(e=>validOrganizationEvent(e))||new Set(data.events.map(e=>e.key)).size!==data.events.length)throw Error('invalid_organization');
  return data.events;
}
const visible='(o.book_hash IS NULL OR EXISTS (SELECT 1 FROM library_books b WHERE b.sub=o.sub AND b.hash=o.book_hash AND b.ready=1))';
const select='SELECT o.record_key,o.payload FROM library_organization o';
export async function organizationRoute(request,env,url,origin,current,json){
  if(!current)return json({error:'unauthorized'},401,origin);
  const sub=current.user.id;
  const v4=url.searchParams.get('schema')==='2';
  try{
    if(request.method==='GET'){
      const after=url.searchParams.get('after');
      if(after!==null&&(!text(after,110)||!KEY.test(after)))return json({error:'invalid_organization'},400,origin);
      const {results}=await env.DB.prepare(`${select} WHERE o.sub=? AND o.record_key>? AND ${visible} ${v4?'':"AND o.record_key NOT LIKE 'b:%:genre'"} ORDER BY o.record_key LIMIT ?`).bind(sub,after??'',PAGE+1).all();
      const page=results.slice(0,PAGE);
      return json({events:page.map(e=>JSON.parse(e.payload)),next:results.length>PAGE?page[page.length-1].record_key:null,...(v4?{schema:2}:{})},200,origin);
    }
    if(request.method!=='POST')return json({error:'not_found'},404,origin);
    let events;try{events=await read(request);}catch{return json({error:'invalid_organization'},400,origin);}
    if(!v4&&events.some(e=>e.key.endsWith(':genre')))return json({error:'invalid_organization'},400,origin);
    const hashes=new Set(events.filter(e=>e.key.startsWith('b:')).map(e=>e.key.split(':')[1]));
    for(const hash of hashes){
      const book=await env.DB.prepare('SELECT hash FROM library_books WHERE sub=? AND hash=? AND ready=1').bind(sub,hash).first();
      if(!book)return json({error:'book_not_found'},404,origin);
    }
    const writes=events.map(e=>env.DB.prepare(`INSERT INTO library_organization(sub,record_key,book_hash,event_at,event_id,payload) VALUES(?,?,?,?,?,?)
      ON CONFLICT(sub,record_key) DO UPDATE SET event_at=excluded.event_at,event_id=excluded.event_id,payload=excluded.payload
      WHERE
        (excluded.book_hash IS NULL AND json_extract(excluded.payload,'$.value') IS NULL AND json_extract(library_organization.payload,'$.value') IS NOT NULL)
        OR (
          NOT (excluded.book_hash IS NULL AND json_extract(excluded.payload,'$.value') IS NOT NULL AND json_extract(library_organization.payload,'$.value') IS NULL)
          AND (excluded.event_at>library_organization.event_at OR (excluded.event_at=library_organization.event_at AND excluded.event_id>library_organization.event_id))
        )`)
      .bind(sub,e.key,e.key.startsWith('b:')?e.key.split(':')[1]:null,e.at,e.id,JSON.stringify(e)));
    await env.DB.batch(writes);
    const winners=[];
    for(const e of events){
      const row=await env.DB.prepare(`${select} WHERE o.sub=? AND o.record_key=? AND ${visible}`).bind(sub,e.key).first();
      if(row)winners.push(JSON.parse(row.payload));
    }
    return json({events:winners,next:null},200,origin);
  }catch{return json({error:'organization_unavailable'},503,origin);}
}
