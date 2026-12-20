// Same-origin portable reader. No native engine or private corpus shipped with code.
export function createMorpheusReader({workerFactory=(url,options)=>new Worker(url,options),timeoutMs=180000}={}){
 if(typeof workerFactory!=='function'||!Number.isFinite(timeoutMs)||timeoutMs<=0)throw TypeError('Invalid configuration');
 let seq=0,closed=false,worker=null;const pending=new Map();
 function fail(message){worker?.terminate();worker=null;for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(message));}pending.clear();}
 const deadline=()=>setTimeout(()=>fail('Morpheus request timed out'),timeoutMs);
 function call(method,args={},onProgress){
  if(closed)return Promise.reject(Error('Morpheus reader closed'));
  if(!worker){worker=workerFactory(new URL('./morpheus-worker.mjs',import.meta.url),{type:'module'});
   worker.addEventListener('message',({data})=>{const p=pending.get(data?.id);if(!p)return;clearTimeout(p.timer);if(data.progress){p.timer=deadline();try{p.onProgress?.(data.progress);}catch{}return;}pending.delete(data.id);data.error?p.reject(Error(data.error)):p.resolve(data.result);});
   worker.addEventListener('error',()=>fail('Morpheus worker failed'));worker.addEventListener('messageerror',()=>fail('Morpheus worker message failed'));
  }
  return new Promise((resolve,reject)=>{const id=++seq,timer=deadline();pending.set(id,{resolve,reject,timer,onProgress});try{worker.postMessage({id,method,args});}catch(e){pending.delete(id);clearTimeout(timer);reject(e);}});
 }
 return Object.freeze({status:()=>call('status'),install:(file,onProgress)=>call('install',{file},onProgress),query:(sourceId,options={})=>call('query',{sourceId,options}),remove:()=>call('remove'),close(){closed=true;fail('Morpheus reader closed');}});
}
