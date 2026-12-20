// Composition root for private host integration. There is only one school
// service and one local T29 store per active editor. No automatic creation,
// synchronization, adoption, migration or dictionary installation.
import {latinPassivePairs} from '../engine/ordinary-selection.mjs';
import {createSchoolLexicon,ordinaryAnalysis} from '../engine/common.mjs';
import {createHostLexicon,HOSTS} from './host-adapter.mjs';
import {assertExistingT29,openExistingT29Journal,synchronizeT29} from './t29-journal.mjs';
export async function createHostIntegration({host,store=null,indexedDBImpl=globalThis.indexedDB,coreOptions={},deviceId=crypto.randomUUID(),readScope,readRow,compareAndSetRow}={}){
 if(!Object.hasOwn(HOSTS,host))throw TypeError('Anfitrión desconocido');
 let opened=null,activeStore,reason=null;
 try{
  if(store)activeStore=await assertExistingT29(store);
  else{opened=await openExistingT29Journal({host,indexedDBImpl});activeStore=opened.store;}
 }catch(e){reason=String(e.message??e);const error=()=>{throw Error('Diario T29 no disponible: '+reason);};activeStore={async list(){error();},async edit(){error();}};}
 // Degraded mode is explicitly visible, but independent native proposals and
 // document-only edits must remain usable even with no shared journal.
 const school=createSchoolLexicon({coreOptions,correctionStore:activeStore});let adapter,closed=false;
 try{adapter=createHostLexicon({host,school,store:activeStore,readScope,readRow,compareAndSetRow,deviceId});}
 catch(e){school.close();opened?.close();throw e;}
 const alive=()=>{if(closed)throw Error('Integración cerrada');};
 const explicit=requested=>{if(requested!==true)throw Error('Acción expresa requerida');};
 return Object.freeze({host,adapter,journalStatus:()=>({status:reason?'unavailable':'connected',reason}),
  async inspect(scope){
   alive();
   const reader=createHostLexicon({host,school,store:activeStore,deviceId,readScope:()=>scope,
    readRow:()=>({version:scope.revision,locked:false}),compareAndSetRow:()=>{throw Error('Consulta de solo lectura')}});
   try{
    const result=await reader.lookup();
    const context=await reader.ordinaryContext({queryId:result.queryId});
    const select=ordinaryAnalysis(result,context.hints,{nativeSignals:context.nativeSignals});
    const analyses=result.rows.map(select);
    return {result,context,analyses,passivePairs:latinPassivePairs(result,analyses)};
   }finally{reader.close()}
  },
  async synchronize({transport,requested=false}={}){alive();explicit(requested);if(reason)throw Error('Diario T29 no disponible: '+reason);try{return await synchronizeT29({store:activeStore,transport,requested:true});}finally{adapter.invalidate();}},
  resources:Object.freeze({async prepareLatin(){alive();await school.prepareLatin();},
   async prepare(language){alive();return school.prepare(language);},async dictionaryStatus(language){alive();return school.dictionaryStatus(language);},async greekPhraseologyStatus(){alive();return school.greekPhraseologyStatus();},
   async installGreek({file,requested=false}={}){alive();explicit(requested);adapter.invalidate();return school.installGreek(file);},
   async installDictionary({language,file,requested=false}={}){alive();explicit(requested);adapter.invalidate();return school.installDictionary(language,file);}}),
  invalidate(){alive();adapter.invalidate();},close(){if(!closed){closed=true;adapter.close();school.close();opened?.close();}}});
}
