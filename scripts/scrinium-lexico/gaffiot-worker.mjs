/** Dedicated worker; no eager parsing, network or workspace state. */
import {createLocalGaffiot} from './gaffiot-store.mjs';
const dictionary=await createLocalGaffiot();
const actions=new Set(['status','importOriginal','remove','consult','consultAt']);
self.addEventListener('message',async event=>{
  const {id,action,args}=event.data??{};
  if(!Number.isSafeInteger(id)||!actions.has(action))return;
  try{const value=await dictionary[action](args);self.postMessage({id,ok:true,value});}
  catch(error){self.postMessage({id,ok:false,error:{name:error?.name??'Error',message:error?.message??String(error)}});}
});
