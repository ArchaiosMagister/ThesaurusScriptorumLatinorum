// Invert the original Eulexis table: no inferred forms, no lemma promotion.
import './vendor/eulexis/greek-tagged.js';
import {decodeGreekTag} from './lexicon-greek-tags.mjs';
import {EULEXIS_PACK_PIN} from './eulexis-pack-pin.mjs';
export const GREEK_PARADIGM_SCHEMA='lexicon-greek-paradigms/1';
export const PRINCIPAL_SLOTS=Object.freeze(['present','future','aorist','perfectActive','perfectMiddlePassive','aoristPassive']);
const {betaToUni}=globalThis.GreekUtil;
const only=(a,x)=>a.length===1&&a[0]===x;
export function principalSlot(t){
 if(!only(t.persons,1)||!only(t.numbers,'singular')||!only(t.moods,'indicative')||t.tenses.length!==1||t.voices.length!==1)return null;
 const [tense]=t.tenses,[voice]=t.voices;
 if(tense==='present')return 'present';
 if(tense==='future'&&['active','middle'].includes(voice))return 'future';
 if(tense==='aorist'&&['active','middle'].includes(voice))return 'aorist';
 if(tense==='perfect'&&voice==='active')return 'perfectActive';
 if(tense==='perfect'&&['middle','passive','medio-passive'].includes(voice))return 'perfectMiddlePassive';
 if(tense==='aorist'&&voice==='passive')return 'aoristPassive';
 return null;
}
const int36=s=>{if(!/^[0-9a-z]+$/u.test(s))throw Error('Invalid source ID');const n=parseInt(s,36);if(!Number.isSafeInteger(n))throw Error('Invalid source ID');return n;};
function parseReading(encoded){
 const d=encoded.lastIndexOf('-'),pre=d<0?'':encoded.slice(0,d),fields=encoded.slice(d+1).split('.');
 if(fields.length!==2)throw Error('Invalid source reading');
 return {id:int36(fields[0]),tagId:int36(fields[1]),pre};
}
export function sourceIdentity(value){
 const s=String(value??''),m=s.match(/^(0|[1-9]\d*)(?:\|([^\s|]+))?$/u);
 if(!m||!Number.isSafeInteger(Number(m[1]))||m[2]?.length>200)throw TypeError('Expected original Eulexis sourceId');
 return {id:Number(m[1]),key:s};
}
export function buildGreekIndex({lemmas,tags,bucketOnly=null}){
 if(bucketOnly!==null&&(!Number.isInteger(bucketOnly)||bucketOnly<0||bucketOnly>=32))throw RangeError('Bucket');
 if(!Array.isArray(tags)||tags.some(x=>typeof x!=='string'))throw Error('Invalid morphology table');
 const decoded=tags.map(decodeGreekTag),buckets=Array.from({length:32},()=>new Map()),heads=new Map();
 const stats={lemmaIds:0,identities:0,directWithReadings:0,compoundIdentities:0,formRows:0,encodedReadings:0,duplicateEncodings:0,retainedReadings:0,compoundReadings:0,unknownTags:decoded.filter(t=>t.unknownTagTokens.length).length,completeSix:{direct:0,compound:0},slots:{direct:{},compound:{}}};
 for(const [id,beta] of lemmas){
  if(!Number.isSafeInteger(id)||id<0||typeof beta!=='string'||!beta||heads.has(id))throw Error('Invalid lemma identity');
  if(bucketOnly!==null&&id%32!==bucketOnly)continue;
  heads.set(id,beta);buckets[id%32].set(String(id),{beta,rows:[]});stats.lemmaIds++;
 }
 let done=false;const seenShards=new Set();
 function addShard(shard,text){
  if(done||!Number.isInteger(shard)||shard<0||shard>=128||seenShards.has(shard))throw Error('Invalid or repeated shard');seenShards.add(shard);
  let lineNo=0;
  for(const line of text.split('\n')){
   lineNo++;if(!line)continue;
   const tab=line.indexOf('\t');if(tab<=0||tab===line.length-1)throw Error('Malformed form row');
   stats.formRows++;const beta=line.slice(0,tab),counts=new Map();
   for(const e of line.slice(tab+1).split(';'))counts.set(e,(counts.get(e)??0)+1);
   for(const [e,count] of counts){
    const {id,tagId,pre}=parseReading(e);if(bucketOnly!==null&&id%32!==bucketOnly)continue;
    if(!heads.has(id)||tagId>=tags.length)throw Error('Unresolved source reference');
    stats.encodedReadings+=count;stats.duplicateEncodings+=count-1;stats.retainedReadings++;
    if(pre)stats.compoundReadings++;
    const key=String(id)+(pre?'|'+pre:''),bucket=buckets[id%32];
    if(!bucket.has(key))bucket.set(key,{beta:heads.get(id),rows:[]});
    // Keep original surface, tag, shard, physical line and duplicate count.
    bucket.get(key).rows.push([beta,tagId,shard,lineNo,count]);
   }
  }
 }
 function finish(){
  if(done)throw Error('Already finalized');done=true;
  const slotForTag=decoded.map(principalSlot);
  for(const bucket of buckets)for(const [id,entry] of bucket){
   stats.identities++;const group=id.includes('|')?'compound':'direct';
   if(group==='compound')stats.compoundIdentities++;else if(entry.rows.length)stats.directWithReadings++;
   const slots=new Set(entry.rows.map(r=>slotForTag[r[1]]).filter(Boolean));
   if(slots.size===6)stats.completeSix[group]++;
   for(const s of slots)stats.slots[group][s]=(stats.slots[group][s]??0)+1;
  }
  return {stats:structuredClone(stats),tags:[...tags],bucket(i){if(!Number.isInteger(i)||i<0||i>=32)throw RangeError('Bucket');return buckets[i];}};
 }
 return {addShard,finish};
}
export function parseGreekLemmas(files){
 const out=[];for(const {path,text} of files){if(!/^data\/l\/\d+\.txt$/u.test(path))continue;for(const line of text.split('\n'))if(line){const [id,beta]=line.split('\t');out.push([int36(id),beta]);}}return out;
}
export function compileGreekIndex(files){
 const table=new Map(files.map(f=>[f.path,f.text]));const builder=buildGreekIndex({lemmas:parseGreekLemmas(files),tags:JSON.parse(table.get('data/morph.json'))});
 for(let i=0;i<128;i++){const text=table.get('data/f/'+i+'.txt');if(typeof text!=='string')throw Error('Missing source shard');builder.addShard(i,text);}
 return builder.finish();
}
const surfaceRow=(r,tags)=>({surface:betaToUni(r[0]),beta:r[0],sourceTagId:r[1],...decodeGreekTag(tags[r[1]]),sourceLocation:{shard:r[2],line:r[3]},encodedMultiplicity:r[4],evidence:'engine-record',certified:false});
export function greekParadigm(bucket,tags,sourceId,{offset=0,limit=250}={}){
 const {key}=sourceIdentity(sourceId);if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>1000)throw RangeError('Invalid page');
 const base={schema:GREEK_PARADIGM_SCHEMA,source:'Eulexis',sourceRevision:EULEXIS_PACK_PIN.sha256,sourceId:key,selected:null,certified:false};
 const entry=bucket.get(key);if(!entry)return {...base,status:'not-found'};
 const pre=key.includes('|')?key.split('|')[1].split(',').map(betaToUni):[],head=betaToUni(entry.beta),slots=Object.fromEntries(PRINCIPAL_SLOTS.map(s=>[s,[]])),genitives=[];
 const seen=new Set(),memo=new Map();
 for(const r of entry.rows){
  const tag=tags[r[1]];if(!memo.has(r[1])){const t=decodeGreekTag(tag);memo.set(r[1],{slot:principalSlot(t),genitive:!t.moods.length&&t.grammaticalCases.includes('genitive')});}
  const t=memo.get(r[1]),k=r[0]+'|'+r[1];if(seen.has(k)||(!t.slot&&!t.genitive))continue;seen.add(k);
  const reading=surfaceRow(r,tags);if(t.slot)slots[t.slot].push(reading);if(t.genitive)genitives.push(reading);
 }
 return {...base,status:entry.rows.length?'ok':'no-readings',lemma:pre.length?null:head,baseLemma:head,rawLemma:entry.beta,homograph:entry.beta.match(/\d+$/u)?.[0]??null,prefixes:pre,lemmaStatus:pre.length?'decomposed':'engine-attested',principalParts:slots,genitives,total:entry.rows.length,offset,readings:entry.rows.slice(offset,offset+limit).map(r=>surfaceRow(r,tags)),nextOffset:offset+limit<entry.rows.length?offset+limit:null};
}

export function greekCatalogue(bucket,{offset=0,limit=250}={}){
 if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>1000)throw RangeError('Invalid page');
 const entries=[...bucket].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true}));
 return {source:'Eulexis',total:entries.length,offset,rows:entries.slice(offset,offset+limit).map(([sourceId,e])=>({sourceId,rawLemma:e.beta,baseLemma:betaToUni(e.beta),homograph:e.beta.match(/\d+$/u)?.[0]??null,compound:sourceId.includes('|'),readingCount:e.rows.length})),nextOffset:offset+limit<entries.length?offset+limit:null};
}
