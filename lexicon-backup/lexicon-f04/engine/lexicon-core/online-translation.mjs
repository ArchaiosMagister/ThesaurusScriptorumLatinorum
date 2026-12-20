// Explicit, direct French-Spanish translation. No remote request until
// the user selects the online option. No third-party scripts or proxy.
import {translationBatch,frenchTranslationInput,usableTranslation} from './translation.mjs';
export const APERTIUM_URL='https://www.apertium.org/apy/translate';
export const APERTIUM_BETA_URL='https://beta.apertium.org/apy/translate';
const languagePairs=Object.freeze({es:'fra|spa',ca:'fra|cat'});
const maxBytes=4500,maxSegments=12,maxRequests=80;
const byteLength=s=>new TextEncoder().encode(s).length;
export function onlineLanguage(language){return Object.hasOwn(languagePairs,language);}
export function onlineGroups(texts,normalize=frenchTranslationInput){
  const groups=[];let current=[],size=0;
  texts.forEach((text,index)=>{
    const input=normalize(text);
    const bytes=byteLength(input);
    if(!input||bytes>maxBytes)return;
    if(current.length&&(current.length>=maxSegments||size+bytes+2>maxBytes)){
      groups.push(current);current=[];size=0;
    }
    current.push({index,input});size+=bytes+2;
  });
  if(current.length)groups.push(current);
  return groups;
}
async function requestEndpoint(endpoint,text,pair,{signal,fetcher,timeout}){
  const controller=new AbortController();
  const cancel=()=>controller.abort(signal?.reason);
  signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
  const timer=setTimeout(()=>controller.abort(Error('El servidor de traducción no responde.')),timeout);
  try{
    controller.signal.throwIfAborted();
    const params=new URLSearchParams({q:text,langpair:pair,format:'txt',markUnknown:'yes'});
    const response=await fetcher(endpoint,{method:'POST',body:params,credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal,cache:'no-store'});
    if(!response.ok)throw Error('Apertium: HTTP '+response.status+'.');
    const data=await response.json();
    if(Number(data?.responseStatus)!==200||typeof data?.responseData?.translatedText!=='string')throw Error('Apertium no devolvió una traducción válida.');
    return data.responseData.translatedText;
  }catch(error){
    signal?.throwIfAborted();
    if(controller.signal.aborted)throw controller.signal.reason;
    throw error;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}
// Both hosts are operated by Apertium. An explicit online request may
// use the alternate host when the stable endpoint is temporarily down.
async function request(text,pair,options){
  let lastError;
  for(const endpoint of options.endpoints??[APERTIUM_URL,APERTIUM_BETA_URL]){
    options.signal?.throwIfAborted();
    try{return await requestEndpoint(endpoint,text,pair,options);}
    catch(error){options.signal?.throwIfAborted();lastError=error;}
  }
  throw lastError;
}
// A newline-separated text batch avoids making a request per dictionary
// fragment. If the server changes boundaries, split rather than misalign.
export async function translateOnline(texts,{targetLanguage='es',article=false,signal,onResult=()=>{},onProgress=()=>{},fetcher=globalThis.fetch,timeout=20000}={}){
  if(!onlineLanguage(targetLanguage))throw Error('Apertium no admite este idioma en MagisterGaffiot.');
  return translatePair(texts,{pair:languagePairs[targetLanguage],article,signal,onResult,onProgress,fetcher,timeout});
}
async function translatePair(texts,{pair,normalize=frenchTranslationInput,endpoints,article=false,signal,onResult=()=>{},onProgress=()=>{},fetcher=globalThis.fetch,timeout=20000}={}){
  const cleaned=translationBatch(texts,{article}),groups=onlineGroups(cleaned,normalize),output=Array(cleaned.length).fill(null);
  const errors=[];
  let requests=0,done=cleaned.length-groups.reduce((n,g)=>n+g.length,0),lastError=null,consecutiveFailures=0;
  if(done)errors.push('Hay fragmentos que superan los límites del proveedor o no tienen contenido.');
  async function run(group){
    signal?.throwIfAborted();
    if(++requests>maxRequests)throw Error('Límite de peticiones por artículo.');
    let response;
    try{
      response=await request(group.map(x=>x.input).join('\n\n'),pair,{signal,fetcher,timeout,endpoints});
      consecutiveFailures=0;
    }catch(error){
      signal?.throwIfAborted();lastError=error;errors.push(String(error?.message??error));consecutiveFailures++;
      done+=group.length;onProgress(done,cleaned.length);
      if(consecutiveFailures>=2)throw error;
      return;
    }
    const parts=group.length===1?[response.trim()]:response.trim().split(/\r?\n\s*\r?\n/u).map(s=>s.trim());
    if(parts.length!==group.length){
      if(group.length>1){
        const half=Math.floor(group.length/2);
        await run(group.slice(0,half));await run(group.slice(half));return;
      }
    }
    for(let i=0;i<group.length;i++){
      const index=group[i].index,value=parts[i]??'';
      // Apertium marks unknown tokens with an asterisk. Preserve the mark
      // in mixed output, but don't label a wholly unknown string translated.
      const lexical=value.match(/[*#]?[\p{L}\p{N}]+/gu)??[];
      const usable=usableTranslation(value)&&lexical.some(word=>!/^\*|^#/u.test(word));
      if(usable){output[index]=value;onResult(value,index);}
      done++;onProgress(done,cleaned.length);
    }
  }
  try{for(const group of groups)await run(group);}
  catch(error){signal?.throwIfAborted();lastError=error;errors.push(String(error?.message??error));}
  signal?.throwIfAborted();
  if(!output.some(x=>x!==null)&&lastError)throw lastError;
  return {engine:'apertium',output,...(errors.length?{errors:[...new Set(errors)]}:{})};
}


// APy can silently fall back from an unavailable variant to the generic
// language. Check the exact advertised pair on the same endpoint first;
// never label generic Catalan or intermediate Spanish as Valencian.
const VALENCIAN_PAIRS=Object.freeze(['fra|spa','spa|cat_valencia']);
const marked=text=>/(?:^|[\s([{,;])[*#][\p{L}]/u.test(text??'');
const normalizeSpanish=value=>String(value??'').normalize('NFC').replace(/\s+/gu,' ').trim();
async function verifyValencianEndpoint(endpoint,{fetcher,signal,timeout,pairs:requiredPairs=VALENCIAN_PAIRS}){
 signal?.throwIfAborted();
 const controller=new AbortController(),cancel=()=>controller.abort(signal?.reason);
 signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
 const timer=setTimeout(()=>controller.abort(Error('No responde el inventario de lenguas.')),timeout);
 try{
   controller.signal.throwIfAborted();
   const response=await fetcher(endpoint.replace(/\/translate$/u,'/listPairs'),{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal,cache:'no-store'});
   if(!response.ok)throw Error('Apertium: HTTP '+response.status+'.');
   const data=await response.json();
   if(Number(data?.responseStatus)!==200||!Array.isArray(data.responseData))throw Error('Inventario no válido.');
   const pairs=new Set(data.responseData.map(p=>p.sourceLanguage+'|'+p.targetLanguage));
   if(!requiredPairs.every(p=>pairs.has(p)))throw Error('El modo valenciano exacto no está anunciado por Apertium.');
 }catch(error){signal?.throwIfAborted();throw error;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}
async function translateValencianAt(batch,endpoint,{signal,fetcher,timeout}){
 const options={signal,fetcher,timeout,endpoints:[endpoint]};
 const first=await translatePair(batch,{...options,pair:VALENCIAN_PAIRS[0]});
 const intermediate=first.output;
 const indices=intermediate.flatMap((value,i)=>usableTranslation(value)&&!marked(value)?[i]:[]);
 const output=Array(batch.length).fill(null),errors=[...(first.errors??[])];
 if(indices.length){
   // A translated fragment can be longer than the input. Preserve limits
   // and split it into smaller requests without reordering the fragments.
   const items=indices.map(i=>intermediate[i]);
   const groups=onlineGroups(items,normalizeSpanish);
   for(const group of groups){
     signal?.throwIfAborted();
     try{
       const result=await translatePair(group.map(p=>p.input),{...options,pair:VALENCIAN_PAIRS[1],normalize:normalizeSpanish});
       group.forEach((p,j)=>{output[indices[p.index]]=result.output[j]??null;});
       errors.push(...(result.errors??[]));
     }catch(error){signal?.throwIfAborted();errors.push(String(error?.message??error));}
   }
 }
 signal?.throwIfAborted();
 const states=intermediate.map((value,i)=>!usableTranslation(value)?'spanish-unavailable':marked(value)?'spanish-partial':!output[i]?'valencian-unavailable':marked(output[i])?'valencian-partial':'candidate');
 return {engine:'apertium-valencian-pivot',pairs:[...VALENCIAN_PAIRS],endpoint,intermediate,output,states,errors};
}


// Some public endpoints advertise a pair but fail at execution. If a
// complete batch fails at one endpoint, the other may be tried only after
// verifying BOTH exact pairs there. Never combine legs across servers or
// resend a batch that already returned usable Valencian output.
export async function translateValencianOnline(texts,{signal,fetcher=globalThis.fetch,timeout=20000}={}){
 const batch=translationBatch(texts),errors=[],attemptedEndpoints=[];
 let best=null;
 const options={signal,fetcher,timeout};
 const coverage=result=>result.intermediate.filter(usableTranslation).length;
 for(const endpoint of [APERTIUM_URL,APERTIUM_BETA_URL]){
   signal?.throwIfAborted();
   try{
     await verifyValencianEndpoint(endpoint,options);
     attemptedEndpoints.push(endpoint);
     const result=await translateValencianAt(batch,endpoint,options);
     errors.push(...result.errors.map(error=>new URL(endpoint).host+': '+error));
     if(result.output.some(usableTranslation)||!result.errors.length){
       return {...result,errors:[...new Set(errors)],attemptedEndpoints};
     }
     if(!best||coverage(result)>coverage(best))best=result;
   }catch(error){
     signal?.throwIfAborted();
     errors.push(new URL(endpoint).host+': '+String(error?.message??error));
   }
 }
 signal?.throwIfAborted();
 if(best)return {...best,errors:[...new Set(errors)],attemptedEndpoints};
 throw Error(errors.join(' | ')||'Modo valenciano no disponible.');
}

// A Spanish definition already supplied by Collatinus needs only one pair.
export async function translateSpanishValencianOnline(texts,{onlineConsent=false,signal,
  fetcher=globalThis.fetch,timeout=20000}={}){
  if(onlineConsent!==true)throw Error('Online translation requires explicit consent');
  const batch=translationBatch(texts),errors=[],pair=VALENCIAN_PAIRS[1];
  for(const endpoint of [APERTIUM_URL,APERTIUM_BETA_URL]){
    try{
      await verifyValencianEndpoint(endpoint,{fetcher,signal,timeout,pairs:[pair]});
      const result=await translatePair(batch,{pair,normalize:normalizeSpanish,endpoints:[endpoint],signal,fetcher,timeout});
      errors.push(...(result.errors??[]));
      const output=result.output.map(value=>marked(value)?null:value);
      if(output.some(Boolean))return {output,errors,pair,endpoint,verified:false};
    }catch(error){signal?.throwIfAborted();errors.push(String(error?.message??error));}
  }
  return {output:batch.map(()=>null),errors,pair,endpoint:null,verified:false};
}
