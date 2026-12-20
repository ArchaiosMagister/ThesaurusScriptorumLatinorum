import {MORPHEUS_PACK_PIN,readPackageHeader,blockSlice,verifyBlock,decodeBlock,generatedParadigm,validateHeader} from './morpheus-pack.mjs';
export function createMorpheusStore({idb=globalThis.indexedDB,name='lexicon-morpheus-generated-v1',pin=MORPHEUS_PACK_PIN}={}){
 let memo=null,headerCache=null;
 function open(){return new Promise((resolve,reject)=>{
  if(!idb){reject(Error('IndexedDB no disponible.'));return;}
  const req=idb.open(name,1);req.onupgradeneeded=()=>req.result.createObjectStore('data');req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Cierra otras pestañas.'));
  req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result);};
 });}
 async function read(db,keys){
  const s=db.transaction('data','readonly').objectStore('data');
  return Promise.all(keys.map(k=>new Promise((resolve,reject)=>{const r=s.get(k);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);})));
 }
 function write(db,fn){return new Promise((resolve,reject)=>{const tx=db.transaction('data','readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error??Error('No se pudo guardar Morpheus.'));try{fn(tx.objectStore('data'));}catch(e){tx.abort();reject(e);}});}
 async function metadata(db){
  const [stamp]=await read(db,['revision']);
  if(stamp===pin.headerSha256&&headerCache)return headerCache;
  const [m]=await read(db,['metadata']);
  if(m?.revision!==pin.headerSha256){headerCache=null;memo=null;return null;}
  // Old installations do not carry the small marker. Read them in place.
  return headerCache=validateHeader(m.header,pin);
 }
 const summary=h=>({installed:true,revision:pin.headerSha256,identities:h.identities,queries:h.queries,readings:h.readings,skippedRecords:h.skippedRecords});
 async function status(){const db=await open();try{const [stamp]=await read(db,['revision']);if(stamp===pin.headerSha256)return summary(pin);const h=await metadata(db);return h?summary(h):{installed:false};}finally{db.close();}}
 async function install(file,progress=()=>{}){
  if(typeof DecompressionStream!=='function')throw Error('Este navegador no permite descomprimir gzip localmente.');
  const header=await readPackageHeader(file,pin);
  const blocks=[];
  // Hash all compressed blocks individually before a single atomic IndexedDB replacement.
  // Store small compressed ArrayBuffers, avoiding Safari IndexedDB Blob handles.
  // Total staged compressed bytes are bounded by the pinned 15.7 MB file.
  for(let i=0;i<header.blocks.length;i++){
   blocks.push(await verifyBlock(blockSlice(file,header,i,pin),header.blocks[i]));
   if((i+1)%8===0||i+1===header.blocks.length)progress({verified:i+1,total:header.blocks.length});
  }
  const db=await open();
  try{await write(db,s=>{s.clear();s.put({revision:pin.headerSha256,header},'metadata');s.put(pin.headerSha256,'revision');for(let i=0;i<blocks.length;i++)s.put(blocks[i],i);});}finally{db.close();}
  memo=null;headerCache=header;return summary(header);
 }
 async function query(sourceId,options={}){
  const id=String(sourceId??'');
  // A decomposed identity is never treated as its base lemma.
  if(!/^(0|[1-9]\d*)$/u.test(id)||!Number.isSafeInteger(Number(id)))return generatedParadigm(null,id,options);
  const db=await open();
  try{
   const h=await metadata(db);if(!h)return {source:'Morpheus-Alpheios',sourceId:id,status:'not-installed',selected:null,certified:false};
   if(!Object.hasOwn(h.index,id))return generatedParadigm(null,id,options);
   const i=h.index[id];if(memo?.i!==i){const [bytes]=await read(db,[i]);const blob=bytes instanceof Blob?bytes:bytes instanceof ArrayBuffer?new Blob([bytes]):null;memo={i,rows:await decodeBlock(blob,h,i)};}
   return generatedParadigm(memo.rows.get(id),id,options);
  }finally{db.close();}
 }
 async function remove(){const db=await open();try{await write(db,s=>s.clear());}finally{db.close();}memo=null;headerCache=null;return {installed:false};}
 return Object.freeze({status,install,query,remove});
}
