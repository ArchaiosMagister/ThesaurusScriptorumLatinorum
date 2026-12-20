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
  // El shim de ventana cede 20 ms para pintar antes de cada llamada. El
  // worker ya tiene su propio hilo y conserva la cola serial y la espera ready.
  const paint=/await new Promise\(\(r\) => setTimeout\(r, 20\)\);/gu;
  if(shim.match(paint)?.length!==1)throw Error('Unexpected Collatinus paint hook');
  const isolated=shim.replace(paint,'').replace(needle,()=>"indexedDB.open("+JSON.stringify('lexicon-collatinus-fs:'+scope)+", 1)");
  // Preserve the pinned motor's actual per-form identifier, quantity-marked
  // surface and raw English tag alongside its existing Spanish description.
  const motor=new TextDecoder('utf-8',{fatal:true}).decode(files[3]);
  const tagNeedle='morphos, proper:';
  if(motor.split(tagNeedle).length!==2)throw Error('Unexpected Collatinus morphology adapter');
  const lemmaNeedle='trad: tr.text, lang: tr.lang, via: tr.via,';
  if(motor.split(lemmaNeedle).length!==2)throw Error('Unexpected Collatinus lemma adapter');
  let tagged=motor.replace(tagNeedle,()=> "morphos, gloss: globalThis.lexiconCollatinusGloss(c,a.originalLemma,X.shortGloss), readings: a.formes.map(f=>({morpho:f.morpho,forme:f.forme,enclitic:f.enclitique,tagId:f.m,tag:c.morphosEn[f.m-1]||''})), proper:").replace(lemmaNeedle,()=>lemmaNeedle+" originalLemma:l,");
  const paradigmNeedle="const api = {";
  if(tagged.split(paradigmNeedle).length!==2)throw Error('Unexpected native generation anchor');
  tagged=tagged.replace(paradigmNeedle,()=>"let paradigmIds=null,paradigmIrregs=null,paradigmIrregRows=null;\nfunction prepareParadigmIds(){\n const c=L();if(paradigmIds)return c;\n paradigmIds=new Map();paradigmIrregs=new Map();paradigmIrregRows=new Map();\n const add=l=>paradigmIds.set(l.uid,l);\n for(const l of c.lemmes.values())add(l);\n for(const rows of c.radicaux.values())for(const r of rows)add(r.lemme);\n for(const rows of c.irregs.values())for(const r of rows){add(r.lemme);let own=paradigmIrregRows.get(r.lemme);if(!own)paradigmIrregRows.set(r.lemme,own=[]);own.push(r);let tags=paradigmIrregs.get(r.lemme.uid);if(!tags)paradigmIrregs.set(r.lemme.uid,tags=new Set());for(const t of r.morphos)tags.add(t);}\n paradigmIds=new Map([...paradigmIds].sort((a,b)=>a[0]-b[0]));return c;\n}\nfunction paradigmSummary(l){return {sourceId:String(l.uid),rawLemma:l.grq,sourceKey:l.cle,model:l.modeleNom,partOfSpeech:l.pos,rawGrammar:l.indMorph,homograph:l.cle.match(/\\d+$/u)?.[0]??null};}\nfunction latinCatalogue({offset=0,limit=250}={}){\n prepareParadigmIds();if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>1000)throw Error('Invalid page');\n const rows=[...paradigmIds.values()].slice(offset,offset+limit).map(paradigmSummary);\n return {source:'Collatinus',total:paradigmIds.size,offset,rows,nextOffset:offset+limit<paradigmIds.size?offset+limit:null};\n}\n// Exact school citation logic from the pinned GeneradorExamenes host. Only\n// the key/function names and irregular lookup input are changed. Indexing the\n// lemma's own irregulars avoids scanning the entire irregular table per query.\nconst lexiconSchoolKey=value=>value.toLowerCase().normalize('NFD').replace(/\\p{M}/gu,'')\n .replace(/æ/g,'ae').replace(/œ/g,'oe').replace(/v/g,'u').replace(/j/g,'i');\nfunction lexiconSchoolCitation(core,lemma){\n const plain=value=>String(value||'').normalize('NFD').replace(/\\p{M}/gu,'').normalize('NFC');\n const head=plain(lemma.grq.split(',')[0]);\n const pos=lemma.pos||(/^v\\.$/u.test(lemma.indMorph)?'v':'');\n const models=[];\n for(let model=lemma.modele;model;model=model.pere)models.push(model.gr);\n const forms=(id,hint='')=>{\n  const values=new Map();\n  const add=(form,rank)=>{\n   const word=plain(form);\n   if(word)values.set(word,Math.max(rank,values.get(word)||0));\n  };\n  for(const endings of core.irregs.values())for(const ending of endings)\n   if(ending.lemme===lemma&&ending.morphos.includes(id))add(ending.grq,11);\n  if(!lemma.irrExcl.has(id))for(const ending of lemma.modele.des.get(id)||[])\n   for(const radical of lemma.radicaux.get(ending.numRad)||[])\n    add(radical.grq+ending.grq,ending.rarete);\n  const preferred=lexiconSchoolKey(plain(hint).trim().split(/\\s|\\//u)[0]);\n  const explicit=[...values.keys()].filter(word=>lexiconSchoolKey(word)===preferred);\n  if(explicit.length===1)return explicit[0];\n  const highest=Math.max(0,...values.values());\n  const standard=[...values].filter(([,rank])=>rank===highest);\n  return standard.map(([word])=>word).join(' / ');\n };\n const hints=plain(lemma.indMorph).split(',').map(value=>value.trim());\n if(pos.includes('v')){\n  const classes={amo:'1ª',do:'1ª',moneo:'2ª',lego:'3ª',capio:'mx.',audio:'4ª',\n   imitor:'1ª',uereor:'2ª',sequor:'3ª',patior:'mx.',morior:'mx.',potior:'4ª',\n   sum:'irr.',fero:'irr.',eo:'irr.',uolo:'irr.',nolo:'irr.',malo:'irr.',fio:'irr.',aio:'irr.',edo:'irr.'};\n  const key=lemma.cle.replace(/\\d+$/u,'');\n  const defective=/^(?:coepio|odi|memini|commemini|rememini|praecoepi)$/u.test(key);\n  const impersonal=!defective&&(/impers\\.|défectif utilisé seulement à la 3ème/u.test(lemma.indMorph)||\n   ['oporteo','paeniteo','piget','licet','libet','decet'].includes(key));\n  const deponent=models.some(model=>['imitor','uereor','sequor','patior','morior','potior'].includes(model));\n  // A standalone \"sum\" may be the printed suffix of the supine, not\n  // the auxiliary. Disambiguate only a bounded active signature with\n  // independent, exact native slot witnesses; retain all native variants.\n  const activeModel={amo:['as','are','1'],do:['as','are','1'],moneo:['es','ere','2'],lego:['is','ere','3'],dico:['is','ere','3'],capio:['is','ere','3'],facio:['is','ere','3'],audio:['is','ire','4']}[lemma.modeleNom];\n  let suffixEvidence=null;\n  if(activeModel&&!deponent&&!defective&&!impersonal&&hints.includes('sum')){\n   const fields=hints.slice();\n   if(['intr.','tr.'].includes(fields.at(-1)))fields.pop();\n   const [person,infinitive,klass]=activeModel;\n   let pair=null;\n   if(fields.length===4&&fields[0]===person&&fields[1]===infinitive)pair=fields.slice(2);\n   else if(fields.length===3&&[infinitive,klass].includes(fields[2]))pair=fields.slice(0,2);\n   else if(fields.length===2)pair=fields;\n   if(pair&&/^[\\p{Script=Latin}]*i$/u.test(pair[0])&&pair[1]==='sum'&&!hints.some(h=>/\\s+sum$/u.test(h))){\n    const native=id=>[...new Set([...X.formsOf(lemma,id)].map(plain))];\n    const presentWitness=native(121),perfectWitness=native(139),supineWitness=native(265);\n    const matches=(values,suffix)=>values.length>0&&values.every(v=>/^[\\p{Script=Latin}]+$/u.test(v)&&lexiconSchoolKey(v).endsWith(lexiconSchoolKey(suffix)));\n    if(presentWitness.some(v=>lexiconSchoolKey(v)===lexiconSchoolKey(head))&&matches(perfectWitness,pair[0])&&matches(supineWitness,'sum')){\n     suffixEvidence={kind:'standalone-supine-suffix',rawGrammar:lemma.indMorph,slots:{present:121,perfect:139,supine:265},perfect:perfectWitness,supine:supineWitness};\n    }\n   }\n  }\n  const compoundPerfect=deponent||(!suffixEvidence&&hints.some(value=>/\\bsum$/u.test(value)));\n  const noSupine=impersonal||models.some(model=>['sum','uolo','aio'].includes(model));\n  const conjugation=defective||key==='inquam'?'irr.':models.map(model=>classes[model]).find(Boolean);\n  const present=defective?'':(impersonal?forms(123,head):forms(121,head))||head;\n  const part=compoundPerfect?forms(deponent?375:303,head):'';\n  const perfect=part?part.split(' / ').map(form=>form+' sum').join(' / '):\n   compoundPerfect?'':suffixEvidence?suffixEvidence.perfect.join(' / '):forms(impersonal?141:139,hints[2]);\n  const supine=compoundPerfect||noSupine?'':suffixEvidence?suffixEvidence.supine.join(' / '):forms(265,hints[3]);\n  const suffix=conjugation?' ('+conjugation+')':'';\n  const lemmaHead=present||(defective?perfect:head)||head;\n  const complete=!!(conjugation&&(present||defective)&&\n    (perfect&&(supine||compoundPerfect||noSupine||defective)||models.includes('aio')||key==='inquam'));\n  const parts=[present,perfect,supine].filter(Boolean).join(', ');\n  const absent=(noSupine&&!compoundPerfect||defective&&!supine)&&parts?' –':'';\n  return {entry:(parts||lemmaHead)+absent+suffix,lemma:lemmaHead,short:lemmaHead+suffix,\n   shortComplete:!!(conjugation&&(present||defective)),category:'verb',complete,\n   ...(suffixEvidence?{notationEvidence:suffixEvidence}:{})};\n }\n if(pos.includes('n')){\n  const singular=forms(1,head);\n  const nominative=singular||forms(7,head)||head;\n  const genitive=singular?forms(4,hints[0]):forms(10,hints[0]);\n  const third=models.includes('miles')||models.includes('ciuis')||/is$/i.test(genitive);\n  const gender=hints.slice(1).join(', ').match(/^[mfn]\\.?(?:\\s+(?:y|o)\\s+[mfn]\\.?)?/i)?.[0]\n   ?.replace(/\\b([mfn])\\.?/gi,(_,value)=>value.toLowerCase()+'.');\n  const abbreviated=/^(?:ae|i|us|ei|orum|arum)$/i.test(hints[0])&&\n   genitive.split(' / ').every(value=>value.endsWith(hints[0]))?\n   '–'+hints[0]:genitive;\n  return {entry:[nominative,third?genitive:abbreviated].filter(Boolean).join(', ')+\n    (third&&gender?' ('+gender+')':''),\n   category:third?'third':'noun',complete:!!(genitive&&(!third||gender))};\n }\n if(/[ap]/.test(pos)){\n  const masculine=forms(13,head),feminine=forms(25,hints[0]),neuter=forms(37,hints[1]||hints[0]);\n  const oneEnding=pos.includes('a')&&models.includes('fortis')&&/^[a-z]+is$/i.test(hints[0])&&\n   masculine===head&&feminine===head;\n  // School display only; use the native adjective class and singular slots.\n  // The fortis model can generate a spurious neuter for one-ending adjectives.\n  // Its original grammatical field must corroborate the genitive in that case.\n  if(pos==='a'&&models.includes('fortis')&&masculine===head&&feminine===head&&\n     /^[\\p{Script=Latin}]+$/u.test(head)&&\n     !hints.some(h=>/^[mfn]\\.(?:\\s|$)/iu.test(h))){\n   const genitives=[forms(16,hints[0]),forms(28,hints[0]),forms(40,hints[0])];\n   const genitive=genitives[0];\n   const sharedGenitive=genitive&&genitives.every(value=>value===genitive)&&\n    genitive.split(' / ').every(value=>/^[\\p{Script=Latin}]+is$/iu.test(value));\n   const neuterHint=hints[1]?.match(/^([a-z]+e|e)(?:[.\\s]|$)/iu)?.[1];\n   const exactTwoEnding=hints[0]==='e'||(neuterHint&&head.endsWith(hints[0])&&neuter.endsWith(neuterHint));\n   if(sharedGenitive&&exactTwoEnding&&/is$/iu.test(head)&&\n      neuter===head.slice(0,-2)+'e'&&genitive===head){\n    return {entry:head+', –e',category:'genders',adjectiveEndings:2,complete:true};\n   }\n   const genitiveHint=hints[0].match(/(?:^|\\s)([a-z]+is)$/iu)?.[1];\n   const supportedGenitive=sharedGenitive&&genitive!==head&&genitiveHint&&\n    genitive.split(' / ').some(value=>value.toLowerCase().endsWith(genitiveHint.toLowerCase()));\n   const explicitGenitive=oneEnding&&supportedGenitive&&!neuterHint;\n   if(supportedGenitive&&(neuter===head||explicitGenitive)){\n    return {entry:head+', '+genitive,category:'genders',adjectiveEndings:1,complete:true};\n   }\n  }\n  const personal=pos.includes('p')&&models.some(model=>['ego','tu','nos','uos','se'].includes(model));\n  if(personal)return {entry:head+' (pron.)',complete:true};\n  const genders=[masculine||forms(19,head)||head,feminine||forms(31,hints[0]),\n   oneEnding?head:neuter||forms(43,hints[1]||hints[0])];\n  return {entry:genders.filter(Boolean).join(', ')+(pos.includes('p')?' (pron.)':''),\n   category:'genders',complete:genders.every(Boolean)};\n }\n return {entry:plain(lemma.grq),complete:true};\n}\nfunction latinParadigm({sourceId,schoolOnly=false}){\n const c=prepareParadigmIds(),id=String(sourceId??'');if(!/^[1-9]\\d*$/u.test(id)||!Number.isSafeInteger(Number(id)))throw Error('Invalid original Collatinus ID');\n const l=paradigmIds.get(Number(id)),base={source:'Collatinus',sourceId:id,selected:null,certified:false,evidence:'engine-generated'};\n if(!l)return {...base,status:'not-found'};\n if(schoolOnly){\n   const evidence='engine-generated-school-format';\n   try{\n     if(!l.modele&&/[vnap]/u.test(l.pos??''))return {...base,...paradigmSummary(l),status:'incomplete',evidence,citation:null};\n     const citation=lexiconSchoolCitation({irregs:new Map([[l.uid,paradigmIrregRows.get(l)??[]]])},l);\n     return {...base,...paradigmSummary(l),status:citation.complete?'candidate':'incomplete',evidence,citation};\n   }catch(error){return {...base,...paradigmSummary(l),status:'unavailable',evidence,citation:null,error:String(error.message??error)};}\n }\n const ids=new Set([...(l.modele?.morphos()??[]),...(paradigmIrregs.get(l.uid)??[])]),readings=[];\n for(const tagId of [...ids].sort((a,b)=>a-b))for(const surface of new Set(X.formsOf(l,tagId)))readings.push({surface,sourceTagId:tagId,sourceTag:c.morphosEn[tagId-1]??null,raw:c.morphos[tagId-1]??null,evidence:'engine-generated',certified:false});\n return {...base,...paradigmSummary(l),status:readings.length?'ok':'no-readings',readings,total:readings.length};\n}\nfunction latinParadigms({sourceIds,schoolOnly=false}){if(!Array.isArray(sourceIds)||sourceIds.length>100)throw Error('Maximum 100 identities');return sourceIds.map(sourceId=>latinParadigm({sourceId,schoolOnly}));}\nconst api = {\n  latinCatalogue, latinParadigm, latinParadigms,");
  const urls=files.map((bytes,i)=>URL.createObjectURL(new Blob([i===2?isolated:i===3?tagged:bytes],{type:'text/javascript'})));
  try{importScripts(...urls);await self.api.call('warm');engineReady=true;}
  finally{urls.forEach(url=>URL.revokeObjectURL(url));}
}
async function loadLocal(){
  if(engineReady)return;
  let cache=null;
  try{
    cache=await caches.open(ENGINE_CACHE);
    if(await cache.match(marker)){
      const local=await Promise.all(assets.map(async ([name])=>{
        const hit=await cache.match(base+name);if(!hit)throw Error('Caché incompleta');
        return hit.arrayBuffer();
      }));
      await boot(local);
      return;
    }
  }catch(error){
    if(engineAttempted)throw error;
    if(cache)try{await cache.delete(marker);}catch{}
  }
  const files=await Promise.all(assets.map(async ([name])=>{
    const response=await fetch(base+name,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(40000)});
    if(!response.ok)throw Error('No se pudo descargar '+name+' (HTTP '+response.status+').');
    return response.arrayBuffer();
  }));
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
  if(method==='warm'){await loadLocal();return true;}
  if(method==='latinCatalogue'||method==='latinParadigm'||method==='latinParadigms'){await loadLocal();return self.api.call(method,args);}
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
