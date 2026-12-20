// Optional, explicitly installed on-device translation. This module never sends input text over the network.
const legacyCache='magistergaffiot-bergamot-0.4.9-e7957fc4';
const workerFiles=['worker/translator-worker.js','worker/bergamot-translator-worker.js','worker/bergamot-translator-worker.wasm'];
// Preserve the original app cache and URLs; portable copies use a dedicated
// path and keep optional models OUTSIDE the replaceable core directory.
export function bergamotLocations(href=import.meta.url){
  const folder=new URL('.',href).pathname,portable=folder.endsWith('/lexicon-core/');
  const base=new URL(portable?'../lexicon-translation/bergamot/':'./build/bergamot/',href);
  return Object.freeze({cache:legacyCache+(portable?':'+folder:''),base:base.href,
    marker:new URL('assets.json',base).href,workerUrls:Object.freeze(workerFiles.map(p=>new URL(p,base).href))});
}
const locations=bergamotLocations();
export const BERGAMOT_CACHE=locations.cache;
const base=new URL(locations.base);
const version='0.4.9',modelCommit='e7957fc407441a5e3e35bbcbf9d60d9b35764618';
const enginePaths=['translator.js','worker/translator-worker.js','worker/bergamot-translator-worker.js','worker/bergamot-translator-worker.wasm'];
const pairs=[{from:'fr',to:'en'},{from:'en',to:'es'}];
function modelPaths(pair){
  return {model:'models/model.'+pair+'.intgemm.alphas.bin',lex:'models/lex.50.50.'+pair+'.s2t.bin',vocab:'models/vocab.'+pair+'.spm'};
}
const required=[...enginePaths,...pairs.flatMap(({from,to})=>Object.values(modelPaths(from+to))),'registry.json'];
const maxBytes=160*1024*1024;
const assetUrl=path=>new URL(path,base).href;
const marker=()=>assetUrl('assets.json');
export function validateBergamotManifest(value){
  if(!value||value.version!==version||value.pivot!=='en'||value.modelCommit!==modelCommit||!Array.isArray(value.entries)||value.entries.length!==required.length)throw Error('Paquete de traducción incompatible.');
  const seen=new Set();let total=0;
  for(const entry of value.entries){
    if(!entry||!required.includes(entry.path)||seen.has(entry.path)||!Number.isInteger(entry.bytes)||entry.bytes<1||entry.bytes>64*1024*1024||typeof entry.sha256!=='string'||!/^[a-f0-9]{64}$/u.test(entry.sha256))throw Error('Recurso de traducción inválido.');
    seen.add(entry.path);total+=entry.bytes;
  }
  if(total>maxBytes)throw Error('Paquete de traducción demasiado grande.');
  return value;
}
function mime(path){return path.endsWith('.wasm')?'application/wasm':path.endsWith('.js')?'text/javascript':path.endsWith('.json')?'application/json':'application/octet-stream';}
async function digest(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
async function verifiedBytes(response,entry){
  if(!response?.ok)throw Error('Recurso de traducción no disponible: '+entry.path);
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength!==entry.bytes||await digest(bytes)!==entry.sha256)throw Error('Huella incorrecta: '+entry.path);
  return bytes;
}
export function bergamotCapable(){return typeof WebAssembly==='object'&&typeof Worker==='function'&&typeof caches!=='undefined'&&!!globalThis.navigator?.serviceWorker;}
export function bergamotSupported(){return bergamotCapable()&&!!globalThis.navigator?.serviceWorker?.controller;}
async function manifestFrom(cache){
  const response=await cache.match(marker());
  if(!response)return null;
  try{return validateBergamotManifest(await response.json());}catch{return null;}
}
export async function bergamotInstalled(){
  if(!bergamotSupported())return false;
  const cache=await caches.open(BERGAMOT_CACHE),manifest=await manifestFrom(cache);
  if(!manifest)return false;
  for(const item of manifest.entries)if(!await cache.match(assetUrl(item.path)))return false;
  return true;
}
export async function installBergamot({signal,onProgress=()=>{}}={}){
  if(!bergamotSupported())throw Error('El motor requiere WebAssembly y una PWA controlada por su servicio offline. Recarga la aplicación.');
  const cache=await caches.open(BERGAMOT_CACHE);
  const get=path=>{const url=new URL(assetUrl(path));url.searchParams.set('install','1');return fetch(url,{cache:'no-store',credentials:'omit',signal});};
  // Canonical URLs are written only after verification. Marker is saved last.
  // A cancelled or partial installation is not treated as ready.
  signal?.throwIfAborted();
  const response=await get('assets.json');
  if(!response.ok)throw Error('El paquete experimental todavía no está disponible en este servidor.');
  let manifest;
  try{manifest=validateBergamotManifest(await response.json());}catch{throw Error('No se encuentra un paquete Bergamot válido en este servidor.');}
  const total=manifest.entries.reduce((n,x)=>n+x.bytes,0);let done=0;
  for(const item of manifest.entries){
    signal?.throwIfAborted();
    let bytes;
    try{bytes=await verifiedBytes(await cache.match(assetUrl(item.path)),item);}catch{
      bytes=await verifiedBytes(await get(item.path),item);
      await cache.put(assetUrl(item.path),new Response(bytes,{headers:{'Content-Type':mime(item.path)}}));
    }
    done+=item.bytes;onProgress(done,total);
  }
  signal?.throwIfAborted();
  await cache.put(marker(),new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/json'}}));
}
export async function hasBergamotResources(){if(typeof caches==='undefined'||!await caches.has(BERGAMOT_CACHE))return false;return (await (await caches.open(BERGAMOT_CACHE)).keys()).length>0;}
export async function removeBergamot(){if(typeof caches!=='undefined')await caches.delete(BERGAMOT_CACHE);}
export function createWorkerRpc(worker,signal,timeout=120000){
  let seq=0,dead=false;
  const pending=new Map();
  function close(reason=Error('Motor de traducción cerrado.')){
    if(dead)return;dead=true;worker.terminate();signal?.removeEventListener('abort',cancel);
    for(const {reject,timer} of pending.values()){clearTimeout(timer);reject(reason);}
    pending.clear();
  }
  function cancel(){close(signal.reason??new DOMException('Cancelado','AbortError'));}
  worker.addEventListener('error',()=>close(Error('No se pudo ejecutar el motor de traducción.')));
  worker.addEventListener('messageerror',()=>close(Error('Respuesta de traducción ilegible.')));
  worker.addEventListener('message',({data})=>{
    const p=pending.get(data?.id);if(!p)return;
    pending.delete(data.id);clearTimeout(p.timer);
    if(data.error)p.reject(Error(data.error.message??String(data.error)));else p.resolve(data.result);
  });
  signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
  function call(name,args=[],transfer=[]){
    if(dead)return Promise.reject(signal?.reason??Error('Motor de traducción cerrado.'));
    return new Promise((resolve,reject)=>{
      const id=++seq,timer=setTimeout(()=>close(Error('El motor de traducción no responde.')),timeout);
      pending.set(id,{resolve,reject,timer});
      try{worker.postMessage({id,name,args},transfer);}catch(error){close(error);}
    });
  }
  return {call,close};
}
// The pivot operation can return an empty result for a short segment.
// Try the same two verified models as separate legs before declaring failure.
export async function translatePivot(call,text){
  const send=async(models,value)=>{
    const result=await call('translate',[{models,texts:[{text:value,html:false,qualityScores:false}]}]);
    return result?.[0]?.target?.text;
  };
  const usable=value=>typeof value==='string'&&/[\p{L}\p{N}]/u.test(value);
  const pivot=await send(pairs,text);
  if(usable(pivot))return pivot;
  const english=await send([pairs[0]],text);
  if(!usable(english))return null;
  const spanish=await send([pairs[1]],english);
  return usable(spanish)?spanish:null;
}
export function createBergamotApi(){
  return {async create({sourceLanguage,targetLanguage,signal}){
    if(sourceLanguage!=='fr'||targetLanguage!=='es')throw Error('Par de lenguas no disponible.');
    if(!await bergamotInstalled())throw Error('Instala primero el motor de traducción experimental.');
    signal?.throwIfAborted();
    const cache=await caches.open(BERGAMOT_CACHE),manifest=await manifestFrom(cache);
    if(!manifest)throw Error('Instalación incompleta.');
    const get=async path=>verifiedBytes(await cache.match(assetUrl(path)),manifest.entries.find(e=>e.path===path));
    const rpc=createWorkerRpc(new Worker(assetUrl('worker/translator-worker.js')),signal);
    try{
      await rpc.call('initialize',[{useNativeIntGemm:false,cacheSize:0}]);
      for(const pair of pairs){
        signal?.throwIfAborted();
        const files=modelPaths(pair.from+pair.to);
        // Sequential reads limit transient allocation on mobile.
        const model=await get(files.model),shortlist=await get(files.lex),vocab=await get(files.vocab);
        await rpc.call('loadTranslationModel',[pair,{model,shortlist,vocabs:[vocab]}],[model,shortlist,vocab]);
      }
      const sample=await translatePivot((...args)=>{signal?.throwIfAborted();return rpc.call(...args);},'La ville est grande.');
      if(!sample||!/ciudad/i.test(sample)||!/grand/i.test(sample))throw Error('El motor local no ha superado la prueba de funcionamiento.');
      return {async translate(text){
        signal?.throwIfAborted();
        return translatePivot((...args)=>{signal?.throwIfAborted();return rpc.call(...args);},text);
      },destroy(){rpc.close();}};
    }catch(error){rpc.close();throw error;}
  }};
}
