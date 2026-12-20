// Transport-independent, fail-closed synchronization for the shared journal.
import {mergeJournals,listCorrections} from './journal.mjs';
import {makeEnvelope,parseEnvelope,serializeEnvelope,containsJournal,validExactShape} from './envelope.mjs';
import {LocalRevisionConflict,checkpointFor,pendingFor,historicalEnvelope,sameBinding} from './local-store.mjs';
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
export class RemoteRevisionConflict extends Error{constructor(){super('Dropbox revision changed; download again before retrying');this.name='RemoteRevisionConflict';}}
export function createCorrectionSync({store,transport,cryptoImpl=globalThis.crypto,newId=()=>cryptoImpl.randomUUID()}={}){
 assert(store?.read&&store?.transition&&transport?.read&&transport?.write&&transport?.archive,'Correction store and revision-aware transport required');
 const options={cryptoImpl};
 let active=false;
 async function readRemote(binding){
  const r=await transport.read({binding});
  if(r===null)return null;
  assert(validExactShape(r,['revision','text'])&&typeof r.revision==='string'&&r.revision.length>0&&r.revision.length<=256,'Invalid cloud revision');
  return {revision:r.revision,envelope:await parseEnvelope(r.text,options)};
 }
 function checkpointState(s,remote){
  const stamp=checkpointFor(remote.envelope,remote.revision);
  const old=s.checkpoint;
  const previousCheckpoint=old&&(old.revision!==stamp.revision||old.hash!==stamp.hash)?old:s.previousCheckpoint;
  return {...s,checkpoint:stamp,previousCheckpoint};
 }
 async function verifyBaseline(s,remote){
  if(!s.checkpoint)return true;
  if(!remote||remote.envelope.datasetId!==s.envelope.datasetId)return false;
  const baseline=await historicalEnvelope(s,s.checkpoint,options);
  if(s.checkpoint.revision===remote.revision&&s.checkpoint.hash!==remote.envelope.hash)return false;
  return containsJournal(remote.envelope.journal,baseline.journal);
 }
 function summary(status,state,extra={}){
  return {status,hash:state.envelope.hash,revision:state.checkpoint?.revision??null,
   dirty:state.envelope.hash!==state.checkpoint?.hash,pending:Boolean(state.pending),
   conflicts:listCorrections(state.envelope.journal).filter(r=>r.state==='conflict').length,...extra};
 }
 async function finalize(binding,pendingId,remote){
  // A local edit during upload must remain in the journal and remain dirty.
  for(let i=0;i<8;i++){
   const x=await store.read();assert(x&&sameBinding(x.state.binding,binding),'Local account changed during synchronization');
   const s=x.state;
   if(s.pending?.id!==pendingId)return summary('local-race',s);
   const uploaded=await historicalEnvelope(s,s.pending,options);
   assert(remote&&remote.envelope.datasetId===s.envelope.datasetId&&await verifyBaseline(s,remote)&&containsJournal(remote.envelope.journal,uploaded.journal),'Cloud read-back does not contain the pending upload');
   const envelope=await makeEnvelope(s.envelope.datasetId,mergeJournals(s.envelope.journal,remote.envelope.journal),options);
   const next={...checkpointState(s,remote),envelope,pending:null};
   try{const saved=await store.transition(x.version,next);return summary(saved.state.envelope.hash===remote.envelope.hash?'synced':'local-changes-pending',saved.state);}
   catch(e){if(!(e instanceof LocalRevisionConflict))throw e;}
  }
  throw new LocalRevisionConflict();
 }
 async function execute({allowCreate=false,adopt=null,resumePending=false}={}){
  assert(typeof allowCreate==='boolean'&&typeof resumePending==='boolean','Explicit synchronization options required');
  assert(adopt===null||validExactShape(adopt,['datasetId','hash']),'Explicit exact remote adoption required');
  for(let attempt=0;attempt<8;attempt++){
   const current=await store.read();assert(current,'Initialize corrections first');
   const s=current.state,binding=s.binding;
   if(!binding)return summary('unbound',s);
   const remote=await readRemote(binding);
   if(!remote&&(s.checkpoint||s.pending))return summary('remote-missing-recovery',s);
   if(!await verifyBaseline(s,remote))return summary('remote-history-recovery',s);
   let adoptDataset=false;
   if(remote&&remote.envelope.datasetId!==s.envelope.datasetId){
    if(s.checkpoint||s.pending)return summary('remote-history-recovery',s);
    if(adopt?.datasetId!==remote.envelope.datasetId||adopt?.hash!==remote.envelope.hash)
     return summary('needs-adoption',s,{remoteDatasetId:remote.envelope.datasetId,remoteHash:remote.envelope.hash});
    adoptDataset=true;
   }
   if(s.pending){
    const uploaded=await historicalEnvelope(s,s.pending,options);
    if(remote&&containsJournal(remote.envelope.journal,uploaded.journal))return finalize(binding,s.pending.id,remote);
    if(!resumePending)return summary('pending-review',s);
    // Retry only after explicit request and a fresh verified remote revision.
   }
   if(!remote&&!allowCreate)return summary('needs-create',s);
   const datasetId=remote?.envelope.datasetId??s.envelope.datasetId;
   const journal=remote?mergeJournals(s.envelope.journal,remote.envelope.journal):s.envelope.journal;
   const envelope=await makeEnvelope(datasetId,journal,options);
   const verified=remote?checkpointState(s,remote):s;
   if(remote&&envelope.hash===remote.envelope.hash){
    try{const saved=await store.transition(current.version,{...verified,envelope,pending:null},{adoptDataset});return summary('synced',saved.state);}
    catch(e){if(e instanceof LocalRevisionConflict)continue;throw e;}
   }
   const pending=pendingFor(envelope,newId(),remote?.revision??null);
   try{await store.transition(current.version,{...verified,envelope,pending},{adoptDataset});}
   catch(e){if(e instanceof LocalRevisionConflict)continue;throw e;}
   // Every overwrite has a verified immutable previous copy. No archive or
   // upload starts before pending state has committed locally.
   if(remote){
    const backup=await transport.archive({binding,envelope:remote.envelope});
    assert(backup?.hash===remote.envelope.hash,'Cloud recovery copy not verified');
   }
   const before=await store.read();
   if(!before||!sameBinding(before.state.binding,binding)||before.state.pending?.id!==pending.id)
    return summary('local-race',before?.state??s);
   try{const written=await transport.write({binding,expectedRevision:pending.baseRevision,text:serializeEnvelope(envelope)});
    assert(typeof written?.revision==='string'&&written.revision.length>0,'Missing upload revision');
   }catch(e){if(e instanceof RemoteRevisionConflict)return summary('remote-revision-conflict',(await store.read()).state);throw e;}
   const reread=await readRemote(binding);
   return finalize(binding,pending.id,reread);
  }
  throw new LocalRevisionConflict();
 }
 async function synchronize(opts={}){
  if(active)throw Error('Correction synchronization is already running');
  active=true;try{return await execute(opts);}finally{active=false;}
 }
 return Object.freeze({synchronize});
}
