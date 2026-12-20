/* Collatinus on demand, automatically for unmatched words. Verified local cache survives worker restarts. */
const base=new URL('./vendor/collatinus/',self.location.href).href;
const assets=[
  ['datos.js',9206101,'377828e406db28d3defd9a578a74aaec49c5c0dc'],
  ['incluidos.js',2058669,'911518ebdc1a3a236bdb6a548d497e5a9a4048c7'],
  ['shim.js',7741,'23c94d691337d50a420e8cf5d3c5b64a5bc8139d'],
  ['motor.js',75456,'7985143ca8cc5480ebac752db6ab1df9aa1e85ea']
];
importScripts(new URL('./collatinus-gloss.js',self.location.href).href);
const scope=new URL('.',self.location.href).pathname;
const ENGINE_CACHE='lexicon-classicum-collatinus-377828e4'+(scope.endsWith('/lexicon-core/')?':'+scope:'');
const marker=new URL('installed-377828e4',base).href;
let engineReady=false,engineAttempted=false,tail=Promise.resolve();
async function hash(bytes){
  const p=new TextEncoder().encode('blob '+bytes.byteLength+'\0'),a=new Uint8Array(p.length+bytes.byteLength);
  a.set(p);a.set(new Uint8Array(bytes),p.length);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',a)),x=>x.toString(16).padStart(2,'0')).join('');
}
async function verified(files){
  if(!Array.isArray(files)||files.length!==assets.length)throw Error('Motor incompleto.');
  for(let i=0;i<assets.length;i++)if(!(files[i] instanceof ArrayBuffer)||files[i].byteLength!==assets[i][1]||await hash(files[i])!==assets[i][2])throw Error('Huella incorrecta: '+assets[i][0]);
}
async function boot(files){
  if(engineReady)return;
  if(engineAttempted)throw Error('Reabre la aplicación para reintentar el arranque.');
  await verified(files);engineAttempted=true;
  self.window=self;
  // The pinned shim belongs to Examinator. Isolate its otherwise shared
  // IndexedDB name without changing the verified upstream blob on disk.
  const shim=new TextDecoder('utf-8',{fatal:true}).decode(files[2]);
  const needle="indexedDB.open('examinator', 1)";
  if(shim.split(needle).length!==2)throw Error('Unexpected Collatinus shim');
  const isolated=shim.replace(needle,()=>"indexedDB.open("+JSON.stringify('lexicon-collatinus-fs:'+scope)+", 1)");
  // Preserve the pinned motor's actual per-form identifier, quantity-marked
  // surface and raw English tag alongside its existing Spanish description.
  const motor=new TextDecoder('utf-8',{fatal:true}).decode(files[3]);
  const tagNeedle='morphos, proper:';
  if(motor.split(tagNeedle).length!==2)throw Error('Unexpected Collatinus morphology adapter');
  const lemmaNeedle='trad: tr.text, lang: tr.lang, via: tr.via,';
  if(motor.split(lemmaNeedle).length!==2)throw Error('Unexpected Collatinus lemma adapter');
  const tagged=motor.replace(tagNeedle,()=> "morphos, gloss: globalThis.lexiconCollatinusGloss(c,a.originalLemma,X.shortGloss), readings: a.formes.map(f=>({morpho:f.morpho,forme:f.forme,enclitic:f.enclitique,tagId:f.m,tag:c.morphosEn[f.m-1]||''})), proper:").replace(lemmaNeedle,()=>lemmaNeedle+" originalLemma:l,");
  const urls=files.map((bytes,i)=>URL.createObjectURL(new Blob([i===2?isolated:i===3?tagged:bytes],{type:'text/javascript'})));
  try{importScripts(...urls);await self.api.call('warm');engineReady=true;}
  finally{urls.forEach(url=>URL.revokeObjectURL(url));}
}
async function loadLocal(){
  if(engineReady)return;
  let cache=null,files=null;
  try{
    cache=await caches.open(ENGINE_CACHE);
    if(await cache.match(marker)){
      const local=[];
      for(const [name] of assets){
        const hit=await cache.match(base+name);if(!hit)throw Error('Caché incompleta');
        local.push(await hit.arrayBuffer());
      }
      await verified(local);files=local;
    }
  }catch{if(cache)try{await cache.delete(marker);}catch{}}
  if(files){await boot(files);return;}
  files=[];
  for(const [name] of assets){
    const response=await fetch(base+name,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(40000)});
    if(!response.ok)throw Error('No se pudo descargar '+name+' (HTTP '+response.status+').');
    files.push(await response.arrayBuffer());
  }
  await boot(files);
  // Only a completely verified and successfully initialized engine gets a marker.
  if(cache)try{
    await cache.delete(marker);
    for(let i=0;i<assets.length;i++)await cache.put(base+assets[i][0],new Response(files[i],{headers:{'Content-Type':'text/javascript'}}));
    await cache.put(marker,new Response('verified'));
  }catch{try{await cache.delete(marker);}catch{}}
}
async function analyzeWord(query){
    const text=String(query??'').normalize('NFC').replaceAll('æ','ae').replaceAll('œ','oe').replaceAll('Æ','Ae').replaceAll('Œ','Oe');
    if(text.length>120||!/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u.test(text))return [];
    await loadLocal();
    const tokens=await self.api.call('analyze',{text,noModel:true});
    if(!Array.isArray(tokens)||tokens.length!==1)return [];
    return (tokens[0].cands??[]).filter(c=>typeof c.lemma==='string').map(c=>({lemma:c.lemma,sourceId:c.lid??null,gloss:c.gloss??null,morphos:c.morphos??[],readings:c.readings??[],pos:c.pos??'',categories:c.cats??[]}));
}
async function status(){
  try{
    const cache=await caches.open(ENGINE_CACHE);
    if(!await cache.match(marker))return {installed:false,ready:engineReady};
    const files=[];for(const [name] of assets){const hit=await cache.match(base+name);if(!hit)return {installed:false,ready:engineReady};files.push(await hit.arrayBuffer());}
    await verified(files);return {installed:true,ready:engineReady};
  }catch{return {installed:false,ready:engineReady};}
}
async function handle(method,args){
  if(method==='status')return status();
  if(method==='install'){await loadLocal();return status();}
  if(method==='analyzeLatinContext'){
    const text=args.text;
    if(typeof text!=='string'||text.length>8000)throw Error('Invalid Latin context');
    await loadLocal();
    const tokens=await self.api.call('analyze',{text,noModel:false});
    return tokens.map(t=>({start:t.s,end:t.e,exact:t.w,selected:t.sel?{sourceId:String(t.sel.lid),morphology:t.sel.morpho}:null}));
  }
  if(method==='analyze')return analyzeWord(args.query);
  if(method==='analyzeMany'){
    if(!Array.isArray(args.queries)||args.queries.length>64)throw Error('Invalid batch');
    await loadLocal();
    const out=[];for(const q of args.queries){try{out.push({result:await analyzeWord(q)});}catch(e){out.push({error:String(e.message??e)});}}
    return out;
  }
  throw Error('Operación no reconocida.');
}
self.addEventListener('message',({data:{id,method,args={}}})=>{tail=tail.then(async()=>{try{self.postMessage({id,result:await handle(method,args)});}catch(error){self.postMessage({id,error:String(error.message??error)});}});});
