import {targetedGreekBuilder,completeGreekParadigm} from './greek-batch-index.mjs';
import {sourceIdentity} from './lexicon-core/greek-paradigms.mjs';
import {EULEXIS_PACK_PIN} from './lexicon-core/eulexis-pack-pin.mjs';
import {storageName} from './lexicon-core/lexicon-storage.mjs';
// Same installed source as the original worker, including host isolation.
const sourceDB=storageName('lexicon-classicum-eulexis-v1',new URL('./lexicon-core/greek-paradigms-worker.mjs',import.meta.url).href);
const memo=new Map();let tail=Promise.resolve(),scans=0,retained=0;const maxEntries=512,maxRows=60000;
function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(sourceDB,1);r.onupgradeneeded=()=>r.transaction.abort();r.onerror=()=>reject(r.error??Error('Eulexis not installed'));r.onblocked=()=>reject(Error('Close other tabs'));r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result);};});}
function read(db,keys){const tx=db.transaction('data','readonly'),store=tx.objectStore('data');return Promise.all(keys.map(key=>new Promise((resolve,reject)=>{const r=store.get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('Source read failed'));})));}
function remember(key,value){if(memo.has(key)){retained-=memo.get(key).total??0;memo.delete(key);}memo.set(key,value);retained+=value.total??0;while(memo.size>maxEntries||retained>maxRows){const first=memo.keys().next().value;retained-=memo.get(first).total??0;memo.delete(first);}}
async function batch(ids){if(!Array.isArray(ids)||ids.length>256)throw TypeError('Maximum 256 identities');const keys=[...new Set(ids.map(x=>sourceIdentity(x).key))],found=new Map(),missing=[];
 for(const k of keys){if(memo.has(k)){const p=memo.get(k);remember(k,p);found.set(k,p);}else missing.push(k);}
 if(missing.length){const db=await open();try{const [m]=await read(db,['metadata']);if(m?.revision!==EULEXIS_PACK_PIN.sha256||m.lemmas!==98518)throw Error('Verified Eulexis not installed');const paths=[...new Set(missing.map(k=>'data/l/'+(sourceIdentity(k).id%32)+'.txt'))];const [rawTags,...texts]=await read(db,['data/morph.json',...paths]);if(texts.some(t=>typeof t!=='string'))throw Error('Missing source lemma table');const tags=JSON.parse(rawTags),builder=targetedGreekBuilder(missing,paths.map((path,i)=>({path,text:texts[i]})),tags);
 for(let n=0;n<128;n+=8){const paths=Array.from({length:8},(_,j)=>'data/f/'+(n+j)+'.txt'),texts=await read(db,paths);for(let j=0;j<8;j++)builder.addShard(n+j,texts[j]);}
 const {bucket}=builder.finish();scans++;for(const k of missing){const p=completeGreekParadigm(bucket,tags,k);found.set(k,p);remember(k,p);}
 }finally{db.close();}}
 return {items:ids.map(k=>found.get(sourceIdentity(k).key)),stats:{scans,cacheHits:keys.length-missing.length,misses:missing.length,retained: memo.size,retainedRows:retained}};
}
self.addEventListener('message',({data:{id,method,args={}}})=>{tail=tail.then(async()=>{try{if(method!=='batch')throw Error('Unknown method');self.postMessage({id,result:await batch(args.ids)});}catch(e){self.postMessage({id,error:String(e.message??e)});}});});
