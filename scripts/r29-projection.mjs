import { isPauModel } from '../app/pau-corpus-policy.js';
import { sha256, r29SourceSha256, r29ProjectionHashes, validateRatifiedPackage } from './ratified-data.js';

const pick = (obj, keys) => Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
const publicFields = ['id','title','latin','source','tagIds','createdAt','updatedAt','origin',
  'selectividad','courseIds','literaryForm','facsimileBold','editorialUnderlines','pauCv','teacherDocx'];
const documentaryFields = ['title','author','work','reference','latin','underlines','vocabulary',
  'lexical','preverbBases','pauCv','nationalPau'];
function projectText(text, scope) {
  const result = scope === 'public-pau' ? pick(text,publicFields) : structuredClone(text);
  delete result.pauArchiveSource;
  if (result.selectividad) {
    result.selectividad = pick(result.selectividad,['year','community','session','model','option','series','sourceUrl']);
  }
  if (scope === 'public-pau') {
    result.origin = {kind:'own'};
    if (result.teacherDocx) result.teacherDocx = {...pick(result.teacherDocx,documentaryFields),warnings:[]};
    else delete result.teacherDocx;
  }
  return result;
}

export async function projectR29(bytes, scope) {
  if (!['local','public-pau'].includes(scope)) throw Error('Selecciona el alcance local o public-pau.');
  if (await sha256(bytes) !== r29SourceSha256) throw Error('La fuente R29 no coincide con su huella verificada.');
  const source = JSON.parse(new TextDecoder().decode(bytes));
  const checked = await validateRatifiedPackage(source);
  const {exchange,catalogue,evidence,matrix,duplicates,tips} = source;
  const corpus = exchange.bank.payload.corpus;
  const texts = corpus.texts.filter(t=>!isPauModel(t) &&
    (scope==='local' || checked.annotations.get(t.id).PAU)).map(t=>projectText(t,scope));
  const ids = new Set(texts.map(t=>t.id));
  const records = evidence.records.filter(e=>ids.has(e.anchor.id)).map(e=>pick(e,
    ['evidenceId','anchor','features','state','supersededForConcepts']));
  const recordIds = new Set(records.map(e=>e.evidenceId));
  const annotations = exchange.annotations.filter(a=>ids.has(a.id)).map(a=>({
    ...pick(a,['id','latinSha256','historicalTagIds','candidateTagIds','PAU']),
    profile:pick(a.profile,['imperativeD26','imperativeReviewRef','precautionaryBlockers','productionCertified']),
    featureStates:Object.fromEntries(Object.entries(a.featureStates).map(([k,v])=>[k,pick(v,['state','evidence','reviewRef'])]))
  }));
  const tags = new Map(corpus.tags.map(t=>[t.id,t]));
  const needed = new Set(texts.flatMap(t=>t.tagIds));
  for (const id of needed) if (tags.get(id)?.parentId) needed.add(tags.get(id).parentId);
  const result = {format:source.format,productionCertified:false,manifestSha256:source.manifestSha256,
    r29Projection:{scope,sourceSha256:r29SourceSha256},
    exchange:{format:exchange.format,version:exchange.version,annotations,bank:{payload:{
      latinHashes:Object.fromEntries(texts.map(t=>[t.id,checked.hashes.get(t.id)])),
      corpus:{schemaVersion:corpus.schemaVersion,texts,tags:corpus.tags.filter(t=>needed.has(t.id)),notebooks:[]}}}},
    catalogue:{...pick(catalogue,['version','ratifiedDecisions','relationships','states','pendingPolicy','decisionScope']),
      concepts:catalogue.concepts.map(c=>({...c,examples:c.examples.filter(e=>ids.has(e.id)&&recordIds.has(e.evidenceId))}))},
    evidence:{records},matrix:{program:matrix.program,rows:matrix.rows.filter(r=>ids.has(r.id)).map(r=>pick(r,['id','slots']))},
    duplicates:{pairs:duplicates.pairs.filter(p=>p.ids.every(id=>ids.has(id)))},
    tips:tips.map(t=>({...pick(t,['topic','advice']),examples:t.examples.filter(e=>ids.has(e.id)).map(e=>({
      ...pick(e,['id','ordinal','latinSha256','startUtf16','endUtf16','exact','context','title','source']),
      relatedEvidenceIds:e.relatedEvidenceIds.filter(id=>recordIds.has(id))
    }))})).filter(t=>t.examples.length)};
  if (scope === 'public-pau') {
    // Four R29 D26 reviews inherit readings from personal witnesses. The
    // unabridged provenance remains in the private source, not on Pages.
    const privateIds = [...checked.annotations.values()].filter(a=>!a.PAU).map(a=>a.id);
    for (const a of result.exchange.annotations) {
      if (privateIds.some(id=>a.profile.imperativeReviewRef.includes(id)))
        a.profile.imperativeReviewRef = 'R29:D26:referencia-privada-reservada:'+a.id;
    }
    const json = JSON.stringify(result);
    if (privateIds.some(id=>json.includes(id)))
      throw Error('La proyección pública contiene una referencia a una ficha privada.');
  }
  await validateRatifiedPackage(result);
  if (await sha256(JSON.stringify(result)) !== r29ProjectionHashes[scope]) throw Error('La proyección no coincide con la huella R29 comprobada.');
  return result;
}
