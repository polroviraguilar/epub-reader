// Phase 05: immutable EPUBs, private Drive folder, D1 catalogue. No reading data
// is uploaded in this phase. All routes are guarded by the existing Folio session.
const MAX_EPUB = 20 * 1024 * 1024;
const MAX_THUMB = 24 * 1024;
const HASH = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9_-]{1,200}$/;
const MIME = 'application/epub+zip';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FIELDS = 'id,size,sha256Checksum,trashed,appProperties,mimeType';
const enc = new TextEncoder();
const dec = new TextDecoder();
const from64 = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4-value.length%4)%4)), c=>c.charCodeAt(0));
const to64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
class LibraryError extends Error { constructor(code, status=503) { super(code); this.status=status; } }
function bad(code,status=400) { throw new LibraryError(code,status); }
async function boundedBody(request, limit) {
  const length = request.headers.get('Content-Length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length)>limit)) bad('file_too_large',413);
  if (!request.body) bad('invalid_request');
  const reader=request.body.getReader(); const chunks=[]; let size=0;
  try {
    while (true) { const {done,value}=await reader.read(); if(done) break; size+=value.byteLength; if(size>limit) { await reader.cancel(); bad('file_too_large',413); } chunks.push(value); }
  } finally { reader.releaseLock(); }
  return new Blob(chunks);
}
async function metadata(request) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) bad('invalid_request');
  let b; try { b=JSON.parse(await (await boundedBody(request, 40*1024)).text()); } catch(e) { if(e instanceof LibraryError) throw e; bad('invalid_request'); }
  if(!b || (typeof b.hash!=='string'||!HASH.test(b.hash)) || !Number.isSafeInteger(b.fileSize) || b.fileSize<1 || b.fileSize>MAX_EPUB || !Number.isSafeInteger(b.importedAt) || b.importedAt<0) bad('invalid_metadata');
  for(const [key,max] of [['title',300],['author',300],['fileName',250]]) if(typeof b[key]!=='string'||!b[key].trim()||b[key].length>max) bad('invalid_metadata');
  const thumb=b.thumbnail??null;
  if(thumb!==null && (typeof thumb!=='string'||thumb.length>MAX_THUMB||!/^\/9j\/[A-Za-z0-9+/=]+$/.test(thumb))) bad('invalid_metadata');
  return {hash:b.hash,title:b.title,author:b.author,fileName:b.fileName,fileSize:b.fileSize,importedAt:b.importedAt,thumbnail:thumb};
}
async function accessToken(env,sub) {
  const row=await env.DB.prepare('SELECT refresh_token_encrypted FROM auth_users WHERE sub=?').bind(sub).first();
  if(!row?.refresh_token_encrypted) bad('drive_reauthorize',403);
  const [version,iv,cipher]=row.refresh_token_encrypted.split('.');
  if(version!=='v1'||!iv||!cipher) bad('drive_reauthorize',403);
  let key, refresh;
  const aad=enc.encode(`folio:google-refresh:v1:${sub}`);
  try {
    key=await crypto.subtle.importKey('raw',from64(env.TOKEN_ENCRYPTION_KEY),'AES-GCM',false,['decrypt','encrypt']);
    refresh=dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(iv),additionalData:aad},key,from64(cipher)));
  } catch { bad('drive_reauthorize',403); }
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,refresh_token:refresh})});
  if(!r.ok) { if(r.status===400||r.status===401) bad('drive_reauthorize',403); bad('drive_unavailable',503); }
  const data=await r.json();
  if(typeof data.access_token!=='string'||!data.access_token) bad('drive_unavailable',503);
  if(typeof data.refresh_token==='string' && data.refresh_token) {
    const nextIv=crypto.getRandomValues(new Uint8Array(12));
    const nextCipher=await crypto.subtle.encrypt({name:'AES-GCM',iv:nextIv,additionalData:aad},key,enc.encode(data.refresh_token));
    await env.DB.prepare('UPDATE auth_users SET refresh_token_encrypted=?,updated_at=? WHERE sub=? AND refresh_token_encrypted=?').bind(`v1.${to64(nextIv)}.${to64(new Uint8Array(nextCipher))}`,Date.now(),sub,row.refresh_token_encrypted).run();
  }
  return data.access_token;
}
function driveFetch(url,token,options={}) {
  // Only server-constructed Google URLs; never forward credentials on redirects.
  const u=new URL(url);
  if(u.origin!=='https://www.googleapis.com' || !/^\/(upload\/)?drive\/v3\/files(?:\/|$)/.test(u.pathname) || u.username || u.password) bad('drive_unavailable',503);
  const headers=new Headers(options.headers);headers.set('Authorization',`Bearer ${token}`);
  return fetch(u.href,{...options,headers,redirect:'manual'});
}
function driveError(r) {
  if(r.status===401) bad('drive_reauthorize',403);
  if(r.status===403) bad('drive_denied',403);
  if(r.status===429) bad('drive_busy',503);
  if(r.status===404) bad('drive_file_missing',404);
  bad('drive_unavailable',503);
}
async function generateId(token) {
  const r=await driveFetch(`${DRIVE}/generateIds?count=1&space=drive&type=files`,token);
  if(!r.ok) driveError(r);
  const id=(await r.json()).ids?.[0]; if(typeof id!=='string'||!ID.test(id)) bad('drive_unavailable',503); return id;
}
async function fileInfo(id,token) {
  if(!ID.test(id)) bad('drive_unavailable',503);
  const r=await driveFetch(`${DRIVE}/${id}?fields=${FIELDS}`,token);
  if(r.status===404) return null;
  if(!r.ok) driveError(r);
  return r.json();
}
async function folder(env,sub,token) {
  let row=await env.DB.prepare('SELECT folder_id FROM library_storage WHERE sub=?').bind(sub).first();
  if(!row) {
    const id=await generateId(token);
    await env.DB.prepare('INSERT OR IGNORE INTO library_storage(sub,folder_id) VALUES (?,?)').bind(sub,id).run();
    row=await env.DB.prepare('SELECT folder_id FROM library_storage WHERE sub=?').bind(sub).first();
  }
  const id=row.folder_id;
  let info=await fileInfo(id,token);
  if(!info) {
    const r=await driveFetch(`${DRIVE}?fields=${FIELDS}`,token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,name:'The Archive - Biblioteca EPUB',mimeType:'application/vnd.google-apps.folder',appProperties:{folioKind:'library'}})});
    if(r.status===409) info=await fileInfo(id,token); else { if(!r.ok) driveError(r); info=await r.json(); }
  }
  if(!info||info.id!==id||info.trashed||info.mimeType!=='application/vnd.google-apps.folder'||info.appProperties?.folioKind!=='library') bad('drive_folder_missing',409);
  return id;
}
function publicBook(row) { return {hash:row.hash,fileName:row.file_name,fileSize:row.file_size,title:row.title,author:row.author,importedAt:row.imported_at,thumbnail:row.thumbnail}; }
async function find(env,sub,hash) { return env.DB.prepare('SELECT * FROM library_books WHERE sub=? AND hash=?').bind(sub,hash).first(); }
function matching(info,row) { return info?.id===row.drive_id && !info.trashed && Number(info.size)===row.file_size && info.appProperties?.folioHash===row.hash && info.appProperties?.folioKind==='epub' && (!info.sha256Checksum || info.sha256Checksum.toLowerCase()===row.hash); }
async function list(env,sub,url) {
  const after=url.searchParams.get('after')??''; if(after&&!HASH.test(after)) bad('invalid_request');
  const {results}=await env.DB.prepare('SELECT * FROM library_books WHERE sub=? AND ready=1 AND hash>? ORDER BY hash LIMIT 41').bind(sub,after).all();
  const books=results.slice(0,40).map(publicBook); return {books,next:results.length>40?books.at(-1).hash:null};
}
async function reserve(request,env,sub) {
  const b=await metadata(request); let row=await find(env,sub,b.hash);
  if(!row) {
    const token=await accessToken(env,sub); const id=await generateId(token);
    await env.DB.prepare('INSERT OR IGNORE INTO library_books(sub,hash,drive_id,file_name,file_size,title,author,imported_at,thumbnail) VALUES (?,?,?,?,?,?,?,?,?)').bind(sub,b.hash,id,b.fileName,b.fileSize,b.title,b.author,b.importedAt,b.thumbnail).run();
    row=await find(env,sub,b.hash);
  }
  if(!row||row.file_size!==b.fileSize) bad('file_mismatch',409);
  return {ready:row.ready===1,book:publicBook(row)};
}
async function upload(request,env,sub,hash) {
  const row=await find(env,sub,hash); if(!row) bad('book_not_reserved',404);
  if(row.ready) return {ready:true,book:publicBook(row)};
  if(request.headers.get('Content-Type')?.split(';')[0]!==MIME) bad('invalid_request');
  const blob=await boundedBody(request,row.file_size);
  if(blob.size!==row.file_size) bad('file_mismatch',409);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!==hash) bad('file_mismatch',409);
  const token=await accessToken(env,sub);
  let info=await fileInfo(row.drive_id,token);
  if(!info) {
    const parent=await folder(env,sub,token);
    const init=await driveFetch(`${UPLOAD}?uploadType=resumable&fields=${FIELDS}`,token,{method:'POST',headers:{'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':MIME,'X-Upload-Content-Length':String(blob.size)},body:JSON.stringify({id:row.drive_id,name:row.file_name,mimeType:MIME,parents:[parent],appProperties:{folioKind:'epub',folioHash:hash}})});
    if(init.status===409) info=await fileInfo(row.drive_id,token);
    else {
      if(!init.ok) driveError(init);
      const location=init.headers.get('Location'); if(!location) bad('drive_unavailable',503);
      const uploadUrl=new URL(location);
      if(uploadUrl.origin!=='https://www.googleapis.com'||uploadUrl.pathname!=='/upload/drive/v3/files'||uploadUrl.searchParams.get('uploadType')!=='resumable'||!uploadUrl.searchParams.get('upload_id')) bad('drive_unavailable',503);
      const sent=await driveFetch(uploadUrl.href,token,{method:'PUT',headers:{'Content-Type':MIME},body:blob});
      if(sent.status===409) info=await fileInfo(row.drive_id,token);
      else { if(!sent.ok) driveError(sent); info=await sent.json(); }
    }
  }
  if(!matching(info,row)) bad('drive_file_mismatch',409);
  await env.DB.prepare('UPDATE library_books SET ready=1 WHERE sub=? AND hash=? AND drive_id=?').bind(sub,hash,row.drive_id).run();
  return {ready:true,book:publicBook(row)};
}
async function download(env,sub,hash,headers) {
  const row=await find(env,sub,hash); if(!row||!row.ready) bad('book_not_found',404);
  const token=await accessToken(env,sub);
  const info=await fileInfo(row.drive_id,token); if(!info) bad('drive_file_missing',404); if(!matching(info,row)) bad('drive_file_mismatch',409);
  const r=await driveFetch(`${DRIVE}/${row.drive_id}?alt=media`,token);
  if(!r.ok) driveError(r);
  headers.set('Content-Type',MIME); headers.set('Content-Disposition','attachment');
  return new Response(r.body,{status:200,headers});
}
export async function libraryRoute(request,env,url,origin,current,respond,makeHeaders) {
  if(!current) return respond({error:'unauthorized'},401,origin);
  const sub=current.user.id;
  try {
    if(request.method==='GET'&&url.pathname==='/library/books') return respond(await list(env,sub,url),200,origin);
    if(request.method==='POST'&&url.pathname==='/library/books/reserve') return respond(await reserve(request,env,sub),200,origin);
    const match=url.pathname.match(/^\/library\/books\/([a-f0-9]{64})\/(upload|download)$/);
    if(match&&request.method==='POST'&&match[2]==='upload') return respond(await upload(request,env,sub,match[1]),200,origin);
    if(match&&request.method==='GET'&&match[2]==='download') return await download(env,sub,match[1],makeHeaders(origin));
    return respond({error:'not_found'},404,origin);
  } catch(e) { return respond({error:e instanceof LibraryError?e.message:'library_unavailable'},e instanceof LibraryError?e.status:503,origin); }
}
