/** Main-thread bridge. A worker is created only on the first explicit action/status.
 * Morphological candidates can be supplied by the existing Collatinus UI on request.
 */
export function createGaffiotWorkerClient({createWorker=()=>new Worker(new URL('./gaffiot-worker.mjs',import.meta.url),{type:'module'})}={}){
  let worker,serial=0,disposed=false;
  const pending=new Map();
  function fail(error){
    for(const p of pending.values())p.reject(error);pending.clear();
    worker?.terminate();worker=undefined;
  }
  function getWorker(){
    if(disposed)throw Error('Cliente del Gaffiot cerrado.');
    if(worker)return worker;
    const next=createWorker();worker=next;
    next.addEventListener('message',({data})=>{
      if(worker!==next)return;
      const p=pending.get(data?.id);if(!p)return;pending.delete(data.id);
      if(data.ok===true)p.resolve(data.value);
      else{const error=Error(data.error?.message??'Error de consulta.');error.name=data.error?.name??'Error';p.reject(error);}
    });
    for(const type of ['error','messageerror'])next.addEventListener(type,()=>{if(worker===next)fail(Error('No se pudo ejecutar el worker del Gaffiot.'));});
    return next;
  }
  async function request(action,args){
    if(action!=='status'&&args?.requested!==true)throw Error('Esta operación requiere acción expresa.');
    const w=getWorker(),id=++serial;
    return new Promise((resolve,reject)=>{
      pending.set(id,{resolve,reject});
      try{w.postMessage({id,action,args});}catch(error){pending.delete(id);reject(error);}
    });
  }
  return {status:()=>request('status'),importOriginal:args=>request('importOriginal',args),remove:args=>request('remove',args),consult:args=>request('consult',args),consultAt:args=>request('consultAt',args),close(){disposed=true;fail(Error('Cliente del Gaffiot cerrado.'));}};
}
