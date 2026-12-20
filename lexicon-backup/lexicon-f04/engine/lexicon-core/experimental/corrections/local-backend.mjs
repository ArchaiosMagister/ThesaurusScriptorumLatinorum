// Per-application namespace, single atomic read/compare/write transaction.
// IndexedDB stores only the correction journal state; no access/refresh tokens.
const copy=value=>structuredClone(value);
const validKey=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9._:-]{0,100}$/u.test(s);
export function createMemoryCorrectionBackend(initial=null){
 let value=copy(initial);
 return Object.freeze({
  async read(){return copy(value);},
  async compareAndSwap(expected,next){if((value?.version??null)!==expected)return false;value=copy(next);return true;}
 });
}
export async function openIndexedDbCorrectionBackend({indexedDBImpl=globalThis.indexedDB,namespace}={}){
 if(!indexedDBImpl||!validKey(namespace))throw Error('Explicit correction database namespace required');
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDBImpl.open('lexicon-corrections-pilot:'+namespace,1);
  let settled=false;
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('state'))req.result.createObjectStore('state');};
  req.onerror=()=>{if(!settled){settled=true;reject(req.error??Error('IndexedDB open failed'));}};
  req.onblocked=()=>{if(!settled){settled=true;reject(Error('Close other correction database tabs before opening'));}};
  req.onsuccess=()=>{if(settled){req.result.close();return;}settled=true;resolve(req.result);};
 });
 let closed=false;
 const close=()=>{if(!closed)db.close();closed=true;};
 db.onversionchange=close;
 function transact(mode,operation){
  if(closed)return Promise.reject(Error('Correction database is closed'));
  return new Promise((resolve,reject)=>{
   let tx,output;
   try{tx=db.transaction('state',mode);}catch(e){reject(e);return;}
   tx.oncomplete=()=>resolve(output);
   tx.onabort=()=>reject(tx.error??Error('Correction transaction aborted'));
   tx.onerror=()=>{}; // abort is authoritative; never report success before commit
   const store=tx.objectStore('state'),req=store.get('dataset');
   req.onsuccess=()=>{
    try{output=operation(store,req.result??null);}catch(e){try{tx.abort();}catch{}reject(e);}
   };
  });
 }
 return Object.freeze({
  read:()=>transact('readonly',(_store,current)=>copy(current)),
  compareAndSwap:(expected,next)=>transact('readwrite',(store,current)=>{
   if((current?.version??null)!==expected)return false;
   store.put(copy(next),'dataset');return true;
  }),close
 });
}
