import test from 'node:test';
import assert from 'node:assert/strict';
import {preferredLemmaKey,preferenceRowKey,resolvePreference,forgetPreference,planPreferenceRemoval,uniquePreferredKeys,identityMotor} from '../scripts/preferred-identity.mjs';
import {readFile} from 'node:fs/promises';

test('homonyms have independent preference identities; unresolved legacy rows are kept',()=>{
  const legacy={lemma:'liber',meaning:'glosa antigua'};
  const book={lemma:'lĭber',collatinusLid:41,meaning:'libro'};
  const free={lemma:'līber',collatinusLid:42,meaning:'libre'};
  assert.equal(preferredLemmaKey(book.lemma),preferredLemmaKey(free.lemma));
  assert.notEqual(preferenceRowKey(book.lemma,41),preferenceRowKey(free.lemma,42));
  const rows=[legacy,book,free];
  assert.equal(resolvePreference(rows,['liber'],41),book);
  assert.equal(resolvePreference(rows,['liber'],42),free);
  assert.equal(resolvePreference(rows,['liber'],43),undefined);
  assert.equal(resolvePreference([legacy],['liber'],41),undefined);
  assert.equal(resolvePreference(rows,['liber']),legacy);
  assert.deepEqual(forgetPreference(rows,['liber'],41),[legacy,free]);
  assert.equal(resolvePreference(rows,['ignotus'],41),undefined);
});
test('legacy corrections are applied to recognized readings only when certified unique',()=>{
  const rows=[{lemma:'cælum',meaning:'firmamento'},{lemma:'malum',meaning:'glosa sin identificar'}];
  const unique=uniquePreferredKeys(['cāelum','mălum','mālum'],v=>v);
  assert.deepEqual([...unique],['caelum']);
  assert.equal(resolvePreference(rows,['caelum'],7,'caelum'),rows[0]);
  assert.equal(resolvePreference(rows,['malum'],8),undefined);
  assert.deepEqual(forgetPreference(rows,['caelum'],7,'caelum'),[rows[1]]);
});
test('both pinned engines expose dictionary-wide uniqueness without changing the lexeme id',async()=>{
  for(const path of ['../vendor/examinator/js/motor.js','../vendor/cuaderno/reference/examinator2/js/motor.js']){
    const source=await readFile(new URL(path,import.meta.url),'utf8');
    const integrated=identityMotor(source);
    assert.match(integrated,/preferredLemmaUnique: atlUniquePreferredKeys\.has/);
    assert.doesNotThrow(()=>new Function(integrated));
  }
});

test('deferred removal preserves concurrent preference changes and unrelated rows',()=>{
  const a={lemma:'liber',collatinusLid:41,meaning:'libro'};
  const b={lemma:'liber',collatinusLid:42,meaning:'libre'};
  let rows=[a,b];
  const remove=planPreferenceRemoval(()=>rows,next=>{rows=next;},['liber'],41);
  rows=[{...a,meaning:'códice'},b];
  assert.throws(remove,/corrección preferente cambió/);
  assert.deepEqual(rows,[{...a,meaning:'códice'},b]);
  const remove2=planPreferenceRemoval(()=>rows,next=>{rows=next;},['liber'],41);
  const c={lemma:'malum',collatinusLid:43,meaning:'manzana'};
  rows=[...rows,c];remove2();
  assert.deepEqual(rows,[b,c]);
});
