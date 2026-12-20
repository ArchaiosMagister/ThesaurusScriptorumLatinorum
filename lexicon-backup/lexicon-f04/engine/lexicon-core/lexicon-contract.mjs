import {decodeGreekTag} from './lexicon-greek-tags.mjs';
// Lexicon Core public contract v1. All readings and source identities survive.
export const CORE_VERSION='0.2.0';
export const CORE_SCHEMA='lexicon-core/1';
export const LANGUAGES=Object.freeze(['la','grc']);
export function requireLanguage(language){if(!LANGUAGES.includes(language))throw TypeError('language must be la or grc');return language;}
export function normalizeWord(word,language,notation='unicode'){
  requireLanguage(language);
  if(typeof word!=='string')throw TypeError('word must be a string');
  const value=word.trim().normalize('NFC');
  if(!value||value.length>120)throw TypeError('Expected one nonempty word (max 120 characters)');
  if(notation==='beta-code'){
    if(language!=='grc'||!/^[A-Za-z'()\/\\=+|*_^]+$/u.test(value)||!/[a-z]/iu.test(value))throw TypeError('Invalid Greek Beta Code');
  }else if(notation!=='unicode'||!(language==='la'?/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u:/^\p{Script=Greek}[\p{Script=Greek}\p{M}]*$/u).test(value))throw TypeError('Expected one word in the chosen language');
  return value;
}
const tables={
  grammaticalCases:{nominative:'nominativo',genitive:'genitivo',dative:'dativo',accusative:'acusativo',vocative:'vocativo',ablative:'ablativo',locative:'locativo'},
  genders:{masculine:'masculino',feminine:'femenino',neuter:'neutro'},
  numbers:{singular:'singular',plural:'plural',dual:'dual'},
  moods:{indicative:'indicativo',subjunctive:'subjuntivo',optative:'optativo',imperative:'imperativo',infinitive:'infinitivo',participle:'participio',gerundive:'gerundivo',gerund:'gerundio',supine:'supino'},
  degrees:{positive:'positivo',comparative:'comparativo',superlative:'superlativo'}
};
function has(s,word){return new RegExp('(?:^|[^\\p{L}])'+word+'(?:$|[^\\p{L}])','u').test(s);}
const pick=(s,map)=>Object.entries(map).filter(([,word])=>has(s,word)).map(([key])=>key);
export function parseMorphology(raw,dialect=''){
  const s=String(raw??'').normalize('NFC').toLowerCase();
  // Long tense/voice names take priority over their component words.
  let t=s;const tenses=[];
  for(const [key,re] of [['future-perfect',/\bfuturo perfecto\b/gu],['pluperfect',/\bpluscuamperfecto\b/gu],['imperfect',/\bimperfecto\b/gu],['perfect',/\bperfecto\b/gu],['future',/\bfuturo\b/gu],['aorist',/\baoristo\b/gu],['present',/\bpresente\b/gu]]){
    if(re.test(t)){tenses.push(key);t=t.replace(re,' ');}
  }
  let v=s;const voices=[];
  for(const [key,re] of [['medio-passive',/\bmedio[- ]pasiv[oa]\b/gu],['middle',/\bmedi[oa]\b/gu],['passive',/\bpasiv[oa]\b/gu],['active',/\bactiv[oa]\b/gu],['deponent',/\bdeponente\b/gu]]){
    if(re.test(v)){voices.push(key);v=v.replace(re,' ');}
  }
  const persons=[...new Set([...s.matchAll(/(?:^|[^0-9])([123])(?:[ªº.]|\s+(?:pers|persona))/gu)].map(m=>Number(m[1])))];
  const out={raw:String(raw??''),dialect:String(dialect??''),persons,tenses,voices};
  for(const [field,map] of Object.entries(tables))out[field]=pick(s,map);
  out.dialects=String(dialect??'').split(',').map(d=>d.trim()).filter(Boolean);
  return out;
}
const string=(v)=>typeof v==='string'?v:'';
function sourceNumber(value){return string(value).match(/^\s*(\d+)\s+/u)?.[1]??string(value).match(/#(\d+)\s*$/u)?.[1]??null;}
// Collatinus encodes Latin y with breve as Cyrillic short u. Restore only this known source convention.
export function latinSourceSpelling(value){
 if(typeof value!=='string'||!/[ўЎ]/u.test(value))return value;
 const corrected=value.replaceAll('ў','y\u0306').replaceAll('Ў','Y\u0306').normalize('NFC');
 return /\p{Script=Cyrillic}/u.test(corrected)?value:corrected;
}
export function dictionaryLemma(value,language){
  if(language==='la')return latinSourceSpelling(string(value)).trim().split(/[,;(]/u)[0].replace(/^\d+\s+/u,'').replace(/#\d+$/u,'').normalize('NFD').replace(/([aAeEiIoOuUyYæÆœŒ])[\u0304\u0306]+/gu,'$1').normalize('NFC').trim();
  return string(value).replace(/\s+[⁰¹²³⁴⁵⁶⁷⁸⁹]+$/u,'').trim();
}
function reading(raw,surface,exact,dialect='',tag=null,tagId=null,language='grc'){
  const corrected=language==='la'?latinSourceSpelling(surface):surface;
  const sourceOrthography=corrected!==surface&&typeof corrected==='string'&&/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u.test(corrected)?{id:'LC-ORTH-LA-0001',kind:'source-encoding',originalSurface:surface,normalizedSurface:corrected,nativeReading:true}:null;
  return {...parseMorphology(raw,dialect),...(language==='grc'&&typeof tag==='string'&&tag?decodeGreekTag(tag):{}),sourceTag:typeof tag==='string'?tag:null,sourceTagId:Number.isInteger(tagId)?tagId:null,surface:(sourceOrthography?corrected:surface)??null,exact:typeof exact==='boolean'?exact:null,...(sourceOrthography?{sourceOrthography}:{})};
}
// Editorial errata in normalized analysis, separate from the source record.
// Original tag IDs remain provenance anchors, not editorial tags.
const stripQuantity=s=>String(s??'').normalize('NFD').replace(/[\u0304\u0306]/gu,'').normalize('NFC');
const same=(xs,ys)=>Array.isArray(xs)&&xs.length===ys.length&&ys.every(x=>xs.includes(x));
function correctedReadings(language,sourceId,lemma,pos,readings,decomposed){
 if(decomposed)return readings;
 if(language==='la'&&sourceId==='18556'&&lemma==='quidam'&&pos==='p'){
  return readings.map(r=>{
   if(stripQuantity(r.surface)!=='quandam'||r.enclitic||r.sourceTagId!==25||r.sourceTag!=='feminine nominative singular'||!same(r.grammaticalCases,['nominative'])||!same(r.genders,['feminine'])||!same(r.numbers,['singular'])||r.moods.length||r.persons.length)return r;
   return {...r,grammaticalCases:['accusative'],effectiveMorphology:'acusativo femenino singular',
    editorialCorrection:{id:'LC-LA-0001',kind:'replace-incorrect-case',originalCases:[...r.grammaticalCases],effectiveCases:['accusative'],authority:'Allen & Greenough, New Latin Grammar §151.c',reference:'https://grammars.alpheios.net/allen-greenough/pronouns.htm',originalSourceTagId:r.sourceTagId,originalSourceTag:r.sourceTag,nativeReading:false}};
  });
 }
 if(language==='grc'&&sourceId==='91725'&&lemma.normalize('NFC')==='τριήρης'){
  const exact=readings.filter(r=>r.exact===true&&r.surface?.normalize('NFC')==='τριήρεις');
  if(exact.some(r=>r.grammaticalCases.includes('accusative')&&r.genders.includes('feminine')&&r.numbers.includes('plural')))return readings;
  const witness=exact.find(r=>r.sourceTagId===5130&&r.sourceTag==='fem nom/voc pl (attic epic ionic)'&&same(r.grammaticalCases,['nominative','vocative'])&&same(r.genders,['feminine'])&&same(r.numbers,['plural'])&&!r.moods.length&&!r.persons.length&&r.dialects.includes('attic'));
  if(witness)return [...readings,{...witness,grammaticalCases:['accusative'],dialects:['attic'],dialect:'attic',effectiveMorphology:'acusativo femenino plural (ático)',editorialCorrection:{id:'LC-GRC-0001',kind:'supplement-missing-case',originalCases:[...witness.grammaticalCases],originalDialects:[...witness.dialects],effectiveCases:['accusative'],effectiveDialects:['attic'],authority:'H. W. Smyth, Greek Grammar §264',reference:'https://www.ccel.org/s/smyth/grammar/html/smyth_2f_uni.htm',originalSourceTagId:witness.sourceTagId,originalSourceTag:witness.sourceTag,nativeReading:false}}];
 }
 return readings;
}
export function normalizeEngineCandidates(language,rows){
  requireLanguage(language);if(!Array.isArray(rows))throw TypeError('Invalid engine result');
  return rows.map((r,i)=>{
    const source=language==='la'?'Collatinus':'Eulexis';
    const rawLemma=string(r.lemma),prefixes=language==='grc'&&Array.isArray(r.prefixes)?r.prefixes.filter(x=>typeof x==='string'):[];
    const base=language==='grc'?string(r.base)||rawLemma:dictionaryLemma(rawLemma,'la');
    const sourceId=r.sourceId===null||r.sourceId===undefined?null:String(r.sourceId);
    const homograph=language==='grc'?(r.homograph?String(r.homograph):null):r.gloss?.homograph??sourceNumber(rawLemma);
    const decomposed=prefixes.length>0||rawLemma.includes(' + ');
    const readings=language==='la'?(r.readings?.length?r.readings.map(m=>({...reading(m.morpho,m.forme,null,'',m.tag,m.tagId,'la'),enclitic:m.enclitic??''})):(r.morphos??[]).map(m=>reading(m,null,null))):(r.readings??[]).map(m=>reading(m.morpho,m.forme,m.exact,m.dial,m.tag,m.tagId));
    return {id:source+':'+(sourceId??'unidentified')+':'+i,source,sourceId,homograph,...(language==='la'&&latinSourceSpelling(rawLemma)!==rawLemma?{sourceLemmaOrthography:{id:'LC-ORTH-LA-0001',kind:'source-encoding',originalHead:rawLemma,normalizedHead:latinSourceSpelling(rawLemma)}}:{}),...(language==='la'?{gloss:r.gloss??null}:{}),rawLemma,lemma:decomposed?null:base,baseLemma:base,prefixes,lemmaStatus:decomposed?'decomposed':'engine-attested',posRaw:string(r.pos),categoriesRaw:Array.isArray(r.categories)?[...r.categories]:[],exact:typeof r.exact==='boolean'?r.exact:null,...(language==='grc'&&Number.isFinite(r.frequency)?{frequency:r.frequency}:{}),caseMatch:typeof r.caseMatch==='boolean'?r.caseMatch:null,readings:correctedReadings(language,sourceId,base,string(r.pos),readings,decomposed),dictionaryMatches:[],dictionaryStatus:'not-requested'};
  });
}
// Exact missing Latin forms documented by A&G §151.c. Each spelling
// supplement must have an independently queried native variant of the SAME
// case, gender, number and identity; no fabricated native reading or tag.
const missingQuidam=Object.freeze({
 quendam:{id:'LC-LA-0002',variant:'quemdam',case:'accusative',number:'singular',genders:['masculine'],tags:{masculine:15}},
 quorundam:{id:'LC-LA-0003',variant:'quorumdam',case:'genitive',number:'plural',genders:['masculine','neuter'],tags:{masculine:22,neuter:46}},
 quarundam:{id:'LC-LA-0004',variant:'quarumdam',case:'genitive',number:'plural',genders:['feminine'],tags:{feminine:34}}
});
const latinForm=s=>stripQuantity(s).toLowerCase();
const quidamCandidate=c=>c?.source==='Collatinus'&&c.sourceId==='18556'&&c.lemma==='quidam'&&c.lemmaStatus==='engine-attested'&&c.posRaw==='p';
function missingGenders(query,candidates,spec){
 return spec.genders.filter(g=>!candidates.some(c=>quidamCandidate(c)&&c.readings.some(r=>latinForm(r.surface)===latinForm(query)&&!r.enclitic&&r.grammaticalCases.includes(spec.case)&&r.numbers.includes(spec.number)&&r.genders.includes(g))));
}
export function needsDocumentedLatinSupplement(language,query,candidates){
 if(language!=='la'||!Array.isArray(candidates)||!Object.hasOwn(missingQuidam,latinForm(query)))return false;
 return missingGenders(query,candidates,missingQuidam[latinForm(query)]).length>0;
}
export function documentedLatinVariantQuery(query){
 return Object.hasOwn(missingQuidam,latinForm(query))?missingQuidam[latinForm(query)].variant:null;
}
export function supplementDocumentedLatinForms(query,candidates,variantCandidates){
 if(!needsDocumentedLatinSupplement('la',query,candidates))return candidates;
 const spec=missingQuidam[latinForm(query)],anchor=variantCandidates?.find(quidamCandidate);
 if(!anchor)return candidates;
 const forms=[];
 for(const g of missingGenders(query,candidates,spec)){
  const witness=anchor.readings.find(r=>latinForm(r.surface)===spec.variant&&!r.enclitic&&r.sourceTagId===spec.tags[g]&&r.sourceTag===g+' '+spec.case+' '+spec.number&&same(r.grammaticalCases,[spec.case])&&same(r.genders,[g])&&same(r.numbers,[spec.number])&&!r.moods.length&&!r.persons.length&&!r.editorialCorrection);
  if(!witness)continue;
  forms.push({...structuredClone(witness),surface:latinForm(query),effectiveMorphology:tables.grammaticalCases[spec.case]+' '+tables.genders[g]+' '+tables.numbers[spec.number],editorialCorrection:{id:spec.id,kind:'supplement-missing-form',originalSurface:witness.surface,originalCases:[...witness.grammaticalCases],originalGenders:[...witness.genders],originalNumbers:[...witness.numbers],effectiveCases:[spec.case],effectiveGenders:[g],effectiveNumbers:[spec.number],authority:'Allen & Greenough, New Latin Grammar §151.c',reference:'https://grammars.alpheios.net/allen-greenough/pronouns.htm',originalSourceTagId:witness.sourceTagId,originalSourceTag:witness.sourceTag,nativeReading:false}});
 }
 if(!forms.length)return candidates;
 const i=candidates.findIndex(quidamCandidate);
 if(i>=0)return candidates.map((c,j)=>j===i?{...c,readings:[...c.readings,...forms]}:c);
 return [...candidates,{...structuredClone(anchor),id:'Collatinus:18556:'+candidates.length,readings:forms}];
}
export function makeAnalysis({language,word,notation='unicode',candidates=[],status='ok',error=null}){
  const checked=language==='la'?excludeWrongPrincipalAnalyses(candidates):{active:candidates,excluded:[]};
  const active=checked.active,n=active.reduce((a,c)=>a+c.readings.length,0);
  return {schema:CORE_SCHEMA,version:CORE_VERSION,language,input:word,notation,status:status==='ok'&&!active.length?'not-found':status,error,candidates:active,readingCount:n,ambiguous:active.length>1||n>1,selected:null,...(checked.excluded.length?{excludedCandidates:checked.excluded}:{})};
}


// The raw paradigm RPC remains the authoritative source record. This
// optional projection reuses the same editorial rules as analyze(), keeping
// native pagination, original tags and source locations independently.
export function projectEffectiveParadigm(original,{completeGreek=null}={}){
 const base={schema:'lexicon-effective-paradigm/1',source:original?.source??null,sourceId:original?.sourceId??null,
  status:original?.status??'unavailable',nativeTotal:original?.total??null,nativeOffset:original?.offset??0,
  nativeNextOffset:original?.nextOffset??null,selected:null,certified:false,readings:[],editorialCorrections:0,sourceEncodingCorrections:0,editorialCoverage:'complete-page'};
 if(!['ok','no-readings'].includes(base.status)||!Array.isArray(original.readings))return base;
 const isLatin=original.source==='Collatinus',isGreek=original.source==='Eulexis';
 if(!isLatin&&!isGreek)throw TypeError('Original native paradigm required');
 if(!Number.isInteger(original.total)||original.total<original.readings.length||isLatin&&original.total!==original.readings.length)throw Error('Incomplete native paradigm');
 const key=String(original.sourceId);
 const sourceRows=original.readings;
 const corrected=(native,r)=>({
  ...native,...r,raw:native.raw??r.raw,
  ...(r.editorialCorrection||r.sourceOrthography?{originalReading:structuredClone(native)}:{}),
  ...(r.editorialCorrection?{evidence:r.editorialCorrection.kind==='replace-incorrect-case'?'editorial-correction':'editorial-supplement'}:{}),
  certified:false
 });
 let result=[],excluded=[];
 if(isLatin){
  const candidate=normalizeEngineCandidates('la',[{sourceId:key,lemma:original.rawLemma,pos:original.partOfSpeech,
   readings:sourceRows.map(r=>({forme:r.surface,morpho:r.raw,tag:r.sourceTag,tagId:r.sourceTagId,enclitic:''}))}])[0];
  result=candidate.readings.map((r,i)=>corrected(sourceRows[i],r));
  let candidates=[candidate];
  for(const form of Object.keys(missingQuidam))candidates=supplementDocumentedLatinForms(form,candidates,[candidate]);
  for(const r of candidates[0].readings.slice(sourceRows.length)){
   const native=sourceRows.find(v=>v.surface===r.editorialCorrection.originalSurface&&v.sourceTagId===r.editorialCorrection.originalSourceTagId&&v.sourceTag===r.editorialCorrection.originalSourceTag);
   if(native)result.push(corrected(native,r));
  }
  const principal=projectPrincipalRows(original,result),pending=pendingPrincipalOriginal(original);result=pendingPrincipalRows(pending,principal.rows,{requireSlot:true});excluded=principal.excluded;
  if(pending?.nonpriorityDiscrepancy||pending?.missingSupine&&!sourceRows.some(r=>r.sourceTagId===265)){base.principalReview=pendingPrincipalProof(pending);base.requiresConfirmation=true;}
 }else{
  // Greek native rows already expose decoded traits. Only the exact
  // direct identity with the documented erratum needs full-inventory proof.
  result=sourceRows.map(r=>({...r,certified:false}));
  if(key==='91725'&&original.lemmaStatus==='engine-attested'&&original.lemma==='τριήρης'){
   const full=completeGreek??original;
   const complete=full.source===original.source&&String(full.sourceId)===key&&full.lemma===original.lemma&&full.lemmaStatus===original.lemmaStatus&&full.sourceRevision===original.sourceRevision&&
    full.status==='ok'&&full.offset===0&&full.nextOffset===null&&full.total===original.total&&Array.isArray(full.readings)&&full.readings.length===full.total;
   if(!complete)base.editorialCoverage='requires-complete-native-inventory';
   else{
    const rows=full.readings,c=normalizeEngineCandidates('grc',[{sourceId:key,lemma:original.lemma,base:original.lemma,
     readings:rows.map(r=>({forme:r.surface,tag:r.sourceTag,tagId:r.sourceTagId,exact:true,morpho:r.raw??'',dial:(r.dialects??[]).join(', ')}))}])[0];
    const location=r=>JSON.stringify([r.surface,r.sourceTagId,r.sourceTag,r.beta,r.sourceLocation]);
    const slice=rows.slice(original.offset,original.offset+sourceRows.length);
    if(slice.length!==sourceRows.length||slice.some((r,i)=>location(r)!==location(sourceRows[i])))throw Error('Mismatched native paradigm page');
    for(const r of c.readings.slice(rows.length)){
     const i=rows.findIndex(v=>v.surface===r.surface&&v.sourceTagId===r.editorialCorrection.originalSourceTagId&&v.sourceTag===r.editorialCorrection.originalSourceTag);
     // Append exactly once, on the page containing the first source witness.
     if(i>=original.offset&&i<original.offset+sourceRows.length)result.push(corrected(rows[i],r));
    }
   }
  }
 }
 return {...base,readings:result,editorialCorrections:result.filter(r=>r.editorialCorrection).length,sourceEncodingCorrections:result.filter(r=>r.sourceOrthography).length,...(result.some(r=>r.principalReview)?{principalReviewCount:result.filter(r=>r.principalReview).length,requiresConfirmation:true}:{}),...(excluded.length?{excludedReadings:excluded}:{})};
}


// Presentation only; the raw and normalized evidence remain accessible.
export function displayMorphology(reading){
 const r=reading??{};
 return [r.effectiveMorphology||r.raw||r.sourceTag||'',...(r.editorialCorrection?['enmienda '+r.editorialCorrection.id]:[]),...(r.principalReview?[r.principalReview.slot==='supine'?'supino o forma derivada pendiente de cotejo':'perfecto pendiente de cotejo']:[])].filter(Boolean).join(' · ');
}
// Compatibility projection for the Latin dictionary's candidate-based
// lookup. Preserve exact identity/gloss and every normalized reading.
export function latinSearchDisplayCandidates(analysis){
 if(analysis?.language!=='la'||!Array.isArray(analysis.candidates))throw TypeError('Normalized Latin analysis required');
 if(analysis.status==='unavailable')throw Error(analysis.error??'Motor no disponible');
 return analysis.candidates.map(c=>({...c,lemma:c.lemma??c.rawLemma,morphos:[...new Set(c.readings.map(displayMorphology).filter(Boolean))]}));
}


// Individually verified against pinned native radical provenance and Gaffiot
// 2016, not a rule that regularizes arbitrary verbs or suppresses rare forms.
// See docs/audits/principal-origins-20261211.json for original witnesses.
const principalErrata=Object.freeze({
 "8221":{"id":"LC-LA-0070","lemma":"exsugo","sourceKey":"exsugo","model":"lego","grammar":"is, ere, suxi, suctum","oldEntry":"exsugo, exi, exsuctum (3ª)","oldPerfect":"exi","oldStem":"ex","additionalPerfect":"exsuxi","kind":"printed-principal-part-correction","newEntry":"exsugo, exsuxi, exsuctum (3ª)","ordinal":25884,"requiresConfirmation":true,"authority":"Georges, ex-sūgo, sūxī, sūctum; Lewis & Short, ex-sūgo, xi, ctum","reference":"https://logeion.org/exsugo","note":"La fuente imprime suxi y ambas autoridades corroboran el perfecto. Se excluye la familia ex- solo de esta identidad; no se toca exeo. Se añade únicamente exsuxi, sin generar una familia nueva."},
 "12981":{"id":"LC-LA-0071","lemma":"macresco","sourceKey":"macresco","model":"lego","grammar":"is, ere, macrŭi, intr.","oldEntry":"macresco, macrescrui (3ª)","oldPerfect":"macrescrui","oldStem":"macrescru","additionalPerfect":"macrui","kind":"printed-principal-part-correction","newEntry":"macresco, macrui (3ª)","incomplete":true,"ordinal":39126,"requiresConfirmation":true,"authority":"Lewis & Short, macresco, crui; Paul. ex Fest. p. 60 Müller, macruisset","reference":"https://www.alatius.com/ls/index.php?l=macrescit","note":"Se excluye el radical erróneo macrescru-. Solo se añade macrui, sin fabricar supino ni toda la familia."},
 "12196":{"id":"LC-LA-0072","lemma":"lascivio","sourceKey":"lasciuio","model":"audio","grammar":"is, ire, ii, itum","oldEntry":"lascivio, lascivi / lascii, lascitum (4ª)","oldPerfect":"lascivi","requiredPerfects":["lascivi","lascii"],"requiredSupine":"lascitum","additionalPerfect":"lascivii","supine":"lascivitum","kind":"documented-alternative-parts","newEntry":"lascivio, lascivii, lascivitum (4ª)","ordinal":37020,"requiresConfirmation":true,"authority":"Lewis & Short lascīvĭo, ĭi, ītum; exact Gaffiot 2016 ordinal 37020","reference":"https://thrax.mpiwg-berlin.mpg.de/mpiwg-mpdl-cms-web/lt/GetDictionaryEntries?dictionary=ls&inputType=lemma&language=lat&outputFormat=html&outputType=dictFull&query=lascivio","note":"Se ofrece el enunciado lexicográfico corroborado, conservando las lecturas originales con advertencia. No se resuelve por conjetura la posible contracción ni se deriva el paradigma."},
 "7887":{"id":"LC-LA-0066","lemma":"eviscero","sourceKey":"euiscero","model":"amo","grammar":"no perf., ātum, 1","oldEntry":"eviscero, evisceravi, evisceratum (1ª)","oldPerfect":"evisceravi","oldStem":"eviscerav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"eviscero, –, evisceratum (1ª)","requiresConfirmation":true,"incomplete":true,"authority":"Lewis & Short eviscero; CLD","reference":"https://cld.bbaw.de/lemma/lat/eviscero","note":"L&S explicitly omits the perfect; cited classical present and later passive evidence do not certify evisceravi. Keep native supine; no absolute absence claim."},
 "45126":{"id":"LC-LA-0067","lemma":"caecutio","sourceKey":"caecutio","model":"audio","grammar":"no perf., īre, intr.","oldEntry":"caecutio, caecutiavi (4ª)","oldPerfect":"caecutiavi","oldStem":"caecutiav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"caecutio, – (4ª)","requiresConfirmation":true,"incomplete":true,"authority":"Lewis & Short caecutio; Varro ap. Non., Apuleius Flor. 2","reference":"https://thrax.mpiwg-berlin.mpg.de/mpiwg-mpdl-cms-web/lt/GetDictionaryEntries?dictionary=ls&inputType=lemma&language=lat&outputFormat=html&outputType=dictFull&query=caecutio","note":"No perfect explicitly; generated first-conjugation caecutiavi is not supported. No supine proposed."},
 "47477":{"id":"LC-LA-0068","lemma":"coaedifico","sourceKey":"coaedifico","model":"amo","grammar":"no perf., ātum, 1","oldEntry":"coaedifico, coaedificavi, coaedificatum (1ª)","oldPerfect":"coaedificavi","oldStem":"coaedificav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"coaedifico, –, coaedificatum (1ª)","requiresConfirmation":true,"incomplete":true,"authority":"Lewis & Short coaedifico; Cic. Att. 13.33.4, Part. 10.36, Verr. 2.4.53","reference":"https://www.alatius.com/ls/index.php?l=coaedificati","note":"Explicit no perf.; the Cicero witnesses do not support the generated active perfect. Retain coaedificatum; no absolute absence claim."},
 "55500":{"id":"LC-LA-0069","lemma":"faeteo","sourceKey":"faeteo","model":"moneo","grammar":"no perf., ēre, intr.","oldEntry":"faeteo, faeteavi (2ª)","oldPerfect":"faeteavi","oldStem":"faeteav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"faeteo, – (2ª)","requiresConfirmation":true,"incomplete":true,"authority":"Lewis & Short feteo, orthographic variant faeteo","reference":"https://cld.bbaw.de/lemma/lat/feteo","note":"faeteo is a spelling explicitly distinguished from feto; no perfect printed. Preserve identity and do not conflate verbs; no supine proposed."},
 "17643":{"id":"LC-LA-0058","lemma":"praeterago","sourceKey":"praeterago","model":"lego","grammar":"is, ere, -, actum","oldEntry":"praeterago, praeteragavi, praeteractum (3ª)","oldPerfect":"praeteragavi","oldStem":"praeteragav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"praeterago, –, praeteractum (3ª)","requiresConfirmation":true,"incomplete":true,"authority":"Lewis & Short, praeterago; Hor. Ep. 1.15.10; exact native dash and supine","reference":"https://thrax.mpiwg-berlin.mpg.de/mpiwg-mpdl-cms-web/lt/GetDictionaryEntries?language=lat&outputFormat=html&query=a%2A&resultPageNumber=792","note":"L&S declara no perf. y conserva actum; se retira praeteragavi generado, sin afirmar ausencia absoluta."},
 "19177":{"id":"LC-LA-0059","lemma":"retero","sourceKey":"retero","model":"lego","grammar":"is, ere, -, trītum","oldEntry":"retero, reteravi, retritum (3ª)","oldPerfect":"reteravi","oldStem":"reterav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"retero, –, retritum (3ª)","requiresConfirmation":true,"incomplete":true,"authority":"Gaffiot 1934, retero, tritum; Lewis & Short refers to retritus","reference":"https://fr.wikisource.org/wiki/Page%3AGaffiot_-_Dictionnaire_illustr%C3%A9_Latin-Fran%C3%A7ais.djvu/1364","note":"El original y Gaffiot no enuncian perfecto. Se retira el radical reterav- generado; retritum permanece. No reconstruir retrivi automáticamente."},
 "6254":{"id":"LC-LA-0060","lemma":"delino","sourceKey":"delino","model":"lego","grammar":"is, ere, -, itum","oldEntry":"delino, delinavi, delitum (3ª)","oldPerfect":"delinavi","oldStem":"delinav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"delino, –, delitum (3ª)","requiresConfirmation":true,"incomplete":true,"authority":"Lewis & Short, delino, no perf.; Cels. 3.19; secondary Latin-is-simple gives delivi","reference":"https://thrax.mpiwg-berlin.mpg.de/mpiwg-mpdl-cms-web/lt/GetDictionaryEntries?language=lat&outputFormat=html&query=a%2A&resultPageNumber=270","note":"El perfecto automático delinavi contradice la declaración original. L&S no lo enuncia; delivi y delevi necesitan cotejo directo. Se conserva delitum y no se importa ninguna de las dos alternativas."},
 "51560":{"id":"LC-LA-0061","lemma":"depolio","sourceKey":"depolio","model":"audio","grammar":"no perf., ītum, 4","oldEntry":"depolio, depoliavi, depolitum (4ª)","oldPerfect":"depoliavi","oldStem":"depoliav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"depolio, –, depolitum (4ª)","requiresConfirmation":true,"incomplete":true,"authority":"Lewis & Short, depolio, no perf.; Festus, p. 71 Müller; native explicit supine","reference":"https://www.alatius.com/ls/index.php?l=depolio","note":"Se excluye depoliavi. Un repertorio secundario da depolivi, sin comprobación textual directa. No se afirma inexistencia absoluta."},
 "70260":{"id":"LC-LA-0062","lemma":"praecognosco","sourceKey":"praecognosco","model":"lego","grammar":"no perf., gnĭtum, 3","oldEntry":"praecognosco, praecognoscavi, praecognitum (3ª)","oldPerfect":"praecognoscavi","oldStem":"praecognoscav","ordinal":null,"kind":"source-conflict-parts","newEntry":"praecognosco, praecognovi, praecognitum (3ª)","additionalPerfect":"praecognovi","requiresConfirmation":true,"authority":"Georges, praecognosco (cognovi); Lewis & Short, no perf.","reference":"https://translate.academic.ru/praecognitus/la/xx/","note":"Georges da el perfecto entre paréntesis; L&S lo omite expresamente. Solo parte principal candidata, sin familia reconstruida."},
 "70273":{"id":"LC-LA-0063","lemma":"praeconsumo","sourceKey":"praeconsumo","model":"lego","grammar":"no perf., sumptum, 3","oldEntry":"praeconsumo, praeconsumavi, praeconsumptum (3ª)","oldPerfect":"praeconsumavi","oldStem":"praeconsumav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"praeconsumo, –, praeconsumptum (3ª)","requiresConfirmation":true,"incomplete":true,"authority":"Lewis & Short, praeconsumo, no perf.; Ov. Met. 7.489, Tr. 4.6.30; Olivetti","reference":"https://atlas.perseus.tufts.edu/dictionaries/entry/urn%3Acite2%3Ascaife-viewer%3Adictionary-entries.atlas_v1%3Alat.ls.perseus-eng2-n37460/","note":"Se conserva praeconsumptum; no se certifica ausencia universal ni se transfiere el perfecto de consumo."},
 "77381":{"id":"LC-LA-0064","lemma":"suburo","sourceKey":"suburo","model":"lego","grammar":"no perf., ustum","oldEntry":"suburo, suburavi, subustum (3ª)","oldPerfect":"suburavi","oldStem":"suburav","ordinal":null,"kind":"source-conflict-parts","newEntry":"suburo, subussi, subustum (3ª)","additionalPerfect":"subussi","requiresConfirmation":true,"authority":"Georges sub-uro (ussi); Kirsch Cornucopiae, suburo ussi; Lewis & Short no perf.","reference":"https://mateo.uni-mannheim.de/camenaref/kirsch/kirsch1/p1/Kirsch_cornucopiae_p1_705_svbtvrpicvlvs.html","note":"Georges entre paréntesis y Kirsch enuncian ussi; L&S no perf. Se añade solo el perfecto lexicográfico como propuesta."},
 "77776":{"id":"LC-LA-0065","lemma":"superimpono","sourceKey":"superimpono","model":"lego","grammar":"no perf., pŏsitum, 3","oldEntry":"superimpono, superimponavi, superimpositum (3ª)","oldPerfect":"superimponavi","oldStem":"superimponav","ordinal":null,"kind":"source-conflict-parts","newEntry":"superimpono, superimposui, superimpositum (3ª)","additionalPerfect":"superimposui","requiresConfirmation":true,"authority":"Georges, super-impono (posui); Lewis & Short no perf. under both spellings","reference":"https://lat2deu.de-academic.com/49310/superimpono","note":"Se aplica solo a la identidad superimpono. La variante superinpono conserva su aviso y se cotejará separadamente."},
 "6452":{"id":"LC-LA-0046","lemma":"desero","sourceKey":"desero2","model":"lego","grammar":"is, ere, -, sĭtum","oldEntry":"desero, deseravi, desitum (3ª)","oldPerfect":"deseravi","oldStem":"deserav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"desero, –, desitum (3ª)","authority":"Lewis & Short, second desero (sow, plant); Varro R.R. 1.23.6; CLD","reference":"https://cld.bbaw.de/lemma/lat/desero","note":"Solo desero2 «sembrar, plantar»; no perf. en Lewis & Short. No se toca la identidad desero «abandonar», deserui y desertum. El supino desitum se conserva."},
 "8202":{"id":"LC-LA-0047","lemma":"exspargo","sourceKey":"exspargo","model":"lego","grammar":"is, ere, -, spersum","oldEntry":"exspargo, exspargavi, exspersum (3ª)","oldPerfect":"exspargavi","oldStem":"exspargav","ordinal":null,"kind":"source-conflict-parts","newEntry":"exspargo, exspersi, exspersum (3ª)","additionalPerfect":"exspersi","requiresConfirmation":true,"authority":"Gaffiot 2016, exspergo; LaNe; Lewis & Short exspergo/exspargo, no perf.","reference":"https://logeion.org/exspergo","note":"Gaffiot y LaNe imprimen el perfecto exspersi bajo la variante exspergo; L&S declara no perf. Se ofrece solo como propuesta para la grafía exspargo, sin fusionar entradas ni fabricar familia."},
 "17368":{"id":"LC-LA-0048","lemma":"praeacuo","sourceKey":"praeacuo","model":"lego","grammar":"is, ere, -, ūtum","oldEntry":"praeacuo, praeacuavi, praeacutum (3ª)","oldPerfect":"praeacuavi","oldStem":"praeacuav","ordinal":null,"kind":"source-conflict-parts","newEntry":"praeacuo, praeacui, praeacutum (3ª)","additionalPerfect":"praeacui","requiresConfirmation":true,"authority":"Georges, prae-acuo (ui); Gaffiot 2016 and Lewis & Short record utum","reference":"https://logeion.org/praeacuo","note":"Georges imprime ui entre paréntesis; Gaffiot y Lewis & Short no enumeran el perfecto. Propuesta lexicográfica aislada, no paradigma completo."},
 "17648":{"id":"LC-LA-0049","lemma":"praeterfluo","sourceKey":"praeterfluo","model":"lego","grammar":"is, ere, -, -","oldEntry":"praeterfluo, praeterfluavi (3ª)","oldPerfect":"praeterfluavi","oldStem":"praeterfluav","ordinal":null,"kind":"unsupported-classical-perfect","newEntry":"praeterfluo, –, – (3ª)","incomplete":true,"authority":"Lewis & Short, praeterfluo; original Collatinus dash in both slots","reference":"https://logeion.org/praeterfluo","note":"La fuente cotejada no da partes de perfecto ni supino. No se genera el perfecto de fluo para el compuesto; tampoco se afirma ausencia absoluta de testimonios."},
 "18817":{"id":"LC-LA-0050","lemma":"recompono","sourceKey":"recompono","model":"lego","grammar":"is, ere, -, pŏsĭtum","oldEntry":"recompono, recomponavi, recompositum (3ª)","oldPerfect":"recomponavi","oldStem":"recomponav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"recompono, –, recompositum (3ª)","authority":"Lewis & Short, recompono, no perf.; Ovid Am. 1.7.68; native explicit supine","reference":"https://thrax.mpiwg-berlin.mpg.de/mpiwg-mpdl-cms-web/lt/GetDictionaryEntries?language=lat&outputFormat=html&query=a%2A&resultPageNumber=844","note":"Se excluye el radical recomponav-; se conserva recompositum. La ausencia declarada por una fuente no prueba inexistencia absoluta."},
 "19007":{"id":"LC-LA-0051","lemma":"remollio","sourceKey":"remollio","model":"audio","grammar":"is, ire, -, itum","oldEntry":"remollio, remolliavi, remollitum (4ª)","oldPerfect":"remolliavi","oldStem":"remolliav","ordinal":null,"kind":"source-conflict-parts","newEntry":"remollio, remollivi, remollitum (4ª)","additionalPerfect":"remollivi","requiresConfirmation":true,"authority":"Georges and Latino-Sinicum, remollio ivi; Lewis & Short no perf.; Gaffiot 2016 omits perfect","reference":"https://logeion.org/remollio","note":"Georges da el perfecto; otras fuentes lo omiten. Se añade exclusivamente remollivi como parte propuesta, sin reconstruir otras formas."},
 "19204":{"id":"LC-LA-0052","lemma":"retrudo","sourceKey":"retrudo","model":"lego","grammar":"is, ere, -, trusum","oldEntry":"retrudo, retrudavi, retrusum (3ª)","oldPerfect":"retrudavi","oldStem":"retrudav","ordinal":null,"kind":"source-conflict-parts","newEntry":"retrudo, retrusi, retrusum (3ª)","additionalPerfect":"retrusi","requiresConfirmation":true,"authority":"Georges cites Hieronymus Adv. Iovin. 2.31 retrusit; LaNe prints trusi; Lewis & Short no perf.","reference":"https://logeion.org/retrudo","note":"LaNe da retrusi y Georges cita retrusit en Jerónimo. Se conserva la variante tardía como propuesta aislada con confirmación; no se genera la familia."},
 "47076":{"id":"LC-LA-0053","lemma":"circumnecto","sourceKey":"circumnecto","model":"lego","grammar":"no perf., nexum, ĕre","oldEntry":"circumnecto, circumnectavi, circumnexum (3ª)","oldPerfect":"circumnectavi","oldStem":"circumnectav","ordinal":null,"kind":"historical-lexicon-parts","newEntry":"circumnecto, circumnexui, circumnexum (3ª)","additionalPerfect":"circumnexui","requiresConfirmation":true,"authority":"Kirsch, Cornucopiae, circumnecto nexui/nexum; source Collatinus no perf.","reference":"https://mateo.uni-mannheim.de/camenaref/kirsch/kirsch1/p1/Kirsch_cornucopiae_p1_138_circvmnecto.html","note":"El diccionario histórico da nexui. Solo se ofrece la parte aislada, no se afirma testimonio antiguo verificado."},
 "47151":{"id":"LC-LA-0054","lemma":"circumstringo","sourceKey":"circumstringo","model":"lego","grammar":"no perf., strictum, 3","oldEntry":"circumstringo, circumstringavi, circumstrictum (3ª)","oldPerfect":"circumstringavi","oldStem":"circumstringav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"circumstringo, –, circumstrictum (3ª)","incomplete":true,"requiresConfirmation":true,"authority":"Lewis & Short, circum-stringo no perf.; Tertullian Pall. 1, 5; native declaration","reference":"https://atlas.perseus.tufts.edu/dictionaries/entry/urn%3Acite2%3Ascaife-viewer%3Adictionary-entries.atlas_v1%3Alat.ls.perseus-eng2-n8324/","note":"Se retira el radical generado circumstringav-. La raya es ausencia de perfecto confirmado según las fuentes cotejadas, no certificación de ausencia universal."},
 "47196":{"id":"LC-LA-0055","lemma":"circumvincio","sourceKey":"circumuincio","model":"audio","grammar":"no perf., vinctum, 4","oldEntry":"circumvincio, circumvinciavi, circumvinctum (4ª)","oldPerfect":"circumvinciavi","oldStem":"circumvinciav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"circumvincio, –, circumvinctum (4ª)","incomplete":true,"requiresConfirmation":true,"authority":"Lewis & Short, circum-vincio no perf.; Plautus Rud. 3.4.27; native declaration","reference":"https://www.alatius.com/ls/index.php?l=circumvinciam","note":"Se retira circumvinciav-. No se afirma que circumvinxi sea imposible; cotejar otras tradiciones antes de añadirlo."},
 "48278":{"id":"LC-LA-0056","lemma":"compasco","sourceKey":"compasco","model":"lego","grammar":"no perf., pastum, ĕre","oldEntry":"compasco, compascavi, compastum (3ª)","oldPerfect":"compascavi","oldStem":"compascav","ordinal":null,"kind":"source-conflict-parts","newEntry":"compasco, compavi, compastum (3ª)","additionalPerfect":"compavi","requiresConfirmation":true,"authority":"Georges and LaNe print (pavi); Lewis & Short no perf.; Gaffiot 2016 omits perfect","reference":"https://logeion.org/compasco","note":"Georges y LaNe dan pavi entre paréntesis. Se incorpora solo la parte lexicográfica candidata."},
 "52219":{"id":"LC-LA-0057","lemma":"difringo","sourceKey":"difringo","model":"lego","grammar":"no perf., fractum, 3","oldEntry":"difringo, difringavi, difractum (3ª)","oldPerfect":"difringavi","oldStem":"difringav","ordinal":null,"kind":"cross-reference-principal-parts","newEntry":"difringo, diffregi, difractum (3ª)","additionalPerfect":"diffregi","requiresConfirmation":true,"authority":"Gaffiot 1934, diffringo fregi/fractum; Lewis & Short dif-fringo (dīfr-) no perf.","reference":"https://fr.wikisource.org/wiki/Page%3AGaffiot_-_Dictionnaire_illustr%C3%A9_Latin-Fran%C3%A7ais.djvu/533","note":"Gaffiot enuncia el perfecto bajo diffringo. Se presenta la grafía geminada documentada lexicográficamente sin normalizar la identidad difringo ni inventar difregi. Se conserva el supino nativo."},
 "2107":{"id":"LC-LA-0035","lemma":"aspargo","sourceKey":"aspargo","model":"lego","grammar":"is, ere, persi, persum","oldEntry":"aspargo, aspargavi (3ª)","oldPerfect":"aspargavi","oldStem":"aspargav","ordinal":null,"kind":"cross-reference-principal-parts","newEntry":"aspargo, aspersi, aspersum (3ª)","additionalPerfect":"aspersi","supine":"aspersum","requiresConfirmation":true,"authority":"Gaffiot 2016, aspargo 1 → aspergo 1; Lewis & Short, aspargo → aspergo; Georges, aspergo","reference":"https://logeion.org/aspargo","note":"La identidad verbal es distinta del sustantivo aspargo, inis. Se conservan el lema aspargo y su clave; aspersi, aspersum son las partes de la entrada verbal a la que remiten los diccionarios, coherentes con persi/persum. Georges recoge también la grafía asparso. No se fusiona con aspergo ni se proyecta una familia completa sin confirmación."},
 "1415":{"id":"LC-LA-0036","lemma":"ango","sourceKey":"ango","model":"lego","grammar":"is, ere, -, -","oldEntry":"ango, angavi (3ª)","oldPerfect":"angavi","oldStem":"angav","ordinal":null,"kind":"grammatical-tradition-parts","newEntry":"ango, anxi, anctum / anxum (3ª)","additionalPerfect":"anxi","additionalSupines":["anctum","anxum"],"requiresConfirmation":true,"authority":"Lewis & Short, ango: Priscian p. 895 P.; Diomedes p. 366 P.; Paul. ex Fest. p. 24 Müll.","reference":"https://logeion.uchicago.edu/angat","note":"Lewis & Short atribuye las partes anxi, anctum y anxum a la tradición gramatical, no a un paradigma literario completo. Solo se ofrecen estas partes como propuestas; no se genera su familia. Se retira el perfecto automático angavi."},
 "19288":{"id":"LC-LA-0037","lemma":"rigeo","sourceKey":"rigeo","model":"moneo","grammar":"es, ere, -, -","oldEntry":"rigeo, rigeavi (2ª)","oldPerfect":"rigeavi","oldStem":"rigeav","ordinal":null,"kind":"source-conflict-parts","newEntry":"rigeo, rigui (2ª)","additionalPerfect":"rigui","incomplete":true,"requiresConfirmation":true,"authority":"Frieze-Dennison Vergil and LaNe, rigeo; Gaffiot 2016 and Lewis & Short distinguish rigesco, rigui","reference":"https://logeion.org/rigeo","note":"Frieze-Dennison y LaNe dan rigui para rigeo; Gaffiot y Lewis & Short documentan ese perfecto bajo rigesco. Se ofrece únicamente como candidato para la identidad rigeo, sin transferir ni fusionar rigesco. No se añade supino."},
 "582":{"id":"LC-LA-0038","lemma":"adsugo","sourceKey":"adsugo","model":"lego","grammar":"is, ere, -, ctum","oldEntry":"adsugo, adsugavi, adsuctum (3ª)","oldPerfect":"adsugavi","oldStem":"adsugav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"adsugo, –, adsuctum (3ª)","authority":"Gaffiot 1934, adsugo; Collatinus explicit dash and native supine","reference":"https://fr.wikisource.org/wiki/Dictionnaire_illustr%C3%A9_Latin-Fran%C3%A7ais/Adnutativus_%C3%A0_Aliquantum","note":"Gaffiot recoge el supino y no registra perfecto; se excluye el radical adsugav- generado por el modelo, conservando el supino original. No se afirma la inexistencia absoluta de otros testimonios."},
 "2056":{"id":"LC-LA-0039","lemma":"ascalpo","sourceKey":"ascalpo","model":"lego","grammar":"is, ere, -, -","oldEntry":"ascalpo, ascalpavi (3ª)","oldPerfect":"ascalpavi","oldStem":"ascalpav","ordinal":null,"kind":"unsupported-classical-perfect","newEntry":"ascalpo, –, – (3ª)","incomplete":true,"authority":"Gaffiot 2016, Lewis & Short, Georges, ascalpo; Apuleius Met. 6.9","reference":"https://logeion.org/ascalpo","note":"Las fuentes cotejadas registran el presente y el infinitivo; no se justifican ascalpavi ni un supino. La ficha queda incompleta."},
 "4945":{"id":"LC-LA-0040","lemma":"confulcio","sourceKey":"confulcio","model":"audio","grammar":"is, ire, -, fultum","oldEntry":"confulcio, confulciavi, confultum (4ª)","oldPerfect":"confulciavi","oldStem":"confulciav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"confulcio, –, confultum (4ª)","authority":"Gaffiot 1934, confulcio, fultum; Collatinus original declaration; Lewis & Short, confultus","reference":"https://fr.wikisource.org/wiki/Page:Gaffiot_-_Dictionnaire_illustr%C3%A9_Latin-Fran%C3%A7ais.djvu/397","note":"Gaffiot registra confultum (Lucr. 2,98); Lewis & Short da confultus como adjetivo/participio. Se conserva la parte original, sin reconstruir un perfecto de fulcio ni inventar confulciavi."},
 "6337":{"id":"LC-LA-0041","lemma":"denseo","sourceKey":"denseo","model":"moneo","grammar":"es, ere, - ,etum","oldEntry":"denseo, denseavi, densetum (2ª)","oldPerfect":"denseavi","oldStem":"denseav","ordinal":null,"kind":"grammatical-tradition-parts","newEntry":"denseo, densi, densetum (2ª)","additionalPerfect":"densi","requiresConfirmation":true,"authority":"Georges, denseo: Charisius 262.4; Gaffiot 2016 and Lewis & Short, denso/denseo","reference":"https://logeion.org/denseo","note":"Georges atribuye densi a Carisio, sin cita literaria; Gaffiot no da perfecto y Lewis & Short indica no perf. Se ofrece esa parte gramatical como propuesta, no una conjugación certificada; se distingue denso, densavi, densatum."},
 "6358":{"id":"LC-LA-0042","lemma":"depango","sourceKey":"depango","model":"lego","grammar":"is, ere, -, pactum","oldEntry":"depango, depangavi, depactum (3ª)","oldPerfect":"depangavi","oldStem":"depangav","ordinal":null,"kind":"documented-perfect-absence","newEntry":"depango, –, depactum (3ª)","incomplete":true,"requiresConfirmation":true,"authority":"Gaffiot 2016, Lewis & Short, Georges, depango; OLD-attributed secondary index lists depegi","reference":"https://logeion.org/depango","note":"Gaffiot, Georges y Lewis & Short no recogen el perfecto. Un índice secundario atribuye depegi al OLD; requiere verificación en la entrada original. Se elimina depangavi del análisis efectivo, sin afirmar ausencia absoluta ni insertar depegi automáticamente."},
 "6522":{"id":"LC-LA-0043","lemma":"detendo","sourceKey":"detendo","model":"lego","grammar":"is, ere, -, tensum","oldEntry":"detendo, detendavi, detensum (3ª)","oldPerfect":"detendavi","oldStem":"detendav","ordinal":null,"kind":"source-conflict-parts","newEntry":"detendo, detendi, detensum (3ª)","additionalPerfect":"detendi","requiresConfirmation":true,"authority":"Kirsch, Cornucopiae, detendo; Gaffiot 1934, detendo (tensum; no printed perfect)","reference":"https://mateo.uni-mannheim.de/camenaref/kirsch/kirsch1/p1/Kirsch_cornucopiae_p1_220_despvo.html","note":"El diccionario histórico de Kirsch da detendi; Gaffiot no enuncia el perfecto. Se mantiene la forma únicamente como propuesta lexicográfica, sin generar su paradigma."},
 "6964":{"id":"LC-LA-0044","lemma":"divendo","sourceKey":"diuendo","model":"lego","grammar":"is, ere, -, uenditum","oldEntry":"divendo, divendavi, divenditum (3ª)","oldPerfect":"divendavi","oldStem":"divendav","ordinal":null,"kind":"source-conflict-parts","newEntry":"divendo, divendidi, divenditum (3ª)","additionalPerfect":"divendidi","requiresConfirmation":true,"authority":"Georges, divendo (vendidi); Gaffiot 2016 and Lewis & Short, divendo","reference":"https://logeion.org/divendo","note":"Georges da el perfecto entre paréntesis; Gaffiot lo omite y Lewis & Short indica no perf. Se ofrece la variante como candidato y se conserva el supino nativo."},
 "65585":{"id":"LC-LA-0045","lemma":"nigrefacio","sourceKey":"nigrefacio","model":"facio","grammar":"is, ere, feci, factum","oldEntry":"nigrefacio, nigrefaciavi (mx.)","oldPerfect":"nigrefaciavi","oldStem":"nigrefaciav","ordinal":null,"kind":"historical-lexicon-parts","newEntry":"nigrefacio, nigrefeci, nigrefactum (mx.)","additionalPerfect":"nigrefeci","supine":"nigrefactum","requiresConfirmation":true,"authority":"Estienne/Gesner, Thesaurus, nigrefacio (feci, factum); original Collatinus notation","reference":"https://mateo.uni-mannheim.de/camenaref/gesner/gesner1/v3/Estienne-Gesner_thesaurus_3-n-o.html","note":"La tradición lexicográfica documenta las partes, pero no se ha verificado un paradigma literario antiguo completo. Se añaden las partes aisladas y se conserva la identidad exacta."},
 "48050":{"id":"LC-LA-0017","lemma":"commando","sourceKey":"commando","model":"lego","grammar":"no perf., sum, ĕre","oldEntry":"commando, commansus sum (3ª)","ordinal":14239,"oldStem":"commandav","oldPerfect":"commandavi","newEntry":"commando, –, commansum (3ª)","authority":"Lewis & Short: explicit no perf. and supine suffix sum; original Collatinus declaration and generated-only perfect","reference":"https://logeion.org/commando","kind":"documented-perfect-absence","note":"La fuente declara no perf.; el supuesto perfecto del modelo carece de respaldo en el cotejo. El supino se conserva. No se afirma la inexistencia absoluta de testimonios."},
 "70649":{"id":"LC-LA-0018","lemma":"praerado","sourceKey":"praerado","model":"lego","grammar":"no perf., sum, 3","oldEntry":"praerado, praerasus sum (3ª)","ordinal":52541,"oldStem":"praeradav","oldPerfect":"praeradavi","newEntry":"praerado, –, praerasum (3ª)","authority":"Lewis & Short: explicit no perf. and supine suffix sum; original Collatinus declaration and generated-only perfect","reference":"https://thrax.mpiwg-berlin.mpg.de/mpiwg-mpdl-cms-web/lt/GetDictionaryEntries?language=lat&outputFormat=html&query=a%2A&resultPageNumber=788","kind":"documented-perfect-absence","note":"La fuente declara no perf.; el supuesto perfecto del modelo carece de respaldo en el cotejo. El supino se conserva. No se afirma la inexistencia absoluta de testimonios."},
 "71602":{"id":"LC-LA-0019","lemma":"prospergo","sourceKey":"prospergo","model":"lego","grammar":"no perf., sum, 3","oldEntry":"prospergo, prospersus sum (3ª)","ordinal":null,"oldStem":"prospergav","oldPerfect":"prospergavi","newEntry":"prospergo, –, prospersum (3ª)","authority":"Lewis & Short: explicit no perf. and supine suffix sum; original Collatinus declaration and generated-only perfect","reference":"https://logeion.org/prospergo","kind":"documented-perfect-absence","note":"La fuente declara no perf.; el supuesto perfecto del modelo carece de respaldo en el cotejo. El supino se conserva. No se afirma la inexistencia absoluta de testimonios."},
 "71711":{"id":"LC-LA-0020","lemma":"proverto","sourceKey":"prouerto","model":"lego","grammar":"no perf., sum, 3","oldEntry":"proverto, proversus sum (3ª)","ordinal":54141,"oldStem":"provertav","oldPerfect":"provertavi","newEntry":"proverto, –, proversum (3ª)","authority":"Lewis & Short: explicit no perf. and supine suffix sum; original Collatinus declaration and generated-only perfect","reference":"https://atlas.perseus.tufts.edu/dictionaries/entry/urn:cite2:scaife-viewer:dictionary-entries.atlas_v1:lat.ls.perseus-eng2-n39201/","kind":"documented-perfect-absence","note":"La fuente declara no perf.; el supuesto perfecto del modelo carece de respaldo en el cotejo. El supino se conserva. No se afirma la inexistencia absoluta de testimonios."},
 "71728":{"id":"LC-LA-0021","lemma":"provorto","sourceKey":"prouorto","model":"lego","grammar":"no perf., sum, 3","oldEntry":"provorto, provorsus sum (3ª)","ordinal":null,"oldStem":"provortav","oldPerfect":"provortavi","newEntry":"provorto, –, provorsum (3ª)","authority":"Lewis & Short: explicit no perf. and supine suffix sum; original Collatinus declaration and generated-only perfect","reference":"https://atlas.perseus.tufts.edu/dictionaries/entry/urn:cite2:scaife-viewer:dictionary-entries.atlas_v1:lat.ls.perseus-eng2-n39201/","kind":"documented-perfect-absence","note":"La fuente declara no perf.; el supuesto perfecto del modelo carece de respaldo en el cotejo. El supino se conserva. No se afirma la inexistencia absoluta de testimonios."},
 "72852":{"id":"LC-LA-0022","lemma":"redaccendo","sourceKey":"redaccendo","model":"lego","grammar":"no perf., sum, 3","oldEntry":"redaccendo, redaccensus sum (3ª)","ordinal":56081,"oldStem":"redaccendav","oldPerfect":"redaccendavi","newEntry":"redaccendo, –, redaccensum (3ª)","authority":"Lewis & Short: explicit no perf. and supine suffix sum; original Collatinus declaration and generated-only perfect","reference":"https://logeion.org/redaccendo","kind":"documented-perfect-absence","note":"La fuente declara no perf.; el supuesto perfecto del modelo carece de respaldo en el cotejo. El supino se conserva. No se afirma la inexistencia absoluta de testimonios."},
 "77011":{"id":"LC-LA-0023","lemma":"subinvideo","sourceKey":"subinuideo","model":"moneo","grammar":"no perf., sum, 2","oldEntry":"subinvideo, subinvisus sum (2ª)","ordinal":63442,"oldStem":"subinvideav","oldPerfect":"subinvideavi","newEntry":"subinvideo, –, subinvisum (2ª)","authority":"Lewis & Short: explicit no perf. and supine suffix sum; original Collatinus declaration and generated-only perfect","reference":"https://www.alatius.com/ls/index.php?l=subinvideo","kind":"documented-perfect-absence","note":"La fuente declara no perf.; el supuesto perfecto del modelo carece de respaldo en el cotejo. El supino se conserva. No se afirma la inexistencia absoluta de testimonios."},
 "72657":{"id":"LC-LA-0024","lemma":"raucio","sourceKey":"raucio","model":"audio","grammar":"no perf., sum, 4, intr.","oldEntry":"raucio, rausus sum (4ª)","ordinal":55778,"oldPerfect":"rausi","newEntry":"raucio, rausi, rausum (4ª)","authority":"Gaffiot 2016 and Georges; explicit native radical versus Lewis & Short no perf.","reference":"https://logeion.org/raucio","kind":"source-conflict-format","requiresConfirmation":true,"note":"Gaffiot y Georges recogen rausi; Prisciano documenta el paradigma. Lewis & Short declara no perf. Se conserva la forma explícita y se solicita confirmación docente."},
 "73088":{"id":"LC-LA-0025","lemma":"relido","sourceKey":"relido","model":"lego","grammar":"no perf., sum, 3","oldEntry":"relido, relisus sum (3ª)","ordinal":56453,"oldPerfect":"relisi","newEntry":"relido, relisi, relisum (3ª)","authority":"Gaffiot 2016 and Georges; explicit native radical versus Lewis & Short no perf.","reference":"https://logeion.org/relido","kind":"source-conflict-format","requiresConfirmation":true,"note":"Gaffiot y Georges recogen relisi; Lewis & Short declara no perf. Se conserva la forma explícita del motor y se solicita confirmación docente."},
 "4100":{"id":"LC-LA-0026","lemma":"circumlino","sourceKey":"circumlino","model":"lego","grammar":"is, ere, lininisti, linistum","oldEntry":"circumlino, circumlinisti, circumlitum (3ª)","ordinal":null,"oldStem":"circumlinist","oldPerfect":"circumlinisti","newEntry":"circumlino, –, circumlitum (3ª)","authority":"Lewis & Short, circumlino; Vulgate Ezekiel 23.40; Gaffiot 1934, circumlino","reference":"https://atlas.perseus.tufts.edu/dictionaries/entry/urn:cite2:scaife-viewer:dictionary-entries.atlas_v1:lat.ls.perseus-eng2-n8231/","kind":"attested-second-person-only","incomplete":true,"requiresConfirmation":true,"attestedSecondPerson":"circumlinisti","note":"Circumlinisti se documenta como 2ª persona singular del perfecto (Vulgata, Ez 23,40). No hay perfecto de 1ª persona confirmado en las fuentes cotejadas; no se genera un paradigma a partir de circumlinist-. Se conserva circumlitum."},
 "7399":{"id":"LC-LA-0027","lemma":"elavo","sourceKey":"elauo","model":"amo","grammar":"as, are, lāvi, lautum (lōtum)","oldEntry":"elavo, elavavi, elautum / elotum (1ª)","ordinal":23111,"oldStem":"elavav","newStem":"elav","oldPerfect":"elavavi","newEntry":"elavo, elavi, elautum / elotum (1ª)","authority":"Gaffiot 2016; Lewis & Short; Georges; Plautus Asin. 135 and Rud. 1307","reference":"https://logeion.org/elavo","kind":"perfect-stem"},
 "16928":{"id":"LC-LA-0028","lemma":"piso","sourceKey":"piso4","model":"lego","grammar":"is, ere, pinsi (pinsŭi), pinsum (pinsĭtum, pistum)","oldEntry":"piso, pinsi, pinsum (3ª)","ordinal":null,"oldStem":"pinst","newStem":"pist","oldSupine":"pinstum","newEntry":"piso, pinsi / pinsui, pinsum / pinsitum / pistum (3ª)","authority":"Lewis & Short, pinso/piso (3); Georges 1 pinso; Gaffiot 2016 2 pinso","reference":"https://logeion.org/pinso","kind":"malformed-radical","note":"Solo se enmienda la identidad piso4 de 3ª conjugación; las variantes pinsi/pinsui, pinsum/pinsitum se conservan. No se fusiona con el verbo de 1ª conjugación."},
 "8085":{"id":"LC-LA-0029","lemma":"expando","sourceKey":"expando","model":"lego","grammar":"is, ere, pandi, pansum (passum)","oldEntry":"expando, expandi, expansum (3ª)","ordinal":25472,"oldPerfect":"expandi","supine":"expassum","newEntry":"expando, expandi, expansum / expassum (3ª)","authority":"Lewis & Short, expando; Caecilius apud Gellius 15.15.2 (expassum)","reference":"https://logeion.org/expando","kind":"attested-variant-supplement","note":"Expassum se documenta en Cecilio citado por Gelio; no se genera su familia participial completa."},
 "13728":{"id":"LC-LA-0030","lemma":"mingo","sourceKey":"mingo","model":"lego","grammar":"is, ere, minxi, minctum (mictum)","oldEntry":"mingo, minxi, minctum (3ª)","ordinal":41337,"oldPerfect":"minxi","supine":"mictum","newEntry":"mingo, minxi, minctum / mictum (3ª)","authority":"Gaffiot 2016; Lewis & Short; Horace Sat. 1.8.38 (mictum)","reference":"https://logeion.org/mingo","kind":"attested-variant-supplement","note":"Supino mictum atestiguado; se conserva minctum. No se genera un paradigma participial nuevo."},
 "17862":{"id":"LC-LA-0031","lemma":"procurro","sourceKey":"procurro","model":"lego","grammar":"is, ere, curri (cucurri), cursum","oldEntry":"procurro, procurri, procursum (3ª)","ordinal":53319,"oldPerfect":"procurri","additionalPerfect":"procucurri","newEntry":"procurro, procurri / procucurri, procursum (3ª)","authority":"Gaffiot 2016; Lewis & Short; Livy 25.11 (procucurrissent)","reference":"https://logeion.org/procurro","kind":"attested-variant-supplement","note":"Se añade la variante del perfecto impresa sin fabricar un nuevo paradigma."},
 "6446":{"id":"LC-LA-0032","lemma":"descisco","sourceKey":"descisco","model":"lego","grammar":"is, ere, sciui (ii), scitum","oldEntry":"descisco, descivi, descitum (3ª)","ordinal":20011,"oldPerfect":"descivi","additionalPerfect":"descii","newEntry":"descisco, descivi / descii, descitum (3ª)","authority":"Gaffiot 1934 and Lewis & Short, descisco (both perfect variants)","reference":"https://atlas.perseus.tufts.edu/dictionaries/entry/urn:cite2:scaife-viewer:dictionary-entries.atlas_v1:lat.ls.perseus-eng2-n13335/","kind":"attested-variant-supplement","note":"Se conserva descivi y se incorpora la variante descii documentada en el enunciado."},
 "19110":{"id":"LC-LA-0033","lemma":"rescisco","sourceKey":"rescisco","model":"lego","grammar":"is, ere, īvi (ii), ītum","oldEntry":"rescisco, rescivi, rescitum (3ª)","ordinal":56872,"oldPerfect":"rescivi","additionalPerfect":"rescii","newEntry":"rescisco, rescivi / rescii, rescitum (3ª)","authority":"Lewis & Short, rescisco (two perfect variants); Nepos Dat. 2.4 (resciit); Gaffiot distinguishes rescio","reference":"https://www.alatius.com/ls/index.php?l=resciscet","kind":"attested-variant-supplement","requiresConfirmation":true,"note":"Lewis & Short y la declaración de Collatinus admiten ambas variantes; Gaffiot separa rescio. Se mantiene la identidad y se pide confirmación del uso."},
 "17521":{"id":"LC-LA-0034","lemma":"praemordeo","sourceKey":"praemordeo","model":"moneo","grammar":"es, ere, morsi (mordi), morsum","oldEntry":"praemordeo, praemorsi, praemorsum (2ª)","ordinal":52411,"oldPerfect":"praemorsi","additionalPerfect":"praemordi","newEntry":"praemordeo, praemorsi / praemordi, praemorsum (2ª)","authority":"Lewis & Short, praemordeo; Priscian, Gramm. II 482.2","reference":"https://atlas.perseus.tufts.edu/dictionaries/entry/urn:cite2:scaife-viewer:dictionary-entries.atlas_v1:lat.ls.perseus-eng2-n37772/","kind":"attested-variant-supplement","note":"Prisciano documenta praemordi; no se inventa una familia adicional."},
 "4256":{"id":"LC-LA-0012","lemma":"claudo","sourceKey":"claudo2","model":"lego","grammar":"is, ere, clausi, clausum, intr.","oldStem":"claudav","oldPerfect":"claudavi","oldEntry":"claudo, claudavi, clausum (3ª)","newEntry":"claudo, –, clausum (3ª)","ordinal":13129,"authority":"Lewis & Short, claudeo/claudo (no perf.); native intransitive gloss; Gaffiot 2016, claudo 2","reference":"https://www.alatius.com/ls/index.php?l=clausi","kind":"documented-perfect-absence","incomplete":true,"note":"Identidad 4256 (claudo2), ‘cojear, renquear; vacilar’: Lewis & Short no documenta perfecto y da el sufijo del supino -sum. Se excluye claudavi, generado por el modelo; se conserva clausum del original. No se transfiere clausi de claudo 4257. Revisión docente de la discrepancia con la declaración original."},
 "15956":{"id":"LC-LA-0013","lemma":"pavefacio","sourceKey":"pauefacio","model":"facio","grammar":"is, ere, feci, factum","oldStem":"pavefaciav","newStem":"pavefec","oldPerfect":"pavefaciavi","oldEntry":"pavefacio, pavefaciavi, pavefactum (mx.)","newEntry":"pavefacio, pavefeci, pavefactum (mx.)","ordinal":47864,"authority":"Lewis & Short, pavefacio; Augustine, Quaest. in Hept. 7.27 (pavefecit); native feci, factum","reference":"https://www.alatius.com/ls/index.php?l=pavefacio","kind":"perfect-stem"},
 "72110":{"id":"LC-LA-0014","lemma":"putisco","sourceKey":"putisco","model":"lego","grammar":"pūtŭi, 3, intr.","oldStem":"putiscav","newStem":"putu","oldPerfect":"putiscavi","oldEntry":"putisco, putiscavi (3ª)","newEntry":"putisco, putui (3ª)","ordinal":54775,"authority":"Lewis & Short, putesco/putisco; Horace Sat. 2.4.66 (putuit); native pūtŭi","reference":"https://www.alatius.com/ls/index.php?l=putuit","kind":"perfect-stem","incomplete":true,"note":"Perfecto putui documentado; no se reconstruye un supino ausente."},
 "73622":{"id":"LC-LA-0015","lemma":"revivesco","sourceKey":"reuiuesco","model":"lego","grammar":"vixi, 3, intr.","oldStem":"revivescav","newStem":"revix","oldPerfect":"revivescavi","oldEntry":"revivesco, revivescavi (3ª)","newEntry":"revivesco, revixi (3ª)","ordinal":57246,"authority":"Lewis & Short, revivisco/revivesco; Cicero Att. 6.2.4 (revixerunt), Livy 26.41.25 (revixisse); native vixi","reference":"https://cld.bbaw.de/lemma/lat/revivisco","kind":"perfect-stem","incomplete":true,"note":"Perfecto revixi documentado; se conserva la variante gráfica de esta identidad y no se reconstruye un supino ausente."},
 "80994":{"id":"LC-LA-0016","lemma":"vivisco","sourceKey":"uiuisco","model":"lego","grammar":"vixi, 3, intr.","oldStem":"viviscav","newStem":"vix","oldPerfect":"viviscavi","oldEntry":"vivisco, viviscavi (3ª)","newEntry":"vivisco, vixi (3ª)","ordinal":71580,"authority":"Lewis & Short, vivesco/vivisco; Columella Arb. 16.2 (vixerit); native vixi","reference":"https://www.alatius.com/ls/index.php?l=vivescit","kind":"perfect-stem","incomplete":true,"note":"Perfecto vixi documentado; no se fusiona con vivo ni se reconstruye un supino ausente."},
 '21239':{id:'LC-LA-0006',lemma:'subjicio',model:'capio',grammar:'is, ere, ieci, iectum',oldStem:'subjiciav',newStem:'subjec',oldPerfect:'subjiciavi',oldEntry:'subjicio, subjiciavi (mx.)',newEntry:'subjicio, subjeci, subjectum (mx.)',supine:'subjectum',ordinal:63470,authority:'Gaffiot 2016; Lewis & Short, subicio',reference:'https://alatius.com/ls/index.php?l=subjectos',kind:'perfect-stem'},
 '4847':{id:'LC-LA-0007',lemma:'concustodio',model:'audio',grammar:'is, ire, iui, itum',oldStem:'concustodi(',newStem:'concustodit',oldSupine:'concustodi(um',oldEntry:'concustodio, concustodivi, concustodi(um (4ª)',newEntry:'concustodio, concustodivi, concustoditum (4ª)',ordinal:15127,authority:'Gaffiot 2016, concustodio',reference:'https://github.com/Gaffiot/digital-gaffiot-json/tree/f88dc7480d44e6f3713e46770ef2c473fee77694',kind:'malformed-radical'},
 '81890':{id:'LC-LA-0009',lemma:'prendo',anchorQuery:'prendidi',model:'lego',grammar:'is, ere, i, prensum',oldPerfect:'prendidi',oldEntry:'prendo, prendidi (3ª)',newEntry:'prendo, prendi / prendidi, prensum (3ª)',supine:'prensum',additionalPerfect:'prendi',ordinal:52992,authority:'Gaffiot 2016, prendo → prehendo; Lewis & Short, prehendo',reference:'https://www.gaffiot.org/77317',kind:'attested-variant-supplement'},
 '19710':{id:'LC-LA-0010',lemma:'sapio',model:'capio',grammar:'is, ere, ii',oldStem:'sapiav',newStem:'sapiv',oldPerfect:'sapiavi',oldEntry:'sapio, sapiavi (mx.)',newEntry:'sapio, sapii / sapivi / sapui (mx.)',additionalPerfects:['sapii','sapui'],incomplete:true,note:'Gaffiot documenta sapii, sapivi y sapui (este último tardío). No se inventa un supino.',ordinal:58712,authority:'Gaffiot 2016, sapio; Lewis & Short, sapio',reference:'https://www.gaffiot.org/83046',kind:'perfect-stem'},
 '18528':{id:'LC-LA-0011',lemma:'quatio',model:'capio',grammar:'is, ere, -, quassum',oldStem:'quatiav',oldPerfect:'quatiavi',oldEntry:'quatio, quatiavi, quassum (mx.)',newEntry:'quatio, –, quassum (mx.)',note:'El perfecto activo no se usa en latín clásico (Lewis & Short, quatio); se conserva quassum.',ordinal:55223,authority:'Lewis & Short, quatio (no perf.); declaración original de Collatinus',reference:'https://atlas.perseus.tufts.edu/dictionaries/entry/urn:cite2:scaife-viewer:dictionary-entries.atlas_v1:lat.ls.perseus-eng2-n40053/',kind:'documented-perfect-absence'},
 '1204':{id:'LC-LA-0008',lemma:'ambigo',model:'lego',grammar:'is, ere, igi, actum',oldStem:'ambigav',oldPerfect:'ambigavi',oldEntry:'ambigo, ambigavi (3ª)',newEntry:'ambigo (3ª)',ordinal:3538,authority:'Gaffiot 2016; Lewis & Short, ambigo (perfect not used)',reference:'https://alatius.com/ls/index.php?l=ambigis',kind:'unsupported-classical-perfect'}
});
const foldPrincipal=s=>latinForm(s).replaceAll('j','i').replaceAll('v','u').replaceAll('æ','ae').replaceAll('œ','oe');
// Frozen source contradiction, NOT an editorial exclusion or a proof of
// absence. Derived from verified native slots, not from an invented paradigm.
// Separate from principalErrata: retain every reading and original citation.
const pendingPrincipalAbsence=new Map([
 ["19030","renodo","renodo","amo","no perf., ātum, 1","renodavi","renodo, renodavi, renodatum (1ª)"],
 ["21007","stello","stello","amo","no perf., ātum, 1","stellavi","stello, stellavi, stellatum (1ª)"],
 ["40926","adjugo","adiugo","amo","no perf., ātum, 1","adjugavi","adjugo, adjugavi, adjugatum (1ª)"],
 ["43790","attingụo","attinguo","lego","no perf., tinctum, ĕre","attingụavi","attinguo, attinguavi, attinctum (3ª)"],
 ["43807","attribulo","attribulo","amo","no perf., ātum, āre","attribulavi","attribulo, attribulavi, attribulatum (1ª)"],
 ["45413","camino","camino","amo","no perf., ātum, 1","caminavi","camino, caminavi, caminatum (1ª)"],
 ["46528","chalo","chalo","amo","no perf., ātum, 1","chalavi","chalo, chalavi, chalatum (1ª)"],
 ["46935","circumaggero","circumaggero","amo","no perf., ātum, 1","circumaggeravi","circumaggero, circumaggeravi, circumaggeratum (1ª)"],
 ["47286","clarigo","clarigo","amo","no perf., ātum, 1, intr.","clarigavi","clarigo, clarigavi, clarigatum (1ª)"],
 ["47295","clathro","clathro","amo","no perf., ātum, 1","clathravi","clathro, clathravi, clathratum (1ª)"],
 ["47296","clatro","clatro","amo","no perf., ātum, 1","clatravi","clatro, clatravi, clatratum (1ª)"],
 ["47316","clavo","clauo","amo","no perf., ātum, 1","clavavi","clavo, clavavi, clavatum (1ª)"],
 ["47428","clypeo","clypeo","amo","no perf., ātum, 1","clypeavi","clуpeo, clуpeavi, clуpeatum (1ª)"],
 ["47493","coaggero","coaggero","amo","no perf., ātum, 1","coaggeravi","coaggero, coaggeravi, coaggeratum (1ª)"],
 ["47496","coagito","coagito","amo","no perf., ātum, 1","coagitavi","coagito, coagitavi, coagitatum (1ª)"],
 ["47520","coapto","coapto","amo","no perf., ātum, 1","coaptavi","coapto, coaptavi, coaptatum (1ª)"],
 ["47994","combino","combino","amo","no perf., ātum, 1","combinavi","combino, combinavi, combinatum (1ª)"],
 ["48053","commanduco","commanduco","amo","no perf., ātum, 1","commanducavi","commanduco, commanducavi, commanducatum (1ª)"],
 ["48069","commastico","commastico","amo","no perf., ātum, 1","commasticavi","commastico, commasticavi, commasticatum (1ª)"],
 ["48211","commundo","commundo","amo","no perf., ātum, 1","commundavi","commundo, commundavi, commundatum (1ª)"],
 ["48351","complanto","complanto","amo","no perf., ātum, 1","complantavi","complanto, complantavi, complantatum (1ª)"],
 ["48423","compresso","compresso","amo","no perf., ātum, 1","compressavi","compresso, compressavi, compressatum (1ª)"],
 ["48472","conbino","conbino","amo","no perf., ātum, 1","conbinavi","conbino, conbinavi, conbinatum (1ª)"],
 ["48498","concateno","concateno","amo","no perf., ātum, 1","concatenavi","concateno, concatenavi, concatenatum (1ª)"],
 ["48504","concavo","concauo","amo","no perf., ātum, 1","concavavi","concavo, concavavi, concavatum (1ª)"],
 ["48648","concrispo","concrispo","amo","no perf., ātum, 1","concrispavi","concrispo, concrispavi, concrispatum (1ª)"],
 ["48834","configuro","configuro","amo","no perf., ātum, 1","configuravi","configuro, configuravi, configuratum (1ª)"],
 ["48852","confisco","confisco","amo","no perf., ātum, 1","confiscavi","confisco, confiscavi, confiscatum (1ª)"],
 ["48893","confoedero","confoedero","amo","no perf., ātum, 1","confoederavi","confoedero, confoederavi, confoederatum (1ª)"],
 ["48930","confrequento","confrequento","amo","no perf., ātum, 1","confrequentavi","confrequento, confrequentavi, confrequentatum (1ª)"],
 ["48969","congenero","congenero","amo","no perf., ātum, 1","congeneravi","congenero, congeneravi, congeneratum (1ª)"],
 ["48992","conglacio","conglacio","amo","no perf., ātum, 1","conglaciavi","conglacio, conglaciavi, conglaciatum (1ª)"],
 ["49119","consarcino","consarcino","amo","no perf., ātum, 1","consarcinavi","consarcino, consarcinavi, consarcinatum (1ª)"],
 ["49250","consolido","consolido","amo","no perf., ātum, 1","consolidavi","consolido, consolidavi, consolidatum (1ª)"],
 ["49306","consputo","consputo","amo","no perf., ātum, 1","consputavi","consputo, consputavi, consputatum (1ª)"],
 ["49487","contigno","contigno","amo","no perf., ātum, 1","contignavi","contigno, contignavi, contignatum (1ª)"],
 ["49572","contribulo","contribulo","amo","no perf., ātum, 1","contribulavi","contribulo, contribulavi, contribulatum (1ª)"],
 ["49678","convitio","conuitio","amo","no perf., ātum, 1","convitiavi","convitio, convitiavi, convitiatum (1ª)"],
 ["50057","crasso","crasso","amo","no perf., ātum, 1","crassavi","crasso, crassavi, crassatum (1ª)"],
 ["50147","cribello","cribello","amo","no perf., ātum, 1","cribellavi","cribello, cribellavi, cribellatum (1ª)"],
 ["50163","crinio","crinio","audio","no perf., ītum, 4","criniavi","crinio, criniavi, crinitum (4ª)"],
 ["50364","cultello","cultello","amo","no perf., ātum, 1","cultellavi","cultello, cultellavi, cultellatum (1ª)"],
 ["50523","cuspido","cuspido","amo","no perf., ātum, 1","cuspidavi","cuspido, cuspidavi, cuspidatum (1ª)"],
 ["50913","decorio","decorio","amo","no perf., ātum, 1","decoriavi","decorio, decoriavi, decoriatum (1ª)"],
 ["50917","decortico","decortico","amo","no perf., ātum, 1","decorticavi","decortico, decorticavi, decorticatum (1ª)"],
 ["51132","deglabro","deglabro","amo","no perf., ātum, 1","deglabravi","deglabro, deglabravi, deglabratum (1ª)"],
 ["51227","delavo","delauo","amo","no perf., lōtum, āre","delavavi","delavo, delavavi, delotum / delavatum (1ª)"],
 ["51323","delumbo","delumbo","amo","no perf., ātum, 1","delumbavi","delumbo, delumbavi, delumbatum (1ª)"],
 ["51392","demorsito","demorsito","amo","no perf., ātum, 1","demorsitavi","demorsito, demorsitavi, demorsitatum (1ª)"],
 ["51665","deruncino","deruncino","amo","no perf., ātum, 1","deruncinavi","deruncino, deruncinavi, deruncinatum (1ª)"],
 ["51669","desalto","desalto","amo","no perf., ātum, 1","desaltavi","desalto, desaltavi, desaltatum (1ª)"],
 ["51706","desicco","desicco","amo","no perf., ātum, 1","desiccavi","desicco, desiccavi, desiccatum (1ª)"],
 ["51767","desponso","desponso","amo","no perf., ātum, 1","desponsavi","desponso, desponsavi, desponsatum (1ª)"],
 ["51830","detento","detento","amo","no perf., ātum, 1","detentavi","detento, detentavi, detentatum (1ª)"],
 ["51857","detorno","detorno","amo","no perf., ātum, 1","detornavi","detorno, detornavi, detornatum (1ª)"],
 ["51883","devasto","deuasto","amo","no perf., ātum, 1","devastavi","devasto, devastavi, devastatum (1ª)"],
 ["52265","dijugo","diiugo","amo","no perf., ātum, 1","dijugavi","dijugo, dijugavi, dijugatum (1ª)"],
 ["52544","disjugo","disiugo","amo","no perf., ātum, 1","disjugavi","disjugo, disjugavi, disjugatum (1ª)"],
 ["53307","edecimo","edecimo","amo","no perf., ātum, 1","edecimavi","edecimo, edecimavi, edecimatum (1ª)"],
 ["53308","edecumo","edecumo","amo","no perf., ātum, 1","edecumavi","edecumo, edecumavi, edecumatum (1ª)"],
 ["53521","elaqueo","elaqueo","amo","no perf., ātum, 1","elaqueavi","elaqueo, elaqueavi, elaqueatum (1ª)"],
 ["53659","elutrio","elutrio","amo","no perf., ātum, 1","elutriavi","elutrio, elutriavi, elutriatum (1ª)"],
 ["53665","emacio","emacio","amo","no perf., ātum, 1","emaciavi","emacio, emaciavi, emaciatum (1ª)"],
 ["53719","emeo","emeo","amo","no perf., ātum, 1","emeavi","emeo, emeavi, emeatum (1ª)"],
 ["53784","emplastro","emplastro","amo","no perf., ātum, 1","emplastravi","emplastro, emplastravi, emplastratum (1ª)"],
 ["53830","emuto","emuto","amo","no perf., ātum, 1","emutavi","emuto, emutavi, emutatum (1ª)"],
 ["54270","erudero","erudero","amo","no perf., ātum, 1","eruderavi","erudero, eruderavi, eruderatum (1ª)"],
 ["54358","etussio","etussio","audio","no perf., ītum, 4","etussiavi","etussio, etussiavi, etussitum (4ª)"],
 ["54368","evacuo","euacuo","amo","no perf., ātum, 1","evacuavi","evacuo, evacuavi, evacuatum (1ª)"],
 ["54374","evagino","euagino","amo","no perf., ātum, 1","evaginavi","evagino, evaginavi, evaginatum (1ª)"],
 ["54412","eventilo","euentilo","amo","no perf., ātum, 1","eventilavi","eventilo, eventilavi, eventilatum (1ª)"],
 ["54573","exalbo","exalbo","amo","no perf., ātum, 1","exalbavi","exalbo, exalbavi, exalbatum (1ª)"],
 ["55301","exterebro","exterebro","amo","no perf., ātum, 1","exterebravi","exterebro, exterebravi, exterebratum (1ª)"],
 ["55368","extussio","extussio","audio","no perf., ītum, 4","extussiavi","extussio, extussiavi, extussitum (4ª)"],
 ["55389","exungo","exungo","lego","no perf., unctum, 3","exungavi","exungo, exungavi, exunctum (3ª)"],
 ["55643","fascio","fascio","amo","no perf., ātum, 1","fasciavi","fascio, fasciavi, fasciatum (1ª)"],
 ["55717","februo","februo","amo","no perf., ātum, 1","februavi","februo, februavi, februatum (1ª)"],
 ["56013","fissiculo","fissiculo","amo","no perf., ātum, 1","fissiculavi","fissiculo, fissiculavi, fissiculatum (1ª)"],
 ["56022","fistuco","fistuco","amo","no perf., ātum, 1","fistucavi","fistuco, fistucavi, fistucatum (1ª)"],
 ["56269","follico","follico","amo","no perf., ātum, 1, intr.","follicavi","follico, follicavi, follicatum (1ª)"],
 ["58776","imagino","imagino","amo","no perf., ātum, 1","imaginavi","imagino, imaginavi, imaginatum (1ª)"],
 ["58787","imbracteo","imbracteo","amo","no perf., ātum, 1","imbracteavi","imbracteo, imbracteavi, imbracteatum (1ª)"],
 ["58792","imbrico","imbrico","amo","no perf., ātum, 1","imbricavi","imbrico, imbricavi, imbricatum (1ª)"],
 ["59029","impingụo","impinguo","amo","no perf., ātum, 1","impingụavi","impinguo, impinguavi, impinguatum (1ª)"],
 ["59069","imporco","imporco","amo","no perf., ātum, 1","imporcavi","imporco, imporcavi, imporcatum (1ª)"],
 ["62361","leno","leno2","amo","no perf., ātum, 1","lenavi","leno, lenavi, lenatum (1ª)"],
 ["63890","melioro","melioro","amo","no perf., ātum, 1","melioravi","melioro, melioravi, melioratum (1ª)"],
 ["64314","minio","minio","amo","no perf., ātum, 1","miniavi","minio, miniavi, miniatum (1ª)"],
 ["64331","minoro","minoro","amo","no perf., ātum, 1","minoravi","minoro, minoravi, minoratum (1ª)"],
 ["66351","obvagulo","obuagulo","amo","no perf., ātum, 1","obvagulavi","obvagulo, obvagulavi, obvagulatum (1ª)"],
 ["66368","obvigilo","obuigilo","amo","no perf., ātum, 1, intr.","obvigilavi","obvigilo, obvigilavi, obvigilatum (1ª)"],
 ["66895","opprobro","opprobro","amo","no perf., ātum, 1","opprobravi","opprobro, opprobravi, opprobratum (1ª)"],
 ["67370","palmo","palmo","amo","no perf., ātum, 1","palmavi","palmo, palmavi, palmatum (1ª)"],
 ["68448","performido","performido","amo","no perf., ātum, 1","performidavi","performido, performidavi, performidatum (1ª)"],
 ["68473","perfrigero","perfrigero","amo","no perf., ātum, 1","perfrigeravi","perfrigero, perfrigeravi, perfrigeratum (1ª)"],
 ["68620","perlino","perlino","lego","no perf., lĭtum, 3","perlinavi","perlino, perlinavi, perlitum (3ª)"],
 ["68953","persulco","persulco","amo","no perf., ātum, 1","persulcavi","persulco, persulcavi, persulcatum (1ª)"],
 ["69408","pilo","pilo","amo","no perf., ātum, 1","pilavi","pilo, pilavi, pilatum (1ª)"],
 ["69919","pompo","pompo","amo","no perf., ātum, 1","pompavi","pompo, pompavi, pompatum (1ª)"],
 ["70401","praeformido","praeformido","amo","no perf., ātum, 1","praeformidavi","praeformido, praeformidavi, praeformidatum (1ª)"],
 ["70488","praelino","praelino","lego","no perf., lĭtum, 3","praelinavi","praelino, praelinavi, praelitum (3ª)"],
 ["70549","praemollio","praemollio","audio","no perf., ītum, 4","praemolliavi","praemollio, praemolliavi, praemollitum (4ª)"],
 ["70565","praemoveo","praemoueo","moneo","no perf., mōtum, 2","praemoveavi","praemoveo, praemoveavi, praemotum (2ª)"],
 ["70580","praenomino","praenomino","amo","no perf., ātum, 1","praenominavi","praenomino, praenominavi, praenominatum (1ª)"],
 ["70624","praepilo","praepilo","amo","no perf., ātum, 1","praepilavi","praepilo, praepilavi, praepilatum (1ª)"],
 ["70706","praesemino","praesemino","amo","no perf., ātum, 1","praeseminavi","praesemino, praeseminavi, praeseminatum (1ª)"],
 ["70718","praesento","praesento","amo","no perf., ātum, 1","praesentavi","praesento, praesentavi, praesentatum (1ª)"],
 ["70814","praetango","praetango","lego","no perf., tactum, 3","praetangavi","praetango, praetangavi, praetactum (3ª)"],
 ["70867","praetorqueo","praetorqueo","moneo","no perf., tum, 2","praetorqueavi","praetorqueo, praetorqueavi, praetortum (2ª)"],
 ["70922","praeungo","praeungo","lego","no perf., unctum, 3","praeungavi","praeungo, praeungavi, praeunctum (3ª)"],
 ["71117","procido","procido2","lego","no perf., īsum, 3","procidavi","procido, procidavi, procisum (3ª)"],
 ["71119","procieo","procieo","moneo","no perf., cĭtum, 2","procieavi","procieo, procieavi, procitum (2ª)"],
 ["71419","propagino","propagino","amo","no perf., ātum, 1","propaginavi","propagino, propaginavi, propaginatum (1ª)"],
 ["71421","propalo","propalo","amo","no perf., ātum, 1","propalavi","propalo, propalavi, propalatum (1ª)"],
 ["71460","propio","propio","amo","no perf., ātum, 1, intr.","propiavi","propio, propiavi, propiatum (1ª)"],
 ["71510","proquirito","proquirito","amo","no perf., ātum, 1","proquiritavi","proquirito, proquiritavi, proquiritatum (1ª)"],
 ["72254","quadripartio","quadripartio","audio","no perf., ītum, 4","quadripartiavi","quadripartio, quadripartiavi, quadripartitum (4ª)"],
 ["72279","quadruplo","quadruplo","amo","no perf., ātum, 1","quadruplavi","quadruplo, quadruplavi, quadruplatum (1ª)"],
 ["73238","repecto","repecto","lego","no perf., xum, 3","repectavi","repecto, repectavi, repexum (3ª)"],
 ["73267","repigro","repigro","amo","no perf., ātum, 1","repigravi","repigro, repigravi, repigratum (1ª)"],
 ["73281","replumbo","replumbo","amo","no perf., ātum, 1","replumbavi","replumbo, replumbavi, replumbatum (1ª)"],
 ["73316","reprobo","reprobo","amo","no perf., ātum, 1","reprobavi","reprobo, reprobavi, reprobatum (1ª)"],
 ["73513","rethibeo","rethibeo","moneo","no perf., ĭtum, 2","rethibeavi","rethibeo, rethibeavi, rethibitum (2ª)"],
 ["73890","rubrico","rubrico","amo","no perf., ātum, 1","rubricavi","rubrico, rubricavi, rubricatum (1ª)"],
 ["74027","saburro","saburro","amo","no perf., ātum, 1","saburravi","saburro, saburravi, saburratum (1ª)"],
 ["74134","sagitto","sagitto","amo","no perf., ātum, 1","sagittavi","sagitto, sagittavi, sagittatum (1ª)"],
 ["74188","salivo","saliuo","amo","no perf., ātum, 1","salivavi","salivo, salivavi, salivatum (1ª)"],
 ["74429","sarpo","sarpo","lego","no perf., sarptum, 3","sarpavi","sarpo, sarpavi, sarptum (3ª)"],
 ["74722","scirpo","scirpo","amo","no perf., ātum, 1","scirpavi","scirpo, scirpavi, scirpatum (1ª)"],
 ["75218","semiustulo","semiustulo","amo","no perf., ātum, 1","semiustulavi","semiustulo, semiustulavi, semiustulatum (1ª)"],
 ["75239","semustulo","semustulo","amo","no perf., ātum, 1","semustulavi","semustulo, semustulavi, semustulatum (1ª)"],
 ["75866","sirpo","sirpo","amo","no perf., ātum, 1","sirpavi","sirpo, sirpavi, sirpatum (1ª)"],
 ["76238","spico","spico","amo","no perf., ātum, 1","spicavi","spico, spicavi, spicatum (1ª)"],
 ["76669","strio","strio","amo","no perf., ātum, 1","striavi","strio, striavi, striatum (1ª)"],
 ["76829","subaro","subaro","amo","no perf., ātum, 1","subaravi","subaro, subaravi, subaratum (1ª)"],
 ["76836","subasso","subasso","amo","no perf., ātum, 1","subassavi","subasso, subassavi, subassatum (1ª)"],
 ["76857","subcenturio","subcenturio","amo","no perf., ātum, 1","subcenturiavi","subcenturio, subcenturiavi, subcenturiatum (1ª)"],
 ["76880","subcultro","subcultro","amo","no perf., ātum, 1","subcultravi","subcultro, subcultravi, subcultratum (1ª)"],
 ["76943","suberigo","suberigo","lego","no perf., ectum, 3","suberigavi","suberigo, suberigavi, suberectum (3ª)"],
 ["76953","subfervefacio","subferuefacio","facio","no perf., factum, 3","subfervefaciavi","subfervefacio, subfervefaciavi, subfervefactum (mx.)"],
 ["77218","subsero","subsero2","lego","no perf., sertum, 3","subseravi","subsero, subseravi, subsertum (3ª)"],
 ["77349","subvello","subuello","lego","no perf., 3","subvellavi","subvello, subvellavi, subvulsum (3ª)"],
 ["77769","superillino","superillino","lego","no perf., lĭtum, 3","superillinavi","superillino, superillinavi, superillitum (3ª)"],
 ["77801","superingero","superingero","lego","no perf., gestum, 3","superingeravi","superingero, superingeravi, superingestum (3ª)"],
 ["77807","superinpono","superinpono","lego","no perf., pŏsitum, 3","superinponavi","superinpono, superinponavi, superinpositum (3ª)"],
 ["77814","superinstruo","superinstruo","lego","no perf., ctum, 3","superinstruavi","superinstruo, superinstruavi, superinstructum (3ª)"],
 ["78288","syncopo","syncopo","amo","no perf., ātum, 1, intr.","syncopavi","syncopo, syncopavi, syncopatum (1ª)"],
 ["79292","torrido","torrido","amo","no perf., ātum, 1","torridavi","torrido, torridavi, torridatum (1ª)"],
 ["80017","tunico","tunico","amo","no perf., ātum, 1","tunicavi","tunico, tunicavi, tunicatum (1ª)"],
 ["80455","verbigero","uerbigero","amo","no perf., ātum, 1, intr.","verbigeravi","verbigero, verbigeravi, verbigeratum (1ª)"],
 ["80738","vieo","uieo","moneo","no perf., ētum, 2","vieavi","vieo, vieavi, vietum (2ª)"],
].map(([sourceId,lemma,sourceKey,model,grammar,oldPerfect,oldEntry])=>[sourceId,{sourceId,lemma,sourceKey,model,grammar,oldPerfect,oldEntry}]));
// Individual unresolved source conflicts, kept outside the correction registry.
const pendingPrincipalOther=new Map([
 ["19030",{"sourceId":"19030","lemma":"renodo","sourceKey":"renodo","model":"amo","grammar":"no perf., ātum, 1","oldEntry":"renodo, renodavi, renodatum (1ª)","oldPerfect":"renodavi","kind":"generated-perfect-conflicting-source-tradition","authority":"Lewis & Short no perf.; Georges (avi); Gaffiot gives atum, are","reference":"https://logeion.org/renodo","note":"Georges indica el perfecto entre paréntesis, mientras L&S lo omite expresamente. Se conserva renodavi como lectura original pendiente; los testimonios de Horacio y Valerio Flaco no prueban el perfecto activo."}],
 ["12196",{"sourceId":"12196","lemma":"lascivio","sourceKey":"lasciuio","model":"audio","grammar":"is, ire, ii, itum","oldEntry":"lascivio, lascivi / lascii, lascitum (4ª)","oldPerfects":["lascivi","lascii"],"oldSupine":"lascitum","kind":"original-parts-conflict-with-independent-lexicon","origin":"explicit-lexical-radical","authority":"Lewis & Short lascīvĭo, ĭi, ītum; exact Gaffiot 2016 ordinal 37020","reference":"https://thrax.mpiwg-berlin.mpg.de/mpiwg-mpdl-cms-web/lt/GetDictionaryEntries?dictionary=ls&inputType=lemma&language=lat&outputFormat=html&outputType=dictFull&query=lascivio","note":"Se ofrece el enunciado lexicográfico corroborado, conservando las lecturas originales con advertencia. No se resuelve por conjetura la posible contracción ni se deriva el paradigma."}],
 ["4135",{"sourceId":"4135","lemma":"circumsto","sourceKey":"circumsto","model":"amo","grammar":"as, are, steti, -","oldEntry":"circumsto, circumsteti, circumstatum (1ª)","oldSupine":"circumstatum","kind":"generated-supine-conflicts-with-source-dash","supine":true,"authority":"Native Collatinus dash; Lewis & Short circumsto; OLD-attributed secondary index lists circumstatus","reference":"https://atlas.perseus.tufts.edu/dictionaries/entry/urn%3Acite2%3Ascaife-viewer%3Adictionary-entries.atlas_v1%3Alat.ls.perseus-eng2-n8321/","note":"L&S no imprime supino; un índice secundario atribuye circumstatus al OLD. Conservar circumstatum generado y advertir la discrepancia. No confundir circumsto con circumsisto."}],
 ["4139",{"sourceId":"4139","lemma":"circumtono","sourceKey":"circumtono","model":"amo","grammar":"as, are, tonui, tonutum","oldEntry":"circumtono, circumtonui, circumtonatum (1ª)","oldSupine":"circumtonatum","kind":"generated-supine-conflicts-with-printed-part","supine":true,"authority":"Native tonutum; generated circumtonatum; Georges-Calonghi and Olivetti give tonui but no supine","reference":"https://it.wikisource.org/wiki/Dizionario_Latino-Italiano_%28Georges%2C_Calonghi%29/CI","note":"La tradición escolar contiene también tonitum; ninguna variante de supino se certifica aquí. Conservar circumtonatum pendiente."}],
 ["11270",{"sourceId":"11270","lemma":"insono","sourceKey":"insono","model":"amo","grammar":"as, are, sonui, -","oldEntry":"insono, insonui, insonatum (1ª)","oldSupine":"insonatum","kind":"generated-supine-conflicts-with-source-dash","supine":true,"authority":"Native Collatinus dash; differing secondary lexical descriptions","reference":"https://www.free-bible.com/latin/latin_i.php","note":"Insonatum es generado. No se confirma ni se sustituye por insonitum automáticamente; la evidencia secundaria no basta."}],
 ["4933",{"sourceId":"4933","lemma":"confluo","sourceKey":"confluo","model":"lego","grammar":"is, ere, fluxi, fluctum","oldEntry":"confluo, confluxi (3ª)","kind":"printed-supine-missing-from-engine","missingSupine":true,"authority":"Native fluctum; Gaffiot 1934 confluo omits supine; OLD-attributed secondary index gives confluxus","reference":"https://fr.wikisource.org/wiki/Page%3AGaffiot_-_Dictionnaire_illustr%C3%A9_Latin-Fran%C3%A7ais.djvu/396","note":"La fuente del motor declara fluctum pero no genera el supino. No se traslada la parte del verbo simple fluo, ni se afirma confluxum sin verificar su fuente primaria."}],
 ["16355",{"sourceId":"16355","lemma":"permadefacio","sourceKey":"permadefacio","model":"facio","grammar":"is, ere, feci, factum","oldEntry":"permadefacio, permadefeci (mx.)","kind":"printed-supine-missing-from-engine","missingSupine":true,"authority":"Native factum; separate madefacio entry, not proof of compound","reference":"https://atlas.perseus.tufts.edu/dictionaries/entry/urn%3Acite2%3Ascaife-viewer%3Adictionary-entries.atlas_v1%3Alat.ls.perseus-eng2-n27527/","note":"El compuesto permadefacio declara factum pero no existe la ranura de supino. No se transfiere el paradigma del simple. Se conserva enunciado incompleto y se exige cotejo de la entrada compuesta."}],
 ["75812",{"sourceId":"75812","lemma":"sincerasco","sourceKey":"sincerasco","model":"amo","grammar":"rāvi, 1, intr.","oldEntry":"sincerasco, sincerascavi, sincerascatum (1ª)","oldPerfect":"sincerascavi","oldSupine":"sincerascatum","kind":"disputed-lexical-identity-and-generated-parts","perfect":true,"supine":true,"authority":"Lewis & Short sincerasco (ravi, 1) cites sinceravit; study Sincerus e sinceritas questions lemma evidence","reference":"https://atlas.perseus.tufts.edu/dictionaries/entry/urn%3Acite2%3Ascaife-viewer%3Adictionary-entries.atlas_v1%3Alat.ls.perseus-eng2-n44357/","note":"La cita de Fulgencio recogida por L&S contiene sinceravit, no sincerascavit. No se reasigna a la 3ª ni se fusiona con sincero. Se mantiene la identidad como hipótesis de revisión, con los dos radicales generados señalados."}],
]);
// Exact remaining non-priority discrepancy identities; advisory only.
 // Format completeness is unchanged. Corroborated variants are not errors.
 const pendingPrincipalDiscrepancies=new Map([
  ["471","ādmōrdĕo","admordeo","moneo","es, ere, momordi, momorsum","admordeo, admomordi, admorsum (2ª)","unresolved-explicit-native-notation-discrepancy",[],["admorsum"],"explicit","explicit","printed-matched|printed-not-matched|explicit|explicit"],
  ["1210","āmbĭo","ambio","audio","is, ire, ii, itum","ambio, ambivi / ambii, ambitum (4ª)","all-native-parts-corroborated",[],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["1686","āpprĕhēndo,āpprēndo","apprehendo","lego","is, ere, prendi, prensum","apprehendo, apprehendi, apprehensum (3ª)","unresolved-explicit-native-notation-discrepancy",["apprehendi"],["apprehensum"],"explicit","explicit","printed-not-matched|printed-not-matched|explicit|explicit"],
  ["2139","āssĭlĭo","assilio","audio","is, ire, silui, -","assilio, assilui / assilivi (4ª)","unresolved-explicit-native-notation-discrepancy",["assilui","assilivi"],[],"explicit","empty","printed-partial-match|dash-and-empty|explicit|empty"],
  ["2306","āudĭo","audio","audio","is, ire, iui, itum","audio, audivi / audii, auditum (4ª)","all-native-parts-corroborated",[],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["3049","cāedo","caedo","lego","is, ere, cecidi, caesum","caedo, cecidi, caesum (3ª)","some-native-parts-corroborated",["caecidi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["4088","cīrcūmfŏdĭo","circumfodio","capio","is, ere,-, fossum","circumfodio, circumfodi, circumfossum (mx.)","unresolved-explicit-native-notation-discrepancy",["circumfodi"],[],"explicit","explicit","generated-despite-dash|printed-matched|explicit|explicit"],
  ["4127","cīrcūmsīsto","circumsisto","lego","is, ere, steti","circumsisto, circumsteti / circumstiti (3ª)","unresolved-explicit-native-notation-discrepancy",["circumsteti","circumstiti"],[],"explicit","empty","printed-partial-match|unclassified-notation|explicit|empty"],
  ["4288","clĕpo","clepo","lego","is, ere, clemsi","clepo, clepsi (3ª)","unresolved-explicit-native-notation-discrepancy",["clepsi"],[],"explicit","empty","printed-not-matched|unclassified-notation|explicit|empty"],
  ["4327","clūdo","cludo","lego","(cludo) is, ere, clausi, clausum","cludo, clusi, clusum (3ª)","retain-documented-orthographic-variant",[],[],"explicit","explicit","printed-not-matched|printed-not-matched|explicit|explicit"],
  ["4614","cōmmĭnŭo","comminuo","lego","is, ere, ui, itum","comminuo, comminui, comminutum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["comminutum"],"explicit","explicit","printed-matched|printed-not-matched|explicit|explicit"],
  ["4725","cōmprĕhēndo,cōmprēndo","comprehendo","lego","is, ere, prehendi, prehensum","comprehendo, comprehendi / comprendi, comprehensum / comprensum (3ª)","unresolved-explicit-native-notation-discrepancy",["comprehendi","comprendi"],["comprehensum","comprensum"],"explicit","explicit","printed-partial-match|printed-partial-match|explicit|explicit"],
  ["4766","cōncērpo","concerpo","lego","is, ere, cerpi, cerptum","concerpo, concerpsi, concerptum (3ª)","unresolved-explicit-native-notation-discrepancy",["concerpsi"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["4837","cōncŭpīsco","concupisco","lego","is, ere, cupiui, pitum","concupisco, concupivi / concupii, concupitum (3ª)","unresolved-explicit-native-notation-discrepancy",["concupivi","concupii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["5048","cōnscīsco","conscisco","lego","is, ere, iui, itum","conscisco, conscivi / conscii, conscitum (3ª)","unresolved-explicit-native-notation-discrepancy",["conscivi","conscii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["5312","cōnvērto","conuerto","lego","is, ere, uerti, uersum","converto, converti, conversum / convorsum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["conversum","convorsum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["6149","dēfērvēsco","deferuesco","lego","is, ere, ferui o ferbui, -","defervesco, defervui / deferbui (3ª)","unresolved-explicit-native-notation-discrepancy",["defervui","deferbui"],[],"explicit","empty","printed-partial-match|dash-and-empty|explicit|empty"],
  ["6157","dēfīnĭo","definio","audio","is, ire, iui, itum","definio, definivi / definii, definitum (4ª)","all-native-parts-corroborated",[],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["6253","dēlīnĭo","delinio2","audio","is, ire, īvi, ītum","delinio, delinivi / delinii, delinitum (4ª)","unresolved-explicit-native-notation-discrepancy",["delinivi","delinii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["6362","dēpēcto","depecto","lego","is, ere, -, xum","depecto, depexi, depexum (3ª)","unresolved-explicit-native-notation-discrepancy",["depexi"],[],"explicit","explicit","generated-despite-dash|printed-matched|explicit|explicit"],
  ["6374","dēplāngo","deplango","lego","is, ere, plannxi, panctum","deplango, deplanxi, deplanctum (3ª)","unresolved-explicit-native-notation-discrepancy",["deplanxi"],["deplanctum"],"explicit","explicit","printed-not-matched|printed-not-matched|explicit|explicit"],
  ["6664","dīffrīngo","diffringo","lego","is, ere, -, fractum","diffringo, diffregi, diffractum (3ª)","unresolved-explicit-native-notation-discrepancy",["diffregi"],[],"explicit","explicit","generated-despite-dash|printed-matched|explicit|explicit"],
  ["6703","dīlĭgo","diligo","lego","is, ere, legi, lectum","diligo, dilexi, dilectum (3ª)","unresolved-explicit-native-notation-discrepancy",["dilexi"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["6832","dīsdo","disdo","lego","is, ere, didĭdi, didĭtum","disdo, disdidi, disditum (3ª)","unresolved-explicit-native-notation-discrepancy",["disdidi"],["disditum"],"explicit","explicit","printed-not-matched|printed-not-matched|explicit|explicit"],
  ["6883","dīsrūmpo,dīrūmpo","disrumpo","lego","is, ere, psi, ptum","disrumpo, disrupi / dirupi, disruptum / diruptum (3ª)","unresolved-explicit-native-notation-discrepancy",["disrupi","dirupi"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["6899","dīssĭlĭo","dissilio","audio","is, ire, silŭi, sultum, intr.","dissilio, dissilui / dissilivi, dissultum (4ª)","unresolved-explicit-native-notation-discrepancy",["dissilui","dissilivi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["6918","dīssụādĕo","dissuadeo","moneo","es, ere, suasi, suasum","dissuadeo, dissuasi, dissuasum (2ª)","unresolved-explicit-native-notation-discrepancy",["dissụasi"],["dissụasum"],"explicit","explicit","printed-not-matched|printed-not-matched|explicit|explicit"],
  ["6963","dīvēllo","diuello","lego","is, ere, uelli, uulsum","divello, divelli, divulsum / divolsum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["divulsum","divolsum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["7079","dōrmĭo","dormio","audio","is, ire, iui, itum","dormio, dormivi / dormii, dormitum (4ª)","all-native-parts-corroborated",[],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["7540","ēmūlgĕo","emulgeo","moneo","es, ere, mulsi, multum","emulgeo, emulsi, emulsum (2ª)","unresolved-explicit-native-notation-discrepancy",[],["emulsum"],"explicit","explicit","printed-matched|printed-not-matched|explicit|explicit"],
  ["7870","ēvēllo","euello","lego","is, ere, uolsi (uulsi), uulsum","evello, evolsi / evulsi, evulsum / evolsum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["evulsum","evolsum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["7880","ēvērto","euerto","lego","is, ere, uerti, uersum","everto, everti / evorti, eversum / evorsum (3ª)","unresolved-explicit-native-notation-discrepancy",["everti","evorti"],["eversum","evorsum"],"explicit","explicit","printed-partial-match|printed-partial-match|explicit|explicit"],
  ["7884","ēvīncĭo","euincio","audio","is, ire, vinnxi, vinctum","evincio, evinxi, evinctum (4ª)","unresolved-explicit-native-notation-discrepancy",["evinxi"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["7929","ēxāudĭo","exaudio","audio","is, ire, iui, itum","exaudio, exaudivi / exaudii, exauditum (4ª)","some-native-parts-corroborated",["exaudii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["8090","ēxpĕdĭo","expedio","audio","is, ire, i(u)i , itum","expedio, expedii / expedivi / expedi, expeditum (4ª)","some-native-parts-corroborated",["expedi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["8163","ēxpūngo","expungo","lego","is, ere, punxi, pluctum","expungo, expunxi, expunctum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["expunctum"],"explicit","explicit","printed-matched|printed-not-matched|explicit|explicit"],
  ["8167","ēxquīro,ēxquāero","exquiro","lego","is, ere, iui, itum","exquiro, exquisivi / exquisii, exquisitum (3ª)","unresolved-explicit-native-notation-discrepancy",["exquisivi","exquisii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["8193","ēxsĭlĭo","exsilio","audio","is, ire, silui, sultum","exsilio, exsilui / exsilivi, exsultum (4ª)","unresolved-explicit-native-notation-discrepancy",["exsilui","exsilivi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["8255","ēxtīngụo","extinguo","lego","is, ere, stinxi, strinctum","extinguo, extinxi, extinctum (3ª)","unresolved-explicit-native-notation-discrepancy",["extinxi"],["extinctum"],"explicit","explicit","printed-not-matched|printed-not-matched|explicit|explicit"],
  ["8272","ēxtrŭo","extruo","lego","is, ere, struxi, structum","extruo, extruxi, extructum (3ª)","unresolved-explicit-native-notation-discrepancy",["extruxi"],["extructum"],"explicit","explicit","printed-not-matched|printed-not-matched|explicit|explicit"],
  ["8662","fīnĭo","finio","audio","is, ire, iui, itum","finio, finii / finivi, finitum (4ª)","some-native-parts-corroborated",["finii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["9090","fūndo","fundo2","lego","is, ere, fusi, fusum","fundo, fudi, fusum (3ª)","unresolved-explicit-native-notation-discrepancy",["fudi"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["10422","īmpĕdĭo,īndŭpĕdĭo","impedio","audio","is, ire, iui, itum","impedio, impedivi / impedii / indupedivi, impeditum / indupeditum (4ª)","unresolved-explicit-native-notation-discrepancy",["impedivi","impedii","indupedivi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["10718","īncrēsco","incresco","lego","is, ere, crui","incresco, increvi (3ª)","unresolved-explicit-native-notation-discrepancy",["increvi"],[],"explicit","empty","printed-not-matched|unclassified-notation|explicit|empty"],
  ["10840","īndōrmĭo","indormio","audio","is, ire, īvi, ītum, intr.","indormio, indormivi / indormii, indormitum (4ª)","some-native-parts-corroborated",["indormii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["11182","īnquīro","inquiro","lego","is, ere, siui, situm","inquiro, inquisivi / inquisii, inquisitum (3ª)","unresolved-explicit-native-notation-discrepancy",["inquisivi","inquisii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["11237","īnsīdo","insido","lego","is, ere, sedi, sessum","insido, insidi / insedi, insessum (3ª)","unresolved-explicit-native-notation-discrepancy",["insidi","insedi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["11245","īnsĭlĭo","insilio","audio","is, ire, silŭi, sultum","insilio, insilui / insilivi, insultum (4ª)","unresolved-explicit-native-notation-discrepancy",["insilui","insilivi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["11307","īnstīngụo","instinguo","lego","is, ere, xi, ctrum","instinguo, instinxi, instinctum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["instinctum"],"explicit","explicit","printed-matched|printed-not-matched|explicit|explicit"],
  ["11361","īntēllĕgo,īntēllĭgo","intellego","lego","is, ere, lexi, lectum","intellego, intellexi / intellegi, intellectum (3ª)","unresolved-explicit-native-notation-discrepancy",["intellexi","intellegi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["11436","īntĕrĭmo,īnterĕmō","interimo","lego","is, ere, emi, emptum","interimo, interemi, interemptum / interemtum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["interemptum","interemtum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["11453","īntērmīscĕo","intermisceo","moneo","es, ere, miscui, mixtum","intermisceo, intermiscui, intermixtum / intermistum (2ª)","unresolved-explicit-native-notation-discrepancy",[],["intermixtum","intermistum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["11998","lăcēsso","lacesso","lego","is, ere, iui, itum","lacesso, lacessii, lacessitum (3ª)","unresolved-explicit-native-notation-discrepancy",["lacessii"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["12360","lēnĭo","lenio","audio","is, ire, iui, itum","lenio, lenivi / lenii, lenitum (4ª)","all-native-parts-corroborated",[],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["13654","mĕto","meto","lego","is, ere, -, messum","meto, messui, messum (3ª)","unresolved-explicit-native-notation-discrepancy",["messui"],[],"explicit","explicit","generated-despite-dash|printed-matched|explicit|explicit"],
  ["14099","mūnĭo","munio","audio","is, ire, iui, itum","munio, munivi / munii, munitum (4ª)","unresolved-explicit-native-notation-discrepancy",["munivi","munii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["14978","ōbtĕgo","obtego","lego","is, ere, texi, textum","obtego, obtexi, obtectum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["obtectum"],"explicit","explicit","printed-matched|printed-not-matched|explicit|explicit"],
  ["14982","ōbtĕro","obtero","lego","is, ere, trui, tritum","obtero, obtrivi, obtritum (3ª)","unresolved-explicit-native-notation-discrepancy",["obtrivi"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["15011","ōbvērto,ōbvōrto","obuerto","lego","is, ere, uerti, uersum","obverto, obverti, obversum / obvorsum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["obversum","obvorsum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["16178","pērcrēbēsco","percrebesco","lego","is, ere, bŭi, intr.","percrebesco, percrebui / percrebrui (3ª)","unresolved-explicit-native-notation-discrepancy",["percrebui","percrebrui"],[],"explicit","empty","printed-partial-match|unclassified-notation|explicit|empty"],
  ["16596","pērvōrto","peruorto","lego","is, ere, voti, vorsum","pervorto, pervorti, pervorsum (3ª)","unresolved-explicit-native-notation-discrepancy",["pervorti"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["16623","pĕto","peto","lego","is, ere, iui, itum","peto, petii / petivi, petitum (3ª)","unresolved-explicit-native-notation-discrepancy",["petii","petivi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["17140","pōllīngo","pollingo","lego","is, ere, linnxi, linnctum","pollingo, pollinxi, pollinctum (3ª)","unresolved-explicit-native-notation-discrepancy",["pollinxi"],["pollinctum"],"explicit","explicit","printed-not-matched|printed-not-matched|explicit|explicit"],
  ["17260","pōrrīgo,pōrgo","porrigo","lego","is, ere, rexi, rectum","porrigo, porrexi / porxi, porrectum (3ª)","unresolved-explicit-native-notation-discrepancy",["porrexi","porxi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["17464","prāefīnĭo","praefinio","audio","is, ire, ivi (ii), itum","praefinio, praefinivi / praefinii / praefini, praefinitum (4ª)","unresolved-explicit-native-notation-discrepancy",["praefinivi","praefinii","praefini"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["18456","quāero","quaero","lego","is, ere, siui, situm","quaero, quaesivi / quaesii, quaesitum (3ª)","unresolved-explicit-native-notation-discrepancy",["quaesivi","quaesii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["19061","rĕpĕto","repeto","lego","is, ere, iui/ii, titum","repeto, repetivi, repetitum (3ª)","unresolved-explicit-native-notation-discrepancy",["repetivi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["19123","rĕsĭlĭo","resilio","audio","is, ire, sĭlŭi, sultum","resilio, resilui / resilivi, resultum (4ª)","unresolved-explicit-native-notation-discrepancy",["resilui","resilivi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["19126","rĕsĭpīsco","resipisco","lego","is, ere, īvi (ĭi), intr.","resipisco, resipivi / resipui / resipii (3ª)","unresolved-explicit-native-notation-discrepancy",["resipivi","resipui","resipii"],[],"explicit","empty","printed-partial-match|unclassified-notation|explicit|empty"],
  ["19424","rŭo","ruo","lego","is, ere, rui, rutum","ruo, rui, rutum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["rutum","ruitum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["19602","sāllĭo,sălĭo","sallio","audio","is, ire, ii, itum","sallio, sallii / salii, sallitum / salsum / salitum (4ª)","unresolved-explicit-native-notation-discrepancy",[],["sallitum","salsum","salitum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["19671","sāncĭo","sancio","audio","is, ire, sanxi, sanctum","sancio, sanxi, sanctum (4ª)","unresolved-explicit-native-notation-discrepancy",[],["sanctum","sancitum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["20218","sēpĭo","sepio","audio","is, ire, septi, septum","sepio, sepsi, septum (4ª)","unresolved-explicit-native-notation-discrepancy",["sepsi"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["20329","sērvĭo","seruio","audio","is, ire, ii o iui, itum","servio, servivi / servii / servi, servitum (4ª)","unresolved-explicit-native-notation-discrepancy",["servivi","servii","servi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["20615","sĭtĭo","sitio","audio","is, ire, iui, -","sitio, sitii / sitivi (4ª)","unresolved-explicit-native-notation-discrepancy",["sitii","sitivi"],[],"explicit","empty","printed-partial-match|dash-and-empty|explicit|empty"],
  ["21175","sụādĕo","suadeo","moneo","es, ere, suasi, suasum","suadeo, suasi, suasum (2ª)","unresolved-explicit-native-notation-discrepancy",["sụasi"],["sụasum"],"explicit","explicit","printed-not-matched|printed-not-matched|explicit|explicit"],
  ["21316","sūbsĭlĭo","subsilio","audio","is, ire, silŭi, intr.","subsilio, subsilui / subsilivi (4ª)","unresolved-explicit-native-notation-discrepancy",["subsilui","subsilivi"],[],"explicit","empty","printed-partial-match|unclassified-notation|explicit|empty"],
  ["21365","sūbvērto,sūbvōrto","subuerto","lego","is, ere, uerti, uersum","subverto, subverti / subvorti, subversum / subvorsum (3ª)","unresolved-explicit-native-notation-discrepancy",["subverti","subvorti"],["subversum","subvorsum"],"explicit","explicit","printed-partial-match|printed-partial-match|explicit|explicit"],
  ["21544","sŭpērstrŭo","superstruo","lego","is, ere, stuxi, structum","superstruo, superstruxi, superstructum (3ª)","unresolved-explicit-native-notation-discrepancy",["superstruxi"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["21944","tēndo","tendo","lego","is, ere, tetendi, tensum","tendo, tetendi, tensum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["tensum","tentum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["22475","trājĭcĭo","traiicio","capio","is, ere, traiecti, traiectum","trajicio, trajeci, trajectum (mx.)","unresolved-explicit-native-notation-discrepancy",["trajeci"],[],"explicit","explicit","printed-not-matched|printed-matched|explicit|explicit"],
  ["22519","trānsĭlĭo","transilio","audio","is, ire, ilui, -","transilio, transilui / transilivi (4ª)","unresolved-explicit-native-notation-discrepancy",["transilui","transilivi"],[],"explicit","empty","printed-partial-match|dash-and-empty|explicit|empty"],
  ["23525","vērro","uerro","lego","is, ere, -, uersum","verro, verri, versum (3ª)","unresolved-explicit-native-notation-discrepancy",["verri"],[],"explicit","explicit","generated-despite-dash|printed-matched|explicit|explicit"],
  ["23549","vērto,vōrto","uerto","lego","is, ere, uerti, uersum","verto, verti, versum (3ª)","unresolved-explicit-native-notation-discrepancy",["verti","vorti"],["versum","vorsum"],"explicit","explicit","printed-partial-match|printed-partial-match|explicit|explicit"],
  ["23597","vēstĭo","uestio","audio","is, ire, iui, itum","vestio, vestivi / vestii, vestitum (4ª)","unresolved-explicit-native-notation-discrepancy",["vestivi","vestii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["40224","ā̆blĭgūrrĭo","abligurrio","audio","īvi, ītum, 4","abligurrio, abligurrivi / abligurrii, abligurritum (4ª)","unresolved-explicit-native-notation-discrepancy",["abligurrivi","abligurrii"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["44530","bĭpārtĭo","bipartio","audio","no perf., ītum, 4","bipartio, bipartivi, bipartitum (4ª)","unresolved-explicit-native-notation-discrepancy",["bipartivi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["44543","bĭpērtĭo","bipertio","audio","no perf., ītum, 4","bipertio, bipertivi, bipertitum (4ª)","unresolved-explicit-native-notation-discrepancy",["bipertivi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["47153","cīrcūmstrŭo","circumstruo","lego","no perf., ctum, 3","circumstruo, circumstruxi, circumstructum (3ª)","unresolved-explicit-native-notation-discrepancy",["circumstruxi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["48899","cōnfŏrĭo","conforio","audio","īvi, 4","conforio, conforivi / conforii (4ª)","unresolved-explicit-native-notation-discrepancy",["conforivi","conforii"],[],"explicit","empty","printed-partial-match|unclassified-notation|explicit|empty"],
  ["49173","cōnsēpĭo","consepio","audio","no perf., saeptum, 4","consepio, consepsi, conseptum (4ª)","unresolved-explicit-native-notation-discrepancy",["consepsi"],["conseptum"],"explicit","explicit","generated-despite-explicit-absence|printed-not-matched|explicit|explicit"],
  ["49341","cōnstŭpēsco","constupesco","lego","stipui, ĕre, intr.","constupesco, constupui (3ª)","unresolved-explicit-native-notation-discrepancy",["constupui"],[],"explicit","empty","printed-not-matched|unclassified-notation|explicit|empty"],
  ["49544","cōntrāpōno","contrapono","lego","no perf., pŏsĭtum, 3","contrapono, contraposi, contrapositum (3ª)","unresolved-explicit-native-notation-discrepancy",["contraposi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["51133","dēglūbo","deglubo","lego","no perf., ptum, 3","deglubo, deglupsi, degluptum (3ª)","unresolved-explicit-native-notation-discrepancy",["deglupsi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["51811","dēsūgo","desugo","lego","no perf., ctum, 3","desugo, desuxi, desuctum (3ª)","unresolved-explicit-native-notation-discrepancy",["desuxi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["54582","ēxāmbĭo","exambio","audio","ii, ītum, 4","exambio, exambii / exambivi, exambitum (4ª)","unresolved-explicit-native-notation-discrepancy",["exambii","exambivi"],[],"explicit","explicit","printed-partial-match|printed-matched|explicit|explicit"],
  ["54661","ēxcālfăcĭo","excalfacio","facio","no perf., factum, 3","excalfacio, excalfeci, excalfactum (mx.)","unresolved-explicit-native-notation-discrepancy",["excalfeci"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["59009","īmpĕtrĭo","impetrio","audio","no perf., ītum, 4","impetrio, impetrivi, impetritum (4ª)","unresolved-explicit-native-notation-discrepancy",["impetrivi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["65946","nūptŭrĭo","nupturio","audio","īvi, īre, intr.","nupturio, nupturivi / nupturii (4ª)","unresolved-explicit-native-notation-discrepancy",["nupturivi","nupturii"],[],"explicit","empty","printed-partial-match|unclassified-notation|explicit|empty"],
  ["68968","pērtĕro","pertero","lego","no perf., trītum, 3","pertero, pertrivi, pertritum (3ª)","unresolved-explicit-native-notation-discrepancy",["pertrivi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["70280","prāecōrrūmpo","praecorrumpo","lego","no perf., ruptum, 3","praecorrumpo, praecorrupi, praecorruptum (3ª)","unresolved-explicit-native-notation-discrepancy",["praecorrupi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["70421","prāegĕro","praegero","lego","no perf., gestum, 3","praegero, praegessi, praegestum (3ª)","unresolved-explicit-native-notation-discrepancy",["praegessi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["70828","prāetērcūrro","praetercurro","lego","no perf., cursum, 3","praetercurro, praetercurri, praetercursum (3ª)","unresolved-explicit-native-notation-discrepancy",["praetercurri"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["77760","sŭperĭăcĭō","superiacio2","capio","ĕre, jēci, jectum (jactum)","superiacio, superjeci, superjectum (mx.)","unresolved-explicit-native-notation-discrepancy",[],["superjectum"],"explicit","explicit","printed-matched|printed-partial-match|explicit|explicit"],
  ["77799","sŭpĕrīnfūndo","superinfundo","lego","no perf., fūsum, 3","superinfundo, superinfudi, superinfusum (3ª)","unresolved-explicit-native-notation-discrepancy",["superinfudi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["77843","sŭpērlĭno","superlino","lego","no perf., lĭtum, 3","superlino, superlevi, superlitum (3ª)","unresolved-explicit-native-notation-discrepancy",["superlevi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["77934","sŭpērstērno","supersterno","lego","no perf., strātum, 3","supersterno, superstravi, superstratum (3ª)","unresolved-explicit-native-notation-discrepancy",["superstravi"],[],"explicit","explicit","generated-despite-explicit-absence|printed-matched|explicit|explicit"],
  ["81289","vōrro","uorro","lego","ĕre, versum (vorsum)","vorro, vorravi, versum (3ª)","unresolved-explicit-native-notation-discrepancy",[],["versum"],"generated-only","explicit","unclassified-notation|printed-partial-match|generated-only|explicit"],
 ].map(([sourceId,rawLemma,sourceKey,model,grammar,oldEntry,reviewState,oldPerfects,oldSupines,perfectOrigin,supineOrigin,signature])=>[sourceId,{sourceId,lemma:dictionaryLemma(rawLemma,'la'),sourceKey,model,grammar,oldEntry,oldPerfects,oldSupines,reviewState,signature,nonpriorityDiscrepancy:true,
 kind:reviewState==='all-native-parts-corroborated'||reviewState==='retain-documented-orthographic-variant'?'corroborated-source-variants':'unresolved-native-principal-notation',
 slotOrigins:{perfect:perfectOrigin==='generated-only'?'model-generated-radical':perfectOrigin==='explicit'?'explicit-lexical-radical':'unknown',supine:supineOrigin==='generated-only'?'model-generated-radical':supineOrigin==='explicit'?'explicit-lexical-radical':'unknown'},
 authority:'Pinned native Collatinus slots and exact Gaffiot cross-check',reference:'docs/audits/principal-comprehensive-review-20261211.json',
 note:reviewState==='all-native-parts-corroborated'||reviewState==='retain-documented-orthographic-variant'?'Las variantes se conservan; no se confunde una discrepancia de notación con un error.':'Discrepancia de partes principales pendiente de cotejo; se conserva el enunciado original sin certificar las formas discutidas.'}]));
function pendingPrincipalKey(id,lemma,key,model){
 const w=pendingPrincipalOther.get(String(id))??pendingPrincipalAbsence.get(String(id))??pendingPrincipalDiscrepancies.get(String(id));
 return w&&foldPrincipal(lemma)===foldPrincipal(w.lemma)&&key===w.sourceKey&&model===w.model?w:null;
}
function pendingPrincipalOriginal(p){
 if(p?.source!=='Collatinus'||p.partOfSpeech!=='v'||p.certified!==false||p.selected!==null)return null;
 const w=pendingPrincipalKey(p.sourceId,dictionaryLemma(p.rawLemma,'la'),p.sourceKey,p.model);
 return w&&p.rawGrammar===w.grammar?w:null;
}
function pendingPrincipalCandidate(c){
 if(c?.source!=='Collatinus'||c.lemmaStatus!=='engine-attested'||c.posRaw!=='v'||!c.gloss||String(c.gloss.sourceId)!==c.sourceId)return null;
 const w=pendingPrincipalKey(c.sourceId,c.lemma,c.gloss.sourceKey,c.gloss.model);
 return w&&dictionaryLemma(c.gloss.head,'la')===w.lemma?w:null;
}
function pendingPrincipalProof(w,r=null,slot=null){
 const kind=w.kind??'generated-perfect-conflicts-with-source-absence';
 const part=slot==='supine'?(w.oldSupine??w.oldSupines?.join(' / ')):slot==='perfect'?(w.oldPerfect??w.oldPerfects?.join(' / ')):w.oldPerfect??(w.oldPerfects?.length?w.oldPerfects.join(' / '):null)??w.oldSupine??w.oldSupines?.join(' / ');
 return {kind,sourceId:w.sourceId,sourceKey:w.sourceKey,model:w.model,rawGrammar:w.grammar,...(part?{originalPrincipalPart:part}:{}),
  origin:w.slotOrigins?.[slot]??w.origin??(w.nonpriorityDiscrepancy?'native-notation-audit':w.missingSupine?'printed-slot-missing':'model-generated-radical'),...(w.reviewState?{reviewState:w.reviewState,signature:w.signature}:{}),...(slot?{slot}:{}),...(w.authority?{authority:w.authority,reference:w.reference,note:w.note}:{}),
  requiresConfirmation:true,selected:null,certified:false,...(r?{originalSurface:r.surface,originalSourceTagId:r.sourceTagId,originalSourceTag:r.sourceTag}:{})};
}
function pendingPrincipalRows(w,rows,{requireSlot=false}={}){
 if(!w||w.missingSupine)return rows;
 const perfectForms=w.oldPerfects??(w.oldPerfect?[w.oldPerfect]:[]),supineForms=w.oldSupines??(w.oldSupine?[w.oldSupine]:[]);
 if(requireSlot&&(perfectForms.some(f=>!rows.some(r=>r.sourceTagId===139&&r.sourceTag==='perfect indicative active 1st singular'&&latinForm(r.surface)===f))||supineForms.some(f=>!rows.some(r=>r.sourceTagId===265&&r.sourceTag==='supine in -um'&&latinForm(r.surface)===f))))return rows;
 return rows.map(r=>{
  if(r.editorialCorrection||r.principalReview||!Number.isInteger(r.sourceTagId))return r;
  const surface=latinForm(r.surface);
  const slot=perfectForms.length&&activePerfectReading(r)&&perfectForms.some(f=>surface.startsWith(f.slice(0,-1)))?'perfect':
   supineForms.length&&/^(?:supine in -[u]|participle (?:perfect passive|future active))(?:\s|$)/u.test(r.sourceTag??'')&&supineForms.some(f=>surface.startsWith(f.slice(0,-2)))?'supine':null;
  // The source's exact -um slot has a longer tag than the -u slot.
  const effectiveSlot=slot??(supineForms.length&&r.sourceTagId===265&&r.sourceTag==='supine in -um'&&supineForms.includes(surface)?'supine':null);
  return effectiveSlot?{...r,principalReview:pendingPrincipalProof(w,r,effectiveSlot),requiresConfirmation:true,certified:false}:r;
 });
}
const principalKey=(id,lemma,model)=>Object.hasOwn(principalErrata,String(id))&&foldPrincipal(lemma)===foldPrincipal(principalErrata[String(id)].lemma)&&model===principalErrata[String(id)].model?principalErrata[String(id)]:null;
function principalOriginal(p){
 if(p?.source!=='Collatinus'||p.partOfSpeech!=='v'||p.certified!==false||p.selected!==null)return null;
 const spec=principalKey(p.sourceId,dictionaryLemma(p.rawLemma,'la'),p.model);
 return spec&&foldPrincipal(p.sourceKey)===foldPrincipal(spec.sourceKey??spec.lemma)&&p.rawGrammar===spec.grammar?spec:null;
}
function principalCandidate(c,{verifiedPrendo=false}={}){
 if(c?.source!=='Collatinus'||c.lemmaStatus!=='engine-attested'||!c.gloss||String(c.gloss.sourceId)!==c.sourceId)return null;
 const spec=principalKey(c.sourceId,c.lemma,c.gloss.model);
 if(!spec||foldPrincipal(dictionaryLemma(c.gloss.head,'la'))!==foldPrincipal(spec.lemma)||foldPrincipal(c.gloss.sourceKey)!==foldPrincipal(spec.sourceKey??spec.lemma))return null;
 // Only this observed native identity has an empty POS on the query path.
 // Its verb status must already have been independently verified by the paradigm.
 return c.posRaw==='v'||(verifiedPrendo&&c.sourceId==='81890'&&c.posRaw==='')?spec:null;
}
function isAttestedPrendoAnchor(c){
 return c.sourceId==='81890'&&c.posRaw===''&&Array.isArray(c.readings)&&c.readings.some(r=>latinForm(r.surface)==='prendidi'&&r.sourceTagId===139&&r.sourceTag==='perfect indicative active 1st singular'&&!r.enclitic&&!r.editorialCorrection);
}
function principalProof(spec,kind,reading=null){
 return {id:spec.id,kind,authority:spec.authority,reference:spec.reference,...(Number.isInteger(spec.ordinal)?{dictionaryRevision:'git:3d83c5cb082d1d3ee64c32a939857f784461d336',dictionaryOrdinal:spec.ordinal}:{}),rawGrammar:spec.grammar,...(spec.requiresConfirmation?{requiresConfirmation:true}:{}),
  ...(reading?{originalSurface:reading.surface,originalSourceTagId:reading.sourceTagId,originalSourceTag:reading.sourceTag}:{}),nativeReading:false};
}
function activePerfectReading(r){
 return typeof r.sourceTag==='string'&&/^(?:perfect|pluperfect|future perfect) (?:indicative|subjunctive|infinitive) active(?:\s|$)/u.test(r.sourceTag);
}
function wrongPrincipalReading(spec,r){
 return !!spec&&typeof spec.oldStem==='string'&&!r.editorialCorrection&&typeof r.surface==='string'&&Number.isInteger(r.sourceTagId)&&typeof r.sourceTag==='string'&&latinForm(r.surface).startsWith(spec.oldStem)&&
  (spec.kind==='malformed-radical'||activePerfectReading(r));
}
// An attested finite second-person form is NOT a first principal part.
function attestedSecondPerson(spec,r){
 if(!spec.attestedSecondPerson||r.sourceTagId!==139||r.sourceTag!=='perfect indicative active 1st singular'||latinForm(r.surface)!==spec.attestedSecondPerson||r.enclitic||r.editorialCorrection)return null;
 const label='perfecto de indicativo activo, 2ª pers. singular';
 return {...r,...parseMorphology(label),raw:r.raw,sourceTagId:null,sourceTag:null,effectiveMorphology:label,effectiveSlot:'attested-perfect-second-person',
  originalReading:structuredClone(r),editorialCorrection:principalProof(spec,'reclassify-attested-second-person',r),evidence:'editorial-correction',certified:false};
}
const additionalPrincipalPerfects=spec=>spec.additionalPerfects??(spec.additionalPerfect?[spec.additionalPerfect]:[]);
const additionalPrincipalSupines=spec=>spec.additionalSupines??(spec.supine?[spec.supine]:[]);
function explicitPrincipalPart(spec,slot,explicitSurface=null){
 const surface=explicitSurface??(slot==='supine'?spec.supine:spec.additionalPerfect),label=slot==='supine'?'supino en -um':'perfecto de indicativo activo, 1ª pers. singular';
 const r=reading(label,surface,null,'',null,null,'la');
 return {...r,effectiveMorphology:label,effectiveSlot:slot,editorialCorrection:principalProof(spec,'supplement-printed-principal-part'),evidence:'editorial-supplement',certified:false};
}
function projectPrincipalRows(original,rows){
 const spec=principalOriginal(original),excluded=[];
 if(!spec)return {rows,excluded};
 // Require the precise previously observed slot before altering ANY row.
 const old=rows.find(r=>spec.oldPerfect?latinForm(r.surface)===spec.oldPerfect&&r.sourceTagId===139&&r.sourceTag==='perfect indicative active 1st singular':
  latinForm(r.surface)===spec.oldSupine&&r.sourceTagId===265&&r.sourceTag==='supine in -um');
 if(!old||spec.requiredPerfects?.some(f=>!rows.some(r=>r.sourceTagId===139&&r.sourceTag==='perfect indicative active 1st singular'&&latinForm(r.surface)===f))||spec.requiredSupine&&!rows.some(r=>r.sourceTagId===265&&r.sourceTag==='supine in -um'&&latinForm(r.surface)===spec.requiredSupine))return {rows,excluded};
 const next=[];
 for(const r of rows){
  if(!wrongPrincipalReading(spec,r)){next.push(r);continue;}
  if(!spec.newStem){excluded.push({...r,editorialCorrection:principalProof(spec,'exclude-unsupported-classical-form',r),effectiveMorphology:spec.kind==='printed-principal-part-correction'?'Radical original incompatible con la parte documentada':'Forma generada sin respaldo documental',originalReading:structuredClone(r),certified:false});
   const attested=attestedSecondPerson(spec,r);if(attested)next.push(attested);continue;}
  const surface=spec.newStem+latinForm(r.surface).slice(spec.oldStem.length);
  if(!/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u.test(surface)){next.push(r);continue;}
  next.push({...r,surface,editorialCorrection:principalProof(spec,'replace-incorrect-radical',r),effectiveMorphology:r.raw||r.sourceTag,
   originalReading:structuredClone(r),evidence:'editorial-correction',certified:false});
 }
 for(const form of additionalPrincipalSupines(spec))if(!next.some(r=>foldPrincipal(r.surface)===foldPrincipal(form)&&(r.sourceTagId===265||r.effectiveSlot==='supine')))next.push(explicitPrincipalPart(spec,'supine',form));
 for(const form of additionalPrincipalPerfects(spec))if(!next.some(r=>foldPrincipal(r.surface)===foldPrincipal(form)&&(r.sourceTagId===139||r.effectiveSlot==='perfect')))next.push(explicitPrincipalPart(spec,'perfect',form));
 return {rows:next,excluded};
}
export function correctEditorialSchoolCitation(original){
 const spec=principalOriginal(original);
 if(!spec){
  const w=pendingPrincipalOriginal(original);
  if(!w||original.citation?.entry!==w.oldEntry)return original;
  if(w.nonpriorityDiscrepancy)return {...original,originalCitation:structuredClone(original.citation),principalReview:pendingPrincipalProof(w),requiresConfirmation:true,selected:null,certified:false,note:w.note};
  return {...original,status:'incomplete',citation:{...original.citation,complete:false},originalCitation:structuredClone(original.citation),
   principalReview:pendingPrincipalProof(w),requiresConfirmation:true,selected:null,certified:false,
   note:w.note??'La fuente declara no perf., pero el modelo genera un perfecto. Se conserva el enunciado original como propuesta pendiente de cotejo; no es una ausencia ni una forma certificada.'};
 }
 if(original.citation?.entry!==spec.oldEntry)return original;
 const complete=spec.kind!=='unsupported-classical-perfect'&&!spec.incomplete;
 return {...original,status:complete?'candidate':'incomplete',citation:{...original.citation,entry:spec.newEntry,complete},
  originalCitation:structuredClone(original.citation),editorialCorrection:principalProof(spec,spec.kind==='unsupported-classical-perfect'||spec.kind==='documented-perfect-absence'?'exclude-unsupported-classical-perfect':'replace-incorrect-school-citation'),selected:null,certified:false,
  ...(spec.requiresConfirmation?{requiresConfirmation:true}:{}),
  ...(spec.note?{note:spec.note}:!complete?{note:'El perfecto generado no tiene respaldo clásico; las partes ausentes no se reconstruyen.'}:spec.kind==='attested-variant-supplement'?{note:'Prendidi es una variante tardía documentada (Vulgata, Jn 21, 10); se conserva junto a prendi.'}:{})};
}
// Only a narrow prefix of the two independently reviewed corrected families
// can cause an extra lookup. Every returned form still requires the complete
// matching original paradigm and native identity anchor.
export function principalSupplementRequests(language,query){
 if(language!=='la')return [];
 const q=foldPrincipal(query);
 return Object.entries(principalErrata).filter(([,s])=>q!==foldPrincipal(s.anchorQuery??s.lemma)&&(s.newStem&&q.startsWith(foldPrincipal(s.newStem))||additionalPrincipalSupines(s).some(p=>q===foldPrincipal(p))||additionalPrincipalPerfects(s).some(p=>q===foldPrincipal(p)))).map(([sourceId,s])=>({sourceId,lemma:s.lemma,...(s.anchorQuery?{anchorQuery:s.anchorQuery}:{})}));
}
export function supplementPrincipalReadings(query,candidates,original,anchorCandidates){
 const spec=principalOriginal(original);
 if(!spec||(!spec.newStem&&!additionalPrincipalSupines(spec).length&&!additionalPrincipalPerfects(spec).length)||!Array.isArray(anchorCandidates))return candidates;
 const anchor=anchorCandidates.find(c=>c.sourceId===String(original.sourceId)&&principalCandidate(c,{verifiedPrendo:isAttestedPrendoAnchor(c)})===spec);
 if(!anchor)return candidates;
 const projected=projectEffectiveParadigm(original);
 const rows=projected.readings.filter(r=>r.editorialCorrection?.id===spec.id&&foldPrincipal(r.surface)===foldPrincipal(query));
 if(!rows.length)return candidates;
 const i=candidates.findIndex(c=>c.sourceId===anchor.sourceId&&principalCandidate(c,{verifiedPrendo:isAttestedPrendoAnchor(anchor)})===spec),current=i<0?[]:candidates[i].readings;
 const seen=new Set(current.map(c=>JSON.stringify([c.sourceTagId,c.sourceTag,c.effectiveSlot??null,foldPrincipal(c.surface)])));
 const extra=rows.filter(r=>{const key=JSON.stringify([r.sourceTagId,r.sourceTag,r.effectiveSlot??null,foldPrincipal(r.surface)]);if(seen.has(key))return false;seen.add(key);return true;});
 if(!extra.length)return candidates;
 const c=i<0?{...structuredClone(anchor),id:'Collatinus:'+anchor.sourceId+':'+candidates.length,readings:extra}:{...candidates[i],readings:[...current,...extra]};
 return i<0?[...candidates,c]:candidates.map((r,j)=>i===j?c:r);
}
function excludeWrongPrincipalAnalyses(candidates){
 const active=[],excluded=[];
 for(const c of candidates){
  const spec=principalCandidate(c);
  if(!spec){const readings=pendingPrincipalRows(pendingPrincipalCandidate(c),c.readings);active.push(readings.some(r=>r.principalReview)?{...c,readings,requiresConfirmation:true}:c);continue;}
  const readings=c.readings.filter(r=>!wrongPrincipalReading(spec,r));
  if(readings.length===c.readings.length){const marked=pendingPrincipalRows(pendingPrincipalCandidate(c),readings);active.push(marked.some(r=>r.principalReview)?{...c,readings:marked,requiresConfirmation:true}:c);continue;}
  for(const r of c.readings){const attested=attestedSecondPerson(spec,r);if(attested)readings.push(attested);}
  const rejected=c.readings.filter(r=>wrongPrincipalReading(spec,r)).map(r=>({...r,editorialCorrection:principalProof(spec,'exclude-incorrect-original-form',r),effectiveMorphology:'Lectura original excluida por enmienda'}));
  excluded.push({...c,readings:rejected});
  if(readings.length)active.push({...c,readings});
 }
 return {active,excluded};
}
