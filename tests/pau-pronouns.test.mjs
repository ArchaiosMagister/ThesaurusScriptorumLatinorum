import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compileTeachingBank } from '../scripts/teaching-bank.mjs';
import { prepareLocalSeed, projectActiveBankTexts, auditedReadingSpans } from '../scripts/ratified-bank.js';
import { pauPronounSpans } from '../scripts/pau-pronouns.js';
import { groupPauPassages } from '../scripts/pau-national-storage.js';
import { prepareCommonOptions } from '../scripts/r30-common-options.js';
import { pauCvIdentity } from '../scripts/pau-cv-seed.js';

test('los pronombres se proyectan sobre los testimonios PAU exactos sin cambiar la programación', async () => {
  const { data, bundle } = await compileTeachingBank(await readFile(new URL('../data/pau/bank.json',import.meta.url)));
  const seed = prepareLocalSeed(data, bundle.exchange);
  const original = JSON.stringify(seed);
  const texts = await projectActiveBankTexts(seed.texts, {data});
  assert.equal(JSON.stringify(seed),original);
  assert.equal(data.concepts.size,89);
  const reflexive = 'gram.pron.reflexivo';
  const hasReflexive = t => t.tagIds.includes(reflexive);
  const occurrences = texts.flatMap(text => {
    const spans = pauPronounSpans(data,text);
    for (const span of spans) {
      assert.equal(text.latin.slice(span.startUtf16,span.endUtf16),span.exact);
      assert.ok(text.tagIds.includes(span.tagIds[0]));
    }
    return spans;
  });
  const forms = category => occurrences.filter(span=>span.tagIds.includes('gram.pron.'+category)).map(span=>span.exact.toLowerCase());
  assert.equal(texts.filter(hasReflexive).length,260);
  assert.equal(forms('reflexivo').length,312);
  assert.deepEqual(new Set(forms('reflexivo')),new Set(['se','sibi','secum','sese','seque','seseque']));
  assert.equal(forms('posesivo.suus').filter(word=>word==='sui').length,12);
  assert.ok(forms('indefinido').includes('quis'));
  assert.ok(forms('interrogativo').includes('quis'));
  assert.ok(!forms('proximo').includes('hīc'));
  const milo = texts.find(t=>t.id==='pau.cv.2012.septiembre.b');
  assert.deepEqual(auditedReadingSpans(data,milo).filter(s=>s.tagIds.includes(reflexive)).map(s=>s.exact),['se']);
  assert.deepEqual(pauPronounSpans(data,{...milo,latin:milo.latin+' se'}),[]);
  assert.deepEqual(pauPronounSpans(data,{...milo,id:'doc.personal'}),[]);
  const visible = groupPauPassages(texts,pauCvIdentity,await prepareCommonOptions(seed.texts,bundle.commonOptions)).active;
  assert.equal(visible.length,1157);
  assert.equal(visible.filter(hasReflexive).length,251);
});
