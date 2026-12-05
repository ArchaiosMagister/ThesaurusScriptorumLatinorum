import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compileTeachingBank} from '../scripts/teaching-bank.mjs';
import {defaultQuarterlyProgram} from '../scripts/quarterly-program.js';
import {assertHistoricalQuarterlySnapshot} from '../scripts/quarterly-edition.js';
test('la fuente PAU versionada proporciona toda la gramática sin archivos externos',async()=>{
  const {data,report,bundle}=await compileTeachingBank(await readFile(new URL('../data/pau/bank.json',import.meta.url)));
  assert.equal(data.concepts.size,87);
  assert.equal(report.counts.states.no_auditado,0);
  assert.equal(report.counts.states.indeterminado,0);
  assert.equal(report.counts.states.presencia_confirmada+report.counts.states.ausencia_confirmada,report.counts.texts*87);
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
