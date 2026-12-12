import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareCommonOptions } from '../scripts/r30-common-options.js';
import { sha256 } from '../scripts/ratified-data.js';

const selectividad = { community: 'Cataluña', year: 2011, session: 'Ordinaria', series: '3', model: 'Examen oficial' };
const a = { id: 'public.test.a', bankProvenance: 'selectividad', selectividad: { ...selectividad, option: 'A' },
  title: 'Los soldados esperan', latin: 'Milites adhuc exspectabant.', tagIds: ['gram.example'] };
const b = { ...a, id: 'public.test.b', selectividad: { ...selectividad, option: 'B' } };
const pair = { ...selectividad, canonicalId: a.id, aliasId: b.id, latinSha256: await sha256(a.latin) };
const ungrouped = active => ({ active, hiddenIds: new Set(), membersById: new Map() });

test('la opción visible conserva las fichas A y B como fuentes del grupo', async () => {
  const texts = [a, b];
  const original = structuredClone(texts);
  const apply = await prepareCommonOptions(texts, [pair]);
  const projected = apply(texts, ungrouped(texts));
  assert.deepEqual(projected.active, [{ ...a, selectividad: { ...selectividad, option: 'Común A/B' } }]);
  assert.deepEqual(projected.hiddenIds, new Set([b.id]));
  assert.deepEqual(projected.membersById.get(a.id), texts);
  assert.deepEqual(projected.membersById.get(b.id), texts);
  assert.deepEqual(texts, original);
});

test('solo se proyecta una pareja autenticada y con las dos fichas íntegras', async () => {
  await assert.rejects(prepareCommonOptions([a, b], [{ ...pair, series: '5' }]), /incompatible/u);
  await assert.rejects(prepareCommonOptions([a, b], [pair, pair]), /incompatible/u);
  await assert.rejects(prepareCommonOptions([a, { ...b, title: 'Otro título' }], [pair]), /incompatible/u);
  const apply = await prepareCommonOptions([a, b], [pair]);
  const moved = { ...b, selectividad: { ...b.selectividad, series: '5' } };
  for (const texts of [[a], [b], [a, moved], [a, { ...b, tagIds: [] }],
    [a, { ...b, title: 'Otro título' }], [a, { ...b, latin: b.latin + '!' }],
    [a, { ...b, bankProvenance: 'personal' }]])
    assert.deepEqual(apply(texts, ungrouped(texts)), ungrouped(texts));
});

test('las fichas históricas exactas y sus etiquetas docentes no vuelven a duplicar las opciones', async () => {
  const left = { ...a, bankProvenance: undefined, tagIds: [...a.tagIds, 'custom.left'] };
  const right = { ...b, bankProvenance: undefined, tagIds: [...b.tagIds, 'custom.right'] };
  const rows = [right, left];
  const before = structuredClone(rows);
  const apply = await prepareCommonOptions([a, b], [pair]);
  const result = apply(rows, ungrouped(rows));
  assert.equal(result.active.length, 1);
  assert.equal(result.active[0].id, a.id);
  assert.equal(result.active[0].selectividad.option, 'Común A/B');
  assert.equal(result.active[0].bankProvenance, 'selectividad');
  assert.deepEqual(result.active[0].tagIds, ['gram.example', 'custom.left', 'custom.right']);
  assert.deepEqual(result.membersById.get(b.id), [left, right]);
  assert.deepEqual(rows, before);
});
