import { db } from '../db';
import { cloudFetch, CloudApiError, captureCloudSession } from './auth';
import { compareOrganization, parseOrganizationKey, validOrganizationEvent, type OrganizationEvent } from './organizationModel';
import { mergeOrganization, seedOrganization } from './organizationLocal';

type SyncResult={pending:number;error?:string};
type Page={events:OrganizationEvent[];next:string|null;schema?:number};
function checkedPage(data:unknown):Page {
  if(!data||typeof data!=='object')throw Error('Invalid organization catalogue');
  const page=data as Page;
  if(!Array.isArray(page.events)||page.events.length>30||!page.events.every(validOrganizationEvent)||new Set(page.events.map(e=>e.key)).size!==page.events.length||page.next!==null&&(typeof page.next!=='string'||!parseOrganizationKey(page.next)))throw Error('Invalid organization catalogue');
  return page;
}
async function remoteCatalogue(stillAuthorized:()=>boolean):Promise<{events:OrganizationEvent[];genreSupported:boolean}>{
  const result:OrganizationEvent[]=[];let after:string|null=null;let genreSupported=false;
  for(let page=0;page<1000;page++){
    if(!stillAuthorized())throw Error('Session changed');
    const response=await cloudFetch('/library/organization?schema=2'+(after?'&after='+encodeURIComponent(after):''));
    const data=checkedPage(await response.json());
    genreSupported=data.schema===2;
    let last:string=after??'';
    for(const e of data.events){if(e.key<=last)throw Error('Invalid organization cursor');last=e.key;result.push(e);}
    if(!data.next)return {events:result,genreSupported};
    if(data.next!==last||data.next===(after??''))throw Error('Invalid organization cursor');
    after=data.next;
  }
  throw Error('Organization catalogue too large');
}
export function organizationErrorMessage(e:unknown):string{
  if(e instanceof CloudApiError&&e.code==='unauthorized')return 'La sessió ha caducat. L’organització es conserva localment.';
  if(e instanceof CloudApiError&&e.code==='invalid_organization')return 'No s’han pogut validar les dades de biblioteca. Revisa la data i hora del dispositiu.';
  return 'Organització pendent de sincronitzar. Els canvis locals es conserven.';
}
let running:Promise<SyncResult>|undefined;
export function syncOrganization():Promise<SyncResult>{
  if(!running)running=run().finally(()=>{running=undefined;});
  return running;
}
async function run():Promise<SyncResult>{
  const stillAuthorized=captureCloudSession();
  if(!stillAuthorized||!navigator.onLine)return {pending:0};
  let pending=0;
  try{
    await seedOrganization();
    const {events:remote,genreSupported}=await remoteCatalogue(stillAuthorized);
    if(!stillAuthorized())return {pending:0};
    await mergeOrganization(remote,stillAuthorized);
    const byKey=new Map(remote.map(e=>[e.key,e]));
    const ready=new Set((await db.books.toArray()).filter(b=>b.cloudSynced).map(b=>b.hash));
    const local=await db.organization.toArray();
    const unsent=local.filter(e=>{
      const key=parseOrganizationKey(e.key);
      return key&&(key.kind==='collection'||ready.has(key.hash))&&compareOrganization(e,byKey.get(e.key))>0;
    });
    const deferred=unsent.filter(e=>!genreSupported&&e.key.endsWith(':genre'));
    const sendable=unsent.filter(e=>genreSupported||!e.key.endsWith(':genre'));
    pending=unsent.length;
    // At most 100 mutations per pass. The local journal always persists.
    for(let i=0;i<Math.min(sendable.length,100);i+=20){
      if(!stillAuthorized())break;
      const batch=sendable.slice(i,i+20);
      const response=await cloudFetch('/library/organization?schema=2',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({events:batch})});
      const result=checkedPage(await response.json());
      const returned=new Map(result.events.map(e=>[e.key,e]));
      if(result.next!==null||returned.size!==batch.length||!batch.every(e=>returned.has(e.key)&&compareOrganization(returned.get(e.key)!,e)>=0))throw Error('Incomplete organization synchronization');
      await mergeOrganization(result.events,stillAuthorized);
      pending-=batch.length;
    }
    return deferred.length?{pending,error:'Els gèneres es conserven localment fins que el servidor V4 estigui actualitzat.'}:{pending};
  }catch(error){return {pending,error:organizationErrorMessage(error)};}
}
