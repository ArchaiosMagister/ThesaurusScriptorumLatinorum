import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import highs from 'highs';
import { absent, present, uncertain, validateRatifiedPackage } from '../scripts/ratified-data.js';
import { bankProvenance, planLocalSeed, prepareLocalSeed, rollbackLocalSeed, bindLocalRatifiedTexts, assertQuarterlySourceCurrent } from '../scripts/ratified-bank.js';
import { checkQuarterlyProgram, compileQuarterlyProgram, defaultQuarterlyProgram, excludeQuarterlyReservations,
  loadQuarterlyPrograms, quarterlyPositions } from '../scripts/quarterly-program.js';
import { quarterlyAvailability, quarterlySelectionConflict, solveQuarterly, quarterlySolverInput, quarterlyRescueReasons, summarizeQuarterly, validatedQuarterlyReply, preserveManualQuarterlyChoices } from '../scripts/quarterly-selection.js';

const solver = highs();
const actualFile = process.env.THESAURUS_STAGED_BANK;

function sample() {
  const concepts = new Map([
    ['a', { id: 'a', label: 'Inicial', role: 'progresivo', diagnosticRequired: true }],
    ['b', { id: 'b', label: 'Posterior', role: 'progresivo', diagnosticRequired: true }],
    ['ex', { id: 'ex', label: 'Excluido', role: 'excluido' }]
  ]);
  const rows = [
    ['one', [present, absent, absent]], ['two', [present, present, absent]], ['three', [absent, present, absent]],
    ['doubt', [present, uncertain, absent]], ['excluded', [absent, absent, present]],
    ['imperative', [present, present, absent], present], ['poem', [present, present, absent]],
    ['unknown', [present, present, absent]], ['pau', [present, present, absent]]
  ];
  const texts = new Map(rows.map(([id]) => [id, { id, literaryForm: id === 'poem' ? 'poetry' :
    id === 'unknown' ? 'unknown' : 'prose', bankProvenance: id === 'pau' ? 'selectividad' : 'personal' }]));
  const annotations = new Map(rows.map(([id, states, d26 = absent]) => [id, { PAU: id === 'pau',
    profile: { imperativeD26: d26 }, featureStates: Object.fromEntries([...concepts.keys()].map((concept, i) => [concept, { state: states[i] }])) }]));
  return { concepts, texts, annotations, pairs: new Set(),
    program: [{ position: [1, 1], ids: ['a'] }, { position: [1, 2], ids: ['b'] }] };
}

test('papel, orden y trimestre cambian los vetos dinámicos, D36 admite cambios y D26 permanece', () => {
  const data = sample();
  const plan = defaultQuarterlyProgram(data);
  const runtime = () => compileQuarterlyProgram(data, plan);
  const slots = id => quarterlyPositions(runtime(), id);
  assert.deepEqual(slots('two'), [[1, 2]]);
  assert.deepEqual(slots('doubt'), [[1, 2]]);
  plan.terms[0].blocks.reverse();
  assert.deepEqual(slots('two'), [[1, 2]]);
  assert.deepEqual(slots('three'), [[1, 1], [1, 2]]);
  plan.terms[1].blocks.push(plan.terms[0].blocks.shift());
  assert.deepEqual(slots('two'), [[2, 1]]);
  assert.deepEqual(slots('doubt'), [[2, 1]]);
  plan.roles.b = 'fondo';
  plan.terms[1].blocks[0].goals = [];
  assert.deepEqual(slots('two'), [[1, 1], [2, 1]]);
  assert.deepEqual(slots('excluded'), []);
  plan.roles.ex = 'fondo';
  assert.deepEqual(slots('excluded'), [[1, 1], [2, 1]]);
  assert.deepEqual(slots('imperative'), []);
  assert.equal(defaultQuarterlyProgram(data).roles.ex, 'excluido');
});

test('cuotas mínimas y conjuntas, distintas por trimestre, no mezclan ordinarios con refuerzo', async () => {
  const { solve } = await solver;
  const data = sample();
  const p = defaultQuarterlyProgram(data);
  p.terms[0].blocks = [{ title: 'Grupo', goals: [{ id: 'a', quota: 3 }, { id: 'b', quota: 0 }],
    joint: { quota: 3, mode: 'any' } }];
  p.terms[0].count = 3;
  p.terms[0].reinforcement = 1;
  const runtime = () => compileQuarterlyProgram(data, p);
  const run = (poetry = false) => solveQuarterly(runtime(), solve, poetry).plan;
  const result = run();
  assert.deepEqual([result.terms[0].count, result.terms[0].reinforcement], [3, 1]);
  assert.equal(result.goals.find(g => g.id.startsWith('joint')).achieved, 3);
  p.terms[0].blocks[0].joint.mode = 'all';
  assert.equal(quarterlyAvailability(runtime(), false).goals['joint.1.1'].own, 1);
  const strict = run();
  assert.equal(strict.goals.find(g => g.id.startsWith('joint')).achieved, 1);
  assert.ok(strict.missing > 0);
  assert.ok(run(true).selected.some(row => row.id === 'poem'));
  p.rescue = true;
  assert.ok(run().pau > 0);
  assert.equal(run().selected.some(row => row.id === 'unknown'), false);

  p.rescue = false;
  p.terms[0].count = 0;
  const extras = run();
  assert.equal(extras.terms[0].count, 0);
  assert.equal(extras.terms[0].reinforcement, 1);
  assert.equal(extras.goals.find(g => g.id === 'a').achieved, 0);
  assert.equal(extras.goals.find(g => g.id === 'a').reinforcement, 1);
  assert.equal(extras.goals.find(g => g.id.startsWith('joint')).reinforcement, 1);
  assert.match(quarterlySelectionConflict(runtime(), extras.selected, 'one', [1, 1, 1], false), /cantidad/);
  p.terms[0].count = 12;
  const partial = run();
  assert.ok(partial.terms[0].countMissing > 0);
  assert.equal(p.terms[0].count, 12);
});

test('elevar una cuota individual cambia la cantidad y la selección calculada', async () => {
  const { solve } = await solver;
  const data = sample(), p = defaultQuarterlyProgram(data);
  p.roles.b = 'fondo';
  p.terms[0].blocks.pop();
  const run = () => solveQuarterly(compileQuarterlyProgram(data, p), solve).plan;
  assert.equal(run().selected.length, 1);
  p.terms[0].blocks[0].goals[0].quota = 2;
  const result = run();
  assert.equal(result.selected.length, 2);
  assert.equal(result.goals[0].achieved, 2);
  assert.equal(new Set(result.selected.map(item => item.id)).size, 2);
});

test('un texto no computa en otro trimestre y los pares se excluyen en edición manual', async () => {
  const { solve } = await solver;
  const data = sample();
  data.pairs.add('["one","two"]');
  const p = defaultQuarterlyProgram(data);
  p.terms[1].blocks.push(p.terms[0].blocks.pop());
  p.terms[1].blocks[0].goals[0].quota = 2;
  const runtime = compileQuarterlyProgram(data, p);
  const { plan } = solveQuarterly(runtime, solve);
  assert.ok(plan.goals.every(goal => goal.term === (goal.id === 'b' ? 2 : 1)));
  assert.ok(plan.selected.filter(item => item.position[0] === 1).every(item => !item.covers.includes('b')));
  assert.match(quarterlySelectionConflict(runtime, [{ id: 'one', position: [1, 1] }], 'two', [2, 1], false), /coincidente/);
  assert.match(quarterlySelectionConflict(runtime, [], 'two', [1, 1], false), /anticipa/);
});

test('el recálculo conserva cambios manuales compatibles, incluidos los descartes', () => {
  const data = sample();
  const config = defaultQuarterlyProgram(data);
  config.terms[0].count = 2;
  const compiled = compileQuarterlyProgram(data, config);
  const choices = new Map([['one', [1,1]], ['poem', [1,2]], ['doubt', null]]);
  const automatic = [{ id:'doubt',position:[1,2] }, { id:'three',position:[1,2] }];
  const result = preserveManualQuarterlyChoices(compiled, automatic, choices, false);
  assert.deepEqual(result, { entries:[{id:'one',position:[1,1]}, {id:'three',position:[1,2]}], rejected:['poem'] });
});

test('las copias guardadas conservan la programación original y detectan revisiones concurrentes', () => {
  const data = sample();
  const storage = Object.create({ getItem(key) { return this[key] ?? null; }, setItem(key, value) { this[key] = value; } });
  const repository = loadQuarterlyPrograms(storage, data.concepts);
  const original = defaultQuarterlyProgram(data);
  const custom = structuredClone(original);
  custom.title = 'Una copia'; custom.terms[0].blocks[0].goals[0].quota = 5;
  const id = '12345678-1234-1234-1234-123456789abc';
  const record = repository.save(custom, undefined, () => id);
  assert.deepEqual(repository.list()[0].program, custom);
  assert.equal(defaultQuarterlyProgram(data).terms[0].blocks[0].goals[0].quota, 1);
  repository.save(custom, record, () => 'unused');
  assert.throws(() => repository.save(custom, record, () => 'unused'), /Otra pestaña/);
  assert.throws(() => checkQuarterlyProgram({ ...custom, roles: { a: 'room' } }, data.concepts));
  const key = 'atl-v1:programacion:' + id;
  const raw = JSON.parse(storage[key]);
  storage[key] = JSON.stringify({ ...raw, id: 'otro-id' });
  assert.equal(repository.list()[0].id, id);
  storage[key] = JSON.stringify({ ...raw, revision: '2' });
  assert.deepEqual(repository.list(), []);
  assert.deepEqual(repository.incompatible(), [{ id, title:'Una copia', error:'Revisión de programación inválida.' }]);
  assert.throws(() => repository.save(custom, record, () => id), /Revisión/);
  assert.throws(() => repository.save(custom, undefined, () => 'no-es-uuid'), /Identificador/);
});

test('la V1 reproduce matriz y óptimos ratificados y mantiene separados los tres censos', { skip: !actualFile }, async () => {
  const { solve } = await solver;
  const bundle = JSON.parse(await readFile(actualFile));
  const data = await validateRatifiedPackage(bundle);
  const p = defaultQuarterlyProgram(data);
  assert.equal(p.terms.flatMap(term => term.blocks).length, 19);
  assert.equal(p.terms.flatMap(term => term.blocks.flatMap(block => block.goals)).filter(goal => goal.quota).length, 57);
  assert.equal(data.targets.filter(concept => concept.visibility === 'interna').length, 2);
  p.rescue = true;
  const runtime = compileQuarterlyProgram(data, p);
  assert.deepEqual(runtime.placements, data.placements);
  const { baseline, plan } = solveQuarterly(runtime, solve);
  assert.deepEqual([baseline.covered, baseline.selected.length, plan.covered, plan.selected.length, plan.pau], [48, 25, 56, 32, 8]);
  const seed = prepareLocalSeed(data, bundle.exchange);
  const census = Object.groupBy(seed.texts, text => bankProvenance(text));
  assert.deepEqual([census.personal.length, census.selectividad.length, census.supplement.length], [138, 259, 4]);
  const empty = { texts: [], tags: [], notebooks: [] };
  const prior = { ...census.supplement[0], title: 'Título editado' };
  delete prior.bankProvenance;
  const migration = planLocalSeed({ ...empty, texts: [prior] }, empty, seed);
  assert.equal(migration.corpus.texts[0].title, prior.title);
  assert.deepEqual(rollbackLocalSeed(migration.corpus, migration, []).texts, [prior]);
  assert.equal(bankProvenance({ id: 'pau.future.custom', origin: { kind: 'own' } }), 'personal');
});

test('PAU ordinaria no recibe la penalización de rescate y minimiza fichas', async () => {
  const { solve } = await solver;
  const data = sample();
  // The only text covering both objectives is PAU. The ordinary personal
  // solution requires two separate texts; no poetry or uncertainty is allowed.
  for (const id of ['two', 'doubt', 'excluded', 'imperative', 'poem', 'unknown']) {
    data.texts.delete(id); data.annotations.delete(id);
  }
  const p = defaultQuarterlyProgram(data);
  p.origins.selectividad = true;
  const { baseline, plan } = solveQuarterly(compileQuarterlyProgram(data, p), solve);
  assert.deepEqual([plan.missing, plan.selected.length, plan.rescued, plan.missingBlocks], [0, 2, 0, 0]);
  assert.deepEqual(plan, baseline);
  assert.deepEqual(plan.selected.map(row => row.position), [[1,1],[1,2]]);
  p.origins.selectividad = false;
  p.rescue = true;
  const ordinary = solveQuarterly(compileQuarterlyProgram(data, p), solve);
  assert.deepEqual([ordinary.plan.missing, ordinary.plan.selected.length, ordinary.plan.pau], [0, 2, 0]);
});

test('repaso posterior, cuotas independientes y refuerzo no computable', async () => {
  const { solve } = await solver;
  const data = sample();
  const p = defaultQuarterlyProgram(data);
  p.terms[1].blocks = [{ title: 'Repaso', goals: [] }];
  p.terms[1].reviews = [{ id: 'a', quota: 1 }];
  p.terms[1].count = 1;
  p.terms[1].reinforcement = 1;
  const runtime = compileQuarterlyProgram(data, p);
  const result = solveQuarterly(runtime, solve).plan;
  assert.deepEqual([result.terms[1].count, result.terms[1].reinforcement], [1, 1]);
  const review = result.goals.find(goal => goal.id === 'review.2.a');
  assert.equal(review.achieved, 1);
  assert.equal(new Set(result.selected.map(row => row.id)).size, result.selected.length);
  const invalid = structuredClone(p);
  invalid.terms[0].reviews = [{ id: 'a', quota: 1 }];
  assert.throws(() => compileQuarterlyProgram(data, invalid), /después/);
  p.terms[1].reviews.push({ id: 'a', quota: 1 });
  assert.throws(() => compileQuarterlyProgram(data, p), /repetidas/);
});

test('banco recuperado: rescate de dum temporal, repaso y PAU ordinaria', { skip: !actualFile }, async () => {
  const { solve } = await solver;
  const data = await validateRatifiedPackage(JSON.parse(await readFile(actualFile)));
  const p = defaultQuarterlyProgram(data);
  p.rescue = true;
  for (const term of p.terms) for (const block of term.blocks) for (const goal of block.goals) {
    goal.quota = goal.id === 'sub.dum.temporal' ? 1 : 0;
  }
  p.terms[0].count = 1; p.terms[1].count = 0; p.terms[2].count = 0;
  const result = solveQuarterly(compileQuarterlyProgram(data, p), solve);
  assert.equal(result.baseline.missing, 1);
  assert.deepEqual([result.plan.missing, result.plan.rescued, result.plan.selected.length], [0, 1, 1]);
  p.origins.selectividad = true; p.rescue = false;
  const ordinary = solveQuarterly(compileQuarterlyProgram(data, p), solve);
  assert.deepEqual([ordinary.plan.missing, ordinary.plan.rescued, ordinary.plan.pau], [0, 0, 1]);
  assert.deepEqual(ordinary.baseline, ordinary.plan);
  const r = defaultQuarterlyProgram(data);
  r.terms[1].reviews = [{ id: 'rel.ordinaria', quota: 2 }];
  r.terms[1].count = 2; r.terms[1].reinforcement = 1;
  const review = solveQuarterly(compileQuarterlyProgram(data, r), solve).plan;
  assert.deepEqual([review.terms[1].count, review.terms[1].reinforcement], [2, 1]);
  assert.equal(review.goals.find(g => g.id === 'review.2.rel.ordinaria').achieved, 2);
});


test('payload reducido del Worker conserva exactamente las soluciones y motivos de rescate', async () => {
  const { solve } = await solver;
  const data = sample(), p = defaultQuarterlyProgram(data);
  p.rescue = true;
  p.terms[0].count = 4;
  p.terms[0].reinforcement = 1;
  const runtime = compileQuarterlyProgram(data, p);
  const slim = structuredClone(quarterlySolverInput(runtime));
  for (const allowPoetry of [false, true]) {
    const full = solveQuarterly(runtime, solve, allowPoetry);
    assert.deepEqual(solveQuarterly(slim, solve, allowPoetry), full);
    for (let n = 0; n <= full.plan.selected.length; n++) {
      const entries = full.plan.selected.slice(n);
      const report = summarizeQuarterly(runtime, entries);
      const expected = new Map();
      for (const item of report.selected.filter(item => item.pau)) {
        const without = summarizeQuarterly(runtime, entries.filter(entry => entry.id !== item.id));
        const i = item.position[0] - 1;
        const labels = report.goals.filter((g,j) => Math.max(0,g.required-g.achieved) < Math.max(0,without.goals[j].required-without.goals[j].achieved)).map(g=>g.label);
        if(without.terms[i].countMissing>report.terms[i].countMissing) labels.push('Cantidad de textos ordinarios');
        if(without.terms[i].reinforcementMissing>report.terms[i].reinforcementMissing) labels.push('Cantidad de textos de refuerzo');
        expected.set(item.id,labels);
      }
      assert.deepEqual(quarterlyRescueReasons(runtime, entries), expected);
    }
  }
});

test('la creación ratificada detecta fichas editadas o eliminadas desde la previsualización', () => {
  const data = sample();
  const texts = [...data.texts.values()].map(text => ({ ...text, latin: 'Gallia est.', title: text.id, origin: {kind:'own'} }));
  data.texts = new Map(texts.map(text => [text.id,text]));
  const initial = bindLocalRatifiedTexts(data, texts);
  const plan = [{text: initial.texts.get('one')}];
  assert.doesNotThrow(() => assertQuarterlySourceCurrent(data,texts,plan));
  for(const change of [{latin:'Roma est.'},{title:'Título nuevo'}]) {
    assert.throws(() => assertQuarterlySourceCurrent(data,texts.map(text=>text.id==='one'?{...text,...change}:text),plan),/banco cambió/);
  }
  assert.throws(() => assertQuarterlySourceCurrent(data,texts.filter(text=>text.id!=='one'),plan),/banco cambió/);
  assert.doesNotThrow(() => assertQuarterlySourceCurrent(data,texts.map(text=>text.id==='two'?{...text,title:'Otra ficha'}:text),plan));
});


test('R6 · estados compactos conservan cuotas conjuntas, repaso, refuerzo y vetos', async () => {
  const { solve } = await solver;
  const data = sample(), p = defaultQuarterlyProgram(data);
  p.roles.ex = 'fondo';
  p.terms[0].blocks = [{ title: 'Conjunto', goals: [{ id: 'a', quota: 1 }, { id: 'b', quota: 1 }], joint: { quota: 1, mode: 'all' } }];
  p.terms[1].blocks = [{ title: 'Repaso', goals: [] }];
  p.terms[1].reviews = [{ id: 'a', quota: 1 }];
  p.terms[1].count = 2;
  p.terms[1].reinforcement = 1;
  p.rescue = true;
  const runtime = compileQuarterlyProgram(data, p), slim = structuredClone(quarterlySolverInput(runtime));
  for (const rows of slim.placements.values()) assert.ok(rows.every(row => row.status === 'admitido_en_modelo'));
  for (const row of slim.annotations.values()) assert.ok(Object.values(row.featureStates).every(feature => feature.state === present));
  assert.deepEqual(quarterlyPositions(slim, 'imperative'), []);
  for (const allowPoetry of [false, true]) assert.deepEqual(solveQuarterly(slim, solve, allowPoetry), solveQuarterly(runtime, solve, allowPoetry));
});


test('R8 · respuesta del Worker validada contra datos de UI antes de sustituir la selección', async () => {
  const data = sample();
  const runtime = compileQuarterlyProgram(data, defaultQuarterlyProgram(data));
  const result = solveQuarterly(quarterlySolverInput(runtime), (await solver).solve);
  const reply = { id: 1, result };
  assert.deepEqual(validatedQuarterlyReply(runtime, reply, false), result);
  const altered = structuredClone(reply);
  altered.result.plan.covered = 999;
  assert.equal(validatedQuarterlyReply(runtime, altered, false).plan.covered, result.plan.covered);
  for (const selected of [[{id:'unknown-id',position:[1,1]}], [{id:'one',position:null}],
      [{id:'one',position:[1,1,0]}], [{id:'imperative',position:[1,2]}],
      [{id:'one',position:[1,1]},{id:'one',position:[1,1]}]]) {
    const broken = structuredClone(reply); broken.result.plan.selected = selected;
    assert.throws(() => validatedQuarterlyReply(runtime, broken, false), /incompatible/);
  }
  assert.throws(() => validatedQuarterlyReply(runtime, {id:1,result:{plan:{selected:[]}}}, false), /inválida/);
});

test('R9 · una programación máxima con Unicode puede exportarse e importarse sin perder contenido', async () => {
  const { serializeQuarterlyProgram, maxQuarterlyFileBytes, maxBlocks } = await import('../scripts/quarterly-program.js');
  const data = sample(), p = defaultQuarterlyProgram(data);
  // A fully valid program with 120 distinct blocks and multibyte titles.
  for (const term of p.terms) {
    term.title = '漢'.repeat(140);
    while (term.blocks.length < maxBlocks) term.blocks.push({ title: '漢'.repeat(140), goals: [] });
    term.blocks.forEach(block => { block.title = '漢'.repeat(140); });
  }
  checkQuarterlyProgram(p, data.concepts);
  assert.ok(new TextEncoder().encode(JSON.stringify(p, null, 2)).length > 50000);
  const serialized = serializeQuarterlyProgram(p, data.concepts);
  assert.ok(new TextEncoder().encode(serialized).length <= maxQuarterlyFileBytes);
  assert.deepEqual(JSON.parse(serialized), p);
  const storage = Object.create({getItem(key) { return this[key] ?? null; },setItem(key,value) { this[key] = value; }});
  const repo = loadQuarterlyPrograms(storage, data.concepts);
  const record = repo.save(JSON.parse(serialized), undefined, () => crypto.randomUUID());
  assert.deepEqual(repo.list(), [record]);
  assert.throws(() => repo.save({...p, extra: '漢'.repeat(maxQuarterlyFileBytes)}, record, () => crypto.randomUUID()), /tamaño/);
  assert.deepEqual(repo.list(), [record], 'un guardado excesivo no sustituye el original');
  const malformed = structuredClone(p); malformed.terms[0].blocks[0].goals = [null];
  assert.throws(() => serializeQuarterlyProgram(malformed, data.concepts), /Ubicación o cuota incompatible/);
});

// R16: introductions must survive dominance pruning, even when all quotas are zero.
test('R16: introducción obligatoria independiente de cuota, cupos y alcance', async () => {
  const {solve}=await solver; const data=sample(); const p=defaultQuarterlyProgram(data);
  for(const b of p.terms[0].blocks) for(const g of b.goals) g.quota=0;
  let result=solveQuarterly(compileQuarterlyProgram(data,p),solve).plan;
  assert.equal(result.missingBlocks,0); assert.equal(result.selected.length,2);
  assert.deepEqual(result.selected.map(r=>r.position),[[1,1],[1,2]]);
  p.terms[0].blocks[0].count=0;
  result=solveQuarterly(compileQuarterlyProgram(data,p),solve).plan;
  assert.equal(result.missingBlocks,1); assert.equal(result.complete,false);
  assert.equal(result.blocks[0].count,0);
  p.terms[0].blocks[0].count=1; p.terms[0].blocks[1].count=2;
  result=solveQuarterly(compileQuarterlyProgram(data,p),solve).plan;
  assert.deepEqual(result.blocks.map(b=>b.count),[1,2]);
  assert.equal(result.complete,true);
  p.terms[1].blocks.push(p.terms[0].blocks.pop()); p.scope=2;
  result=solveQuarterly(compileQuarterlyProgram(data,p),solve).plan;
  assert.ok(result.selected.every(r=>r.position[0]===2));
  assert.equal(result.blocks.length,1);
});

test('la dificultad elige la secuencia ascendente entre soluciones pedagógicamente equivalentes', async () => {
  const { solve } = await solver;
  const data = sample();
  const alternatives = [['a-difícil', 'one', 5], ['z-fácil', 'one', 1], ['a-fácil', 'three', 1], ['z-difícil', 'three', 5]];
  data.texts = new Map(alternatives.map(([id, source, difficulty]) => [id, { ...data.texts.get(source), id, difficulty }]));
  data.annotations = new Map(alternatives.map(([id, source]) => [id, data.annotations.get(source)]));
  const program = defaultQuarterlyProgram(data);
  program.difficultyProgression = true;
  const runtime = compileQuarterlyProgram(data, program);
  const chosen = solveQuarterly(runtime, solve).plan;
  assert.deepEqual(chosen.selected.map(item => item.id), ['z-fácil', 'z-difícil']);
  assert.equal(chosen.complete, true);
  assert.deepEqual(solveQuarterly(quarterlySolverInput(runtime), solve).plan, chosen);

  // A hard introduction remains before a practice text in the same block.
  const mixed = summarizeQuarterly(runtime, [
    { id: 'z-fácil', position: [1, 2] }, { id: 'z-difícil', position: [1, 2] }
  ]);
  assert.deepEqual(mixed.selected.map(item => item.id), ['z-difícil', 'z-fácil']);
});

test('los filtros de autores por evaluación rigen también los movimientos, el refuerzo y el rescate', async () => {
  const { solve } = await solver;
  const data = sample();
  for (const [id, text] of data.texts) {
    text.latin = id + ' est.';
    text.source = { author: { one: 'Caesar', three: 'Eutropi', pau: '[Caes.]', two: 'Cicerón' }[id] ?? null };
  }
  const program = defaultQuarterlyProgram(data);
  program.terms[1].blocks.push(program.terms[0].blocks.pop());
  program.terms[0].authors = { mode: 'only', ids: ['julio cesar', 'eutropio'] };
  program.terms[1].authors = { mode: 'exclude', ids: ['julio cesar', '[caes.]', 'sin-autor'] };
  program.terms[1].reinforcement = 1;
  program.rescue = true;
  const runtime = compileQuarterlyProgram(data, program);
  assert.deepEqual(quarterlyPositions(runtime, 'one'), [[1, 1]]);
  assert.deepEqual(quarterlyPositions(runtime, 'three'), [[2, 1], [2, 1, 1]]);
  assert.match(quarterlySelectionConflict(runtime, [], 'one', [2, 1, 1], false), /autor/);
  assert.deepEqual(quarterlyPositions(runtime, 'pau'), []);
  assert.equal(solveQuarterly(runtime, solve).plan.pau, 0);
  assert.deepEqual(solveQuarterly(quarterlySolverInput(runtime), solve), solveQuarterly(runtime, solve));

  const live = [...data.texts.values()].map(text => text.id === 'one' ? { ...text, source: { author: 'Eutropio' }, difficulty: 4 } : text);
  const bound = compileQuarterlyProgram(bindLocalRatifiedTexts(data, live), program);
  assert.deepEqual(quarterlyPositions(bound, 'one'), [[1, 1]]);
  assert.equal(bound.readingDifficulty.get('one').manual, true);
  assert.equal(bound.readingDifficulty.get('one').level, 4);
  assert.throws(() => compileQuarterlyProgram(data, { ...program, difficultyProgression: 'sí' }), /dificultad/);
  program.terms[0].authors.ids = [];
  assert.throws(() => compileQuarterlyProgram(data, program), /al menos un autor/);
});

test('las reservas reducen la cobertura sin relajar los vetos y el motor declara el déficit', async () => {
  const { solve } = await solver;
  const data = sample();
  const program = defaultQuarterlyProgram(data);
  program.rescue = false;
  program.terms[0].count = 2;
  program.terms[0].blocks[0].goals[0].quota = 1;
  const unreserved = compileQuarterlyProgram(data, program);
  const scope = excludeQuarterlyReservations(data, text => ['one', 'two', 'doubt', 'three'].includes(text.id));
  const compiled = compileQuarterlyProgram(scope, program);
  assert.deepEqual(quarterlyPositions(unreserved, 'one'), [[1, 1], [1, 2]]);
  assert.deepEqual(quarterlyPositions(compiled, 'one'), []);
  assert.deepEqual(quarterlyPositions(compiled, 'imperative'), []);
  assert.deepEqual(quarterlyPositions(compiled, 'excluded'), []);
  assert.equal(quarterlyAvailability(compiled, false).goals.a.own, 0);
  const result = await solveQuarterly(compiled, solve, false);
  assert.equal(result.plan.missingTexts, 2);
  assert.equal(result.plan.complete, false);
  assert.equal(data.unavailable, undefined);
});

test('las preferencias favorecen lecturas nuevas y autores distintos en plazas equivalentes', async () => {
  const { solve } = await solver;
  const data = sample();
  const program = defaultQuarterlyProgram(data);
  program.terms[0].count = 3;
  program.preferUnused = true;
  program.authorVariety = true;
  // El bloque inicial tiene un texto. En el posterior se eligen dos de tres.
  for (const [id, author] of [['one', 'César'], ['two', 'Eutropio'], ['three', 'César'], ['doubt', 'Nepote']]) {
    data.texts.get(id).source = { author };
  }
  const input = quarterlySolverInput(compileQuarterlyProgram(data, program), text => text.id === 'three');
  const { plan } = solveQuarterly(input, solve);
  assert.deepEqual(new Set(plan.selected.map(row => row.id)), new Set(['one', 'two', 'doubt']));
  assert.equal(plan.missing, 0);
});
