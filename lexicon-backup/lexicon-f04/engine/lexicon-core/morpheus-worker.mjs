import {createMorpheusStore} from './morpheus-store.mjs';
import {storageName} from './lexicon-storage.mjs';
const store=createMorpheusStore({name:storageName('lexicon-morpheus-generated-v1',self.location.href)});let tail=Promise.resolve();
self.addEventListener('message',({data:{id,method,args={}}})=>{tail=tail.then(async()=>{try{
 let result;
 if(method==='status')result=await store.status();
 else if(method==='install')result=await store.install(args.file,progress=>self.postMessage({id,progress}));
 else if(method==='query')result=await store.query(args.sourceId,args.options);
 else if(method==='remove')result=await store.remove();
 else throw Error('Operación no reconocida.');
 self.postMessage({id,result});
 }catch(e){self.postMessage({id,error:String(e.message??e)});}});});
