import * as contract from './lexicon-contract.mjs';
// Older independently installed Core overlays must still load their native API.
const projectEffectiveParadigm=contract.projectEffectiveParadigm??(p=>({schema:'lexicon-effective-paradigm/1',source:p?.source??null,sourceId:p?.sourceId??null,status:p?.status??'unavailable',nativeTotal:p?.total??null,nativeOffset:p?.offset??0,nativeNextOffset:p?.nextOffset??null,readings:p?.readings??[],editorialCorrections:0,sourceEncodingCorrections:0,editorialCoverage:'requires-updated-core',selected:null,certified:false}));
// Optional portable add-on for Core 0.1.0, using the existing local engine stores.
export const PARADIGMS_VERSION='0.1.0';
const schema='lexicon-paradigms/1';
function connection(worker,timeout){let sequence=0,closed=false;const pending=new Map();function close(message='Paradigms worker closed'){if(closed)return;closed=true;worker.terminate();for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(message));}pending.clear();}
 worker.addEventListener('message',({data})=>{const p=pending.get(data?.id);if(!p)return;pending.delete(data.id);clearTimeout(p.timer);data.error?p.reject(Error(data.error)):p.resolve(data.result);});
 worker.addEventListener('error',()=>close('Paradigms worker error'));worker.addEventListener('messageerror',()=>close('Paradigms message error'));
 return {get closed(){return closed;},close,call(method,args){if(closed)return Promise.reject(Error('Worker closed'));return new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>close('Paradigms request timed out'),timeout);pending.set(id,{resolve,reject,timer});try{worker.postMessage({id,method,args});}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}});}};
}
export function createLexiconParadigms({workerFactory=(url,options)=>new Worker(url,options),timeoutMs=180000,latinCall}={}){
 if(typeof workerFactory!=='function'||!Number.isFinite(timeoutMs)||timeoutMs<=0)throw TypeError('Invalid configuration');
 const workers=new Map();let closed=false;
 function rpc(language,method,args={}){if(closed)throw Error('Paradigms closed');if(!['la','grc'].includes(language))throw TypeError('Unknown language');if(language==='la'&&latinCall)return latinCall(method,args);let c=workers.get(language);if(!c||c.closed){const file=language==='la'?'latin-paradigms-worker.js':'greek-paradigms-worker.mjs';c=connection(workerFactory(new URL('./'+file,import.meta.url),language==='grc'?{type:'module'}:{}),timeoutMs);workers.set(language,c);}return c.call(method,args);}
 async function query(language,method,args){try{return {schema,version:PARADIGMS_VERSION,language,...await rpc(language,method,args)};}catch(e){return {schema,version:PARADIGMS_VERSION,language,status:'unavailable',error:String(e.message??e),selected:null,certified:false};}}
 const greek=(sourceId,options={})=>query('grc','greek',{sourceId,options}),latin=sourceId=>query('la','latinParadigm',{sourceId});
 function forCandidate(c,options={}){if(c?.sourceId==null)throw TypeError('Original source identity required');if(c.source==='Collatinus')return latin(c.sourceId);if(c.source==='Eulexis')return greek(c.sourceId,options);throw TypeError('Unsupported source');}
 async function effectiveForCandidate(c,options={},original=null){
  const native=original??await forCandidate(c,options);
  if(native.source!==c.source||String(native.sourceId)!==String(c.sourceId)) {
   if(native.status==='unavailable')return projectEffectiveParadigm(native);
   throw Error('Mismatched native paradigm identity');
  }
  let full=null;
  if(native.source==='Eulexis'&&String(native.sourceId)==='91725'&&native.status==='ok'&&native.total<=1000&&(native.offset!==0||native.nextOffset!==null)){
   full=await greek(c.sourceId,{offset:0,limit:1000});
  }
  return projectEffectiveParadigm(native,{completeGreek:full});
 }
 return Object.freeze({version:PARADIGMS_VERSION,schema,greek,latin,effectiveForCandidate,greekCatalogue:(bucket,options={})=>query('grc','greekCatalogue',{bucket,options}),latinCatalogue:(options={})=>query('la','latinCatalogue',options),async latinMany(sourceIds){if(!Array.isArray(sourceIds)||sourceIds.length>100)throw TypeError('Maximum 100 identities');return rpc('la','latinParadigms',{sourceIds});},forCandidate,status:language=>query(language,'status',{}),close(){if(closed)return;closed=true;for(const c of workers.values())c.close();workers.clear();}});
}
