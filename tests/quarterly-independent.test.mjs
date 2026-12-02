import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import createHiGHS from 'highs';
import { validateRatifiedPackage, present } from '../scripts/ratified-data.js';
import { bankProvenance, bindLocalRatifiedTexts, prepareLocalSeed } from '../scripts/ratified-bank.js';
import { compileQuarterlyProgram, creditedConcepts, defaultQuarterlyProgram } from '../scripts/quarterly-program.js';
import { quarterlyAvailability, quarterlySelectionConflict, solveQuarterly, summarizeQuarterly, quarterlyRescueReasons, recoverQuarterlyNotebook } from '../scripts/quarterly-selection.js';

const bankFile = process.env.THESAURUS_STAGED_BANK;
const witnessFile = process.env.THESAURUS_INDEPENDENT_WITNESSES;
const ready = Boolean(bankFile && witnessFile);
const read = async file => JSON.parse(await readFile(file, 'utf8'));
let inputs;
function load() {
  return inputs ??= Promise.all([read(bankFile), read(witnessFile)]).then(async ([bundle, expected]) => ({
    bundle, expected, data: await validateRatifiedPackage(bundle)
  }));
}

function withScenario(data, scenario) {
  const program = defaultQuarterlyProgram(data);
  const quotas = new Map(program.terms.flatMap(term => term.blocks.flatMap(block => block.goals.map(goal => [goal.id, goal.quota]))));
  const excluded = new Set(scenario.excluded);
  for (const term of program.terms) for (const block of term.blocks) block.goals = [];
  for (const id of data.concepts.keys()) {
    const position = scenario.introducedAt[id];
    if (excluded.has(id)) program.roles[id] = 'excluido';
    else if (position) {
      program.roles[id] = 'progresivo';
      program.terms[position[0] - 1].blocks[position[1] - 1].goals.push({ id, quota: quotas.get(id) ?? 0 });
    } else if (['progresivo', 'excluido'].includes(program.roles[id])) program.roles[id] = 'fondo';
  }
  return compileQuarterlyProgram(data, program);
}

const permitted = (runtime, id) => runtime.placements.get(id)
  .filter(row => row.status === 'admitido_en_modelo').map(row => row.slot);

test('A01/A02 · plantilla original y 45.714 resultados independientes de admisibilidad', { skip: !ready }, async t => {
  const { data, expected } = await load();
  const template = defaultQuarterlyProgram(data);
  const roleCounts = Object.groupBy(Object.values(template.roles), role => role);
  assert.deepEqual(Object.fromEntries(Object.entries(roleCounts).map(([role, ids]) => [role, ids.length])), expected.roles);
  assert.deepEqual(template.terms.map(term => term.blocks.length), [8, 7, 4]);
  for (const [i, term] of template.terms.entries()) {
    assert.deepEqual(term.blocks.map(block => block.goals.map(goal => goal.id)), expected.baselineProgram['T' + (i + 1)]);
  }
  assert.deepEqual(template.terms.flatMap(term => term.blocks.flatMap(block => block.goals.filter(goal => goal.quota).map(goal => goal.id))).sort(),
    [...expected.diagnosticIds].sort());
  assert.equal(data.productionCertified, false);
  if (process.env.THESAURUS_ORIGINAL_CATALOGUE) {
    const original = await read(process.env.THESAURUS_ORIGINAL_CATALOGUE);
    assert.deepEqual(template.roles, Object.fromEntries(original.concepts.map(c => [c.id, c.role])));
    assert.deepEqual(data.relationships, original.relationships);
    for (const [id, concept] of compileQuarterlyProgram(data, template).concepts) {
      assert.deepEqual(concept.introducedAt, original.concepts.find(item => item.id === id).introducedAt ?? null);
    }
  }
  const base = compileQuarterlyProgram(data, template);
  const failures = [], actualScenarios = [];
  let positions = 0, earliest = 0;
  for (const scenario of expected.scenarios) {
    const runtime = scenario.id === 'base' ? base : withScenario(data, scenario);
    let changedTexts = 0, changedPlacements = 0, errors = 0;
    const ids = new Set(scenario.rows.map(row => row.id));
    const actualRows = [];
    assert.equal(ids.size, 401);
    for (const row of scenario.rows) {
      const actual = permitted(runtime, row.id), original = permitted(base, row.id);
      const expectedSlots = new Set(row.allowedSlots.map(String));
      const originalSlots = new Set(original.map(String));
      const slots = new Set(actual.map(String));
      for (const { position: slot } of runtime.program) {
        positions++;
        const k = String(slot);
        if (slots.has(k) !== expectedSlots.has(k)) {
          failures.push({ scenario: scenario.id, id: row.id, slot, expected: expectedSlots.has(k), actual: slots.has(k) });
          errors++;
        }
        if (slots.has(k) !== originalSlots.has(k)) changedPlacements++;
      }
      const changed = JSON.stringify(actual) !== JSON.stringify(original);
      actualRows.push({ id: row.id, earliest: actual[0] ?? null, changed, allowedSlots: actual });
      if (changed) changedTexts++;
      if (changed !== row.changed || JSON.stringify(actual[0] ?? null) !== JSON.stringify(row.earliest)) {
        failures.push({ scenario: scenario.id, id: row.id, earliest: actual[0] ?? null, expectedEarliest: row.earliest });
      }
      earliest++;
    }
    const summary = { id: scenario.id, positions: scenario.rows.length * 19, errors, changedTexts, changedPlacements };
    actualScenarios.push({ ...summary, rows: actualRows });
    t.diagnostic(JSON.stringify(summary));
    assert.deepEqual([changedTexts, changedPlacements], [scenario.changedTexts, scenario.changedPlacements]);
  }
  assert.deepEqual(failures, []);
  assert.deepEqual([positions, earliest], [45714, 2406]);
  assert.deepEqual(defaultQuarterlyProgram(data), template);
  if (process.env.THESAURUS_ACCEPTANCE_OUTPUT) {
    await writeFile(process.env.THESAURUS_ACCEPTANCE_OUTPUT, JSON.stringify({
      sourceManifestSha256: expected.sourceManifestSha256, positions, earliest, template, relationships: data.relationships,
      conflictPairs: [...data.pairs].sort().map(pair => JSON.parse(pair)), scenarios: actualScenarios
    }, null, 2) + '\n');
  }
});

test('A03–A14 · evidencia, cuotas, disponibilidades, 114 pares, poesía, D26 y procedencia', { skip: !ready }, async t => {
  const { bundle, data, expected } = await load();
  const p = defaultQuarterlyProgram(data), runtime = compileQuarterlyProgram(data, p);
  const w = (n, concept) => expected.witnesses.find(row => row.ordinal === n && (!concept || row.concept === concept));
  const id = n => w(n).id;
  const starts = n => permitted(runtime, id(n))[0];
  for (const witness of expected.witnesses) {
    const annotation = data.annotations.get(witness.id);
    assert.deepEqual([annotation.PAU, annotation.profile.imperativeD26, data.texts.get(witness.id).literaryForm, permitted(runtime, witness.id)[0] ?? null],
      [witness.PAU, witness.D26, witness.form, witness.earliest]);
    if (!witness.concept) continue;
    const feature = annotation.featureStates[witness.concept];
    assert.equal(feature.state, witness.state);
    assert.deepEqual((feature.evidence[feature.state] ?? []).map(eid => ({ id: eid, exact: data.records.get(eid).anchor.exact })),
      witness.evidence);
  }
  assert.match(quarterlySelectionConflict(runtime, [], id(1), [1, 1], false), /anticipa/);
  assert.equal(quarterlySelectionConflict(runtime, [], id(1), [1, 2], false), undefined);
  assert.deepEqual(permitted(withScenario(data, expected.scenarios.find(s => s.id === 'relative-background')), id(1))[0], [1, 1]);
  const relative = selection => summarizeQuarterly(runtime, selection).goals.find(row => row.id === 'rel.ordinaria').achieved;
  const fst = { id: id(1), position: [1, 2] }, fourth = { id: id(4), position: starts(4) };
  assert.equal(summarizeQuarterly(runtime, [fst]).goals.find(row => row.id === 'verb.infectum.indicativo.activa').achieved, 1);
  assert.deepEqual([relative([fst]), relative([fst, fst]), relative([fst, fourth])], [1, 1, 2]);
  const avail = quarterlyAvailability(runtime, false).goals;
  assert.equal(avail['rel.ordinaria'].own, 22);
  assert.deepEqual([avail['rel.sustantivada'].own, avail['rel.sustantivada'].pau, starts(27)], [0, 0, [3, 4]]);
  assert.equal(data.annotations.get(id(2)).featureStates['inf.aci'].state, 'indeterminado');
  assert.equal(creditedConcepts(runtime, id(2), [2, 6]).includes('inf.aci'), false);
  const advanced = structuredClone(p);
  const blocks = advanced.terms.flatMap(term => term.blocks);
  const [aci] = blocks.flatMap(block => block.goals.filter(goal => goal.id === 'inf.aci'));
  assert.ok(aci);
  for (const block of blocks) block.goals = block.goals.filter(goal => goal.id !== 'inf.aci');
  advanced.terms[2].blocks.at(-1).goals.push(aci);
  assert.match(quarterlySelectionConflict(compileQuarterlyProgram(data, advanced), [], id(2), [2, 6], false), /anticipa/);
  assert.equal(data.annotations.get(id(8)).featureStates['rel.subjuntivo'].state, present);
  assert.deepEqual(starts(8), [3, 3]);
  const inverse = [...data.annotations.values()].find(a => a.featureStates['rel.subjuntivo'].state === present &&
    a.featureStates['rel.final'].state !== present);
  assert.ok(inverse);
  const dative = structuredClone(p);
  const target = dative.terms.flatMap(term => term.blocks).find(block => block.goals.some(goal => goal.id === 'dat.finalidad'));
  const [other] = dative.terms.flatMap(term => term.blocks.flatMap(block => block.goals.filter(goal => goal.id === 'dat.doble')));
  for (const block of dative.terms.flatMap(term => term.blocks)) block.goals = block.goals.filter(goal => goal.id !== other.id);
  target.goals.push(other);
  target.joint = { mode: 'all', quota: 1 };
  // Restrict the group to the two datives, retaining the other concepts in the same term.
  const remaining = target.goals.filter(goal => !['dat.finalidad', 'dat.doble'].includes(goal.id));
  target.goals = target.goals.filter(goal => ['dat.finalidad', 'dat.doble'].includes(goal.id));
  const term = dative.terms.find(item => item.blocks.includes(target));
  if (remaining.length) term.blocks.splice(term.blocks.indexOf(target), 0, { title: 'Otros', goals: remaining });
  const dativeRuntime = compileQuarterlyProgram(data, dative);
  const dativeGoal = dativeRuntime.targets.find(goal => goal.members?.includes('dat.doble'));
  const selection = summarizeQuarterly(dativeRuntime, [{ id: id(118), position: dativeGoal.introducedAt }]);
  for (const goal of [dativeGoal.id, 'dat.finalidad', 'dat.doble']) assert.equal(selection.goals.find(row => row.id === goal).achieved, 1);
  const expectedPairs = new Set(expected.conflictPairs.map(pair => JSON.stringify([...pair].sort())));
  assert.deepEqual(data.pairs, expectedPairs);
  // Give both sides a safe slot to test the pair guard independently of other vetos.
  const pairRuntime = { ...runtime, texts: new Map([...data.texts].map(([id, text]) => [id, { ...text, literaryForm: 'prose' }])),
    placements: new Map([...data.texts.keys()].map(id => [id, [{ slot: [1, 1], status: 'admitido_en_modelo' }]])),
    configuration: { ...runtime.configuration, rescue: true } };
  for (const [left, right] of expected.conflictPairs) for (const [a, b] of [[left, right], [right, left]]) {
    assert.match(quarterlySelectionConflict(pairRuntime, [{ id: a, position: [1, 1] }], b, [1, 1], true), /coincidente/);
  }
  p.rescue = true;
  const rescued = compileQuarterlyProgram(data, p);
  assert.match(quarterlySelectionConflict(rescued, [], id(156), [1, 6], false), /forma literaria/);
  assert.equal(quarterlySelectionConflict(rescued, [], id(156), [1, 6], true), undefined);
  const atSix = rows => rows.some(slot => String(slot) === '1,6');
  assert.ok(atSix(permitted(rescued, id(1))) && atSix(permitted(rescued, id(159))));
  assert.match(quarterlySelectionConflict(rescued, [{ id: id(1), position: [1, 6] }], id(159), [1, 6], false), /coincidente/);
  const loosened = structuredClone(p);
  for (const id of Object.keys(loosened.roles)) if (loosened.roles[id] === 'excluido') loosened.roles[id] = 'fondo';
  const loosenedRuntime = compileQuarterlyProgram(data, loosened);
  for (const n of [180, 354]) assert.deepEqual(permitted(loosenedRuntime, id(n)), []);
  const counts = {};
  for (const text of prepareLocalSeed(data, bundle.exchange).texts) {
    const origin = { personal: 'personal_original', selectividad: 'PAU', supplement: 'D25' }[bankProvenance(text)];
    assert.equal(origin, expected.provenance[text.id]);
    counts[origin] = (counts[origin] ?? 0) + 1;
  }
  assert.deepEqual(counts, { personal_original: 138, PAU: 259, D25: 4 });
  assert.equal(expected.provenance[id(347)], 'D25');
  t.diagnostic('13 testigos, 114 pares en ambos sentidos y 401 procedencias.');
});

test('A15/A16/A18/A19 · extensión, repaso independiente, PAU ordinaria y rescate', { skip: !ready }, async t => {
  const { data, expected } = await load();
  const { solve } = await createHiGHS();
  const template = defaultQuarterlyProgram(data);
  template.rescue = true;
  const { baseline, plan } = solveQuarterly(compileQuarterlyProgram(data, template), solve);
  for (const [scenario, got] of [['end-False', baseline], ['end-True', plan]]) {
    const wanted = expected.referenceOptima[scenario];
    assert.deepEqual([got.covered, got.target, got.selected.length, got.pau, got.goals.filter(row => row.required > row.achieved).map(row => row.id).sort()],
      [wanted.coveredCount, wanted.targetCount, scenario === 'end-False' ? 25 : 32, scenario === 'end-False' ? 0 : 8, [...wanted.missing].sort()]);
  }
  const p = defaultQuarterlyProgram(data);
  p.terms[1].reviews = [{ id: 'rel.ordinaria', quota: 2 }];
  p.terms[1].count = 2;
  p.terms[1].reinforcement = 1;
  const review = compileQuarterlyProgram(data, p);
  const specimen = expected.witnesses[0].id;
  const first = summarizeQuarterly(review, [{ id: specimen, position: [1, 2] }]);
  assert.equal(first.goals.find(g => g.id === 'review.2.rel.ordinaria').achieved, 0);
  const second = summarizeQuarterly(review, [{ id: specimen, position: [2, 1] }]);
  assert.equal(second.goals.find(g => g.id === 'review.2.rel.ordinaria').achieved, 1);
  const reinforced = summarizeQuarterly(review, [{ id: specimen, position: [2, 7, 1] }]);
  assert.deepEqual(reinforced.goals.filter(g => g.id === 'review.2.rel.ordinaria').map(g => [g.achieved, g.reinforcement]), [[0, 1]]);
  const exact = solveQuarterly(review, solve).plan;
  assert.deepEqual([exact.terms[1].count, exact.terms[1].reinforcement], [2, 1]);
  p.origins.selectividad = true;
  p.rescue = false;
  const ordinary = compileQuarterlyProgram(data, p);
  assert.equal(quarterlySelectionConflict(ordinary, [], 'pau.cv.2024.junio.a', [1, 6], false), undefined);
  const p3 = defaultQuarterlyProgram(data);
  p3.rescue = true;
  for (const term of p3.terms) for (const block of term.blocks) for (const goal of block.goals) {
    goal.quota = goal.id === 'sub.dum.temporal' ? 1 : 0;
  }
  p3.terms[0].count = 1; p3.terms[1].count = 0; p3.terms[2].count = 0;
  const rescue = solveQuarterly(compileQuarterlyProgram(data, p3), solve);
  assert.equal(rescue.baseline.missing, 1);
  assert.deepEqual([rescue.plan.missing, rescue.plan.rescued, rescue.plan.selected.length], [0, 1, 1]);
  t.diagnostic('Óptimos, cuota de repaso, cantidades 2+1 y rescate específico de dum temporal comprobados.');
});

test('A05/A06/A07/A09/A15 · déficits reales y dirección de la cobertura', { skip: !ready }, async () => {
  const {data,expected}=await load();
  const {solve}=await createHiGHS();
  const p=defaultQuarterlyProgram(data);
  const w=n=>expected.witnesses.find(row=>row.ordinal===n).id;
  const goal=(program,id)=>program.terms.flatMap(t=>t.blocks.flatMap(b=>b.goals)).find(g=>g.id===id);
  const rel=goal(p,'rel.ordinaria'); rel.quota=2;
  const runtime=compileQuarterlyProgram(data,p);
  const deficit=entries=>{const g=summarizeQuarterly(runtime,entries).goals.find(g=>g.id===rel.id);return Math.max(0,g.required-g.achieved);};
  assert.equal(deficit([{id:w(1),position:[1,2]}]),1);
  assert.equal(deficit([{id:w(1),position:[1,2]},{id:w(4),position:[1,2]}]),0);
  // The requested 23 ordinary relative cards cannot be delivered by 22 individually eligible cards.
  const high=structuredClone(p);for(const term of high.terms)for(const block of term.blocks)for(const g of block.goals)g.quota=0;
  goal(high,'rel.ordinaria').quota=23; high.terms[0].count=23;
  const impossible=compileQuarterlyProgram(data,high);
  const result=solveQuarterly(impossible,solve).plan;
  assert.ok(result.goals.find(g=>g.id==='rel.ordinaria').achieved<=22);
  assert.ok(result.missing>=1);
  assert.equal(impossible.configuration.terms[0].count,23);
  const second=structuredClone(high);goal(second,'rel.ordinaria').quota=0;second.terms[0].count=null;
  goal(second,'rel.sustantivada').quota=1;second.rescue=true;
  const noEarly=compileQuarterlyProgram(data,second);
  assert.deepEqual(solveQuarterly(noEarly,solve).plan.goals.map(g=>[g.id,g.achieved,g.required]),[['rel.sustantivada',0,1]]);
  const final=defaultQuarterlyProgram(data);
  goal(final,'rel.final').quota=1;
  const rr=compileQuarterlyProgram(data,final);
  const specific=w(8), inverse=[...data.annotations.values()].find(a=>a.featureStates['rel.subjuntivo'].state===present&&a.featureStates['rel.final'].state!==present);
  assert.ok(inverse);assert.ok(creditedConcepts(rr,specific,[3,3]).includes('rel.final'));
  assert.ok(creditedConcepts(rr,specific,[3,3]).includes('rel.subjuntivo'));
  assert.ok(!creditedConcepts(rr,inverse.id,[3,4]).includes('rel.final'));
});


test('A17/A22 · texto vigente y auditoría congelada: cambios editoriales, latín modificado y eliminación', {skip:!ready}, async()=>{
  const {bundle,data,expected}=await load();
  const seed=prepareLocalSeed(data,bundle.exchange);
  const id=n=>expected.witnesses.find(w=>w.ordinal===n).id;
  const first=id(1),modified=id(2),removed=id(4),pau=id(156);
  const live=seed.texts.filter(t=>t.id!==removed).map(t=>t.id===first?{...t,title:'Título local',literaryForm:'poetry',bankProvenance:'selectividad'}:t.id===modified?{...t,latin:t.latin+'!'}:t.id===pau?{...t,selectividad:undefined}:t);
  const runtime=compileQuarterlyProgram(bindLocalRatifiedTexts(data,live),defaultQuarterlyProgram(data));
  assert.equal(runtime.texts.get(first).title,'Título local');
  assert.equal(runtime.texts.get(first).literaryForm,data.texts.get(first).literaryForm);
  assert.equal(runtime.texts.get(first).bankProvenance,'personal');
  assert.equal(quarterlySelectionConflict(runtime,[],first,[1,2],false),undefined);
  assert.deepEqual(runtime.placements.get(modified),[]);assert.deepEqual(runtime.placements.get(removed),[]);
  assert.notEqual(data.texts.get(first).title,'Título local');
  assert.deepEqual(runtime.texts.get(pau).selectividad,data.texts.get(pau).selectividad);
  assert.equal(live.find(t=>t.id===first).literaryForm,'poetry');
});


test('A18 · justificación individual de rescates y detección de redundancia tras edición', {skip:!ready}, async()=>{
  const {data}=await load(); const {solve}=await createHiGHS();
  const p=defaultQuarterlyProgram(data); p.rescue=true;
  const runtime=compileQuarterlyProgram(data,p);
  const {plan}=solveQuarterly(runtime,solve);
  const reasons=quarterlyRescueReasons(runtime,plan.selected);
  assert.equal(reasons.size,8);
  assert.ok([...reasons.values()].every(labels=>labels.length>0));
  const noQuotas=structuredClone(p);
  for(const term of noQuotas.terms)for(const block of term.blocks)for(const goal of block.goals)goal.quota=0;
  const noQuotaRuntime=compileQuarterlyProgram(data,noQuotas);
  assert.ok([...quarterlyRescueReasons(noQuotaRuntime,plan.selected).values()].every(labels=>labels.every(label=>label==='Introducción del bloque')));
  const ordinary=structuredClone(p);ordinary.origins.selectividad=true;
  assert.equal(quarterlyRescueReasons(compileQuarterlyProgram(data,ordinary),plan.selected).size,0);
  const exact=structuredClone(noQuotas);const card=plan.selected.find(item=>item.pau);exact.terms[card.position[0]-1].count=1;
  assert.ok(quarterlyRescueReasons(compileQuarterlyProgram(data,exact),[card]).get(card.id).includes('Cantidad de textos ordinarios'));
});

test('A17/A20/A22 · recuperación atómica, omisiones explícitas y veto de textos incompatibles', {skip:!ready}, async()=>{
  const {data,expected,bundle}=await load(); const seed=prepareLocalSeed(data,bundle.exchange);
  const id=n=>expected.witnesses.find(w=>w.ordinal===n).id;
  const p=defaultQuarterlyProgram(data); p.rescue=true;
  const live=seed.texts.filter(t=>t.id!==id(4)).map(t=>t.id===id(2)?{...t,latin:t.latin+'!'}:t);
  const runtime=bindLocalRatifiedTexts(data,live);
  const placement=(n,period='trimestre-1',curriculumBlock=2)=>({source:{sourceId:id(n)},text:seed.texts.find(t=>t.id===id(n)),period,curriculumBlock});
  const book={title:'Cuaderno conservado',curriculumProgram:JSON.stringify(p),allowPoetry:false,placements:[placement(1),placement(1),placement(4),placement(2,'trimestre-2',6),placement(156,'trimestre-1',6),placement(1,'incompatible'),placement(180,'trimestre-3',4)]};
  const before=structuredClone(book);
  const recovered=recoverQuarterlyNotebook(runtime,book,compileQuarterlyProgram);
  assert.deepEqual(recovered.selection,[{id:id(1),position:[1,2]}]);
  assert.equal(recovered.omitted.length,6);
  assert.match(recovered.omitted[0].reason,/coincidente/);
  assert.match(recovered.omitted[1].reason,/eliminada/);
  assert.match(recovered.omitted[2].reason,/modificado/);
  assert.match(recovered.omitted[3].reason,/forma literaria/);
  assert.match(recovered.omitted[4].reason,/Ubicación curricular/);
  assert.match(recovered.omitted[5].reason,/veto|forma literaria/);
  assert.deepEqual(book,before);
  assert.throws(()=>recoverQuarterlyNotebook(runtime,{...book,curriculumProgram:'{'},compileQuarterlyProgram));
  assert.throws(()=>recoverQuarterlyNotebook(runtime,{...book,curriculumProgram:'{}'},compileQuarterlyProgram),/configuración/);
});
