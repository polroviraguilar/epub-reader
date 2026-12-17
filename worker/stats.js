const idPattern=/^[A-Za-z0-9_-]{1,100}$/;
export function validSession(s, now=Date.now()) {
 return !!s && Object.keys(s).every(k=>['id','hash','startedAt','endedAt','durationMs','ttsMs','startProgress','endProgress'].includes(k)) && typeof s.id==='string' && idPattern.test(s.id) && typeof s.hash==='string' && /^[a-f0-9]{64}$/.test(s.hash) && Number.isSafeInteger(s.startedAt) && s.startedAt>=0 && s.startedAt<=now+300000 && (s.endedAt===null || Number.isSafeInteger(s.endedAt)&&s.endedAt>=s.startedAt&&s.endedAt<=now+300000) && Number.isSafeInteger(s.durationMs)&&s.durationMs>=0&&s.durationMs<=now+300000-s.startedAt && Number.isSafeInteger(s.ttsMs)&&s.ttsMs>=0&&s.ttsMs<=s.durationMs && [s.startProgress,s.endProgress].every(p=>Number.isFinite(p)&&p>=0&&p<=1);
}
export async function statsRoute(request,env,url,origin,current,json){
 if(!current)return json({error:'unauthorized'},401,origin);
 const sub=current.user.id;
 if(request.method==='GET'){
  const after=url.searchParams.get('after')||'';
  if(after&&!idPattern.test(after))return json({error:'invalid_session'},400,origin);
  const {results}=await env.DB.prepare('SELECT id,payload FROM library_sessions WHERE sub=? AND id>? ORDER BY id LIMIT 101').bind(sub,after).all();
  return json({sessions:results.slice(0,100).map(r=>JSON.parse(r.payload)),next:results.length>100?results[99].id:null},200,origin);
 }
 if(request.method!=='POST')return json({error:'not_found'},404,origin);
 let s;try{const reader=request.body.getReader();let size=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();throw Error();}chunks.push(value);}}finally{reader.releaseLock();}s=JSON.parse(await new Blob(chunks).text());}catch{return json({error:'invalid_session'},400,origin);}
 if(!validSession(s))return json({error:'invalid_session'},400,origin);
 const book=await env.DB.prepare('SELECT hash FROM library_books WHERE sub=? AND hash=? AND ready=1').bind(sub,s.hash).first();
 if(!book)return json({error:'book_not_found'},404,origin);
 await env.DB.prepare(`INSERT INTO library_sessions(sub,id,hash,duration_ms,ended,payload) VALUES(?,?,?,?,?,?) ON CONFLICT(sub,id) DO UPDATE SET duration_ms=excluded.duration_ms,ended=excluded.ended,payload=excluded.payload WHERE library_sessions.hash=excluded.hash AND (excluded.duration_ms>library_sessions.duration_ms OR (excluded.duration_ms=library_sessions.duration_ms AND excluded.ended>library_sessions.ended))`).bind(sub,s.id,s.hash,s.durationMs,Number(s.endedAt!==null),JSON.stringify(s)).run();
 return json({ok:true},200,origin);
}
