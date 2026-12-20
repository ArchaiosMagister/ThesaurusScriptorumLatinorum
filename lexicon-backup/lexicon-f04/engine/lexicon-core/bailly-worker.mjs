import {BAILLY_PIN,prepareBailly} from './bailly-install.mjs';
import {createBaillyStore} from './bailly-store.mjs';
import {storageName} from './lexicon-storage.mjs';
const store=createBaillyStore({name:storageName('lexicon-classicum-bailly-v1',self.location.href)});let tail=Promise.resolve();
async function handle(method,args){
  if(method==='status')return store.status();
  if(method==='import'){
    if(!(args.file instanceof Blob)||args.file.size!==BAILLY_PIN.bytes)throw Error('Selecciona el bailly.json 4.8 verificado y descomprimido.');
    return store.replace(await prepareBailly(await args.file.arrayBuffer()));
  }
  if(method==='search')return store.search(args.query,args.candidates,{exactOnly:args.exactOnly===true,bibliography:args.bibliography===true});
  if(method==='searchMany')return store.searchMany(args.queries);
  if(method==='suggest')return store.suggest(args.queries,args.limit);
  if(method==='entry')return store.entry(args.ordinal,args.bibliography===true);
  throw Error('Operación no reconocida.');
}
self.addEventListener('message',({data:{id,method,args={}}})=>{
  tail=tail.then(async()=>{try{self.postMessage({id,result:await handle(method,args)});}catch(error){self.postMessage({id,error:String(error.message??error)});}});
});
