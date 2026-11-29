import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import createHiGHS from 'highs';
import { absent, evaluatePlacement, present, uncertain, validateRatifiedPackage } from '../scripts/ratified-data.js';
import { ratifiedGuide, selectionConflict, solveRatifiedCurriculum } from '../scripts/ratified-plan.js';

const source = process.env.THESAURUS_DELIVERY;
const originalFile = process.env.THESAURUS_ORIGINAL_BANK;
const stagedFile = process.env.THESAURUS_STAGED_BANK;

test('un rasgo futuro o excluido exige ausencia explícita y D26 veta toda posición', () => {
  const concepts = [{ id: 'futuro', introducedAt: [3, 3] }, { id: 'excluido', role: 'excluido' }];
  const annotation = { profile: { imperativeD26: absent }, featureStates: {
    futuro: { state: uncertain }, excluido: { state: absent }
  } };
  assert.equal(evaluatePlacement(annotation, concepts, [2, 7]).status, 'indeterminado');
  assert.equal(evaluatePlacement(annotation, concepts, [3, 3]).status, 'admitido_en_modelo');
  delete annotation.featureStates.excluido;
  assert.equal(evaluatePlacement(annotation, concepts, [3, 3]).status, 'no_certificable_sin_revision');
  annotation.featureStates.excluido = { state: present };
  assert.deepEqual(evaluatePlacement(annotation, concepts, [3, 4]).confirmedBlockers, ['excluido']);
  annotation.profile.imperativeD26 = uncertain;
  assert.deepEqual(evaluatePlacement(annotation, [], [3, 4]).otherBlockers, ['D26']);
});

test('los pares se vetan en ambos sentidos sin transitividad y una alternativa no cubre un objetivo', async () => {
  const ids = ['C', 'B', 'A'];
  const engine = await createHiGHS();
  const targets = ['uno', 'dos', 'tres'].map(id => ({ id, trimester: 1 }));
  const data = {
    targets,
    pairs: new Set(['["A","B"]', '["B","C"]']),
    texts: new Map(ids.map(id => [id, { literaryForm: 'prose' }])),
    placements: new Map(ids.map(id => [id, [{ slot: [1, 1], status: 'admitido_en_modelo' }]])),
    annotations: new Map(ids.map((id, i) => [id, { PAU: i === 1, featureStates:
      Object.fromEntries(targets.map((target, j) => [target.id, { state: i === j && j !== 1 ? present : uncertain }])) }]))
  };
  const { plan, baseline } = solveRatifiedCurriculum(data, engine.solve, true);
  assert.equal(plan, baseline);
  assert.deepEqual(plan.selected.map(item => item.id), ['A', 'C']);
  assert.deepEqual(plan.terms[0].missing, ['dos']);
});

test('D29 exige consentimiento booleano, aun con rescate, y conserva los vetos', async () => {
  const targets = ['verso', 'sin-clasificar', 'vetado'].map(id => ({ id, trimester: 1 }));
  const ids = targets.map(target => target.id);
  const position = [1, 1];
  const data = {
    targets, pairs: new Set(),
    texts: new Map(ids.map((id, i) => [id, { literaryForm: ['poetry', 'unknown', 'poetry'][i] }])),
    annotations: new Map(ids.map(id => [id, { PAU: true, featureStates:
      Object.fromEntries(ids.map(key => [key, { state: key === id ? present : absent }])) }])),
    placements: new Map(ids.map(id => [id, [{ slot: position, status: id === 'vetado' ? 'bloqueado' : 'admitido_en_modelo' }]]))
  };
  const engine = await createHiGHS();
  for (const consent of [undefined, false, 'true', 1]) {
    assert.equal(solveRatifiedCurriculum(data, engine.solve, true, consent).plan.covered, 0);
    assert.match(selectionConflict(data, [], 'verso', position, consent), /permiso/);
  }
  assert.deepEqual(solveRatifiedCurriculum(data, engine.solve, true, true).plan.selected.map(item => item.id), ['verso']);
  assert.match(selectionConflict(data, [], 'sin-clasificar', position, true), /clasificación/);
  assert.match(selectionConflict(data, [], 'vetado', position, true), /veto/);
});

test('verifica la entrega completa y calcula los dos óptimos mediante HiGHS', { skip: !stagedFile }, async () => {
  const bundle = JSON.parse(await readFile(stagedFile, 'utf8'));
  const data = await validateRatifiedPackage(bundle);
  const engine = await createHiGHS();
  const { baseline, plan } = solveRatifiedCurriculum(data, engine.solve, true);
  assert.deepEqual([baseline.covered, baseline.pau, baseline.selected.length], [48, 0, 22]);
  assert.deepEqual([plan.covered, plan.pau, plan.selected.length], [56, 7, 28]);
  assert.deepEqual(plan.terms[1].missing, ['rel.sustantivada']);
  assert.equal(plan.terms[0].missing.length + plan.terms[2].missing.length, 0);
  for (const candidate of plan.selected) {
    assert.equal(evaluatePlacement(data.annotations.get(candidate.id), [...data.concepts.values()], candidate.position).status,
      'admitido_en_modelo');
  }
  assert.ok(plan.selected.every(entry => data.texts.get(entry.id).literaryForm === 'prose'));
  const withPoetry = solveRatifiedCurriculum(data, engine.solve, true, true).plan;
  assert.deepEqual([withPoetry.covered, withPoetry.pau, withPoetry.selected.length], [56, 7, 27]);
  assert.ok(withPoetry.selected.some(entry => data.texts.get(entry.id).literaryForm === 'poetry'));
  const guide = ratifiedGuide(data, plan.selected);
  const displayed = guide.sections.flatMap(section => section.concepts);
  assert.ok(guide.sections[0].concepts.some(concept => concept.id === 'numeral'));
  assert.ok(guide.tips.length);
  assert.ok(displayed.every(row => ['fondo', 'progresivo'].includes(data.concepts.get(row.id).role)));
  assert.ok(displayed.every(row => row.examples.every(example => plan.selected.some(entry => entry.id === example.id) &&
    data.records.get(example.evidenceId).state === present && data.records.get(example.evidenceId).features.includes(row.id))));
  assert.equal(data.productionCertified, false);

  const text = bundle.exchange.bank.payload.corpus.texts[0];
  text.latin += ' ';
  await assert.rejects(validateRatifiedPackage(bundle), /Ancla UTF-16|SHA-256/);
});

test('dry-run, doble importación y rollback preservan la copia original byte a byte', { skip: !source || !originalFile }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ratified-test-'));
  const stage = join(directory, 'staging');
  const original = join(stage, 'banco-original.json');
  const staged = join(stage, 'entrega-ratificada-pruebas.json');
  const run = command => JSON.parse(execFileSync(process.execPath, ['scripts/ratified-stage.mjs', command, source, stage, originalFile], { encoding: 'utf8' }));
  try {
    const preview = run('dry-run');
    await assert.rejects(stat(stage), { code: 'ENOENT' });
    const applied = run('stage');
    assert.equal(applied.stagedSha256, preview.stagedSha256);
    const before = await stat(staged);
    run('stage');
    assert.equal((await stat(staged)).mtimeMs, before.mtimeMs);
    const payload = JSON.parse(await readFile(staged));
    const ratified = JSON.parse(await readFile(join(source, 'banco-ampliado-candidato.json')));
    assert.deepEqual(payload.exchange.bank, ratified.bank);
    assert.deepEqual(await readFile(original), await readFile(originalFile));
    run('rollback');
    run('rollback');
    await assert.rejects(stat(staged), { code: 'ENOENT' });
    assert.deepEqual(await readFile(original), await readFile(originalFile));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
