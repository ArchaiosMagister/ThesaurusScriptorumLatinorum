// F03: targeted inversion of the pinned Eulexis tables. The original native
// greekParadigm formatter and exact source rows remain authoritative.
import {sourceIdentity,parseGreekLemmas,greekParadigm} from './lexicon-core/greek-paradigms.mjs';
const int36=s=>{if(!/^[0-9a-z]+$/u.test(s))throw Error('Invalid original encoding');const n=parseInt(s,36);if(!Number.isSafeInteger(n))throw Error('Invalid original number');return n;};
export function targetedGreekBuilder(ids,lemmaFiles,tags){
 if(!Array.isArray(ids)||ids.length>256||!Array.isArray(tags)||tags.some(t=>typeof t!=='string'))throw TypeError('Invalid native batch');
 const requested=new Map(ids.map(s=>{const x=sourceIdentity(s);return [x.key,x.id];}));
 const idsWanted=new Set(requested.values());
 const heads=new Map(parseGreekLemmas(lemmaFiles)),bucket=new Map(),seenShards=new Set();let done=false,scanned=0;
 for(const [key,id] of requested)if(heads.has(id))bucket.set(key,{beta:heads.get(id),rows:[]});
 return {addShard(shard,text){if(done||!Number.isInteger(shard)||shard<0||shard>=128||seenShards.has(shard)||typeof text!=='string')throw Error('Invalid original shard');seenShards.add(shard);let lineNo=0;
 // Recorrer el fragmento completo, sin crear un mapa y tres listas por
 // cada línea descartada. Las referencias aceptadas conservan su fila y orden.
 const counts=new Map();
 for(let start=0,end;start<text.length;start=end+1){
  end=text.indexOf('\n',start);if(end<0)end=text.length;
  lineNo++;if(end===start)continue;
  const tab=text.indexOf('\t',start);
  if(tab<=start||tab>=end-1)throw Error('Malformed original row');
  for(let at=tab+1,next;at<=end;at=next+1){
   next=at;let dash=-1,dot=-1;
   while(next<end&&text.charCodeAt(next)!==59){
    const ch=text.charCodeAt(next);
    if(ch===45){dash=next;dot=-1}
    if(ch===46)dot=dot===-1?next:-2;
    next++;
   }
   if(dot<0)throw Error('Invalid reading');
   const id=int36(text.slice(dash<0?at:dash+1,dot));
   if(!idsWanted.has(id))continue;
   const key=String(id)+(dash>at?'|'+text.slice(at,dash):'');
   if(!requested.has(key))continue;
   const enc=text.slice(at,next);
   counts.set(enc,(counts.get(enc)??0)+1);
  }
  for(const [enc,count] of counts){
   const dash=enc.lastIndexOf('-'),pre=dash<0?'':enc.slice(0,dash),[id,t]=enc.slice(dash+1).split('.'),key=String(int36(id))+(pre?'|'+pre:''),tag=int36(t);
   if(!bucket.has(key)||tag>=tags.length)throw Error('Unresolved requested source reference');
   bucket.get(key).rows.push([text.slice(start,tab),tag,shard,lineNo,count]);
  }
  if(counts.size)counts.clear();scanned++;
 }},finish(){if(done||seenShards.size!==128)throw Error('Incomplete source scan');done=true;for(const [key,e] of bucket)if(key.includes('|')&&!e.rows.length)bucket.delete(key);return {bucket,scanned,shards:seenShards.size};}};
}
export function completeGreekParadigm(bucket,tags,id){
 const p=greekParadigm(bucket,tags,id,{offset:0,limit:1000});if(p.status!=='ok')return p;
 const readings=[...p.readings];let next=p.nextOffset;
 while(next!==null){const x=greekParadigm(bucket,tags,id,{offset:next,limit:1000});if(x.status!=='ok'||x.total!==p.total||x.offset!==next||!x.readings.length)throw Error('Incomplete native paradigm');readings.push(...x.readings);next=x.nextOffset;}
 if(readings.length!==p.total)throw Error('Native reading count mismatch');return {...p,readings,nextOffset:null};
}
