import {createLexiconCore} from './lexicon-core.mjs';
import {createLexiconParadigms} from './lexicon-paradigms.mjs';
import {createMorpheusReader} from './morpheus-reader.mjs';
import {normalizeWord,requireLanguage,correctEditorialSchoolCitation} from './lexicon-contract.mjs';
import {analyzeWords} from './portable-analysis.mjs';
import {candidateKey,dictionaryKey,glossKey} from './portable-identity.mjs';
import {greekCitationEvidence} from './portable-greek-citation.mjs';
import {translateSpanishValencianOnline} from './online-translation.mjs';
import {entryGlosses,translateGlosses} from './portable-glosses.mjs';
import {bergamotLocations,bergamotInstalled,installBergamot,removeBergamot,createBergamotApi} from './bergamot.mjs';

export const LEXICON_VERSION = '1.0.0';
export const LEXICON_SCHEMA = 'lexicon-classicum/1';

export function createLexiconClassicum(options = {}) {
  const core = createLexiconCore({...options, latinGeneration:true});
  const paradigms = createLexiconParadigms({...options,latinCall:core.latinParadigmCall});
  const morpheus = createMorpheusReader(options);

  const dictionarySource=language=>language==='la'?'Gaffiot 2016':'Bailly 2020 4.8';
  function dictionaryHit(hit,language){
    const row={...hit,language,source:dictionarySource(language)};
    return {...row,identity:dictionaryKey(row)};
  }
  async function readDictionaryStatus(language){
    try{return await core.dictionaryStatus(language);}
    catch(error){return {installed:false,available:false,error:String(error.message??error)};}
  }
  // Small, offline dictionary prefix search for host vocabulary pickers.
  // Never initializes morphology or installs/downloads a dictionary.
  async function suggest(queries,{language='la',limit=8}={}){
    requireLanguage(language);
    if(!Array.isArray(queries)||queries.length>24||queries.some(q=>typeof q!=='string'||!q.trim()||q.length>120)||!Number.isInteger(limit)||limit<1||limit>20)
      throw TypeError('Invalid suggestion request');
    const base={language,source:dictionarySource(language),hits:[]};
    if(!queries.length)return {...base,status:'empty',dictionary:null};
    const dictionary=await readDictionaryStatus(language);
    if(dictionary.error||dictionary.available===false)return {...base,status:'unavailable',dictionary};
    if(!dictionary.installed)return {...base,status:'not-installed',dictionary};
    try{
      const rows=await core.suggest(queries,{language,limit});
      if(!Array.isArray(rows))throw Error('Invalid suggestion response');
      const hits=rows.map(hit=>dictionaryHit(hit,language));
      return {...base,status:hits.length?'ok':'not-found',hits,dictionary};
    }catch(error){return {...base,status:'unavailable',dictionary:{...dictionary,available:false,error:String(error.message??error)}};}
  }
  async function search(query,{language='la',analyze=false}={}) {
    requireLanguage(language);
    if(typeof query!=='string'||!query.trim()||query.length>120)throw TypeError('Invalid lemma query');
    let state = await readDictionaryStatus(language);
    let lookup = {hits:[],exactCount:0,truncated:false};
    if(state.installed&&state.available!==false&&!state.error){
      try{lookup=await core.lookup(query,{language});}
      catch(error){state={...state,available:false,error:String(error.message??error)};}
    }
    let word;
    try { word = normalizeWord(query,language); } catch { /* Phrases and numbered heads are dictionary-only. */ }
    let analysis = null;
    const hits = new Map(lookup.hits.map(hit=>[hit.ordinal,hit]));
    if (word && (analyze || !lookup.exactCount)) {
      analysis = await core.analyze(word,{language,resolveDictionary:state.installed&&state.available!==false&&!state.error});
      for (const candidate of analysis.candidates) {
        for (const hit of candidate.dictionaryMatches) {
          if (!hits.has(hit.ordinal)) hits.set(hit.ordinal,{...hit,kind:'forma'});
        }
      }
    }
    const results = [...hits.values()];
    return {...lookup,language,source:dictionarySource(language),hits:results.slice(0,70).map(hit=>dictionaryHit(hit,language)),truncated:lookup.truncated||results.length>70,dictionary:state,analysis};
  }

  async function forCandidate(candidate,options = {}) {
    const original = await paradigms.forCandidate(candidate,options);
    // Morpheus rows correspond by query spelling, independently of identity.
    const generated = candidate.source==='Eulexis'&&candidate.lemmaStatus!=='decomposed'
      ? await morpheus.query(candidate.sourceId,options.generated).catch(error=>({status:'unavailable',error:error.message}))
      : null;
    const effective=await paradigms.effectiveForCandidate(candidate,options,original);
    return {original,generated,effective};
  }

  // Explicit candidate identity only. Existing readers and their decisions stay authoritative.
  function requireSchoolCandidate(candidate){
    if(candidate?.source!=='Collatinus'||candidate.lemmaStatus==='decomposed'||candidate.sourceId==null)
      throw TypeError('An original Collatinus candidate is required');
  }
  async function schoolCitation(candidate){
    requireSchoolCandidate(candidate);
    try{
      return correctEditorialSchoolCitation(await core.latinParadigmCall('latinParadigm',{sourceId:candidate.sourceId,schoolOnly:true}));
    }catch(error){
      return {source:'Collatinus',sourceId:String(candidate.sourceId),status:'unavailable',
        selected:null,certified:false,citation:null,error:String(error.message??error)};
    }
  }
  async function schoolCitations(candidates){
    if(!Array.isArray(candidates)||candidates.length>100)throw TypeError('Select at most 100 Collatinus candidates');
    candidates.forEach(requireSchoolCandidate);
    const ids=candidates.map(c=>String(c.sourceId));
    if(!ids.length)return [];
    try{
      const unique=[...new Set(ids)];
      const result=await core.latinParadigmCall('latinParadigms',{sourceIds:unique,schoolOnly:true});
      if(!Array.isArray(result)||result.length!==unique.length||result.some((r,i)=>r.sourceId!==unique[i]))throw Error('Invalid school citation batch');
      const map=new Map(result.map(r=>[r.sourceId,correctEditorialSchoolCitation(r)]));
      return ids.map(id=>map.get(id));
    }catch(error){return ids.map(sourceId=>({source:'Collatinus',sourceId,status:'unavailable',selected:null,certified:false,citation:null,error:String(error.message??error)}));}
  }
  async function greekCitation(candidate,{includeGenerated=false,dictionaryOrdinal=null}={}){
    if(candidate?.source!=='Eulexis')throw TypeError('An original Eulexis candidate is required');
    candidateKey(candidate);
    if(dictionaryOrdinal!==null&&(!Number.isInteger(dictionaryOrdinal)||
      !candidate.dictionaryMatches?.some(hit=>hit.ordinal===dictionaryOrdinal&&hit.source==='Bailly 2020 4.8')))
      throw TypeError('Explicit matching Bailly entry required');
    const original=await paradigms.forCandidate(candidate,{limit:1});
    let generated=null,dictionary=null,dictionaryError=null;
    if(includeGenerated&&candidate.lemmaStatus!=='decomposed'&&!String(candidate.sourceId).includes('|')){
      try{generated=await morpheus.query(candidate.sourceId,{limit:1});}
      catch(error){generated={status:'unavailable',error:String(error.message??error)};}
    }
    if(dictionaryOrdinal!==null){
      try{dictionary=await core.entry(dictionaryOrdinal,{language:'grc',meanings:false});}
      catch(error){dictionaryError=String(error.message??error);}
    }
    return {...greekCitationEvidence(candidate,{original,generated,dictionary}),dictionaryError};
  }
  async function glosses(ordinal,{language='la',includeExampleGlosses=false}={}){
    const entry=await core.entry(ordinal,{language,meanings:true});
    return entryGlosses(entry,{includeExampleGlosses});
  }
  const localTranslation=Object.freeze({locations:bergamotLocations(),status:bergamotInstalled,install:installBergamot,remove:removeBergamot,createApi:createBergamotApi});
  return Object.freeze({version:LEXICON_VERSION,schema:LEXICON_SCHEMA,core,paradigms,morpheus,search,suggest,forCandidate,schoolCitation,schoolCitations,greekCitation,identity:Object.freeze({candidateKey,dictionaryKey,glossKey}),glosses,translateGlosses,translateSpanishValencianOnline,localTranslation,
    analyzeWords:(words,opts)=>analyzeWords(core,words,opts),
    close(){core.close();paradigms.close();morpheus.close();}});
}
