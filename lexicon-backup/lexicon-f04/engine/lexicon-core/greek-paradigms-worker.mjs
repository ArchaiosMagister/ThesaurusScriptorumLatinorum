import {buildGreekIndex,parseGreekLemmas,sourceIdentity,greekParadigm,greekCatalogue,GREEK_PARADIGM_SCHEMA} from './greek-paradigms.mjs';
import {EULEXIS_PACK_PIN} from './eulexis-pack-pin.mjs';
import {storageName} from './lexicon-storage.mjs';
const sourceDB=storageName('lexicon-classicum-eulexis-v1',self.location.href),derivedDB=storageName('lexicon-greek-paradigms-v1',self.location.href);
let tail=Promise.resolve(),memo=null;
function open(name,create){return new Promise((resolve,reject)=>{
 const req=indexedDB.open(name,1);req.onupgradeneeded=()=>{if(create)req.result.createObjectStore('data');else req.transaction.abort();};req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Close other tabs'));
 req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result);};
});}
async function read(db,keys){
 const tx=db.transaction('data','readonly'),store=tx.objectStore('data');
 return Promise.all(keys.map(key=>new Promise((resolve,reject)=>{const req=store.get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);})));
}
async function save(db,key,value){await new Promise((resolve,reject)=>{const tx=db.transaction('data','readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error??Error('Index write aborted'));tx.objectStore('data').put(value,key);});}
async function source(){const db=await open(sourceDB,false);try{const [m]=await read(db,['metadata']);if(m?.revision!==EULEXIS_PACK_PIN.sha256||m.lemmas!==98518)throw Error('Verified Eulexis not installed');return db;}catch(e){db.close();throw e;}}
async function getBucket(i){
 const db=await source();let cache=null;
 try{
  if(memo?.i===i)return memo;
  try{cache=await open(derivedDB,true);const [old]=await read(cache,[i]);if(old?.revision===EULEXIS_PACK_PIN.sha256&&old.schema===GREEK_PARADIGM_SCHEMA&&old.bucket instanceof Map&&Array.isArray(old.tags)){memo={i,...old,cache:'persistent'};return memo;}}catch{cache?.close();cache=null;}
  const path='data/l/'+i+'.txt',[lemmas,rawTags]=await read(db,[path,'data/morph.json']);
  const tags=JSON.parse(rawTags),builder=buildGreekIndex({lemmas:parseGreekLemmas([{path,text:lemmas}]),tags,bucketOnly:i});
  // Only 1/32 of identities retained in memory; no full corpus clone in the UI.
  for(let n=0;n<128;n+=8){const paths=Array.from({length:8},(_,j)=>'data/f/'+(n+j)+'.txt');const texts=await read(db,paths);for(let j=0;j<8;j++){if(typeof texts[j]!=='string')throw Error('Missing source shard');builder.addShard(n+j,texts[j]);}}
  const idx=builder.finish(),value={schema:GREEK_PARADIGM_SCHEMA,revision:EULEXIS_PACK_PIN.sha256,bucket:idx.bucket(i),tags:idx.tags};
  let status='memory';if(cache)try{await save(cache,i,value);status='persistent';}catch{}
  memo={i,...value,cache:status};return memo;
 }finally{db.close();cache?.close();}
}
async function handle(method,args){
 if(method==='greek'){const {id,key}=sourceIdentity(args.sourceId),x=await getBucket(id%32);return {...greekParadigm(x.bucket,x.tags,key,args.options),cache:x.cache};}
 if(method==='greekCatalogue'){if(!Number.isInteger(args.bucket)||args.bucket<0||args.bucket>=32)throw RangeError('Bucket');const x=await getBucket(args.bucket);return {...greekCatalogue(x.bucket,args.options),bucket:args.bucket,cache:x.cache};}
 if(method==='status'){try{const db=await source();db.close();return {installed:true,sourceRevision:EULEXIS_PACK_PIN.sha256};}catch(e){return {installed:false,error:String(e.message??e)};}}
 throw Error('Unknown method');
}
self.addEventListener('message',({data:{id,method,args={}}})=>{tail=tail.then(async()=>{try{self.postMessage({id,result:await handle(method,args)});}catch(e){self.postMessage({id,error:String(e.message??e)});}});});
