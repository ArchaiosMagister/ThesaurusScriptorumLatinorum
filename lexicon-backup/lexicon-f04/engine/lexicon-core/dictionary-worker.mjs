import {SOURCE,gitHash,inspect,buildIndex} from './core.mjs';
import {matchPagesDetailed,VERIFIED_PDF,PAGE_SCHEMA,PAGE_METHOD_V2,validatePageIndex} from './page-index.mjs';
let index=null, tail=Promise.resolve();
import {storageName} from './lexicon-storage.mjs';
const DB=storageName('magistergaffiot-dictionary-v1',self.location.href);
function open(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('data');
    req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Cierra otras pestañas del diccionario.'));
    req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result);};
  });
}
async function read(key='original'){
  const db=await open();
  try{return await new Promise((resolve,reject)=>{const req=db.transaction('data','readonly').objectStore('data').get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}finally{db.close();}
}
async function write(value){
  const db=await open();
  try{await new Promise((resolve,reject)=>{
    const tx=db.transaction('data','readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error??Error('No se pudo guardar el archivo.'));const store=tx.objectStore('data');store.put(value,'original');store.put({revision:value.revision,count:value.count},'metadata');
  });}finally{db.close();}
}
async function load(){
  const metadata=await read('metadata');
  if(metadata&&index?.revision===metadata.revision)return index.engine;
  const value=await read();
  if(!value)throw Error('Descarga o importa primero el Gaffiot.');
  if(!index||index.revision!==value.revision){
    const rows=JSON.parse(new TextDecoder().decode(value.bytes));
    index={revision:value.revision,engine:buildIndex(rows),rows};
  }
  return index.engine;
}
async function install(bytes){
  if(bytes.byteLength!==SOURCE.bytes||await gitHash(bytes)!==SOURCE.sha)throw Error('El archivo no coincide con el JSON original de Gaffiot 2016.');
  const rows=JSON.parse(new TextDecoder().decode(bytes));const count=inspect(rows);
  const next=buildIndex(rows),revision=crypto.randomUUID();
  await write({bytes,count,revision});
  index={revision,engine:next,rows};return {installed:true,count};
}
async function handle(method,args){
  if(method==='status'){const value=await read('metadata')??await read();return value?{installed:true,count:value.count}:{installed:false};}
  if(method==='download'){
    const response=await fetch(SOURCE.url,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(120000)});
    if(!response.ok)throw Error('No se pudo descargar el diccionario (HTTP '+response.status+').');
    return install(await response.arrayBuffer());
  }
  if(method==='import'){
    if(!(args.file instanceof Blob)||args.file.size!==SOURCE.bytes)throw Error('Selecciona el JSON original de 26.712.708 bytes.');
    return install(await args.file.arrayBuffer());
  }
  if(method==='search')return (await load()).search(args.query,args.candidates,70,{exactOnly:args.exactOnly===true});
  if(method==='suggest')return (await load()).suggest(args.queries,args.limit);
  if(method==='searchMany'){
    const engine=await load();
    return args.queries.map(query=>engine.search(query,[],70,{exactOnly:true}));
  }
  if(method==='entry')return (await load()).entry(args.ordinal);
  if(method==='indexPages'){
    const texts=args.texts;
    if(!Array.isArray(texts)||texts.length!==VERIFIED_PDF.pageCount||texts.some(t=>typeof t!=='string')||texts.reduce((n,t)=>n+t.length,0)>45_000_000)throw Error('Capa de texto del PDF inválida.');
    await load();
    const {pages,evidence,ordered}=matchPagesDetailed(index.rows,texts);
    if(!ordered)throw Error('Las coincidencias no respetan el orden del diccionario.');
    if(!pages.some((p,i)=>p!==null&&evidence[i]!=='estimated'))throw Error('No se encontraron anclas textuales.');
    return validatePageIndex({schema:PAGE_SCHEMA,method:PAGE_METHOD_V2,dictionarySha:SOURCE.sha,
      pdfSha256:VERIFIED_PDF.sha256,pdfBytes:VERIFIED_PDF.bytes,pageCount:VERIFIED_PDF.pageCount,pages,evidence});
  }
  throw Error('Operación no reconocida.');
}
self.addEventListener('message',({data:{id,method,args={}}})=>{
  tail=tail.then(async()=>{try{self.postMessage({id,result:await handle(method,args)});}catch(error){self.postMessage({id,error:String(error.message??error)});}});
});
