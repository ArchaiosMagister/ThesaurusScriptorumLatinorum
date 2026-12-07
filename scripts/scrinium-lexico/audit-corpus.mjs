/** Offline concordance of the repertory and its optional contextual decisions. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseArgs} from 'node:util';
import {makeRecognizer} from './recognizer.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const usage='Uso: node audit-corpus.mjs bank.json [--visible] [--decisions cotejo.json] > audit.json';
const {values,positionals}=parseArgs({
  allowPositionals:true,options:{visible:{type:'boolean'},decisions:{type:'string'}},
});
if(positionals.length!==1)throw Error(usage);
const bytes=readFileSync(positionals[0]),input=JSON.parse(bytes.toString('utf8')),exchange=input.exchange??input;
const rows=exchange.bank?.payload?.corpus?.texts,annotations=exchange.annotations;
if(!Array.isArray(rows)||!Array.isArray(annotations))throw Error('Banco no reconocido.');
const byId=new Map();
for(const row of rows){if(typeof row?.id!=='string'||!row.id||typeof row.latin!=='string'||byId.has(row.id))throw Error('Ficha inválida o identificador duplicado.');byId.set(row.id,row);}
const visibleOnly=values.visible===true;
if(visibleOnly&&!Array.isArray(input.commonOptions))throw Error('El banco no identifica los alias de las opciones comunes.');
const aliases=new Set(visibleOnly?input.commonOptions.map(row=>row.aliasId):[]);
const pau=new Set();
for(const annotation of annotations){if(annotation?.PAU!==true)continue;if(typeof annotation.id!=='string'||!byId.has(annotation.id))throw Error('Anotación PAU sin ficha: '+annotation?.id);if(!aliases.has(annotation.id))pau.add(annotation.id);}
if(!pau.size)throw Error('No se han encontrado fichas PAU; compruebe el formato del banco.');
const read=name=>readFileSync(new URL(name,import.meta.url));
const phrases=read('phrases.json'),names=read('names.json');
const phraseData=JSON.parse(phrases),nameData=JSON.parse(names);
const engine=makeRecognizer(phraseData,nameData);
const fingerprints={bank:sha(bytes),phrases:sha(phrases),names:sha(names),recognizer:sha(read('recognizer.mjs'))};
const texts=new Map();
for(const id of pau){const latin=byId.get(id).latin,hash=sha(latin);let group=texts.get(hash);if(!group){group={latin,cardIds:[]};texts.set(hash,group);}else if(group.latin!==latin)throw Error('Colisión de huella de texto.');group.cardIds.push(id);}
const review=[],textCoverage=[],counts={automatic:0,suggest:0,unresolved:0},weightedCounts={...counts};
for(const [textSha256,{latin,cardIds}] of texts){
  const firstReview=review.length;
  const normal=engine.detect(latin),all=engine.detect(latin,{automaticPolicy:'suggest-only'});
  const automatic=new Set(normal.automatic.map(h=>h.occurrenceId)),shown=new Set(normal.suggestions.map(h=>h.occurrenceId));
  for(const h of [...all.suggestions,...all.unresolvedNames]){
    const proposed=h.status==='unresolved'?'unresolved':automatic.has(h.occurrenceId)?'automatic':'suggest';
    counts[proposed]++;weightedCounts[proposed]+=cardIds.length;
    const reviewId=sha(JSON.stringify([fingerprints.phrases,fingerprints.names,fingerprints.recognizer,textSha256,h.occurrenceId]));
    review.push({reviewId,textSha256,cardIds:[...cardIds].sort(),proposed,visibleInExperimental:proposed!=='suggest'||shown.has(h.occurrenceId),unitId:h.id??null,occurrenceId:h.occurrenceId,kind:h.kind,exact:h.exact,members:h.members,lemma:h.lemma??null,headword:h.headword??null,meaning:h.meaning??null,reason:h.reason,context:latin.slice(Math.max(0,h.start-120),h.end+120),decision:'pending'});
  }
  textCoverage.push({textSha256,cardIds:[...cardIds].sort(),candidateCount:review.length-firstReview});
}
review.sort((a,b)=>a.reviewId.localeCompare(b.reviewId));
textCoverage.sort((a,b)=>a.textSha256.localeCompare(b.textSha256));
const attestations=new Map();
for(const hit of review){
  if(!hit.unitId)continue;
  const items=attestations.get(hit.unitId)??[];
  items.push({reviewId:hit.reviewId,cardIds:hit.cardIds});
  attestations.set(hit.unitId,items);
}
const repertory=[...phraseData.entries,...nameData.entries].map(entry=>({
  id:entry.id,lemma:entry.lemma,review:entry.review,attestations:attestations.get(entry.id)??[],
}));
function applyDecisions(ledger) {
  if(ledger.version!==1||ledger.visibleOnly!==visibleOnly||
      Object.keys(fingerprints).some(key=>ledger.fingerprints?.[key]!==fingerprints[key])||
      !Array.isArray(ledger.cases)||!Array.isArray(ledger.withdrawn)||!ledger.readings)
    throw Error('Las decisiones no corresponden a esta revisión del banco y el repertorio.');
  const pending=new Map(review.map(hit=>[hit.reviewId,hit]));
  const totals={compatible:0,precisar:0,descartar:0};
  function reading(code){
    const row=Object.hasOwn(ledger.readings,code)&&ledger.readings[code];
    if(!row||!Object.hasOwn(totals,row.decision)||typeof row.note!=='string'||!row.note.trim())
      throw Error('Lectura desconocida en el cotejo: '+code);
    return row;
  }
  for(const [reviewId,cardId,code] of ledger.cases){
    const hit=pending.get(reviewId);
    if(!hit||!hit.cardIds.includes(cardId))throw Error('Concordancia ausente, duplicada o con un testimonio incorrecto: '+reviewId);
    const {decision,note}=reading(code);
    hit.decision=decision;hit.decisionNote=note;totals[decision]++;
    pending.delete(reviewId);
  }
  if(pending.size)throw Error('Faltan decisiones para '+pending.size+' concordancias.');
  const active=new Set(review.map(hit=>hit.textSha256+':'+hit.occurrenceId)), withdrawn=[];
  for(const row of ledger.withdrawn){
    const text=texts.get(row.textSha256), {decision,note}=reading(row.reading);
    const range=row.occurrenceId.split('@').at(-1);
    const offsets=/^[0-9]+-[0-9]+(,[0-9]+-[0-9]+)*$/u.test(range)?range.split(/[-,]/u).map(Number):[];
    const key=row.textSha256+':'+row.occurrenceId;
    if(decision!=='descartar'||!offsets.length||!text?.cardIds.includes(row.cardId)||active.has(key)||
        text.latin.slice(offsets[0],offsets.at(-1))!==row.exact)
      throw Error('Retirada sin anclaje verificable: '+row.occurrenceId);
    active.add(key);
    withdrawn.push({...row,decision,note});
  }
  return {totals,withdrawn};
}
const contextualReview=values.decisions?applyDecisions(JSON.parse(readFileSync(values.decisions,'utf8'))):undefined;
console.log(JSON.stringify({version:1,fingerprints,visibleOnly,repertory,cards:pau.size,uniqueExactTexts:texts.size,
  duplicateCards:pau.size-texts.size,counts,weightedCounts,textCoverage,review,contextualReview,certified:false,
  note:'Concordancia del repertorio en el banco examinado. Las fichas se conservan.'},null,2));
