/** Local-only dictionary storage. No workspace/Dropbox payload, no network.
 * Import validates before writing; IndexedDB commits replacement atomically.
 * Use from a dedicated browser worker in production to keep parsing off the UI thread.
 */
import {inspectGaffiot,createGaffiotLookup,createContextualGaffiot} from './gaffiot.mjs';
const DB_NAME='scrinium-lexico-gaffiot-v1', STORE='dictionary', KEY='original', METADATA='metadata';
const textOf=async saved=>saved.data instanceof ArrayBuffer?
  new TextDecoder().decode(saved.data):await saved.blob.text();
const waitRequest=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
const waitTransaction=tx=>new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Operación de almacenamiento cancelada.'));tx.onerror=()=>{};});
export function createDictionaryStore({indexedDB=globalThis.indexedDB}={}){
  async function open(){
    if(!indexedDB)throw Error('IndexedDB no está disponible.');
    const req=indexedDB.open(DB_NAME,1);
    req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE);};
    return new Promise((resolve,reject)=>{
      let blocked=false;
      req.onblocked=()=>{blocked=true;reject(Error('Otra pestaña bloquea la apertura del diccionario. Ciérrela y repita.'));};
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{const db=req.result;if(blocked){db.close();return;}db.onversionchange=()=>db.close();resolve(db);};
    });
  }
  async function read(key=KEY){const db=await open();try{const tx=db.transaction(STORE,'readonly');return await waitRequest(tx.objectStore(STORE).get(key));}finally{db.close();}}
  async function write(value,remove=false){
    const db=await open();
    try{
      const tx=db.transaction(STORE,'readwrite'),done=waitTransaction(tx);
      try{
        const store=tx.objectStore(STORE);
        if(remove){store.delete(KEY);store.delete(METADATA);}
        else{
          const {rows,bytes,revision}=value;
          store.put(value,KEY);
          store.put({rows,bytes,revision},METADATA);
        }
      }catch(error){tx.abort();await done.catch(()=>{});throw error;}
      await done;
    }finally{db.close();}
  }
  async function metadata(){return await read(METADATA)??await read();}
  return {
    async importOriginal({requested=false,file}={}){
      if(requested!==true)throw Error('La importación requiere acción expresa.');
      if(!(file instanceof Blob))throw Error('Seleccione el JSON original.');
      if(file.size>80*1024*1024)throw Error('El archivo excede el límite de importación.');
      // Retain original bytes. Validate before transaction; build the index only on consultation.
      // Store original bytes as an ArrayBuffer. WebKit cannot reliably persist
      // a File received by a dedicated worker when the database prepares Blobs.
      const data=await file.arrayBuffer();
      let records;try{records=JSON.parse(new TextDecoder().decode(data));}catch{throw Error('JSON inválido.');}
      const inspection=inspectGaffiot(records);
      const revision=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
      await write({data,rows:inspection.size,bytes:file.size,revision});
      return {rows:inspection.size,bytes:file.size,duplicateIds:inspection.duplicateIds};
    },
    readRevision:metadata,
    async readSnapshot(){return read();},
    async load(){const saved=await read();if(!saved)throw Error('Importe primero el Gaffiot original.');return JSON.parse(await textOf(saved));},
    async status(){const saved=await metadata();return saved?{installed:true,rows:saved.rows,bytes:saved.bytes}:{installed:false};},
    async remove({requested=false}={}){if(requested!==true)throw Error('La eliminación requiere acción expresa.');await write(null,true);}
  };
}

/** Cache by committed revision, not by tab. A consultation sees one consistent snapshot.
 * Check after the consultation too: an import/remove during an async resolver must not
 * present obsolete records as current. Every check is local and happens on demand.
 */
export async function createLocalGaffiot(options={}){
  const store=options.store??createDictionaryStore(options);
  let cache;
  const readRevision=()=>store.readRevision?store.readRevision():store.readSnapshot();
  const revisionOf=saved=>saved?.revision??(saved?'legacy-original':null);
  async function run(method,args){
    if(args?.requested!==true)throw Error('La consulta al Gaffiot requiere acción expresa.');
    const saved=await readRevision(),revision=revisionOf(saved);
    if(!saved){cache=undefined;throw Error('Importe primero el Gaffiot original.');}
    if(cache?.revision!==revision){
      const lookup=createGaffiotLookup(async()=>{
        const original=saved.blob||saved.data?saved:await store.readSnapshot();
        if(revisionOf(original)!==revision)throw Error('El diccionario ha cambiado durante la consulta. Repítala.');
        return JSON.parse(await textOf(original));
      });
      cache={revision,lookup,contextual:createContextualGaffiot(lookup,{resolve:options.resolve})};
    }
    const selected=cache;
    const result=await (method==='consult'?selected.lookup.consult(args):selected.contextual.consultAt(args));
    if(revisionOf(await readRevision())!==revision){if(cache===selected)cache=undefined;throw Error('El diccionario ha cambiado durante la consulta. Repítala.');}
    return result;
  }
  return {
    status:()=>store.status(),
    consult:args=>run('consult',args),consultAt:args=>run('consultAt',args),
    async importOriginal(args){const result=await store.importOriginal(args);cache=undefined;return result;},
    async remove(args){await store.remove(args);cache=undefined;}
  };
}
