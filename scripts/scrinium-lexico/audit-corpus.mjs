/** Offline review queue; not a certification or a corpus modification.
 * Usage: node audit-corpus.mjs bank.json [--visible] > audit.json
 * Group exact duplicate Latin texts only for the purpose of human review. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeRecognizer} from './recognizer.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const args=process.argv.slice(2);
if(args.length<1||args.length>2||args.length===2&&args[1]!=='--visible')throw Error('Uso: node audit-corpus.mjs bank.json [--visible] > audit.json');
const bytes=readFileSync(args[0]),input=JSON.parse(bytes.toString('utf8')),exchange=input.exchange??input;
const rows=exchange.bank?.payload?.corpus?.texts,annotations=exchange.annotations;
if(!Array.isArray(rows)||!Array.isArray(annotations))throw Error('Banco no reconocido.');
const byId=new Map();
for(const row of rows){if(typeof row?.id!=='string'||!row.id||typeof row.latin!=='string'||byId.has(row.id))throw Error('Ficha inválida o identificador duplicado.');byId.set(row.id,row);}
const visibleOnly=args[1]==='--visible';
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
console.log(JSON.stringify({version:1,fingerprints,visibleOnly,repertory,cards:pau.size,uniqueExactTexts:texts.size,duplicateCards:pau.size-texts.size,counts,weightedCounts,textCoverage,review,certified:false,note:'Cola de revisión de candidatos del repertorio, no auditoría de todas las expresiones existentes. Las fichas no se alteran.'},null,2));
