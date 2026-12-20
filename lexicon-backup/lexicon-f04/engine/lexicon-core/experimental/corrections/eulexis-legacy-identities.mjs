// Migration only: direct Eulexis identities from the exact private morphology pack.
import {prepareEulexisData} from '../../eulexis-data.mjs';
import {EULEXIS_PACK_PIN,EULEXIS_SOURCE} from '../../eulexis-pack-pin.mjs';
import {pinnedCandidateIdentity} from './migration-identities.mjs';
import {candidateKey} from '../../portable-identity.mjs';
import {betaToUni} from './eulexis-beta.mjs';
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const copy=v=>structuredClone(v);
export function describeDirectLegacyGreek(id){
 if(typeof id!=='string'||id.length>2000)return null;
 try{
  const a=JSON.parse(id);
  if(!Array.isArray(a)||a.length!==5||JSON.stringify(a)!==id||a[0]!=='Eulexis'||typeof a[1]!=='string'||!/^(0|[1-9]\d*)$/u.test(a[1])||!Number.isSafeInteger(Number(a[1]))||typeof a[2]!=='string'||!a[2]||a[2]!==a[3]||!Array.isArray(a[4])||a[4].length!==0)return null;
  return {sourceId:a[1],lemma:a[2]};
 }catch{return null;}
}
// Pure index for testing. A caller-supplied array alone is not qualified.
export function buildLegacyGreekIndex(files){
 const byId=new Map(),byHead=new Map();
 for(const {path,text} of files){
  if(!/^data\/l\/\d+\.txt$/u.test(path))continue;
  const shard=Number(path.match(/\/(\d+)\.txt$/u)[1]);
  assert(shard>=0&&shard<32,'Invalid Eulexis lemma shard');
  for(const line of text.split('\n')){
   if(!line)continue;
   const cols=line.split('\t'),[raw,beta]=cols;
   assert(cols.length===7&&/^[0-9a-z]+$/u.test(raw)&&beta&&cols[2]===''&&cols[3]===''&&cols[4]==='0'&&cols[5]===''&&cols[6]==='','Only stripped lemma identity rows permitted');
   const n=parseInt(raw,36),id=String(n);
   assert(Number.isSafeInteger(n)&&n>=0&&n%32===shard&&n.toString(36)===raw&&!byId.has(id),'Invalid or duplicate Eulexis ID');
   const head=betaToUni(beta);
   assert(head.length>0&&head.length<=500,'Invalid Eulexis head');
   byId.set(id,{id,beta,head});
   const ids=byHead.get(head)??[];ids.push(id);byHead.set(head,ids);
  }
 }
 function lookupLegacy(id){
  const legacy=describeDirectLegacyGreek(id);if(!legacy)return {status:'not-direct',target:null};
  const actual=byId.get(legacy.sourceId);
  if(!actual)return {status:'unknown-source-id',target:null};
  // Match exact Unicode emitted by the original renderer, never accentless or
  // spelling-only matching. The same displayed lemma can have many IDs.
  if(actual.head!==legacy.lemma)return {status:'source-head-mismatch',target:null};
  return {status:'verified',target:pinnedCandidateIdentity(candidateKey({source:'Eulexis',sourceId:actual.id,lemmaStatus:'engine-attested'})),
   evidence:{beta:actual.beta,homograph:actual.beta.match(/\d$/u)?.[0]??null,homographIds:[...byHead.get(actual.head)]}};
 }
 const stats={lemmas:byId.size,distinctDisplayedHeads:byHead.size,ambiguousDisplayedHeads:[...byHead.values()].filter(x=>x.length>1).length};
 return Object.freeze({lookupLegacy,stats:copy(stats),entries:()=>copy([...byId.values()])});
}
export async function openPinnedLegacyGreekIndex(bytes){
 const buffer=bytes instanceof ArrayBuffer?bytes:bytes instanceof Uint8Array?bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength):null;
 assert(buffer,'Explicit local Eulexis package required');
 const verified=await prepareEulexisData(buffer);
 const index=buildLegacyGreekIndex(verified.files);
 assert(index.stats.lemmas===verified.lemmas,'Eulexis index count mismatch');
 return Object.freeze({...index,revision:EULEXIS_SOURCE,packageHash:EULEXIS_PACK_PIN.sha256});
}
