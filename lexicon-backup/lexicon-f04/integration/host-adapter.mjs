// F04: renderer-neutral bridge for ordinary lexical work. No host database,
// legacy fallback, remote request, automatic lexical choice or migration.
import {pinnedCandidateIdentity} from '../engine/lexicon-core/experimental/corrections/migration-identities.mjs';
import {correctionKey} from '../engine/lexicon-core/experimental/corrections/journal.mjs';
import {renderEntry} from '../engine/citation.mjs';
import {tokenizeGreek,foldGreek} from '../engine/lexicon-core/experimental/phraseology/greek-phraseology.mjs';
import {ordinaryGreekElision,greekElisionProfile} from '../engine/lexicon-core/experimental/lexicon/greek-elision-context.mjs';
import {normalizeWord} from '../engine/lexicon-core/lexicon-contract.mjs';
import {openContextLocalPersistence} from '../engine/lexicon-core/experimental/lexicon/context-local-store.mjs';
export const HOSTS=Object.freeze({generador:'generador',scrinium:'scrinium',examinator:'scrinium',cuadernos:'scrinium'});
export const HOST_SCHEMA='lexicon-host/1';
export const T29_POLICY_SHA256='12d491233ee6c1afb0493fe9737e9de6a888f1a71d136d392b17cbcfe50cca37';
const documentaryPhraseCases=[{"caseId":"A31-PH-1","workId":"A36-f5b33d1c4381331ba7ad414a","sourceId":"A30-GI13-08","profile":"2027-2028","textSha256":"ffeca02a2583b39d4b27b1d59b163172b4bcf113bcd0e5c896d0f4aa9ca0ec06","anchors":[{"inicio_cp":2,"fin_cp":9,"inicio_utf16":2,"fin_utf16":9,"texto":"\u03bc\u1f72\u03bd \u03bf\u1f56\u03bd"}],"proposedLemmas":["\u03bc\u03ad\u03bd","\u03bf\u1f56\u03bd"],"glossES":"as\u00ed pues","glossVA":"aix\u00ed doncs","note":"Una sola glosa de expresi\u00f3n; an\u00e1lisis conserva ambas part\u00edculas. No confirmar autom\u00e1ticamente.","provenance":"C03/resultados/fraseologia-reutilizacion-A31.json","members":[{"span":{"start":2,"end":5,"exact":"\u03bc\u1f72\u03bd"},"lemma":"\u03bc\u03ad\u03bd","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"60631\"]","statusES":"ordinary-display","statusVA":"ordinary-display"},{"span":{"start":6,"end":9,"exact":"\u03bf\u1f56\u03bd"},"lemma":"\u03bf\u1f56\u03bd","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"68638\"]","statusES":"ordinary-display","statusVA":"ordinary-display"}]},{"caseId":"A31-PH-2","workId":"A36-c5c713490387092e61fb60e3","sourceId":"A30-GI13-05","profile":"2027-2028","textSha256":"af2e86c508bebfe8daafa71b1f10cd04d0a0eb0178eaca6958808b7ab113367a","anchors":[{"inicio_cp":0,"fin_cp":6,"inicio_utf16":0,"fin_utf16":6,"texto":"\u039a\u03b1\u1f76 \u03b4\u1f74"}],"proposedLemmas":["\u03ba\u03b1\u03af","\u03b4\u03ae"],"glossES":"y entonces","glossVA":"i llavors","note":"Propuesta contextual de agrupaci\u00f3n; permitir an\u00e1lisis separado cuando est\u00e9 justificado, sin duplicar la traducci\u00f3n.","provenance":"C03/resultados/fraseologia-reutilizacion-A31.json","members":[{"span":{"start":0,"end":3,"exact":"\u039a\u03b1\u1f76"},"lemma":"\u03ba\u03b1\u03af","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"50463\"]","statusES":"ordinary-display","statusVA":"ordinary-display"},{"span":{"start":4,"end":6,"exact":"\u03b4\u1f74"},"lemma":"\u03b4\u03ae","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"27906\"]","statusES":"ordinary-display","statusVA":"ordinary-display"}]},{"caseId":"A31-PH-3","workId":"A36-898fd3504619abf40d8324c9","sourceId":"A30-GI13-07","profile":"2027-2028","textSha256":"fa55aa724cefbe5f60e15494145e490a0cdc18a440e5c28a80626b2a0a550cc9","anchors":[{"inicio_cp":25,"fin_cp":36,"inicio_utf16":25,"fin_utf16":36,"texto":"\u1f51\u03c0\u2019 \u1f00\u03bd\u03ac\u03b3\u03ba\u03b7\u03c2"}],"proposedLemmas":["\u1f51\u03c0\u03cc","\u1f00\u03bd\u03ac\u03b3\u03ba\u03b7"],"glossES":"por necesidad","glossVA":"per necessitat","note":"Causal; no complemento agente. Agrupaci\u00f3n opcional, conservar identidades.","provenance":"C03/resultados/fraseologia-reutilizacion-A31.json","members":[{"span":{"start":25,"end":28,"exact":"\u1f51\u03c0\u2019"},"lemma":"\u1f51\u03c0\u03cc","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"94047\"]","statusES":"ordinary-display","statusVA":"ordinary-display"},{"span":{"start":29,"end":36,"exact":"\u1f00\u03bd\u03ac\u03b3\u03ba\u03b7\u03c2"},"lemma":"\u1f00\u03bd\u03ac\u03b3\u03ba\u03b7","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"15846\"]","statusES":"ordinary-display","statusVA":"ordinary-display"}]},{"caseId":"A31-PH-4","workId":"A36-12ea0caf748047cd939830ec","sourceId":"source-20261209-164","profile":null,"textSha256":"0f6679fdaadd4f68c3e095732765d4acdcf312d5765ee2790b6426ed26f66f41","anchors":[{"inicio_cp":5,"fin_cp":8,"inicio_utf16":5,"fin_utf16":8,"texto":"\u03bc\u1f72\u03bd"},{"inicio_cp":36,"fin_cp":38,"inicio_utf16":36,"fin_utf16":38,"texto":"\u03b4\u1fbf"}],"proposedLemmas":["\u03bc\u03ad\u03bd","\u03b4\u03ad"],"glossES":null,"glossVA":null,"note":"Correlaci\u00f3n discontinua con elisi\u00f3n \u03b4\u1fbf (U+1FBF), preservar el car\u00e1cter exacto y los rangos separados. No agrupar las palabras intermedias ni extender la traducci\u00f3n sin contexto.","provenance":"C03/resultados/fraseologia-reutilizacion-A31.json","members":[{"span":{"start":5,"end":8,"exact":"\u03bc\u1f72\u03bd"},"lemma":"\u03bc\u03ad\u03bd","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"60631\"]","statusES":"ordinary-display","statusVA":"ordinary-display"},{"span":{"start":36,"end":38,"exact":"\u03b4\u1fbf"},"lemma":"\u03b4\u03ad","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"27403\"]","statusES":"ordinary-display","statusVA":"ordinary-display"}]},{"caseId":"A31-PH-5","workId":"A36-7220aca6ed88055424f89a54","sourceId":"source-20261209-166","profile":null,"textSha256":"97872798803dca64e49d2def4dd67c6e9b3d6e4a285d071b6da661783910b3f2","anchors":[{"inicio_cp":5,"fin_cp":8,"inicio_utf16":5,"fin_utf16":8,"texto":"\u03bc\u1f72\u03bd"},{"inicio_cp":38,"fin_cp":40,"inicio_utf16":38,"fin_utf16":40,"texto":"\u03b4\u1fbf"}],"proposedLemmas":["\u03bc\u03ad\u03bd","\u03b4\u03ad"],"glossES":null,"glossVA":null,"note":"Correlaci\u00f3n discontinua con elisi\u00f3n \u03b4\u1fbf (U+1FBF), preservar el car\u00e1cter exacto y los rangos separados. No agrupar las palabras intermedias ni extender la traducci\u00f3n sin contexto.","provenance":"C03/resultados/fraseologia-reutilizacion-A31.json","members":[{"span":{"start":5,"end":8,"exact":"\u03bc\u1f72\u03bd"},"lemma":"\u03bc\u03ad\u03bd","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"60631\"]","statusES":"ordinary-display","statusVA":"ordinary-display"},{"span":{"start":38,"end":40,"exact":"\u03b4\u1fbf"},"lemma":"\u03b4\u03ad","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"27403\"]","statusES":"ordinary-display","statusVA":"ordinary-display"}]},{"caseId":"A31-PH-6","workId":"A36-077355a020120586ce0d6185","sourceId":"source-20261209-r8-g1-062-009","profile":null,"textSha256":"9e674dc48adb36219213c3c57a0f0b8c127bd794227afe3dc01e7e8143497cd6","anchors":[{"inicio_cp":2,"fin_cp":5,"inicio_utf16":2,"fin_utf16":5,"texto":"\u03bc\u1f72\u03bd"},{"inicio_cp":37,"fin_cp":39,"inicio_utf16":37,"fin_utf16":39,"texto":"\u03b4\u1fbf"}],"proposedLemmas":["\u03bc\u03ad\u03bd","\u03b4\u03ad"],"glossES":null,"glossVA":null,"note":"Correlaci\u00f3n discontinua con elisi\u00f3n \u03b4\u1fbf (U+1FBF), preservar el car\u00e1cter exacto y los rangos separados. No agrupar las palabras intermedias ni extender la traducci\u00f3n sin contexto.","provenance":"C03/resultados/fraseologia-reutilizacion-A31.json","members":[{"span":{"start":2,"end":5,"exact":"\u03bc\u1f72\u03bd"},"lemma":"\u03bc\u03ad\u03bd","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"60631\"]","statusES":"ordinary-display","statusVA":"ordinary-display"},{"span":{"start":37,"end":39,"exact":"\u03b4\u1fbf"},"lemma":"\u03b4\u03ad","key":"[\"lexicon-identity/1\",\"candidate\",\"Eulexis\",\"sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9\",\"27403\"]","statusES":"ordinary-display","statusVA":"ordinary-display"}]}];
const clone=structuredClone, same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const require=(ok,msg)=>{if(!ok)throw Error(msg);};
const str=(v,max=4096)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const flags={selected:null,certified:false,requiresConfirmation:true};
const localeKey=l=>l==='es'?'es':'ca-valencia';
const explicit=v=>require(v===true,'Se requiere confirmación expresa');
function stale(){const e=Error('El campo, sus preferencias o la consulta han cambiado');e.code='STALE_LEXICAL_REQUEST';return e;}
export async function textHash(text){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
export function captureScope(raw){
 require(raw&&str(raw.documentId,512)&&str(raw.fieldId,512)&&str(raw.revision,512)&&typeof raw.text==='string'&&raw.text.length<=8000&&['la','grc'].includes(raw.language)&&['es','va'].includes(raw.locale),'Identidad y revisión exactas del campo requeridas');
 const {documentId,fieldId,revision,text,language,locale}=raw,quantities=raw.quantities??false,ligatures=raw.ligatures??true,verbStyle=raw.verbStyle??'full';
 require(typeof quantities==='boolean'&&typeof ligatures==='boolean'&&['full','short'].includes(verbStyle),'Preferencias léxicas inválidas');
 const ranges=clone(raw.protectedRanges??[]);require(Array.isArray(ranges)&&ranges.every(r=>Number.isInteger(r.start)&&Number.isInteger(r.end)&&r.start>=0&&r.start<r.end&&r.end<=text.length),'Rangos protegidos inválidos');
 const contextPolicy={extended:raw.contextPolicy?.extended??true,discontinuous:raw.contextPolicy?.discontinuous??false,elision:raw.contextPolicy?.elision??false};require(Object.values(contextPolicy).every(x=>typeof x==='boolean'),'Política contextual inválida');
 const t29Context=raw.t29Context??null;require(t29Context===null||str(t29Context.documentId,512)&&/^[a-f0-9]{64}$/u.test(t29Context.textSHA256),'Anclaje contextual T29 inválido');
 return {documentId,fieldId,revision,text,language,locale,quantities,ligatures,verbStyle,contextPolicy,t29Context:t29Context?{documentId:t29Context.documentId,textSHA256:t29Context.textSHA256}:null,protectedRanges:ranges.map(({start,end})=>({start,end}))};
}
const overlaps=(a,b)=>a.start<b.end&&b.start<a.end;
export function wordSpans(scope){
 // The native context recognizer remains authoritative for elision, names,
 // enclitics and abbreviations. This only anchors ordinary word requests.
 // Latin apostrophes delimit quotation punctuation; Greek retains elision anchors.
 const spans=scope.language==='la'?[...scope.text.matchAll(/[\p{L}\p{M}]+/gu)].map(m=>({start:m.index,end:m.index+m[0].length,exact:m[0]})):
  tokenizeGreek(scope.text).map(t=>({start:t.start,end:t.end,exact:t.word}));
 return spans.filter(x=>!scope.protectedRanges.some(r=>overlaps(r,x)));
}
export function formatProfile(s){return {quantities:s.quantities,ligatures:s.ligatures,verbStyle:s.verbStyle};}
function rowId(x){return `${x.start}:${x.end}`;}
function checkSpans(scope,spans){
 const valid=new Map(wordSpans(scope).map(x=>[rowId(x),x]));require(Array.isArray(spans)&&spans.length<=500,'Máximo 500 términos por campo');const seen=new Set();
 return spans.map(x=>{const k=rowId(x),a=valid.get(k);require(a&&a.exact===x.exact&&!seen.has(k),'Término no anclado, duplicado o protegido');seen.add(k);return a;});
}
function rowStamp(r){require(r&&str(r.version,512)&&typeof r.locked==='boolean','Versión local de glosa requerida');return {version:r.version,locked:r.locked};}
function selectedCorrection(rows,record){return rows.find(r=>correctionKey(r.record)===correctionKey(record))??{record,state:'absent',heads:[],alternatives:[]};}
const proofRow=r=>({record:clone(r.record),state:r.state,heads:[...r.heads].sort(),alternatives:clone(r.alternatives??[]),...(r.state==='active'?{value:r.value}:{})});
export function createHostLexicon({host,school,store,readScope,readRow,compareAndSetRow,deviceId,now=()=>new Date().toISOString(),newId=()=>crypto.randomUUID()}={}){
 require(Object.hasOwn(HOSTS,host)&&school?.schema==='lexicon-school/1'&&typeof readScope==='function'&&typeof readRow==='function'&&typeof compareAndSetRow==='function'&&str(deviceId,128),'Contrato de anfitrión incompleto');
 require(typeof store?.list==='function'&&typeof store?.edit==='function','Usar el diario transaccional T29 existente');
 let active=null,closed=false,serial=0,request=0,review=null;const tickets=new Map();
 function current(){require(!closed,'Adaptador cerrado');return captureScope(readScope());}
 function check(session){if(closed||active!==session||!same(current(),session.scope))throw stale();}
 function invalidate(){active=null;request++;tickets.clear();review?.close();review=null;}
 function sessionFor(id){if(!active||active.id!==id)throw stale();check(active);return active;}
 function getRow(s,id){const r=s.rows.get(id);require(r,'Glosa no consultada');return r;}
 function candidate(s,id,key){const row=getRow(s,id),c=row.result?.candidates.find(c=>c.key===key);require(c&&pinnedCandidateIdentity(key)?.language===s.scope.language&&c.lemmaStatus==='engine-attested','Identidad efectiva no disponible');return {row,c};}
 function addTicket(s,kind,value){check(s);require(tickets.size<1000,'Demasiadas operaciones abiertas; renueva la consulta');const id=`${s.id}:${++serial}`;tickets.set(id,{s,kind,value:clone(value)});return {ticket:id,...clone(value),...flags};}
 function ticket(id,kind){const t=tickets.get(id);require(t&&t.kind===kind,'Operación desconocida, agotada o reemplazada');check(t.s);return t;}
 function checkRow(row){const stamp=rowStamp(readRow(row.id));if(!same(stamp,row.stamp)||stamp.locked)throw stale();}
 const prefs=s=>{const {language,locale,quantities,ligatures,verbStyle}=s.scope;return {language,locale,quantities,ligatures,verbStyle};};
 const correctionRecord=(s,key,kind='lemma')=>({language:s.scope.language,kind,targetId:key,field:'translation',locale:localeKey(s.scope.locale)});
 async function journal(){const rows=await store.list();require(Array.isArray(rows),'Diario no disponible');return rows;}
 async function verifySense(s,evidence){const a=await school.consultDictionary({ordinal:evidence.ordinal,...prefs(s),requested:true});check(s);require(a.status==='ok'&&a.identity===evidence.identity&&a.senses.some(x=>x.senseRef===evidence.senseRef),'La fuente o la acepción ha cambiado; consulta de nuevo');return a;}
 async function lookup({spans}={}){
  const scope=current(),chosen=checkSpans(scope,spans??wordSpans(scope));invalidate();const s={id:`${host}:${++serial}`,scope,rows:new Map()};active=s;
  for(const span of chosen){const id=rowId(span);s.rows.set(id,{id,span,stamp:rowStamp(readRow(id)),result:null,error:null});}
  const rows=[...s.rows.values()];s.textHash=await textHash(scope.text);check(s);
  // Use only the shared engine; any failure remains visible. In multi-batch
  // requests reject a changed projection rather than mixing journal revisions.
  let before=null,journalStatus='ok';try{before=await journal();}catch{journalStatus='unavailable';}check(s);
  for(let i=0;i<rows.length;i+=128){
   // Preserve the strict single-word API and the original anchored row.
   // One invalid query (e.g. an unresolved Greek elision) cannot erase the rest of the batch.
   const chunk=[];for(const row of rows.slice(i,i+128)){
    const marked=scope.language==='grc'&&(/[’'ʼ᾽᾿]$/u.test(row.span.exact)||
      !scope.t29Context&&/[πφτθρδλ]\u0313$/iu.test(row.span.exact)&&!!greekElisionProfile(row.span.exact));
    const profile=marked?greekElisionProfile(row.span.exact):null;
    const expansion=marked&&!scope.t29Context?ordinaryGreekElision(row.span,scope.text,scope.protectedRanges):null;
    // Try the native elided form FIRST. U+1FBD is accepted by the strict
    // Greek word API; all five punctuation equivalents retain the source span.
    const query=expansion?row.span.exact.replace(/[’'ʼ᾽᾿\u0313]$/u,'᾽'):row.span.exact;
    try{if(profile&&!expansion&&!scope.t29Context)throw Error('Elision sin expansion contextual admisible');normalizeWord(query,scope.language);chunk.push({row,query,expansion});}
    catch(e){row.error=String(e.message??e);row.errorKind='invalid-token';}
   }
   if(!chunk.length)continue;
   const call=async queries=>{
    const result=await school.lookupMany(queries,prefs(s));check(s);
    require(Array.isArray(result)&&result.length===queries.length&&result.every((r,j)=>r.schema==='lexicon-school/1'&&r.language===scope.language&&r.locale===scope.locale&&r.input===queries[j]&&Array.isArray(r.candidates)),'Respuesta léxica incompatible');return result;
   };
   const fail=(row,e)=>{row.result=null;row.error=String(e.message??e);row.errorKind=/^Eulexis no instalado/u.test(row.error)?'resource-not-installed':'lookup-failed';};
   let result;try{result=await call(chunk.map(r=>r.query));}catch(e){check(s);chunk.forEach(({row})=>fail(row,e));continue;}
   const fallback=[];
   chunk.forEach(({row,query,expansion},j)=>{
    const native=result[j];
    if(!expansion){row.result=clone(native);return;}
    const direct=native.candidates.filter(c=>c.lemmaStatus==='engine-attested'&&c.exact===true&&c.readings.some(r=>r.exact===true&&foldGreek(r.surface)===foldGreek(query)));
    if(direct.length||native.audit?.length){
     row.elisionEvidence={kind:'native-elision-orthography',original:row.span.exact,query,nativeInput:query,nativeStatus:native.status,witnessKeys:direct.map(c=>c.key),scope:'identity-only',nativeReading:true,certified:false,selected:null};
     row.result=clone({...native,input:row.span.exact,orthography:row.elisionEvidence});
    }else fallback.push({row,expansion,nativeAttempt:{query,status:native.status,candidates:native.candidates.map(c=>c.key)}});
   });
   if(!fallback.length)continue;
   try{
    const expanded=await call(fallback.map(r=>r.expansion.query));
    fallback.forEach(({row,expansion,nativeAttempt},j)=>{
     const native=expanded[j];
     // Expansion may never bypass any T29 reservation or replace an original
     // reading. Keep the two queries and all witnesses explicitly separated.
     const protectedIdentity=native.audit?.length||native.candidates.some(c=>c.citation?.referenceOnly||c.references?.length||c.corrections?.some(y=>y.state!=='absent'));
     const category=expansion.preposition?['preposition']:['particle','conjunction','adverb','invariable'];
     const exact=native.candidates.filter(c=>c.lemmaStatus==='engine-attested'&&c.exact===true);
     const witnesses=exact.filter(c=>category.includes(c.citation?.category)&&c.readings.some(r=>r.exact===true));
     row.elisionEvidence={...expansion,nativeInput:expansion.query,nativeStatus:native.status,nativeAttempt,witnessKeys:witnesses.map(c=>c.key)};
     if(!protectedIdentity&&witnesses.length===1&&exact.length===1){row.result=clone({...native,input:row.span.exact,orthography:row.elisionEvidence});}
     else{row.errorKind='unresolved-elision';row.error='Elisión sin identidad nativa unívoca admisible';}
    });
   }catch(e){check(s);fallback.forEach(({row})=>fail(row,e));}
  }
  if(before!==null){let after;try{after=await journal();}catch{journalStatus='unavailable';}check(s);if(after&&!same(before,after)){invalidate();throw Error('Cambió el diario durante la consulta; actualiza las propuestas');}}
  // The archival review needs a stable journal, never a guess about missing corrections.
  s.journalSnapshot=journalStatus==='ok'&&before!==null&&documentaryPhraseCases.some(p=>p.textSha256===s.textHash)?clone(before):null;
  // A row may be manually edited during the lookup; the proposal is still
  // inspectable, but no stale ticket can update it.
  return {schema:HOST_SCHEMA,host,queryId:s.id,scope:clone(scope),journalStatus,rows:rows.map(r=>({...clone(r),status:r.error?'unavailable':r.result?.status??'pending',...flags})),...flags};
 }
 async function dictionaryHits({queryId,rowId:id,candidateKey,requested=false}={}){
  explicit(requested);const s=sessionFor(queryId),{row}=candidate(s,id,candidateKey),n=++request;
  const r=await school.dictionaryCandidates(row.result?.orthography?.query??row.span.exact,{...prefs(s),requested:true});check(s);if(n!==request)throw stale();
  const hits=r.hits.filter(h=>h.relations.some(x=>x.candidateKey===candidateKey));
  return addTicket(s,'hits',{rowId:id,candidateKey,hits,analysisStatus:r.analysisStatus,status:hits.length?'proposals':r.status==='proposals'?'not-found':r.status});
 }
 // Separate text lookup for unknown or protected forms. It must not be used
 // as a substitute morphological candidate or written to an ordinary row.
 async function directDictionary({queryId,rowId:id,requested=false}={}){
  explicit(requested);const s=sessionFor(queryId),row=getRow(s,id),n=++request;
  const r=await school.dictionary(row.result?.orthography?.query??row.span.exact,{language:s.scope.language});check(s);if(n!==request)throw stale();require(Array.isArray(r.hits),'Respuesta de diccionario inválida');
  return addTicket(s,'hits',{rowId:id,candidateKey:null,hits:r.hits.map(h=>({...h,referenceOnly:true})),referenceOnly:true,status:r.hits.length?'reference-only':r.status??'not-found'});
 }
 async function consult({hitsTicket,ordinal,requested=false}={}){
  explicit(requested);const {s,value}=ticket(hitsTicket,'hits'),hit=value.hits.find(h=>h.ordinal===ordinal);require(hit,'Artículo no ofrecido para esa identidad');const n=++request;
  const r=await school.consultDictionary({ordinal,...prefs(s),requested:true});check(s);if(n!==request)throw stale();require(r.identity===hit.identity,'Identidad del artículo cambiada');
  return addTicket(s,'article',{rowId:value.rowId,candidateKey:value.candidateKey,referenceOnly:value.referenceOnly===true,article:r});
 }
 async function translate({articleTicket,senseRefs,localApi,requested=false,signal}={}){
  explicit(requested);const {s,value}=ticket(articleTicket,'article'),a=value.article;
  require(a.status==='ok'&&Array.isArray(senseRefs)&&senseRefs.length&&senseRefs.every(ref=>a.senses.some(x=>x.senseRef===ref)),'Elige acepciones de este artículo');const n=++request;
  const r=await school.translateSenses({ordinal:a.ordinal,...prefs(s),senseRefs,localApi,requested:true,signal});check(s);if(n!==request)throw stale();require(r.identity===a.identity,'Identidad traducida cambiada');
  return addTicket(s,'translation',{articleTicket,rowId:value.rowId,candidateKey:value.candidateKey,referenceOnly:value.referenceOnly===true,result:r});
 }
 // Draft shared correction. A sense and a morphological lemma are NOT aliases.
 async function draftCorrection({queryId,rowId:id,candidateKey,articleTicket,senseRef,value,operation='set',requested=false}={}){
  explicit(requested);const s=sessionFor(queryId);candidate(s,id,candidateKey);require(['set','delete'].includes(operation),'Operación inválida');if(operation==='set')require(str(value),'Glosa docente requerida');
  let draft,record,old,evidence=null;
  if(articleTicket!==undefined){const t=ticket(articleTicket,'article');require(t.s===s&&t.value.rowId===id&&t.value.candidateKey===candidateKey&&t.value.article.senses.some(x=>x.senseRef===senseRef),'Acepción ajena a la selección');
   // Re-read and verify the exact sense even for withdrawal. Dummy value is
   // never persisted; F03 draft API validates the sense and expected heads.
   evidence={ordinal:t.value.article.ordinal,identity:t.value.article.identity,senseRef};draft=await school.draftSenseCorrection({ordinal:evidence.ordinal,...prefs(s),senseRef,value:operation==='set'?value:'Retirada',requested:true});record=draft.record;old={record,state:draft.state,heads:draft.expectedHeads,alternatives:draft.alternatives};
  }else{require(senseRef===undefined,'La acepción requiere su artículo');record=correctionRecord(s,candidateKey);old=selectedCorrection(await journal(),record);}
  check(s);return addTicket(s,'correction',{record,operation,...(operation==='set'?{value:value.trim()}:{}),expectedHeads:old.heads,state:old.state,alternatives:old.alternatives??[],requiresConflictResolution:old.state==='conflict',evidence});
 }
 async function saveCorrection({draftTicket,confirmed=false,resolveConflict=false}={}){
  explicit(confirmed);const {s,value:d}=ticket(draftTicket,'correction');require(!d.requiresConflictResolution||resolveConflict===true,'Resuelve expresamente el conflicto');
  // Consume before asynchronous edit: no double-click or retry with stale heads.
  tickets.delete(draftTicket);if(d.evidence)await verifySense(s,d.evidence);check(s);
  const change={record:d.record,operation:d.operation,...(d.operation==='set'?{value:d.value}:{}),expectedHeads:d.expectedHeads,resolveConflict:resolveConflict===true,origin:{app:HOSTS[host],deviceId},id:newId(),at:now()};
  const receipt=await store.edit(change); // T29 CAS verifies expected heads.
  let stillCurrent=false;try{stillCurrent=active===s&&!closed&&same(captureScope(readScope()),s.scope);}catch{/* Navigation may have destroyed the field after the committed write. */}if(stillCurrent)invalidate();
  // A shared write already explicitly initiated may finish after navigation;
  // it never writes the host document. Do not retry or report it as failed.
  return {status:'saved',eventId:change.id,documentChanged:!stillCurrent,storeVersion:receipt?.version??null};
 }
 async function draftRow({queryId,rowId:id,candidateKey,choice,requested=false}={}){
  explicit(requested);const s=sessionFor(queryId),{row,c}=candidate(s,id,candidateKey);checkRow(row);require(c.citation?.entry&&!c.citation.referenceOnly&&c.citation.status==='proposal','Enunciado reservado o pendiente; no usar como glosa ordinaria');
  require(choice&&typeof choice.kind==='string','Selecciona una glosa');let meaning,source,proof=null,evidence=null;
  if(choice.kind==='native'||choice.kind==='teacher'){
   const sourceRows=choice.kind==='native'?c.translation.proposals:c.translation.teacherSuggestions??[];
   const selected=sourceRows[choice.index];require(Number.isInteger(choice.index)&&selected,'Propuesta inexistente');meaning=choice.kind==='native'?selected.text:selected.meaning;source={kind:choice.kind,proposal:clone(selected)};
  }else if(choice.kind==='manual'){meaning=choice.value;source={kind:'manual'};}
  else if(choice.kind==='shared-lemma'){
   const rec=correctionRecord(s,c.key),old=selectedCorrection(await journal(),rec);require(old.state==='active'&&str(old.value),'Glosa compartida ausente, retirada o en conflicto');proof=proofRow(old);const seen=c.corrections?.find(x=>correctionKey(x.record)===correctionKey(rec));require(seen&&same(proofRow(seen),proof),'El diario cambió; actualiza las propuestas');meaning=old.value;source={kind:choice.kind,record:rec,heads:proof.heads};
  }else if(choice.kind==='shared-sense'||choice.kind==='provider'){
   const t=ticket(choice.articleTicket,'article');require(t.s===s&&t.value.rowId===id&&t.value.candidateKey===c.key,'Artículo ajeno a la identidad elegida');const sense=t.value.article.senses.find(x=>x.senseRef===choice.senseRef);require(sense,'Acepción no consultada');evidence={ordinal:t.value.article.ordinal,identity:t.value.article.identity,senseRef:choice.senseRef};await verifySense(s,evidence);
   if(choice.kind==='shared-sense'){const rec=correctionRecord(s,choice.senseRef,'sense'),old=selectedCorrection(await journal(),rec);require(old.state==='active'&&str(old.value),'Acepción ausente, retirada o en conflicto');proof=proofRow(old);const seen=sense.corrections.find(x=>correctionKey(x.record)===correctionKey(rec));require(seen&&same(proofRow(seen),proof),'El diario cambió; consulta de nuevo la acepción');meaning=old.value;source={kind:choice.kind,record:rec,heads:proof.heads};}
   else{const tr=ticket(choice.translationTicket,'translation');require(tr.s===s&&tr.value.articleTicket===choice.articleTicket,'Traducción ajena a esta consulta');const item=tr.value.result.items.find(x=>x.senseRef===choice.senseRef);require(str(item?.proposal),'Proveedor sin propuesta');meaning=choice.value??item.proposal;source={kind:choice.kind,senseRef:choice.senseRef,proposed:item.proposal};}
   source={...source,articleIdentity:t.value.article.identity,senseRef:choice.senseRef,relation:'explicit-document-choice'};
  }else throw Error('Origen de glosa no admitido');
  require(str(meaning),'Glosa pendiente');check(s);checkRow(row);
  const entry=c.citation.entry,rendered=renderEntry({language:s.scope.language,kind:'word',entry,meaning:meaning.trim()});
  return addTicket(s,'row',{rowId:id,expectedVersion:row.stamp.version,proof,evidence,gloss:{schema:'lexicon-document-gloss/1',policySHA256:T29_POLICY_SHA256,host,documentId:s.scope.documentId,fieldId:s.scope.fieldId,revision:s.scope.revision,textHash:s.textHash,formatProfile:formatProfile(s.scope),span:row.span,language:s.scope.language,locale:s.scope.locale,candidateKey:c.key,kind:'word',entry,meaning:meaning.trim(),source:{...source,...(row.result?.orthography?{orthography:clone(row.result.orthography)}:{})},text:rendered.text,runs:rendered.runs,certified:false}});
 }
 async function applyRow({draftTicket,confirmed=false}={}){
  explicit(confirmed);const {s,value:d}=ticket(draftTicket,'row'),row=getRow(s,d.rowId);tickets.delete(draftTicket);
  if(d.evidence)await verifySense(s,d.evidence);
  if(d.proof){const actual=proofRow(selectedCorrection(await journal(),d.proof.record));require(same(actual,d.proof),'Glosa compartida modificada; revisa de nuevo');}
  check(s);checkRow(row);
  // The host must atomically compare the source scope, row version and lock;
  // never regenerate other rows. A local field write and shared journal are
  // separate transactions; a later journal change does not rewrite a document.
  const value={...d.gloss,decision:'teacher-confirmed-document',certified:false};
  require(compareAndSetRow({scope:clone(s.scope),rowId:d.rowId,expectedVersion:d.expectedVersion,value:clone(value)})===true,'Glosa modificada o bloqueada; no aplicada');
  return clone(value);
 }
 async function openDocument(s,{ordinaryElision=false}={}){
  const digest=s.textHash,legacy=s.scope.t29Context;check(s);
  require(!legacy||legacy.textSHA256===digest,'La revisión contextual T29 no corresponde al texto exacto');
  const rawId=JSON.stringify([host,s.scope.documentId,s.scope.fieldId]),rawRev=JSON.stringify([s.scope.revision,digest]);
  const documentId=legacy?.documentId??(rawId.length<=512?rawId:'lexicon-f04:'+await textHash(rawId)),revision=legacy?.textSHA256??(rawRev.length<=512?rawRev:'lexicon-f04:'+await textHash(rawRev));check(s);
  const nativeNouns=new Map();
  if(s.scope.language==='la'&&!legacy)for(const {result} of s.rows.values()){
   if(!result||result.audit?.length)continue;
   for(const c of result.candidates)if(c.posRaw==='n'&&c.lemmaStatus==='engine-attested'&&!c.citation?.referenceOnly)
    nativeNouns.set(c.key,{key:c.key,sourceId:c.sourceId});
  }
  return school.openDocument({language:s.scope.language,text:s.scope.text,documentId,revision,protectedRanges:s.scope.protectedRanges,
   ...s.scope.contextPolicy,...(ordinaryElision?{elision:true}:{}),nativeNouns:[...nativeNouns.values()]});
 }
 async function ordinaryContext({queryId}){
  const s=sessionFor(queryId);
  require(!s.scope.t29Context,'La revisión histórica requiere una acción expresa');
  // Recover the existing bounded elision grammar for ordinary queries only.
  // Do not change the explicit review policy or enable discontinuous rules.
  const implicitElision=s.scope.language==='grc'&&s.scope.contextPolicy.extended&&!s.scope.contextPolicy.elision&&!s.scope.contextPolicy.discontinuous&&[...s.rows.values()].some(row=>{
   const r=row.result,p=ordinaryGreekElision(row.span,s.scope.text,s.scope.protectedRanges);
   return !row.stamp.locked&&p?.preposition&&r?.orthography?.kind==='native-elision-orthography'&&!r.audit?.length&&r.candidates.filter(c=>c.exact===true&&c.lemmaStatus==='engine-attested').length>1&&r.candidates.some(c=>c.exact===true&&c.lemma===p.query&&c.readings.some(v=>v.exact===true&&v.partsOfSpeech?.includes('preposition')));
  });
  const d=await openDocument(s,{ordinaryElision:implicitElision});
  try{
   check(s);
   const detected=d.detect(),hints=d.grammaticalContext().hints.map(h=>implicitElision&&h.rule==='elided-preposition-case'?{...h,ordinaryGovernorOnly:true}:h);
   const hits=[...detected.automatic,...detected.suggestions];
   const ids=[...new Set(hits.map(hit=>hit.id))];
   const translations=new Map(await Promise.all(ids.map(async id=>[id,(await school.phraseLookup(id,prefs(s))).matches])));
   check(s);
   let nativeSignals=[],nativeContextError=null;
   if(s.scope.language==='la'&&typeof school.nativeLatinContext==='function'){
    try{nativeSignals=await school.nativeLatinContext(s.scope.text,{protectedRanges:s.scope.protectedRanges});}
    catch(e){nativeContextError=String(e.message??e);}
    check(s);
   }
   return {hints,hits:hits.map(hit=>({hit,matches:translations.get(hit.id)})),nativeSignals,...(nativeContextError?{nativeContextError}:{})};
  }finally{d.close();}
 }
 async function openReview({queryId,requested=false}={}){
  explicit(requested);const s=sessionFor(queryId),n=++request;review?.close();review=null;
  const d=await openDocument(s);
  try{check(s);if(n!==request)throw stale();}catch(e){d.close();throw e;}review=d;
  const guard=()=>{check(s);if(review!==d)throw stale();};
  const snapshot=()=>{guard();return {phrase:d.snapshot(),context:d.contextSnapshot(),locale:s.scope.locale,contextPolicy:clone(s.scope.contextPolicy)};};
  async function documentaryPhraseology({requested=false}={}){
   explicit(requested);guard();
   if(s.scope.language!=='grc'||s.scope.t29Context)return [];
   const exact=documentaryPhraseCases.filter(p=>p.textSha256===s.textHash);
   if(!exact.length)return [];
   require(s.journalSnapshot!==null,'Diario no verificado; renueva la consulta');
   const fresh=await journal();guard();require(same(fresh,s.journalSnapshot),'Cambió el diario; renueva la consulta');
   // Existing confirmations or separations take precedence. Withhold rather
   // than inferring the intentions of a prior teacher decision.
   const state=d.snapshot().state,context=d.contextSnapshot();
   if(state.excluded.length||state.separatedRanges.length||state.accepted.length||context.proposalIds.length)return [];
   const items=[];
   for(const p of exact){
    const anchors=p.anchors.map(a=>({start:a.inicio_utf16,end:a.fin_utf16,exact:a.texto}));
    const bounds={start:anchors[0].start,end:anchors.at(-1).end};
    if(anchors.some(a=>s.scope.text.slice(a.start,a.end)!==a.exact)||s.scope.protectedRanges.some(r=>overlaps(r,bounds)))continue;
    const members=[];let safe=true;
    for(const m of p.members){
     const row=s.rows.get(rowId(m.span));
     const c=row?.result?.candidates.find(c=>c.key===m.key&&c.lemma===m.lemma&&c.lemmaStatus==='engine-attested'&&c.exact===true);
     if(!row||!same(row.span,m.span)||row.error||!c||row.result.audit?.length||row.result.candidates.some(v=>v.citation?.referenceOnly||v.references?.length||v.corrections?.some(y=>y.state!=='absent'))){safe=false;break;}
     try{checkRow(row);}catch{safe=false;break;}
     // A pending citation can be shown as an explicitly pending documentary
     // witness only, never converted into an ordinary lexical gloss.
     members.push({span:clone(m.span),key:m.key,lemma:m.lemma,citationStatus:c.citation?.status??'pending'});
    }
    if(!safe)continue;
    items.push({schema:'documentary-phraseology/C14',caseId:p.caseId,sourceId:p.sourceId,profile:p.profile,documentary:true,textHash:s.textHash,anchors,members,locale:s.scope.locale,meaning:s.scope.locale==='es'?p.glossES:p.glossVA,note:p.note,source:p.provenance,eligibleForProduction:false,applied:false,selected:null,certified:false,requiresConfirmation:true,readOnly:true});
   }
   guard();return clone(items);
  }
  return Object.freeze({language:d.language,documentId:d.documentId,revision:d.revision,detect(){guard();return d.detect();},evidence(){guard();return d.evidence();},grammaticalContext(){guard();return d.grammaticalContext();},reviewAt(offset){guard();return d.reviewAt(offset);},contextSnapshot(){guard();return d.contextSnapshot();},snapshot,documentaryPhraseology,restore(saved,{confirmed=false}={}){explicit(confirmed);guard();require(saved?.locale===s.scope.locale&&same(saved.contextPolicy,s.scope.contextPolicy),'Copia de otro idioma de glosa o política contextual');const before=d.snapshot(),context=d.contextSnapshot();try{d.restore(saved.phrase);d.restoreContext(saved.context);}catch(e){d.restore(before);d.restoreContext(context);throw e;}},
   async phraseOptions(occurrenceId){guard();const hit=d.detect().suggestions.find(x=>x.occurrenceId===occurrenceId);require(hit,'Ocurrencia no disponible');const r=await school.phraseLookup(hit.id,prefs(s));guard();return {hit,matches:r.matches,...flags};},
   async confirmPhrase({occurrenceId,meaning,confirmed=false}={}){explicit(confirmed);guard();require(str(meaning),'Glosa explícita en el idioma seleccionado requerida');const hit=d.detect().suggestions.find(x=>x.occurrenceId===occurrenceId);require(hit,'Ocurrencia no disponible');const accepted=d.accept(occurrenceId,{meaning:meaning.trim()});const rendered=renderEntry({language:s.scope.language,kind:accepted.kind,entry:accepted.headword,meaning:accepted.meaning});const gloss={schema:'lexicon-document-gloss/1',policySHA256:T29_POLICY_SHA256,host,documentId:s.scope.documentId,fieldId:s.scope.fieldId,revision:s.scope.revision,textHash:s.textHash,formatProfile:formatProfile(s.scope),span:{start:accepted.start,end:accepted.end,exact:accepted.exact},members:accepted.members,language:s.scope.language,locale:s.scope.locale,kind:accepted.kind,entry:accepted.headword,meaning:accepted.meaning,source:{kind:'phrase-confirmed',occurrenceId:accepted.occurrenceId,entryId:accepted.id},text:rendered.text,runs:rendered.runs,decision:'teacher-confirmed-document',certified:false};return {...accepted,locale:s.scope.locale,rendered,gloss,snapshot:snapshot(),certified:false};},
   separate(occurrenceId,{confirmed=false}={}){explicit(confirmed);guard();return d.separate(occurrenceId);},confirmContext(args,{confirmed=args?.confirmed??false}={}){explicit(confirmed);guard();return d.confirmContext({...args,confirmed:true});},contextProposals(offset){guard();return d.contextProposals(offset);},contextChoices(offset){guard();return d.contextChoices(offset);},revokeContext(args,{confirmed=args?.confirmed??false}={}){explicit(confirmed);guard();return d.revokeContext({...args,confirmed:true});},
   async openLocalPersistence({backend,requested=false}={}){explicit(requested);guard();const p=await openContextLocalPersistence({backend,review:{contextSnapshot(){guard();return d.contextSnapshot();},contextProposals(){guard();return d.contextProposals();},restoreContext(saved){guard();return d.restoreContext(saved);}}});guard();return Object.freeze(Object.fromEntries(['inspect','save','clear','restore'].map(k=>[k,(...args)=>{guard();return p[k](...args);}])));},close(){if(review===d){d.close();review=null;}}});
 }
 return Object.freeze({schema:HOST_SCHEMA,host,lookup,ordinaryContext,dictionaryHits,directDictionary,consult,translate,draftCorrection,saveCorrection,draftRow,applyRow,openReview,invalidate,close(){invalidate();closed=true;}});
}
