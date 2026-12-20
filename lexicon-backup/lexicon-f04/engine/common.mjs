import {prepareSupport} from './respaldo.mjs';
import {legacyValencianList} from './teacher-general.mjs';
import {createLexiconClassicum} from './lexicon-core/lexicon-classicum.mjs';
import {normalizeEngineCandidates,makeAnalysis,normalizeWord} from './lexicon-core/lexicon-contract.mjs';
import {classifyReading} from './politica.mjs';
import {createGlossResolver} from './glosses.mjs';
import {quantityCitation} from './quantities.mjs';
import {createDictionaryWorkflow} from './dictionary-workflow.mjs';
import {createGreekBatchReader} from './greek-batch-reader.mjs';
import {legacyGreekGloss} from './legacy-greek-glosses.mjs';
import {greekSchool} from './greek-school.mjs';
import {teacherBank} from './teacher-general.mjs';
export {ordinaryAnalysis,documentedWord,usableCitation,categories} from './ordinary-selection.mjs';
import {latinSchool,renderEntry,ligateLatin,ligateQuantifiedLatin} from './citation.mjs';
import {latinSpecial,needsSpecial} from './latin-special.mjs';
import {createLatinPhraseology} from './lexicon-core/experimental/phraseology/lexicon-phraseology.mjs';
import {createGreekPhraseology} from './lexicon-core/experimental/phraseology/greek-phraseology.mjs';
import {verifyGreekPhraseBytes,emptyGreekPhraseCatalogue,GREEK_PHRASE_PIN} from './greek-phrase-pin.mjs';
import {createExperimentalDocumentReview} from './lexicon-core/experimental/lexicon/document-review.mjs';
import {createLatinContextGrammar} from './lexicon-core/experimental/lexicon/latin-context-grammar.mjs';
export const SCHEMA='lexicon-school/1';
const json=async path=>{const response=await fetch(new URL(path,import.meta.url));if(!response.ok)throw Error('Asset not available: '+path);if(path==='politica.json'){const bytes=await response.arrayBuffer();const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(digest!=='12d491233ee6c1afb0493fe9737e9de6a888f1a71d136d392b17cbcfe50cca37')throw Error('T29 policy fingerprint mismatch');return JSON.parse(new TextDecoder().decode(bytes));}return response.json();};
const expectedAct='79093c52de6b439cd04f02b711e932bb339bbbe68fd7964792be0f82c0ad4c88';
const nativeMeta=['rawLemma','sourceKey','model','rawGrammar'];
const same=(a,b)=>nativeMeta.every(k=>a?.[k]===b?.[k]);
export function createSchoolLexicon({coreOptions={},correctionStore=null,greekPhraseData=null}={}){
 const engine=createLexiconClassicum(coreOptions),greekReader=createGreekBatchReader(coreOptions),cache=new Map();let assets,review,closed=false,phraseState='not-installed',verifiedGreek=null,greekPhraseError=null;
 const alive=()=>{if(closed)throw Error('Closed school lexicon');};
 const once=(key,fn)=>{if(!cache.has(key)){if(cache.size>=2048)cache.delete(cache.keys().next().value);cache.set(key,Promise.resolve().then(fn).catch(e=>{cache.delete(key);throw e;}));}return cache.get(key);};
 async function load(){alive();return assets??=Promise.all([json('politica.json'),json('lexicon-core/collatinus-school-glosses.json'),json('valenciano-exacto.json'),json('teacher-general.json'),json('teacher-head-map.json')]).then(([rules,catalogue,va,teacher,headMap])=>{
  if(rules.actSHA256!==expectedAct||Object.keys(rules.targets).length!==1580||Object.values(rules.projections).flat().length!==372||Object.values(rules.recommendations).flat().length!==110)throw Error('T29 policy integrity failure');
  return {rules,resolveGloss:createGlossResolver(catalogue,va),teacher:teacherBank(teacher,va,headMap),va};
 }).catch(e=>{assets=null;throw e;});}
 // Agrupar las consultas simultáneas de instalación, sin memorizar
 // resultados positivos ni negativos entre lotes.
 let checking;
 function greekStatus(){
  return checking??=engine.core.morphologyStatus('grc').finally(()=>{checking=null});
 }
 async function prepare(language){alive();if(!['la','grc'].includes(language))throw TypeError('Invalid language');await load();if(language==='grc'&&!(await greekStatus()).installed)throw Error('Eulexis no instalado; requiere selección expresa del paquete local');}
 async function rawRows(word,language){
  await prepare(language);const {rules}=await load();
  const raw=await once('query:'+language+':'+word,()=>engine.core.analyzeRaw(word,{language}));
  return Promise.all(normalizeEngineCandidates(language,structuredClone(raw)).map(async row=>{
   let key;try{key=engine.identity.candidateKey(row);}catch{return {row,key:null,effective:[],audit:row.readings,reason:'unidentified'};}
   const target=rules.targets[key],banned=rules.projections[key]??[];
   if(!target&&!banned.length)return {key,row,effective:row.readings,audit:[],references:rules.recommendations[key]??[]};
   const native=await once('school:'+key,()=>engine.core.latinParadigmCall('latinParadigm',{sourceId:row.sourceId,schoolOnly:true}));
   if((target&&!same(target,native))||banned.some(b=>!same(b,native)))return {key,row,effective:[],audit:row.readings,reason:'identity-mismatch',references:rules.recommendations[key]??[]};
   const isAudit=r=>classifyReading(rules,key,native,r)==='auditoria';
   return {key,row,effective:row.readings.filter(r=>!isAudit(r)),audit:row.readings.filter(isAudit),references:rules.recommendations[key]??[]};
  }));
 }
 async function analysis(word,language){
  const rows=await rawRows(word,language);
  return {rows,analysis:makeAnalysis({language,word,candidates:rows.filter(r=>r.effective.length).map(({row,effective})=>({...row,readings:effective}))})};
 }
 async function journal(){if(!correctionStore)return {status:'not-connected',rows:[]};try{const rows=await correctionStore.list();if(!Array.isArray(rows))throw Error('Invalid journal projection');return {status:'ok',rows};}catch(e){return {status:'unavailable',rows:[],error:String(e.message??e)};}}
 const corrections=(j,key,language,locale,kind='lemma')=>j.rows.filter(r=>r.record?.targetId===key&&r.record.language===language&&r.record.kind===kind&&(r.record.locale===null||r.record.locale===(locale==='va'?'ca-valencia':'es'))).map(r=>({...r,selected:null,certified:false,requiresConfirmation:true}));
 async function greekCitation(c,native){
  if(c.lemmaStatus!=='engine-attested')return {category:'other',status:'pending',entry:null,reason:'Descomposición; identidad completa no establecida',selected:null,certified:false};
  if(!native)throw Error('Native Greek paradigm unavailable');
  return greekSchool(c,native);
 }
 const preferences=(opts={})=>{const {language='la',locale='es',quantities=false,ligatures=true,verbStyle='full',citations=true}=opts;if(!['la','grc'].includes(language)||!['es','va'].includes(locale)||!['full','short'].includes(verbStyle))throw TypeError('Invalid school preferences');return {language,locale,quantities,ligatures,verbStyle,citations};};
 async function lookupMany(inputs,opts={}){
  const options=preferences(opts),{language,citations}=options;
  if(!Array.isArray(inputs)||inputs.length>128)throw TypeError('Maximum 128 words per school lookup');if(!inputs.length)return [];
  const words=inputs.map(w=>normalizeWord(w,language));await prepare(language);
  const [analyses,j]=await Promise.all([Promise.all(words.map(word=>analysis(word,language))),journal()]);
  const greekNative=new Map();let greekError=null;
  if(language==='grc'&&citations){const ids=analyses.flatMap(x=>x.analysis.candidates.filter(c=>c.lemmaStatus==='engine-attested').map(c=>String(c.sourceId)));try{for(const p of await greekReader.batch(ids))greekNative.set(p.sourceId,p);}catch(e){greekError=e;}}
  const [results,supported]=await Promise.all([
   Promise.all(inputs.map((input,i)=>resolveLookup(input,words[i],analyses[i],options,j,greekNative,greekError))),
   citations?prepareSupport(language,words,analyses):true
  ]);
  if(!supported)for(const r of results)r.supportUnavailable=true;
  return results;
 }
 async function lookup(input,opts={}){return (await lookupMany([input],opts))[0];}
 async function resolveLookup(input,word,{rows,analysis:a},{language,locale,quantities,ligatures,verbStyle,citations},j,greekNative,greekError){
  const {rules,resolveGloss,teacher,va}=await load();
  const result=await Promise.all(a.candidates.map(async c=>{
   const key=engine.identity.candidateKey(c);let citation=null;
   if(citations)try{if(language==='la'){
    const nativeSchool=await once('school:'+key,()=>engine.core.latinParadigmCall('latinParadigm',{sourceId:c.sourceId,schoolOnly:true}));
    citation=latinSchool({...c,key},nativeSchool,rules,{quantities:false,ligatures:ligatures&&!quantities,verbStyle});
    if(!citation.referenceOnly&&needsSpecial(c,nativeSchool)){
     citation=latinSpecial(c,citation,await once('native:'+key,()=>engine.core.latinParadigmCall('latinParadigm',{sourceId:c.sourceId})));
     if(citation.entry&&ligatures&&!quantities)citation.entry=ligateLatin(citation.entry,citation.head);
    }
   }else{if(greekError&&c.lemmaStatus==='engine-attested')throw greekError;citation=await greekCitation({...c,key},greekNative.get(String(c.sourceId)));}
   if(language==='la'&&quantities&&citation.entry){const auxiliary=/\bsum(?:\s*\/|\s*\()/u.test(citation.entry)&&c.sourceId!=='21493'?await once('native:aux-sum',()=>engine.core.latinParadigmCall('latinParadigm',{sourceId:'21493'})):null;const q=quantityCitation(c,await once('native:'+key,()=>engine.core.latinParadigmCall('latinParadigm',{sourceId:c.sourceId})),citation.entry,{school:citation,auxiliary});citation={...citation,...q,...(ligatures?{entry:q.entry?ligateQuantifiedLatin(q.entry,citation.head):null,partial:q.partial?ligateQuantifiedLatin(q.partial,citation.head):q.partial}:{}),reason:q.entry?null:'Cantidades parcialmente documentadas; no extrapolar',selected:null,certified:false};}}catch(e){citation={entry:null,status:'unavailable',reason:String(e.message??e),selected:null,certified:false};}
   return {...c,key,citation,translation:resolveGloss(c,locale),corrections:corrections(j,key,language,locale).map(x=>citation?.referenceOnly&&['citation','paradigm'].includes(x.record.field)?{...x,reviewOnly:true}:x),references:rules.recommendations[key]??[],selected:null,certified:false};
  }));
  const teacherProposals=teacher(language,[word,...result.map(c=>c.lemma)],locale,result).map(p=>({...p,reviewOnly:rows.some(r=>r.audit.length||r.references?.length||rules.targets[r.key]||rules.projections[r.key])}));
  for(const c of result){if(language==='grc'&&!rows.some(r=>r.audit.length||r.references?.length||rules.targets[r.key]||rules.projections[r.key])){c.schoolEligible5=true;const legacy=legacyGreekGloss(c,locale,va);if(legacy)c.legacyGloss=legacy;}c.teacherProposals=teacherProposals.filter(p=>p.candidateRelations.some(r=>r.key===c.key));c.translation.teacherSuggestions=c.teacherProposals.filter(p=>p.meaning&&!p.reviewOnly&&p.candidateRelations.some(r=>r.key===c.key&&r.uniqueNativeHead&&r.relation==='school-form-compatible'));}
  // Evidencia ordinaria separada de las fichas y sugerencias docentes.
  if(language==='grc'&&locale==='va')for(const c of result){
   if(c.exact!==true||c.citation?.referenceOnly||c.references.length||
      c.corrections.some(x=>x.state!=='absent')||c.translation.status!=='pending')continue;
   const proposals=c.teacherProposals.filter(p=>!p.reviewOnly&&!p.meaning&&p.meaning==null&&
     p.candidateRelations.some(r=>r.key===c.key&&r.sourceId===c.sourceId&&r.uniqueNativeHead&&!r.reviewOnly));
   if(proposals.length!==1)continue;
   const p=proposals[0],value=legacyValencianList(p.originalSpanish,va);
   if(value)c.ordinaryListEvidence={id:p.id,meaning:value,originalSpanish:p.originalSpanish,selected:null,certified:false};
  }
  return structuredClone({schema:SCHEMA,language,input,locale,status:result.length?'ok':rows.some(r=>r.audit.length)?'review-only':a.status,candidates:result,ambiguous:a.ambiguous,
   audit:rows.filter(r=>r.audit.length).map(r=>({key:r.key,sourceId:r.row.sourceId,readings:r.audit,reason:r.reason??'T29 audit only',references:r.references??[]})),excludedCandidates:a.excludedCandidates??[],journalStatus:j.status,teacherProposals,selected:null,certified:false});
 }
 async function nativeLatinContext(text,{protectedRanges=[]}={}){
  alive();
  if(typeof text!=='string'||text.length>8000||!Array.isArray(protectedRanges)||protectedRanges.some(r=>!Number.isInteger(r?.start)||!Number.isInteger(r?.end)||r.start<0||r.start>=r.end||r.end>text.length))throw TypeError('Invalid Latin context scope');
  await prepare('la');const {rules}=await load();
  const originalWords=[...text.matchAll(/[\p{L}\p{M}]+/gu)];
  const masks=protectedRanges.map(r=>({...r}));
  for(const m of originalWords){const start=m.index,end=start+m[0].length;if(protectedRanges.some(r=>start<r.end&&r.start<end))masks.push({start,end});}
  const protectedAt=(start,end)=>masks.some(r=>start<r.end&&r.start<end);
  // Index UTF-16 code units, not code points. A masked range retains its length.
  const masked=text.split('').map((ch,i)=>protectedAt(i,i+1)?' ':ch).join('');
  const valid=new Map(originalWords.map(m=>[m.index+':'+(m.index+m[0].length),m[0]]));
  const native=await engine.core.analyzeLatinContext(masked);
  return Promise.all(native.map(async t=>{
   const span={start:t.start,end:t.end,exact:text.slice(t.start,t.end)};
   const base={span,native:t.selected,signal:null,certified:false,selected:null};
   if(protectedAt(t.start,t.end)||valid.get(t.start+':'+t.end)!==t.exact||span.exact!==t.exact)return {...base,reason:'unmatched-anchor'};
   if(!t.selected)return {...base,reason:'no-native-selection'};
   try{
    const {rows,analysis:a}=await analysis(normalizeWord(span.exact,'la'),'la');
    if(rows.some(r=>r.audit.length))return {...base,reason:'protected-reading'};
    const c=a.candidates.find(c=>c.sourceId===t.selected.sourceId&&c.lemmaStatus==='engine-attested'&&c.exact!==false);
    if(!c)return {...base,reason:'identity-not-admitted'};
    // Do not undo an editorial correction, or infer a reading from the lemma alone.
    const witnesses=c.readings.filter(r=>r.raw===t.selected.morphology&&!r.editorialCorrection);
    if(!witnesses.length)return {...base,reason:'reading-not-admitted'};
    const key=engine.identity.candidateKey(c);
    if(rules.targets[key]||rules.projections[key]?.length||rules.recommendations[key]?.length)return {...base,reason:'reserved-identity'};
    // Native morphology is a witness, not a decision. A quantity explicitly
    // supplied by the teacher overrides the native homograph model.
    const marks=s=>String(s??'').normalize('NFD').toLowerCase().match(/\p{L}\p{M}*/gu)??[];
    const qmark=ch=>ch==='\u0304'||ch==='\u0306';
    const actual=marks(span.exact);
    if(actual.some(x=>[...x].some(qmark))&&!witnesses.some(w=>{
     const m=marks(w.surface);return m.length===actual.length&&actual.every((part,i)=>part[0]===m[i]?.[0]&&[...part].filter(qmark).every(ch=>m[i].includes(ch)));
    }))return {...base,reason:'quantity-conflict'};
    return {...base,signal:{key,sourceId:c.sourceId,nativeMorphologyWitness:t.selected.morphology,scope:'identity-only',source:'Collatinus: native document context',certified:false,selected:null},reason:null};
   }catch(error){return {...base,reason:'word-analysis-unavailable',error:String(error.message??error)};}
  }));
 }
 const context={async analyzeMany(words,{language='la'}={}){if(!Array.isArray(words)||words.length>500)throw TypeError('Invalid batch');return Promise.all(words.map(async word=>{try{return (await analysis(normalizeWord(word,language),language)).analysis;}catch(e){return makeAnalysis({language,word,status:'unavailable',error:String(e.message??e)});}}));}};
 async function pinnedGreek(){
  if(verifiedGreek)return verifiedGreek;
  let bytes;
  if(greekPhraseData!==null){bytes=new TextEncoder().encode(JSON.stringify(greekPhraseData,null,2)+'\n');}
  else{try{const r=await fetch(new URL('private/greek-phrases.json',import.meta.url));if(!r.ok){phraseState='not-installed';return emptyGreekPhraseCatalogue();}bytes=new Uint8Array(await r.arrayBuffer());}catch{phraseState='not-installed';return emptyGreekPhraseCatalogue();}}
  try{const data=await verifyGreekPhraseBytes(bytes);phraseState='installed';verifiedGreek=data;greekPhraseError=null;return data;}catch(e){phraseState='invalid';greekPhraseError=String(e.message??e);return emptyGreekPhraseCatalogue();}
 }
 async function reviewer(){alive();return review??=Promise.all([json('lexicon-core/experimental/phraseology/phrases.json'),json('lexicon-core/experimental/phraseology/names.json'),pinnedGreek()]).then(([phraseData,nameData,grc])=>createExperimentalDocumentReview({latin:createLatinPhraseology({phraseData,nameData}),greek:createGreekPhraseology(grc)})).catch(e=>{review=null;throw e;});}
 const dictionaryFlow=createDictionaryWorkflow({engine,journal,corrections,lookup});
 return Object.freeze({schema:SCHEMA,prepare,lookup,lookupMany,nativeLatinContext,analyzeMany:context.analyzeMany,renderEntry,greekPerformance:()=>greekReader.stats(),
  async prepareLatin(){alive();await Promise.all([load(),engine.core.warmLatin()]);},
  dictionaryCandidates:(...args)=>{alive();return dictionaryFlow.candidates(...args);},
  consultDictionary:(...args)=>{alive();return dictionaryFlow.consult(...args);},
  translateSenses:(...args)=>{alive();return dictionaryFlow.translate(...args);},
  draftSenseCorrection:(...args)=>{alive();return dictionaryFlow.draftCorrection(...args);},
  async installGreek(file){alive();if(!file)throw TypeError('Explicit local package required');await engine.core.installMorphology('grc',{file});greekReader.reset();cache.clear();return engine.core.morphologyStatus('grc');},
  async installGreekPhraseology(file){alive();if(!file?.arrayBuffer)throw TypeError('Explicit local catalogue required');const data=await verifyGreekPhraseBytes(await file.arrayBuffer());createGreekPhraseology(data);verifiedGreek=data;phraseState='installed';greekPhraseError=null;review=null;return {status:phraseState,pin:GREEK_PHRASE_PIN,entries:data.entries.length};},
  async greekPhraseologyStatus(){alive();await pinnedGreek();return {status:phraseState,pin:GREEK_PHRASE_PIN,error:greekPhraseError};},
  async phraseLookup(query,{language='la',locale='es'}={}){if(!['es','va'].includes(locale))throw TypeError('Invalid locale');const x=await (await reviewer()).lookup(language,query),j=await journal(),{teacher,va}=await load();return {...x,teacherProposals:teacher.phrase(language,query,locale),catalogueStatus:language==='grc'?phraseState:'installed',matches:x.matches.map(m=>{const es=m.entry.translations?.es??m.entry.meaning,key=es?.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('es'),direct=locale==='es'?es:m.entry.translations?.['ca-valencia'],meaning=direct??(locale==='va'?va.translations[key]:null)??(locale==='va'?({'phrase:castra-ponere':'acampar','phrase:pacem-petere':'demanar la pau','name:tullus-hostilius':'Tul·lus Hostili','phrase:quibus-rebus-cognitis':'coneguts estos fets','phrase:prima-luce':'a trenc d’alba','phrase:magnis-itineribus':'a marxes forçades'})[m.entry.id]:null);return {...m,translation:{locale,status:meaning?'proposals':'pending',proposals:meaning?[{text:meaning,source:direct?'Catálogo de fraseología original':va.translations[key]?'Equivalencia valenciana textual del repertorio legado':'C22 · equivalencia escolar provisional',reviewRequired:true,selected:null,certified:false}]:[],selected:null,certified:false},corrections:corrections(j,m.entry.identity,language,locale,m.entry.kind),selected:null,certified:false};}),journalStatus:j.status,selected:null,certified:false};},
  async openDocument({nativeNouns=[],...options}){
   await prepare(options.language);
   if(options.language==='la'&&nativeNouns.length){
    const witnesses=await Promise.all(nativeNouns.map(({key,sourceId})=>
     once('school:'+key,()=>engine.core.latinParadigmCall('latinParadigm',{sourceId,schoolOnly:true})).catch(()=>null)));
    options.latinGrammar=createLatinContextGrammar(witnesses.filter(row=>row?.partOfSpeech==='n'));
   }
   return (await reviewer()).openDocument({...options,core:context});
  },
  async dictionaryStatus(language){alive();return engine.core.dictionaryStatus(language);},
  async installDictionary(language,file){alive();if(!file)throw TypeError('Explicit local dictionary package required');return engine.core.installDictionary(language,{file,download:false});},
  async dictionary(query,{language='la'}={}){alive();const status=await engine.core.dictionaryStatus(language);if(!status.installed)return {status:'not-installed',hits:[],selected:null,certified:false};const r=await engine.core.lookup(query,{language});return {...r,hits:r.hits.map(hit=>({...hit,identity:engine.identity.dictionaryKey({...hit,source:language==='la'?'Gaffiot 2016':'Bailly 2020 4.8',language})})),selected:null,certified:false};},
  async dictionaryGlosses(ordinal,{language='la',requested=false}={}){alive();if(requested!==true)throw Error('Explicit entry consultation required');return engine.glosses(ordinal,{language});},
  async translateDictionarySenses({ordinal,indices,language='la',locale='es',requested=false,localApi,signal}={}){alive();if(requested!==true||!localApi?.create||!['es','va'].includes(locale)||!Array.isArray(indices)||!indices.length||new Set(indices).size!==indices.length)throw Error('Explicit dictionary senses and installed local translation provider required');const records=await engine.glosses(ordinal,{language});const selected=indices.map(index=>{const r=records.find(r=>r.index===index);if(!r)throw Error('Unknown source sense');return r;});const result=await engine.translateGlosses(selected,{mode:'local',...(locale==='va'?{nativeApi:localApi}:{localApi}),targetLanguage:locale==='va'?'ca-ES-valencia':'es',signal});return {...result,selected:null,certified:false,requiresConfirmation:true};},
  close(){if(!closed){closed=true;cache.clear();greekReader.close();engine.close();}}
 });
}
