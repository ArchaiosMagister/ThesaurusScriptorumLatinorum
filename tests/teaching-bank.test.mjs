import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compileTeachingBank} from '../scripts/teaching-bank.mjs';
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
});
