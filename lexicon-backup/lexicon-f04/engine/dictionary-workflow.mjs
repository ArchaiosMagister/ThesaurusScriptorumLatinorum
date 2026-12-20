// F03: explicit source-backed dictionary workflow, with no writes or network.
import {dictionaryLemma,requireLanguage} from './lexicon-core/lexicon-contract.mjs';
import {dictionaryKey,glossKey} from './lexicon-core/portable-identity.mjs';
import {makeSenseReference,parseSenseReference} from './lexicon-core/experimental/corrections/migration-identities.mjs';
const flags={selected:null,certified:false,requiresConfirmation:true};
const authority=l=>l==='la'?'Gaffiot 2016':'Bailly 2020 4.8';
function localeKey(locale){if(locale==='es')return 'es';if(locale==='va')return 'ca-valencia';throw TypeError('Invalid locale');}
const requested=x=>{if(x!==true)throw Error('Explicit dictionary consultation required');};
const err=e=>String(e?.message??e);
export function createDictionaryWorkflow({engine,journal,corrections,lookup}){
 const status=async l=>{requireLanguage(l);try{const s=await engine.core.dictionaryStatus(l);return {...s,status:s.error||s.available===false?'unavailable':s.installed?'installed':'not-installed'};}catch(e){return {status:'unavailable',installed:false,error:err(e)};}};
 const base=(language,locale)=>({language,locale,authority:authority(language),...flags});
 async function candidates(input,{language='la',locale='es',requested:consent=false}={}){
  requireLanguage(language);localeKey(locale);requested(consent);const s=await status(language),b=base(language,locale);if(s.status!=='installed')return {...b,status:s.status,hits:[],dictionary:s};
  const a=await lookup(input,{language,locale,citations:false});
  const byQuery=new Map();for(const c of a.candidates){if(c.lemmaStatus!=='engine-attested')continue;const q=dictionaryLemma(c.lemma,language);if(!q)continue;const list=byQuery.get(q)??[];list.push(c.key);byQuery.set(q,list);}
  const queries=[...byQuery.keys()],hits=new Map();let truncated=false;
  try{for(let i=0;i<queries.length;i+=128){const chunk=queries.slice(i,i+128),result=await engine.core.lookupMany(chunk,{language});if(!Array.isArray(result)||result.length!==chunk.length)throw Error('Invalid dictionary batch');for(let j=0;j<chunk.length;j++){const row=result[j];if(!Array.isArray(row.hits))throw Error('Invalid dictionary hits');truncated||=Boolean(row.truncated);for(const h of row.hits){const identity=dictionaryKey({authority:authority(language),ordinal:h.ordinal,language}),item=hits.get(identity)??{...h,identity,relations:[],...flags};for(const candidateKey of byQuery.get(chunk[j]))item.relations.push({candidateKey,query:chunk[j],relation:'head-match-proposal',...flags});hits.set(identity,item);}}}
  }catch(e){return {...b,status:'unavailable',hits:[],dictionary:s,error:err(e),analysisStatus:a.status};}
  return {...b,status:hits.size?'proposals':'not-found',hits:[...hits.values()],truncated,dictionary:s,analysisStatus:a.status,audit:a.audit??[]};
 }
 async function consult({ordinal,language='la',locale='es',requested:consent=false}={}){
  requireLanguage(language);localeKey(locale);requested(consent);const identity=dictionaryKey({authority:authority(language),ordinal,language}),b=base(language,locale),s=await status(language);if(s.status!=='installed')return {...b,identity,ordinal,status:s.status,senses:[],dictionary:s};
  let records;try{records=await engine.glosses(ordinal,{language});}catch(e){return {...b,identity,ordinal,status:'unavailable',senses:[],dictionary:s,error:err(e)};}
  const j=await journal(),senses=await Promise.all(records.map(async record=>{if(record.ordinal!==ordinal||record.language!==language||record.authority!==authority(language))throw Error('Dictionary sense identity mismatch');const senseRef=await makeSenseReference(glossKey(record));return {...record,senseRef,corrections:corrections(j,senseRef,language,locale,'sense'),...flags};}));
  return {...b,identity,ordinal,status:senses.length?'ok':'no-translatable-senses',senses,dictionary:s,journalStatus:j.status,corrections:corrections(j,identity,language,locale,'lemma')};
 }
 function choose(consulted,refs){if(!Array.isArray(refs)||!refs.length||refs.length>120||new Set(refs).size!==refs.length||refs.some(ref=>!parseSenseReference(ref)))throw TypeError('Select exact source senses');if(consulted.status!=='ok')throw Error('Dictionary senses unavailable: '+consulted.status);return refs.map(ref=>{const selected=consulted.senses.filter(s=>s.senseRef===ref);if(selected.length!==1)throw Error('Source sense changed or belongs to a different article');return selected[0];});}
 async function translate({ordinal,language='la',locale='es',senseRefs,requested:consent=false,localApi,signal,verbContext=false}={}){
  requested(consent);localeKey(locale);requireLanguage(language);if(!localApi?.create)throw Error('Explicit installed local provider required');if(typeof verbContext!=='boolean'||verbContext&&locale!=='es')throw TypeError('Invalid verb context request');signal?.throwIfAborted();
  const c=await consult({ordinal,language,locale,requested:true}),selected=choose(c,senseRefs);signal?.throwIfAborted();
  // The original translator uses the nativeApi slot for targets other than ES.
  // Valencian output of a Catalan provider is a proposal, never normative.
  const result=await engine.translateGlosses(selected,{mode:'local',...(locale==='es'?{localApi}:{nativeApi:localApi}),targetLanguage:locale==='va'?'ca-ES-valencia':'es',signal,verbContext});
  if(!Array.isArray(result.items)||result.items.length!==selected.length)throw Error('Translation result mismatch');
  const items=result.items.map((row,i)=>{const s=selected[i];if(glossKey(row)!==glossKey(s))throw Error('Translation changed source sense');const candidate=row.status==='candidate'&&typeof row.translated==='string'&&row.translated.trim()?row.translated:null;return {...row,senseRef:s.senseRef,locale,proposal:candidate,reviewRequired:true,...flags};});
  return {...result,items,language,locale,identity:c.identity,ordinal,status:items.every(x=>x.proposal)?'proposals':items.some(x=>x.proposal)?'partial':'pending',...flags};
 }
 // Draft only: the host's transactional journal makes the actual explicit
 // confirmation, checks expected heads, and resolves conflicts separately.
 async function draftCorrection({ordinal,language='la',locale='es',senseRef,value,requested:consent=false}={}){
  requested(consent);const targetLocale=localeKey(locale);if(typeof value!=='string'||!value.trim()||value.length>4096)throw TypeError('Invalid teacher translation');const c=await consult({ordinal,language,locale,requested:true}),[s]=choose(c,[senseRef]);if(c.journalStatus!=='ok')throw Error('Shared correction journal unavailable');const record={language,kind:'sense',targetId:s.senseRef,field:'translation',locale:targetLocale};const rows=s.corrections.filter(x=>x.record?.field==='translation'&&x.record?.locale===targetLocale);if(rows.length>1)throw Error('Multiple journal records for same correction');const old=rows[0];return {record,value:value.trim(),operation:'set',expectedHeads:old?.heads??[],state:old?.state??'absent',alternatives:old?.alternatives??[],requiresConflictResolution:old?.state==='conflict',...flags};
 }
 return Object.freeze({status,candidates,consult,translate,draftCorrection});
}
