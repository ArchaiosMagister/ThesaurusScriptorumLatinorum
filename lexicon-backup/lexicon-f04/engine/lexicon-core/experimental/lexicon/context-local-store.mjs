// Optional local-only contextual decisions. No original text, lemma string,
// account, token or shared lexical journal is stored here. Hashes are an
// integrity/addressing mechanism, not encryption against guessing.
import {CONTEXT_DECISION_SCHEMA} from './context-decisions.mjs';
export const CONTEXT_LOCAL_SCHEMA='lexicon-context-local/1';
const clone=structuredClone,validHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/u.test(v);
const validVersion=v=>Number.isSafeInteger(v)&&v>=1;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const label=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export class ContextLocalConflict extends Error{constructor(){super('La revisión guardada ha cambiado en otra pestaña. Actualiza antes de guardar.');this.name='ContextLocalConflict';}}
function validSnapshot(s){
 assert(s?.schema===CONTEXT_DECISION_SCHEMA&&['la','grc'].includes(s.language)&&label(s.documentId,512)&&label(s.revision,512)&&
  typeof s.text==='string'&&s.text.length<=500000&&Array.isArray(s.proposalIds)&&s.proposalIds.length<=5000&&
  s.proposalIds.every(v=>label(v,65536))&&new Set(s.proposalIds).size===s.proposalIds.length,'Invalid contextual document snapshot');
 return s;
}
async function sha(value){
 assert(globalThis.crypto?.subtle,'Web Crypto required for local context persistence');
 const bytes=new TextEncoder().encode(JSON.stringify(value));
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function validateRow(r){
 if(r===null)return null;
 assert(exact(r,['schema','version','textHash','decisionHashes','cleared'])&&r.schema===CONTEXT_LOCAL_SCHEMA&&validVersion(r.version)&&validHash(r.textHash)&&
  Array.isArray(r.decisionHashes)&&r.decisionHashes.length<=5000&&r.decisionHashes.every(validHash)&&new Set(r.decisionHashes).size===r.decisionHashes.length&&
  typeof r.cleared==='boolean'&&(!r.cleared||!r.decisionHashes.length),'Invalid stored context record');
 return r;
}
export function createMemoryContextBackend(){
 const rows=new Map();
 return Object.freeze({async read(key){return clone(rows.get(key)??null);},
  async compareAndSwap(key,expected,next){if((rows.get(key)?.version??null)!==expected)return false;rows.set(key,clone(next));return true;}});
}
export async function openIndexedDbContextBackend({indexedDBImpl=globalThis.indexedDB,namespace}={}){
 assert(indexedDBImpl&&typeof namespace==='string'&&/^[a-z0-9][a-z0-9._:-]{0,100}$/u.test(namespace),'Explicit context database namespace required');
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDBImpl.open('lexicon-context-local:'+namespace,1);let settled=false;
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('documents'))req.result.createObjectStore('documents');};
  req.onerror=()=>{if(!settled){settled=true;reject(req.error??Error('Context database open failed'));}};
  req.onblocked=()=>{if(!settled){settled=true;reject(Error('Close other context database tabs before opening'));}};
  req.onsuccess=()=>{if(settled){req.result.close();return;}settled=true;resolve(req.result);};
 });
 let closed=false;
 const close=()=>{if(!closed)db.close();closed=true;};db.onversionchange=close;
 function transact(mode,key,operation){
  if(closed)return Promise.reject(Error('Context database is closed'));
  if(!validHash(key))return Promise.reject(Error('Invalid context key'));
  return new Promise((resolve,reject)=>{
   let tx,out;try{tx=db.transaction('documents',mode);}catch(e){reject(e);return;}
   tx.oncomplete=()=>resolve(out);tx.onabort=()=>reject(tx.error??Error('Context transaction aborted'));tx.onerror=()=>{};
   const store=tx.objectStore('documents'),req=store.get(key);
   req.onsuccess=()=>{try{out=operation(store,req.result??null);}catch(e){try{tx.abort();}catch{}reject(e);}};
  });
 }
 return Object.freeze({read:key=>transact('readonly',key,(_store,row)=>clone(row)),
  compareAndSwap:(key,expected,next)=>transact('readwrite',key,(store,row)=>{
   if((row?.version??null)!==expected)return false;
   store.put(clone(next),key);return true;
  }),close});
}
export async function openContextLocalPersistence({review,backend}={}){
 assert(typeof review?.contextSnapshot==='function'&&typeof review?.contextProposals==='function'&&typeof review?.restoreContext==='function'&&
  typeof backend?.read==='function'&&typeof backend?.compareAndSwap==='function','Document review and local backend required');
 const initial=validSnapshot(review.contextSnapshot());
 const key=await sha([initial.language,initial.documentId,initial.revision]),textHash=await sha(initial.text);
 function current(){
  const s=validSnapshot(review.contextSnapshot());
  assert(s.language===initial.language&&s.documentId===initial.documentId&&s.revision===initial.revision&&s.text===initial.text,'Context document revision changed');
  return s;
 }
 const sameChoices=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
 async function read(){return validateRow(await backend.read(key));}
 async function inspect(){
  current();const r=await read();
  if(!r)return {status:'empty',version:null,count:0};
  if(r.textHash!==textHash)return {status:'stale-text',version:r.version,count:null};
  return {status:r.cleared?'cleared':'stored',version:r.version,count:r.decisionHashes.length};
 }
 function explicit(confirmed,expectedVersion){
  assert(confirmed===true,'Explicit teacher confirmation required');
  assert(expectedVersion===null||validVersion(expectedVersion),'Expected local version required');
 }
 function check(r,expected){
  if((r?.version??null)!==expected)throw new ContextLocalConflict();
  assert(!r||r.textHash===textHash,'Stored text differs; open a new document revision');
 }
 async function write({expectedVersion,confirmed,cleared}){
  explicit(confirmed,expectedVersion);
  const s=current(),r=await read();check(r,expectedVersion);
  const decisionHashes=cleared?[]:await Promise.all(s.proposalIds.map(sha));
  assert(new Set(decisionHashes).size===decisionHashes.length,'Duplicate contextual hashes');
  assert(sameChoices(current().proposalIds,s.proposalIds),'Context choices changed while preparing the local write');
  const version=(expectedVersion??0)+1;
  assert(validVersion(version),'Invalid next context version');
  const next={schema:CONTEXT_LOCAL_SCHEMA,version,textHash,decisionHashes,cleared};
  if(!await backend.compareAndSwap(key,expectedVersion,next))throw new ContextLocalConflict();
  return {status:cleared?'cleared':'stored',version,count:decisionHashes.length};
 }
 async function restore({expectedVersion,confirmed}={}){
  explicit(confirmed,expectedVersion);
  const s=current(),r=await read();check(r,expectedVersion);
  assert(r&&!r.cleared,'No saved contextual review');
  const all=review.contextProposals();
  assert(Array.isArray(all)&&all.length<=50000,'Too many context proposals for bounded local restore');
  const needed=new Set(r.decisionHashes),found=new Map();
  // Bound concurrent digest requests; only current original proposal IDs may
  // match. No fuzzy remapping of changed native readings or positions.
  for(let i=0;i<all.length&&found.size<needed.size;i+=64){
   const batch=all.slice(i,i+64);
   const hashes=await Promise.all(batch.map(p=>{assert(label(p?.proposalId,65536),'Invalid current proposal');return sha(p.proposalId);}));
   hashes.forEach((h,j)=>{if(needed.has(h)){assert(!found.has(h),'Ambiguous contextual proposal hash');found.set(h,batch[j].proposalId);}});
  }
  assert(found.size===needed.size,'Saved contextual readings are no longer available; nothing was restored');
  const again=await read();check(again,expectedVersion);
  assert(again&&!again.cleared&&sameChoices(again.decisionHashes,r.decisionHashes),'Stored review changed while restoring');
  assert(sameChoices(current().proposalIds,s.proposalIds),'Context choices changed while restoring');
  // The document session validates all IDs and conflicting scopes atomically.
  review.restoreContext({...s,proposalIds:r.decisionHashes.map(h=>found.get(h))});
  return {status:'restored',version:r.version,count:r.decisionHashes.length};
 }
 return Object.freeze({inspect,save:({expectedVersion,confirmed}={})=>write({expectedVersion,confirmed,cleared:false}),
  clear:({expectedVersion,confirmed}={})=>write({expectedVersion,confirmed,cleared:true}),restore});
}
