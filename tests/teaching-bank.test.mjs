import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compileTeachingBank} from '../scripts/teaching-bank.mjs';
import {defaultQuarterlyProgram,checkQuarterlyProgram,compileQuarterlyProgram,serializeQuarterlyProgram} from '../scripts/quarterly-program.js';
import {evaluatePlacement,degreeConceptIds} from '../scripts/ratified-data.js';
import {prepareLocalSeed,planRatifiedUpgrade,mergeRatifiedTagJournal} from '../scripts/ratified-bank.js';
import {validateRatifiedJournal,ratifiedJournalKey} from '../app/ratified-journal.js';
import {applyDegreeReview} from '../scripts/degree-review.mjs';
import {matchesRatifiedGrammarTag, matchesInfinitive, grammarFilterOptions, grammarSearchTerms, grammarSearchMatches} from '../scripts/bank-curriculum.js';
import {assertHistoricalQuarterlySnapshot} from '../scripts/quarterly-edition.js';
import {prepareCommonOptions} from '../scripts/r30-common-options.js';
import {groupPauDuplicates} from '../scripts/pau-national-storage.js';
import {pauCvIdentity} from '../scripts/pau-cv-seed.js';
test('la fuente PAU versionada proporciona toda la gramática sin archivos externos',async()=>{
  const sourceBytes=await readFile(new URL('../data/pau/bank.json',import.meta.url));
  const old=JSON.parse(sourceBytes);
  const {data,report,bundle}=await compileTeachingBank(sourceBytes);
  assert.equal(data.concepts.size,89);
  assert.equal(data.targets.length,57);
  assert.equal(data.program.length,19);
  assert.deepEqual(report.degrees,{records:1219,visible:1194,comparativo:261,superlativo:291,both:61,
    visibleComparativo:253,visibleSuperlativo:283,visibleBoth:57,occurrencesComparativo:325,occurrencesSuperlativo:395});
  assert.deepEqual(bundle.exchange.bank.payload.corpus,old.exchange.bank.payload.corpus);
  assert.deepEqual(bundle.matrix.program,old.program);
  const seed=prepareLocalSeed(data,bundle.exchange);
  const filterOptions = grammarFilterOptions(seed.tags).options;
  assert.equal(filterOptions.length,89);
  assert.equal(new Set(filterOptions.map(t=>t.id)).size,89);
  assert.ok(filterOptions.every(t=>!['other','custom'].includes(t.family)));
  assert.equal(filterOptions.find(t=>t.id==='gram.ratified.grado.comparativo').family,'nominal');
  assert.equal(filterOptions.find(t=>t.id==='gram.ratified.aa').family,'participle');
  assert.equal(filterOptions.find(t=>t.id==='gram.ratified.inf.aci').family,'infinitive');
  assert.ok(grammarSearchMatches('subJUNTIVO, PASIVA',grammarSearchTerms('Infectum de subjuntivo, voz pasiva')));
  assert.ok(grammarSearchMatches('relativa caracterizacion',grammarSearchTerms('Relativa de subjuntivo de caracterización')));
  assert.ok(grammarSearchMatches('infinitivo presente activo',grammarSearchTerms('Infinitivo de presente, activa')));
  const aliases=new Set(bundle.commonOptions.map(pair=>pair.aliasId));
  const visible=seed.texts.filter(text=>!aliases.has(text.id));
  // Exercise the real PAU bank as well as a restored historical view.
  // Extra local non-grammatical tags must not resurrect the B records.
  const project=await prepareCommonOptions(seed.texts,bundle.commonOptions);
  const canonicalIds=new Set(bundle.commonOptions.map(pair=>pair.canonicalId));
  const affected=new Set([...canonicalIds,...aliases]);
  const historical=seed.texts.map(text=>affected.has(text.id) ?
    {...text,bankProvenance:undefined,tagIds:[...text.tagIds,'custom.historical']} : text);
  const historicalProjection=project(historical,groupPauDuplicates(historical,pauCvIdentity));
  assert.equal(historicalProjection.active.length,1194);
  assert.equal(historicalProjection.active.filter(row=>row.selectividad?.community==='Cataluña').length,82);
  assert.equal(historicalProjection.hiddenIds.size,25);
  for (const pair of bundle.commonOptions) {
    const representative=historicalProjection.active.find(row=>row.id===pair.canonicalId);
    assert.equal(representative.selectividad.option,'Común A/B');
    assert.ok(representative.tagIds.includes('custom.historical'));
    assert.equal(historicalProjection.membersById.get(pair.aliasId).length,2);
  }
  // Every canonical filter must return exactly the audited set of visible
  // witnesses, including legitimate zero-result concepts.
  for(const id of data.concepts.keys()){
    const expected=visible.filter(text=>data.annotations.get(text.id).candidateTagIds.includes(id)).map(text=>text.id);
    const actual=visible.filter(text=>text.tagIds.some(tag=>matchesRatifiedGrammarTag(tag,'gram.ratified.'+id))).map(text=>text.id);
    assert.deepEqual(actual,expected,id);
  }
  for(const [legacy,id] of [['gram.ablativo.absoluto','aa'],['gram.participio','part.concertado'],['gram.infinitivo','inf.aci'],['gram.cum.historico','cum.historico'],['gram.ut.final','sub.ut.final']]){
    assert.deepEqual(visible.filter(text=>text.tagIds.some(tag=>matchesRatifiedGrammarTag(tag,legacy))).map(text=>text.id),
      visible.filter(text=>data.annotations.get(text.id).candidateTagIds.includes(id)).map(text=>text.id),legacy);
    assert.ok(matchesRatifiedGrammarTag(legacy,'gram.ratified.'+id),legacy);
  }
  for(const [tense,voice] of [['presente','activo'],['perfecto','pasivo'],['futuro','deponente']]){
    const id='morph.inf.'+tense+'.'+({activo:'activa',pasivo:'pasiva',deponente:'deponente'}[voice]);
    assert.deepEqual(visible.filter(text=>matchesInfinitive(text.tagIds,tense,voice)).map(text=>text.id),
      visible.filter(text=>data.annotations.get(text.id).candidateTagIds.includes(id)).map(text=>text.id),id);
  }
  // An aggregate or a syntactic construction must not be used to fabricate
  // narrower morphological evidence.
  assert.equal(matchesRatifiedGrammarTag('gram.ratified.verb.perfectum.indicativo.pasiva','gram.verbo.perfecto.indicativo.pasivo'),false);
  assert.equal(matchesRatifiedGrammarTag('gram.relativo','gram.ratified.rel.ordinaria'),false);
  assert.equal(matchesRatifiedGrammarTag('gram.ratified.rel.final','gram.ut.final'),false);
  assert.equal(matchesInfinitive(['gram.ratified.inf.aci'],'',''),false);
  assert.equal(matchesRatifiedGrammarTag('gram.verbo.futuro.indicativo.activo','gram.ratified.verb.infectum.indicativo.activa'),false);
  assert.equal(seed.tags.find(t=>t.id==='gram.ratified.grado.comparativo').label,'Comparativo');
  assert.equal(seed.tags.find(t=>t.id==='gram.ratified.grado.superlativo').label,'Superlativo');
  // Exercise the real 87 -> 89 catalogue and a projected historical journal
  // with no local definitions, without modifying any audited source text.
  const legacyTags=seed.tags.filter(tag=>!degreeConceptIds.some(id=>tag.id==='gram.ratified.'+id));
  const empty={schemaVersion:seed.schemaVersion,texts:[],tags:[],notebooks:[]};
  const previous={active:true,provenanceSchema:2,releaseSha256:'1957edaaf1ad18564b59d6063b7aed080030e057dbe4f7adef157b01ea408097',
    seedIds:[],additions:[],tags:legacyTags,retained:0,conflicts:[],classified:[]};
  const migrated=planRatifiedUpgrade(empty,empty,{...seed,texts:[]},previous,[],new Set(),{restoreOfficialTags:true});
  assert.equal(legacyTags.length,87);
  assert.deepEqual(migrated.corpus.tags,seed.tags);
  const journal={...previous,provenanceSchema:3,teachingBank:true,factoryPauIds:[],
    releaseSha256:'a'.repeat(64),tags:mergeRatifiedTagJournal(previous.tags,migrated.tags)};
  assert.equal(journal.tags.length,89);
  assert.equal(new Set(journal.tags.map(tag=>tag.id)).size,89);
  assert.doesNotThrow(()=>validateRatifiedJournal({key:ratifiedJournalKey,value:journal}));
  for(const a of old.exchange.annotations){
    const now=data.annotations.get(a.id);
    assert.deepEqual(Object.fromEntries(Object.entries(now.featureStates).filter(([id])=>!degreeConceptIds.includes(id))),a.featureStates);
    assert.deepEqual(now.candidateTagIds.filter(id=>!degreeConceptIds.includes(id)),a.candidateTagIds);
    assert.deepEqual(data.placements.get(a.id),data.program.map(({position})=>evaluatePlacement(a,old.catalogue.concepts,position)));
  }
  const plan=defaultQuarterlyProgram(data);
  const legacy=structuredClone(plan);
  for(const id of degreeConceptIds){assert.equal(plan.roles[id],'fondo');delete legacy.roles[id];}
  assert.deepEqual(checkQuarterlyProgram(legacy,data.concepts),plan);
  assert.equal(Object.keys(legacy.roles).length,87);
  assert.deepEqual(JSON.parse(serializeQuarterlyProgram(legacy,data.concepts)),plan);
  const runtime=compileQuarterlyProgram(data,legacy);
  assert.equal(runtime.targets.length,57);
  for(const id of degreeConceptIds)assert.ok(runtime.background.includes(id));
  const incomplete=structuredClone(plan);delete incomplete.roles[degreeConceptIds[0]];
  assert.throws(()=>checkQuarterlyProgram(incomplete,data.concepts),/incompleta/);
  const reviewed=JSON.parse(await readFile(new URL('../data/pau/degree-review.json',import.meta.url)));
  const omitted={...reviewed,rows:reviewed.rows.slice(1)};
  assert.throws(()=>applyDegreeReview(old,omitted),/censo incompatible/);
  assert.equal(report.counts.states.no_auditado,0);
  assert.equal(report.counts.states.indeterminado,0);
  assert.equal(report.counts.states.presencia_confirmada+report.counts.states.ausencia_confirmada,report.counts.texts*89);
  assert.equal(report.visible,report.counts.texts-bundle.commonOptions.length);
  assert.ok(report.visible>=1194);
  assert.ok(report.eligibleProse>0);
  assert.ok(report.eligibleIncludingPoetry>=report.eligibleProse);
  assert.equal(data.productionCertified,false);
  // A historical edition is a snapshot, even if its old private source is
  // not in the current public PAU catalogue.
  const program={...defaultQuarterlyProgram(data),sequenceVersion:29,auditReleaseSha256:'c'.repeat(64),
    acceptance:{partial:true,missingBlocks:1,missingQuotas:1,missingTexts:0,missingBlockPositions:[[1,1]],recoveryOmissions:0}};
  const edition={title:'Cuaderno antiguo',allowPoetry:false,placements:[{
    id:'old.placement',source:{kind:'corpus',sourceId:'old.personal'},period:'trimestre-1',
    curriculumBlock:1,literaryForm:'prose',text:{latin:'Roma est.'}}]};
  assert.equal(assertHistoricalQuarterlySnapshot(data,edition,program),true);
  assert.throws(()=>assertHistoricalQuarterlySnapshot(data,{...edition,placements:[{...edition.placements[0],curriculumBlock:999}]},program),/ubicación inválida/);
  assert.throws(()=>assertHistoricalQuarterlySnapshot(data,{...edition,placements:[{...edition.placements[0],literaryForm:'poetry'}]},program),/ubicación inválida/);
});
