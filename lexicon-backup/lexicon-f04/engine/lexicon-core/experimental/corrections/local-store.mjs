// Transactional local journal. No credentials, documents or automatic account switching.
import {emptyJournal,appendCorrection,mergeJournals,listCorrections} from './journal.mjs';
import {makeEnvelope,verifyEnvelope,parseEnvelope,serializeEnvelope,containsJournal,eventIds,journalForIds,validDatasetId,validEnvelopeHash,validExactShape} from './envelope.mjs';
export const LOCAL_SCHEMA='lexicon-corrections-local-pilot/1';
const copy=value=>structuredClone(value);
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const nonempty=(s,max=512)=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=max;
export class LocalRevisionConflict extends Error{constructor(){super('Local corrections changed concurrently');this.name='LocalRevisionConflict';}}
export function normalizeBinding(binding){
 assert(validExactShape(binding,['clientId','accountId'])&&nonempty(binding.clientId,128)&&nonempty(binding.accountId,256),'Invalid Dropbox account binding');
 return {clientId:binding.clientId,accountId:binding.accountId};
}
export const sameBinding=(a,b)=>a===null&&b===null||Boolean(a&&b&&a.clientId===b.clientId&&a.accountId===b.accountId);
export function checkpointFor(envelope,revision){
 assert(nonempty(revision,256),'Invalid remote revision');
 return {revision,hash:envelope.hash,eventIds:eventIds(envelope.journal)};
}
export function pendingFor(envelope,id,baseRevision){
 assert(validDatasetId(id)&&(baseRevision===null||nonempty(baseRevision,256)),'Invalid pending upload');
 return {id,baseRevision,hash:envelope.hash,eventIds:eventIds(envelope.journal)};
}
export async function historicalEnvelope(state,stamp,options={}){
 assert(stamp&&validEnvelopeHash(stamp.hash),'Invalid historical checkpoint');
 const result=await makeEnvelope(state.envelope.datasetId,journalForIds(state.envelope.journal,stamp.eventIds),options);
 assert(result.hash===stamp.hash,'Historical checkpoint integrity mismatch');
 return result;
}
async function normalizeState(raw,options){
 assert(validExactShape(raw,['schema','envelope','binding','checkpoint','previousCheckpoint','pending'])&&raw.schema===LOCAL_SCHEMA,'Unsupported local correction state');
 const envelope=await verifyEnvelope(raw.envelope,options);
 const binding=raw.binding===null?null:normalizeBinding(raw.binding);
 async function stamp(v){
  if(v===null)return null;
  assert(validExactShape(v,['revision','hash','eventIds'])&&nonempty(v.revision,256),'Invalid correction checkpoint');
  await historicalEnvelope({envelope},v,options);return copy(v);
 }
 const checkpoint=await stamp(raw.checkpoint),previousCheckpoint=await stamp(raw.previousCheckpoint);
 const pending=raw.pending===null?null:copy(raw.pending);
 if(pending){
  assert(validExactShape(pending,['id','baseRevision','hash','eventIds'])&&validDatasetId(pending.id)&&pending.baseRevision===(checkpoint?.revision??null),'Pending upload has wrong base');
  await historicalEnvelope({envelope},pending,options);
 }
 assert(binding||(!checkpoint&&!previousCheckpoint&&!pending),'Unbound remote state');
 assert(!previousCheckpoint||checkpoint,'Previous checkpoint without current checkpoint');
 if(previousCheckpoint){
  const current=await historicalEnvelope({envelope},checkpoint,options),previous=await historicalEnvelope({envelope},previousCheckpoint,options);
  assert(containsJournal(current.journal,previous.journal),'Checkpoint history rollback');
 }
 if(pending&&checkpoint){
  const a=await historicalEnvelope({envelope},pending,options),b=await historicalEnvelope({envelope},checkpoint,options);
  assert(containsJournal(a.journal,b.journal),'Pending upload omits known cloud history');
 }
 return {schema:LOCAL_SCHEMA,envelope,binding,checkpoint,previousCheckpoint,pending};
}
export function createLocalCorrectionStore({backend,cryptoImpl=globalThis.crypto,newId=()=>cryptoImpl.randomUUID()}={}){
 assert(backend&&typeof backend.read==='function'&&typeof backend.compareAndSwap==='function','Transactional backend required');
 const options={cryptoImpl};
 async function read(){
  const raw=await backend.read();if(raw===null)return null;
  assert(validExactShape(raw,['version','state'])&&Number.isSafeInteger(raw.version)&&raw.version>=0,'Invalid local storage version');
  return {version:raw.version,state:await normalizeState(raw.state,options)};
 }
 async function initialize({datasetId=newId()}={}){
  const old=await read();if(old)return old;
  const state={schema:LOCAL_SCHEMA,envelope:await makeEnvelope(datasetId,emptyJournal(),options),binding:null,checkpoint:null,previousCheckpoint:null,pending:null};
  await backend.compareAndSwap(null,{version:0,state:copy(state)});
  const initialized=await read();assert(initialized,'Local initialization failed');return initialized;
 }
 async function requireState(){const x=await read();assert(x,'Initialize corrections first');return x;}
 async function transition(expectedVersion,next,{adoptDataset=false}={}){
  const current=await requireState();
  if(current.version!==expectedVersion)throw new LocalRevisionConflict();
  const old=current.state,n=await normalizeState(next,options);
  assert(old.binding===null||sameBinding(old.binding,n.binding),'Changing correction account requires separate explicit recovery');
  assert(containsJournal(n.envelope.journal,old.envelope.journal),'Local correction history cannot be removed or rewritten');
  if(old.envelope.datasetId!==n.envelope.datasetId)
   assert(adoptDataset===true&&!old.checkpoint&&!old.previousCheckpoint&&!old.pending&&n.binding,'Explicit dataset adoption required');
  if(old.checkpoint){
   assert(n.checkpoint,'Verified cloud checkpoint cannot be discarded');
   const a=await historicalEnvelope(old,old.checkpoint,options),b=await historicalEnvelope(n,n.checkpoint,options);
   assert(containsJournal(b.journal,a.journal),'Cloud checkpoint history cannot roll back');
  }
  assert(current.version<Number.MAX_SAFE_INTEGER,'Local revision limit reached');
  const value={version:current.version+1,state:n};
  if(!await backend.compareAndSwap(current.version,copy(value)))throw new LocalRevisionConflict();
  return copy(value);
 }
 async function modify(fn,{adoptDataset=false}={}){
  for(let i=0;i<8;i++){
   const current=await requireState(),next=await fn(copy(current.state));
   try{return await transition(current.version,next,{adoptDataset});}catch(e){if(!(e instanceof LocalRevisionConflict))throw e;}
  }
  throw new LocalRevisionConflict();
 }
 async function bind(binding){
  const b=normalizeBinding(binding);
  return modify(s=>{assert(s.binding===null||sameBinding(s.binding,b),'This local dataset belongs to another Dropbox account');return {...s,binding:b};});
 }
 async function edit(change){
  return modify(async s=>({...s,envelope:await makeEnvelope(s.envelope.datasetId,appendCorrection(s.envelope.journal,change),options)}));
 }
 async function exportBackup(){return serializeEnvelope((await requireState()).state.envelope);}
 async function importBackup(input,{approved=false}={}){
  assert(approved===true,'Explicit local recovery approval required');
  const source=await parseEnvelope(input,options);
  return modify(async s=>{
   assert(source.datasetId===s.envelope.datasetId,'Backup belongs to another correction dataset');
   return {...s,envelope:await makeEnvelope(s.envelope.datasetId,mergeJournals(s.envelope.journal,source.journal),options)};
  });
 }
 async function exportCheckpoint(which='current'){
  const {state:s}=await requireState();const stamp=which==='current'?s.checkpoint:which==='previous'?s.previousCheckpoint:which==='pending'?s.pending:null;
  assert(stamp,'No verified recovery snapshot at that position');
  return serializeEnvelope(await historicalEnvelope(s,stamp,options));
 }
 return Object.freeze({initialize,read,transition,bind,edit,exportBackup,importBackup,exportCheckpoint,
  async list(){return listCorrections((await requireState()).state.envelope.journal);}});
}
