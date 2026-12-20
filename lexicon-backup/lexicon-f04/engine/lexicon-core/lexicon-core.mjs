import {CORE_VERSION,CORE_SCHEMA,requireLanguage,normalizeWord,normalizeEngineCandidates,makeAnalysis,dictionaryLemma,needsDocumentedLatinSupplement,documentedLatinVariantQuery,supplementDocumentedLatinForms,principalSupplementRequests,supplementPrincipalReadings} from './lexicon-contract.mjs';
import {compoundProposals} from './lexicon-compounds-rho.mjs';
import {entryEvidence} from './lexicon-entry-evidence.mjs';
export {CORE_VERSION,CORE_SCHEMA} from './lexicon-contract.mjs';
const FILES=Object.freeze({latin:'morph-worker.js',greek:'eulexis-worker.mjs',gaffiot:'dictionary-worker.mjs',bailly:'bailly-worker.mjs'});
function errorText(e){return String(e?.message??e);}
function connect(worker,timeoutMs){
  let seq=0,dead=false;
  const pending=new Map();
  function close(reason='Lexicon worker closed'){
    if(dead)return;dead=true;worker.terminate();
    for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(reason));}pending.clear();
  }
  worker.addEventListener('message',({data})=>{
    const p=pending.get(data?.id);if(!p)return;
    pending.delete(data.id);clearTimeout(p.timer);
    data.error?p.reject(Error(data.error)):p.resolve(data.result);
  });
  worker.addEventListener('error',()=>close('Lexicon worker failed'));
  worker.addEventListener('messageerror',()=>close('Lexicon worker message failed'));
  return {get dead(){return dead;},close,call(method,args={}){
    if(dead)return Promise.reject(Error('Lexicon worker closed'));
    return new Promise((resolve,reject)=>{
      const id=++seq,timer=setTimeout(()=>close('Lexicon worker timeout'),timeoutMs);
      pending.set(id,{resolve,reject,timer});
      try{worker.postMessage({id,method,args});}catch(e){pending.delete(id);clearTimeout(timer);reject(e);}
    });
  }};
}
export function createLexiconCore({workerFactory=(url,options)=>new Worker(url,options),timeoutMs=180000,latinGeneration=false}={}){
  if(typeof workerFactory!=='function'||!Number.isFinite(timeoutMs)||timeoutMs<=0)throw TypeError('Invalid Lexicon Core configuration');
  const workers=new Map();let closed=false;
  const check=()=>{if(closed)throw Error('Lexicon Core closed');};
  function rpc(which,method,args={}){
    check();
    let w=workers.get(which);
    if(!w||w.dead){
      const file=which==='latin'&&latinGeneration?'latin-paradigms-worker.js':FILES[which];
      w=connect(workerFactory(new URL('./'+file,import.meta.url),file.endsWith('.mjs')?{type:'module'}:{}),timeoutMs);
      workers.set(which,w);
    }
    return w.call(method,args);
  }
  const engine=language=>requireLanguage(language)==='la'?'latin':'greek';
  const dictionary=language=>requireLanguage(language)==='la'?'gaffiot':'bailly';
  function dictionaryQueries(language,candidate){
    const queries=candidate.lemmaStatus==='decomposed'?compoundProposals(candidate.baseLemma,candidate.prefixes):[dictionaryLemma(candidate.lemma,language)];
    return [...new Set(queries.filter(Boolean))];
  }
  function dictionaryMatches(language,candidate,queries,results){
    const decomposed=candidate.lemmaStatus==='decomposed';
    const matches=new Map();
    for(const query of queries){
      for(const hit of results.get(query).hits){
        if(!matches.has(hit.ordinal))matches.set(hit.ordinal,{ordinal:hit.ordinal,head:hit.head,source:language==='la'?'Gaffiot 2016':'Bailly 2020 4.8',kind:hit.kind,via:[]});
        matches.get(hit.ordinal).via.push(query);
      }
    }
    return {...candidate,dictionaryMatches:[...matches.values()],dictionaryStatus:matches.size?(decomposed?'compound-candidates':'matched'):(decomposed?'compound-unresolved':'not-found')};
  }
  async function enrich(language,candidates){
    try{
      const s=await dictionaryStatus(language);
      if(!s.installed)return candidates.map(c=>({...c,dictionaryStatus:'not-installed'}));
      const byCandidate=candidates.map(c=>dictionaryQueries(language,c));
      const queries=[...new Set(byCandidate.flat())],results=new Map();
      for(let offset=0;offset<queries.length;offset+=128){
        const batch=queries.slice(offset,offset+128);
        const found=await lookupMany(batch,{language});
        batch.forEach((query,index)=>results.set(query,found[index]));
      }
      return candidates.map((candidate,index)=>dictionaryMatches(language,candidate,byCandidate[index],results));
    }catch(error){return candidates.map(c=>({...c,dictionaryStatus:'unavailable',dictionaryError:errorText(error)}));}
  }
  async function documentedLatinVariant(query){
    try{return normalizeEngineCandidates('la',await rpc('latin','analyze',{query:documentedLatinVariantQuery(query)}));}catch{return [];}
  }
  // A full paradigm and exact native head anchor are needed only for a
  // documented corrected prefix, never for ordinary words. Cache within a
  // batch; unavailable evidence cannot manufacture a lexical identity.
  async function editorialPrincipalCandidates(word,language,candidates,cache=new Map()){
    if(!latinGeneration)return candidates;
    for(const request of principalSupplementRequests(language,word)){
      if(!cache.has(request.sourceId))cache.set(request.sourceId,(async()=>{
        try{
          const [original,raw]=await Promise.all([rpc('latin','latinParadigm',{sourceId:request.sourceId}),rpc('latin','analyze',{query:request.anchorQuery??request.lemma})]);
          return {original,anchors:normalizeEngineCandidates('la',raw)};
        }catch{return null;}
      })());
      const proof=await cache.get(request.sourceId);
      if(proof){try{candidates=supplementPrincipalReadings(word,candidates,proof.original,proof.anchors);}catch{/* Invalid editorial proof cannot erase a native result. */}}
    }
    return candidates;
  }
  async function makeResult(word,language,notation,raw,resolveDictionary){
    let candidates=normalizeEngineCandidates(language,raw);
    if(needsDocumentedLatinSupplement(language,word,candidates))candidates=supplementDocumentedLatinForms(word,candidates,await documentedLatinVariant(word));
    candidates=await editorialPrincipalCandidates(word,language,candidates);
    if(resolveDictionary&&candidates.length)candidates=await enrich(language,candidates);
    return makeAnalysis({language,word,notation,candidates});
  }
  async function analyze(word,{language='la',notation='unicode',resolveDictionary=false}={}){
    check();const q=normalizeWord(word,language,notation);
    try{return await makeResult(q,language,notation,await rpc(engine(language),'analyze',{query:q}),resolveDictionary);}
    catch(error){return makeAnalysis({language,word:q,notation,status:'unavailable',error:errorText(error)});}
  }
  async function analyzeMany(words,{language='la',notation='unicode',resolveDictionary=false}={}){
    check();requireLanguage(language);
    if(!Array.isArray(words)||words.length>500)throw TypeError('Expected at most 500 words');
    const queries=words.map(w=>normalizeWord(w,language,notation));
    const unique=[...new Set(queries)],results=new Map();
    // Bound a worker request; preserve duplicate input order and all ambiguity.
    for(let i=0;i<unique.length;i+=64){
      const batch=unique.slice(i,i+64);
      try{
        const raw=await rpc(engine(language),'analyzeMany',{queries:batch});
        if(!Array.isArray(raw)||raw.length!==batch.length)throw Error('Invalid batch response');
        let lists=raw.map(item=>item.error?[]:normalizeEngineCandidates(language,item.result));
        if(batch.some((q,j)=>!raw[j].error&&needsDocumentedLatinSupplement(language,q,lists[j]))){
          const variantCache=new Map();
          for(let j=0;j<batch.length;j++){
            const q=batch[j];
            if(raw[j].error||!needsDocumentedLatinSupplement(language,q,lists[j]))continue;
            const variant=documentedLatinVariantQuery(q),existing=batch.indexOf(variant);
            if(!variantCache.has(variant))variantCache.set(variant,existing>=0&&!raw[existing].error?lists[existing]:await documentedLatinVariant(q));
            lists[j]=supplementDocumentedLatinForms(q,lists[j],variantCache.get(variant));
          }
        }
        if(latinGeneration&&language==='la'){
          const principalCache=new Map();
          for(let j=0;j<batch.length;j++)if(!raw[j].error)lists[j]=await editorialPrincipalCandidates(batch[j],language,lists[j],principalCache);
        }
        const all=lists.flat();
        const resolved=resolveDictionary&&all.length?await enrich(language,all):all;
        let start=0;
        for(let j=0;j<batch.length;j++){
          const item=raw[j],q=batch[j],end=start+lists[j].length;
          results.set(q,makeAnalysis({language,word:q,notation,status:item.error?'unavailable':'ok',error:item.error??null,candidates:resolved.slice(start,end)}));
          start=end;
        }
      }catch(error){for(const q of batch)results.set(q,makeAnalysis({language,word:q,notation,status:'unavailable',error:errorText(error)}));}
    }
    return queries.map(q=>results.get(q));
  }
  async function status(language){
    check();requireLanguage(language);
    const safe=async(p)=>{try{return await p;}catch(error){return {installed:false,error:errorText(error)};}};
    const [morphology,lexicon]=await Promise.all([safe(morphologyStatus(language)),safe(dictionaryStatus(language))]);
    return {schema:CORE_SCHEMA,version:CORE_VERSION,language,morphology,lexicon};
  }
  const morphologyStatus=language=>rpc(engine(language),'status');
  const dictionaryStatus=language=>rpc(dictionary(language),'status');
  async function installMorphology(language,{file}={}){
    check();requireLanguage(language);
    return language==='la'?rpc('latin','install'):rpc('greek','import',{file});
  }
  async function installDictionary(language,{file,download=false}={}){
    check();requireLanguage(language);
    if(download){if(language!=='la'||file)throw TypeError('Only explicit Gaffiot download is supported');return rpc('gaffiot','download');}
    if(!file)throw TypeError('Select a local dictionary file');
    return rpc(dictionary(language),'import',{file});
  }
  async function lookup(query,{language='la',exactOnly=true,candidates=[]}={}){
    check();requireLanguage(language);
    if(typeof query!=='string'||!query.trim()||query.length>120)throw TypeError('Invalid lemma query');
    const result=await rpc(dictionary(language),'search',{query:query.trim(),exactOnly,candidates});
    return {...result,language,source:language==='la'?'Gaffiot 2016':'Bailly 2020 4.8'};
  }
  async function lookupMany(queries,{language='la'}={}){
    check();requireLanguage(language);
    if(!Array.isArray(queries)||queries.length>128||queries.some(q=>typeof q!=='string'||!q.trim()||q.length>120))throw TypeError('Expected at most 128 lemma queries');
    return queries.length?rpc(dictionary(language),'searchMany',{queries:queries.map(query=>query.trim())}):[];
  }
  async function readEntry(ordinal,{language='la'}={}){
    check();requireLanguage(language);if(!Number.isInteger(ordinal)||ordinal<0)throw TypeError('Invalid dictionary ordinal');
    return rpc(dictionary(language),'entry',{ordinal});
  }
  async function suggest(queries,{language='la',limit=8}={}){
    check();requireLanguage(language);
    if(!Array.isArray(queries)||queries.length>24||queries.some(q=>typeof q!=='string'||!q.trim()||q.length>120)||!Number.isInteger(limit)||limit<1||limit>20)throw TypeError('Invalid suggestion request');
    return queries.length?rpc(dictionary(language),'suggest',{queries,limit}):[];
  }
  async function entry(ordinal,{language='la',meanings=false}={}){
    const raw=await readEntry(ordinal,{language});
    return {...entryEvidence(language,raw,{meanings}),ordinal};
  }
  return Object.freeze({version:CORE_VERSION,schema:CORE_SCHEMA,status,morphologyStatus,dictionaryStatus,installMorphology,installDictionary,analyze,analyzeMany,lookup,lookupMany,suggest,readEntry,entry,
    warmLatin:()=>latinGeneration?rpc('latin','warm'):installMorphology('la'),
    analyzeRaw(query,{language='la'}={}){return rpc(engine(language),'analyze',{query:normalizeWord(query,language)});},
    analyzeLatinContext(text){
      if(typeof text!=='string'||text.length>8000)throw TypeError('Invalid Latin context');
      return rpc('latin','analyzeLatinContext',{text});
    },
    indexLatinPages:texts=>rpc('gaffiot','indexPages',{texts}),
    latinParadigmCall(method,args){
      if(!latinGeneration||!['status','latinCatalogue','latinParadigm','latinParadigms'].includes(method))throw Error('Latin generation not enabled');
      return rpc('latin',method,args);
    },
    close(){if(closed)return;closed=true;for(const w of workers.values())w.close();workers.clear();}});
}
