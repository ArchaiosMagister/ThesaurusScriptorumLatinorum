// Read-only legacy snapshot + explicit, transactional, idempotent import.
// No browser storage is read unless the host explicitly supplies it.
import {emptyJournal,appendCorrection,mergeJournals,listCorrections,correctionKey} from './journal.mjs';
import {makeEnvelope} from './envelope.mjs';
import {pinnedCandidateIdentity,describeGeneradorLegacyId,openPinnedGeneradorCatalogue,pinnedGlossIdentity,makeSenseReference} from './migration-identities.mjs';
import {openPinnedLegacyGreekIndex} from './eulexis-legacy-identities.mjs';
import {SCRINIUM_NOTEBOOK_KEY,inspectScriniumPreferences,selectScriniumMappings} from './scrinium-preferences.mjs';
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const copy=v=>structuredClone(v);
const encoder=new TextEncoder();
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const text=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
const PREFIX='magistergaffiot:collatinus:teacher:';
export const GENERADOR_LEGACY_KEY='examina_lexical_corrections_v1';
export const EXAMINATOR_LEGACY_KEY='atl-v1:examinator.vocabulario';
const MAX_SNAPSHOT=8*1024*1024,MAX_ROWS=20000;
const NAMESPACE='9edb5736-5181-5d49-9e97-4ca0a28aa3a3';
const UNKNOWN_DATE='1970-01-01T00:00:00.000Z';
const legacyFields=['entry','meaning','meaning_va','sense_es','sense_va'];
const sort=(a,b)=>a<b?-1:a>b?1:0;
const canonical=x=>JSON.stringify(x);
async function digest(name,algorithm,cryptoImpl){
 return new Uint8Array(await cryptoImpl.subtle.digest(algorithm,encoder.encode(name)));
}
const hex=bytes=>[...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');
async function stableUuid(name,cryptoImpl){
 const ns=Uint8Array.from(NAMESPACE.replaceAll('-','').match(/../gu),v=>parseInt(v,16)),content=encoder.encode(name),data=new Uint8Array(ns.length+content.length);
 data.set(ns);data.set(content,ns.length);const hash=new Uint8Array(await cryptoImpl.subtle.digest('SHA-1',data)).slice(0,16);
 hash[6]=(hash[6]&15)|80;hash[8]=(hash[8]&63)|128;
 const h=hex(hash);return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
function validateSnapshot(s){
 assert(plain(s)&&Array.isArray(s.lexicon)&&s.lexicon.length<=MAX_ROWS&&(s.generador===null||typeof s.generador==='string')&&(s.examinator===null||typeof s.examinator==='string')&&Object.keys(s).every(k=>['lexicon','generador','examinator','notebook'].includes(k))&&(!Object.hasOwn(s,'notebook')||s.notebook===null||typeof s.notebook==='string'),'Invalid local legacy snapshot');
 assert(s.lexicon.every(x=>Array.isArray(x)&&x.length===2&&typeof x[0]==='string'&&x[0].startsWith(PREFIX)&&typeof x[1]==='string')&&new Set(s.lexicon.map(x=>x[0])).size===s.lexicon.length,'Invalid Lexicon preference snapshot');
 assert(encoder.encode(canonical(s)).byteLength<=MAX_SNAPSHOT,'Legacy snapshot exceeds safe size limit');
 return {lexicon:s.lexicon.map(copy).sort((a,b)=>sort(a[0],b[0])),generador:s.generador,examinator:s.examinator,...(Object.hasOwn(s,'notebook')?{notebook:s.notebook}:{})};
}
export function readLegacySnapshot({storage,apps=[]}={}){
 assert(storage&&typeof storage.getItem==='function'&&Array.isArray(apps)&&apps.length>0&&apps.every(a=>['lexicon','generador','examinator','notebook'].includes(a)),'Select legacy stores explicitly');
 const lexicon=[];
 if(apps.includes('lexicon')){
  assert(typeof storage.key==='function'&&Number.isSafeInteger(storage.length)&&storage.length<=100000,'Legacy preference enumeration unavailable');
  for(let i=0;i<storage.length;i++){
   const k=storage.key(i);if(typeof k==='string'&&k.startsWith(PREFIX)){const v=storage.getItem(k);if(v!==null)lexicon.push([k,v]);}
  }
 }
 return validateSnapshot({lexicon,generador:apps.includes('generador')?storage.getItem(GENERADOR_LEGACY_KEY):null,examinator:apps.includes('examinator')?storage.getItem(EXAMINATOR_LEGACY_KEY):null,...(apps.includes('notebook')?{notebook:storage.getItem(SCRINIUM_NOTEBOOK_KEY)}:{})});
}
function mapRecord(target,field,locale){return {language:target.language,kind:target.kind,targetId:target.targetId,field,locale};}
export async function createLegacyMigration({store,snapshot,generadorCatalogueBytes=null,eulexisPackageBytes=null,loadGlosses=null,core=null,latinPhraseology=null,scriniumSelections=[],cryptoImpl=globalThis.crypto}={}){
 assert(store?.read&&store?.transition,'Transactional correction store required');
 const captured=validateSnapshot(snapshot),sourceHash=hex(await digest(canonical(captured),'SHA-256',cryptoImpl));
 const catalogue=generadorCatalogueBytes===null?null:await openPinnedGeneradorCatalogue(generadorCatalogueBytes);
 const greek=eulexisPackageBytes===null?null:await openPinnedLegacyGreekIndex(eulexisPackageBytes);
 assert(loadGlosses===null||typeof loadGlosses==='function','Invalid local dictionary resolver');
 const rows=[],issues=[];
 const current=await store.read();assert(current,'Initialize corrections before migration');
 let serial=0;
 function row({source,key,field,value,language=null,record=null,reason=null,requiresGeneralApproval=true,review=null}){
  assert(rows.length<MAX_ROWS,'Legacy migration exceeds record limit');
  const r={rowId:'r'+(++serial),source,key,field,value,language,record,reason,requiresGeneralApproval,status:record?'proposed':'review-required',...(review?{review}:{})};
  rows.push(r);return r;
 }
 function propose(source,key,field,value,target,locale){
  const valid=text(value,field==='citation'?240:500);
  return row({source,key,field,value,language:target?.language??null,record:target&&valid?mapRecord(target,field,locale):null,reason:!valid?'empty-or-invalid-value':!target?'unresolved-identity':null});
 }
 for(const [key,value] of captured.lexicon){
  const target=pinnedCandidateIdentity(key.slice(PREFIX.length));
  propose('lexicon',key,'translation',value,target?.source==='Collatinus'?target:null,'es');
 }
 if(captured.generador!==null){
  let legacy=null;
  try{legacy=JSON.parse(captured.generador);assert(plain(legacy)&&Object.keys(legacy).length<=MAX_ROWS,'Invalid Generador correction map');}
  catch{issues.push({source:'generador',reason:'invalid-legacy-map-retained'});}
  if(plain(legacy)&&Object.keys(legacy).length<=MAX_ROWS)for(const [key,value] of Object.entries(legacy).sort((a,b)=>sort(a[0],b[0]))){
   if(!plain(value)){row({source:'generador',key,field:'unknown',value,reason:'malformed-record'});continue;}
   const d=describeGeneradorLegacyId(key);
   const greekMatch=d?.kind==='legacy-eulexis'?greek?.lookupLegacy(key)??null:null;
   const target=d?.kind==='legacy-collatinus'?catalogue?.lookup(d.fingerprint)??null:greekMatch?.target??null;
   const why=target?null:d?.kind==='legacy-collatinus'?'fingerprint-not-verified':d?.kind==='legacy-eulexis'?(greekMatch?'eulexis-'+greekMatch.status:'eulexis-private-package-required'):d?.kind?.startsWith('document-')?'document-or-curriculum-identity-not-general':'unknown-legacy-identity';
   for(const f of ['meaning','meaning_va'])if(Object.hasOwn(value,f)){
    const r=propose('generador',key,'translation',value[f],target,f==='meaning'?'es':'ca-valencia');r.language=d?.language??null;if(why)r.reason=why;
   }
   if(Object.hasOwn(value,'entry'))row({source:'generador',key,field:'citation',value:value.entry,language:d?.language??null,reason:'saved-head-may-be-generated-not-an-explicit-citation-correction'});
   for(const f of ['sense_es','sense_va'])if(Object.hasOwn(value,f)){
    const locale=f==='sense_es'?'es':'ca-valencia',p=pinnedGlossIdentity(value[f]);
    let verified=null,reason=why??'dictionary-sense-needs-local-verification';
    if(target&&p?.language===target.language&&loadGlosses){
     try{
      const list=await loadGlosses(p.record.ordinal,{language:p.language});
      if(Array.isArray(list)&&list.length<=10000){
       const {glossKey}=await import('../../portable-identity.mjs');
       const matches=list.filter(r=>{try{return glossKey(r)===value[f];}catch{return false;}});
       if(matches.length===1){verified=await makeSenseReference(value[f],{cryptoImpl});reason=null;}
      }
     }catch{/* keep local evidence for explicit review */}
    }
    row({source:'generador',key,field:'sensePreference',value:verified??value[f],language:d?.language??null,record:verified?mapRecord(target,'sensePreference',locale):null,reason});
   }
   for(const f of Object.keys(value).filter(f=>!legacyFields.includes(f)))row({source:'generador',key,field:f,value:value[f],language:d?.language??null,reason:'unknown-field-not-migrated'});
  }
 }
 const scrinium=await inspectScriniumPreferences({notebook:captured.notebook??null,examinator:captured.examinator,core,latinPhraseology,cryptoImpl});
 issues.push(...scrinium.issues);
 for(const r of selectScriniumMappings(scrinium,scriniumSelections)){
  const info={rowHash:r.rowHash,choices:r.choices,lemma:r.data?.lemma??null,automaticHead:r.data?.automaticHead??null,
   eligibleFields:r.data?.allowedFields??[],notesRetainedLocally:r.data?.notesRetainedLocally??false,formsRetainedLocally:r.data?.formsRetainedLocally??0};
  if(!r.selected){row({source:r.source,key:r.key,field:'legacy-preference',value:r.value,language:'la',reason:r.reason,review:info});continue;}
  const {target,fields}=r.selected;
  for(const field of fields){
   const value=field==='translation'?r.data.translation:r.data.head;
   row({source:r.source,key:r.key,field,value,language:'la',record:mapRecord(target,field,field==='translation'?'es':null),review:info});
  }
 }
 // All root events use deterministic UUIDv5 and an explicit unknown-date
 // sentinel, so repeat import on another device is byte-identical.
 const events=new Map(),baseJournal=current.state.envelope.journal;
 const byId=new Map(baseJournal.events.map(e=>[e.id,e])),projections=new Map(listCorrections(baseJournal).map(p=>[p.key,p]));
 for(const r of rows.filter(r=>r.record)){
  const id=await stableUuid(canonical(['legacy-migration/1',r.source,r.key,r.field,r.record,r.value]),cryptoImpl);
  const deviceId=await stableUuid(canonical(['legacy-source/1',r.source]),cryptoImpl);
  const event=appendCorrection(emptyJournal(),{id,record:r.record,operation:'set',value:r.value,origin:{app:'migration',deviceId},at:UNKNOWN_DATE,expectedHeads:[]}).events[0];
  const present=byId.get(id);
  if(present){assert(canonical(present)===canonical(event),'Legacy event identity collision');r.status='already-imported';}
  else {const projection=projections.get(correctionKey(r.record));r.existingState=projection?.state??'absent';r.existingValue=projection?.value??null;events.set(r.rowId,event);}
  r.eventId=id;
 }
 const planHash=hex(await digest(canonical([sourceHash,current.version,current.state.envelope.hash,rows,issues]),'SHA-256',cryptoImpl));
 const summary={rows:rows.length,proposed:rows.filter(r=>r.status==='proposed').length,alreadyImported:rows.filter(r=>r.status==='already-imported').length,reviewRequired:rows.filter(r=>r.status==='review-required').length,issues:issues.length};
 function preview(){return copy({schema:'lexicon-legacy-migration-preview/1',sourceHash,planHash,baseVersion:current.version,baseHash:current.state.envelope.hash,summary,rows,issues});}
 function selected(ids){
  assert(Array.isArray(ids)&&ids.length>0&&new Set(ids).size===ids.length&&ids.every(id=>events.has(id)),'Select only explicit proposed legacy fields');
  const imported={schema:emptyJournal().schema,events:ids.map(id=>events.get(id))};
  return mergeJournals(baseJournal,imported);
 }
 function simulate(ids){return copy(listCorrections(selected(ids)));}
 async function apply({approvedPlanHash,rowIds,approveGeneralScope=false}={}){
  assert(approvedPlanHash===planHash&&approveGeneralScope===true,'Exact preview and explicit general lexical scope approval required');
  const journal=selected(rowIds),live=await store.read();
  assert(live&&live.version===current.version&&live.state.envelope.hash===current.state.envelope.hash,'Local corrections changed; repeat migration preview');
  const envelope=await makeEnvelope(live.state.envelope.datasetId,journal,{cryptoImpl});
  const saved=await store.transition(live.version,{...live.state,envelope});
  return {imported:rowIds.length,hash:saved.state.envelope.hash,conflicts:listCorrections(saved.state.envelope.journal).filter(p=>p.state==='conflict').length,sourceHash};
 }
 return Object.freeze({preview,simulate,apply,exportLegacySnapshot:()=>canonical(captured)});
}
