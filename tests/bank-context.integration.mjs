// Compilar antes de ejecutar. Se usa el mismo worker y los mismos recursos que en la PWA.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { test } from 'node:test';
import { contextualBankAnalysis } from '../scripts/bank-context.js';
import { proposeCollatinusGrammar } from '../dist/modulos/cuaderno-integrado/core/collatinus-grammar.js';

const folder = new URL('../dist/modulos/cuaderno-integrado/examinator-cuadernos/collatinus/', import.meta.url);
const assets = new Map(await Promise.all(['datos', 'incluidos', 'shim', 'motor', 'worker'].map(async name => [
  name + '.js', await readFile(new URL(name + '.js', folder), 'utf8')
])));
const context = vm.createContext({ setTimeout, console, TextDecoder, TextEncoder, URL });
context.self = context;
context.importScripts = (...names) => names.forEach(name => vm.runInContext(assets.get(name), context, { filename: name }));
let receive, reply;
context.addEventListener = (_, listener) => { receive = listener; };
context.postMessage = value => { reply = value; };
context.importScripts('worker.js');

async function analyze(latin) {
  await receive({ data: { id: 1, method: 'analyze', args: { text: latin } } });
  assert.equal(reply.error, undefined);
  return contextualBankAnalysis(latin, reply.result, proposeCollatinusGrammar);
}

const find = (rows, fragment, id) => rows.find(row => row.fragment === fragment && row.tagId === 'gram.' + id);

test('concordancia posesiva y exclusión del subjuntivo homógrafo', async () => {
  for (const fragment of ['suas copias', 'Suas copias']) {
    const rows = await analyze(fragment + '.');
    const agreement = find(rows, fragment, 'pron.posesivo');
    assert.equal(agreement?.state, 'automatic');
    assert.match(agreement.evidence.join(' '), /acusativo femenino plural/);
    assert.ok(agreement.alternatives.some(reading => reading.includes('subjuntivo')));
    assert.ok(!rows.some(row => row.tagId.includes('subjuntivo')));
  }
});

test('cum conserva el análisis verbal pertinente, quod y venit mantienen sus ambigüedades', async () => {
  const rows = await analyze('Cum militibus. Cum venisset. Quod dixit. Venit.');
  assert.ok(!rows.some(row => row.tagId.startsWith('gram.cum.')));
  assert.equal(find(rows, 'venisset', 'verbo.pluscuamperfecto.subjuntivo.activo')?.state, 'automatic');
  assert.ok(!rows.some(row => row.tagId === 'gram.subjuntivo'));
  assert.equal(find(rows, 'Quod', 'pron.relativo')?.state, 'pending');
  assert.ok(!rows.some(row => ['gram.relativo', 'gram.cum.historico'].includes(row.tagId)));
  assert.equal(find(rows, 'Venit', 'verbo.presente.indicativo.activo')?.state, 'pending');
  assert.ok(find(rows, 'Venit', 'verbo.presente.indicativo.activo').alternatives.some(value => value.includes('perfecto')));
});

test('tiempo y voz de formas compuestas con sum y los límites de oración', async () => {
  const rows = await analyze('Missi erant. Profectus est. Missi. Erant.');
  assert.ok(find(rows, 'Missi erant', 'verbo.pluscuamperfecto.indicativo.pasivo'));
  assert.ok(find(rows, 'Profectus est', 'verbo.perfecto.indicativo.deponente'));
  assert.ok(!rows.some(row => row.fragment.includes('.')));
});

test('las formas no personales no demuestran por sí solas una función sintáctica', async () => {
  const rows = await analyze('Urbe capta. Amavisse dicit. Amando discit. Liber legendus. Hoc dixisse fertur.');
  assert.ok(find(rows, 'capta', 'part.perfecto.pasivo'));
  assert.equal(find(rows, 'Amavisse', 'inf.perfecto.activo')?.state, 'automatic');
  assert.ok(find(rows, 'dixisse', 'inf.perfecto.activo'));
  assert.ok(!rows.some(row => ['gram.participio', 'gram.ablativo.absoluto', 'gram.infinitivo'].includes(row.tagId)));
});

test('un ablativo separado por coma puede requerir confirmar su función', async () => {
  const rows = await analyze('Urbe capta, milites discesserunt.');
  assert.equal(find(rows, 'Urbe capta', 'ablativo.absoluto')?.state, 'pending');
});

test('pasajes de César, Cicerón y Virgilio sin falsos positivos sintácticos', async () => {
  const caesar = await analyze('Gallia est omnis divisa in partes tres, quarum unam incolunt Belgae, aliam Aquitani.');
  assert.ok(find(caesar, 'quarum', 'pron.relativo'));
  assert.ok(!caesar.some(row => row.tagId === 'gram.relativo.enlace'));
  const cicero = await analyze('Quo usque tandem abutere, Catilina, patientia nostra?');
  assert.ok(!cicero.some(row => row.tagId === 'gram.interrogativa.indirecta'));
  const virgil = await analyze('Arma virumque cano, Troiae qui primus ab oris Italiam, fato profugus, Laviniaque venit litora.');
  assert.ok(find(virgil, 'qui', 'pron.relativo'));
  assert.ok(!virgil.some(row => row.fragment === 'Arma' && row.tagId.includes('imperativo')));
});

test('al recuperar una versión anterior del latín se preservan las decisiones de esa versión', async()=>{
 const {bankReviewKey, carryBankReview, readBankReview, mergeCarriedReview}=await import('../dist/modulos/cuaderno-integrado/ui/atl-bank-review.js');
 const values=new Map();
 const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 const old={id:'doc.audit',latin:'Gallia est clara.'};
 const current={id:old.id,latin:'Gallia est magna.'};
 const row={start:0,end:6,tagId:'gram.concordancia.nominal',evidence:[],alternatives:[],state:'pending'};
 const key='0:6:gram.concordancia.nominal';
 const before={version:2,rejected:[key],corrected:[],pending:[row]};
 const destination={version:2,rejected:[],corrected:[[key,'gram.pron.posesivo']],pending:[row]};
 assert.deepEqual(mergeCarriedReview(destination,before),destination);
 storage.setItem(await bankReviewKey(current),JSON.stringify(before));
 storage.setItem(await bankReviewKey(old),JSON.stringify(destination));
 await carryBankReview(current,old,storage);
 assert.deepEqual(readBankReview(await bankReviewKey(old),old.latin,storage),destination);
});

test('las marcas PAU compuestas y las marcas válidas no se pierden por un anclaje dudoso',async()=>{
 const {importPauMarks}=await import('../dist/modulos/examinator/atl-exam-morphology.js');
 const texto='missi sunt pacem';
 const tokens=[{i:0,w:'missi',s:0,e:5},{i:1,w:'sunt',s:6,e:10},{i:2,w:'pacem',s:11,e:16}];
 const state={texto,tokens};
 const rows=[{startUtf16:0,endUtf16:10,exact:'missi sunt'},{startUtf16:11,endUtf16:16,exact:'pacem'},{startUtf16:11,endUtf16:14,exact:'pac'}];
 const result=importPauMarks(state,rows);
 assert.deepEqual(result.marks.map(m=>m.toks),[[0,1],[2]]);
 assert.ok(result.marks.every(m=>m.manual));
 assert.deepEqual(result.missing,['pac']);
});


test('los 88 textos PAU conservan sus marcas y datos originales en el Word de Cuadernos',async()=>{
 const {createPlacement,createEdition}=await import('../dist/modulos/cuaderno-integrado/core/edition-factory.js');
 const {applyParsedTeacherDocx}=await import('../dist/modulos/cuaderno-integrado/core/docx-import-apply.js');
 const {createNotebookDocx}=await import('../dist/modulos/cuaderno-integrado/export/notebook-documents.js');
 const data=JSON.parse(await readFile(new URL('../scripts/pau-cv-seed-data.json',import.meta.url),'utf8'));
 const at='2026-11-24T00:00:00.000Z';
 function documentXml(bytes) {
   const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
   let offset=0;
   while(offset+30<bytes.length&&view.getUint32(offset,true)===0x04034b50){
     const size=view.getUint32(offset+18,true),n=view.getUint16(offset+26,true),extra=view.getUint16(offset+28,true);
     const decoder=new TextDecoder();
     const path=decoder.decode(bytes.slice(offset+30,offset+30+n));
     const start=offset+30+n+extra;
     if(path==='word/document.xml')return decoder.decode(bytes.slice(start,start+size));
     offset=start+size;
   }
   assert.fail('Falta word/document.xml');
 }
 const escape=value=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
 let modern=0,compounds=0;
 for(const {doc} of data){
   let seq=0;
   const next=()=> 'item.'+(++seq);
   const base=createPlacement({id:'place.1',title:doc.title,latin:doc.latin,author:doc.author,work:doc.work,reference:doc.reference,source:{kind:'manual',sourceId:null,urn:null,importedAt:at}},next);
   const p=applyParsedTeacherDocx(base,doc,next);
   const edition=createEdition({id:'ed.1',legacyNotebookId:null,title:'Auditoría PAU',timestamp:at,placements:[p]});
   const xml=documentXml(createNotebookDocx(edition));
   assert.equal(p.pauCv,doc.pauCv);
   assert.deepEqual(p.text.markup.map(m=>m.exact),doc.underlines.map(m=>m.exact),doc.pauCv);
   // Inspect the actual underlined runs rather than mere occurrences in the document.
   const markedRuns=[...xml.matchAll(/<w:r>([\s\S]*?)<\/w:r>/g)].filter(m=>m[1].includes('<w:u w:val="single"/>')).map(m=>m[1]);
   for(const mark of doc.underlines){
     assert.ok(markedRuns.some(run=>run.includes('>'+escape(mark.exact)+'</w:t>')),doc.pauCv+' '+mark.exact);
     if(/\s/.test(mark.exact)) compounds++;
   }
   if(doc.preverbBases){
     modern++;
     const options=p.questions.find(q=>q.kind==='choice').options;
     for(const value of doc.preverbBases)assert.ok(xml.includes(escape(value)),doc.pauCv+' '+value);
     for(const kind of ['phonetics','prefix','latinism']){
       const expected=doc.lexical[kind];
       assert.deepEqual(options.find(o=>o.kind===kind).slots.map(s=>s.value),expected,doc.pauCv+' '+kind);
       for(const value of expected)assert.ok(xml.includes(escape(value)),doc.pauCv+' '+value);
     }
   }
 }
 assert.equal(data.length,88);
 assert.equal(modern,12);
 assert.equal(compounds,11);
});

test('etiquetado filológico PAU: catálogo real, evidencias literales y corpus validado',async()=>{
 const {prepareSeed,isPristineSeed,isVerifiedPauTag}=await import('../dist/modulos/cuaderno-integrado/ui/atl-pau-cv-seed.js');
 const {validateCorpus}=await import('../dist/modulos/cuaderno-integrado/core/validation.js');
 const {allGrammarTags}=await import('../dist/modulos/cuaderno-integrado/core/grammar-tags.js');
 const {bankTagAssignable,isGrammarGrouping,isRetiredTag}=await import('../dist/modulos/cuaderno-integrado/ui/atl-bank-curriculum.js');
 const data=JSON.parse(await readFile(new URL('../scripts/pau-cv-seed-data.json',import.meta.url),'utf8'));
 const empty=validateCorpus({schemaVersion:1,texts:[],tags:[],notebooks:[]});
 const catalogue=allGrammarTags(empty);
 for(const row of data)for(const [id,span] of Object.entries(row.verifiedGrammar)){
   assert.ok(catalogue.some(tag=>tag.id===id)&&(bankTagAssignable(id)||isGrammarGrouping(id)||(id==='gram.concordancia.nominal'&&isRetiredTag(id))),id);
   assert.ok(row.doc.latin.includes(span));
 }
 const result=prepareSeed(empty,[],data,validateCorpus,catalogue);
 assert.equal(result.texts.length,88);
 assert.equal(result.texts.reduce((n,t)=>n+t.tagIds.length,0),590);
 assert.ok(result.texts.every(t=>t.tagIds.length));
 assert.ok(isPristineSeed(result));
 assert.ok(result.texts.every(t=>t.tagIds.every(id=>isVerifiedPauTag(t,id))));
 const changed={...result,texts:result.texts.map((t,i)=>i?t:{...t,tagIds:[]})};
 assert.ok(!isPristineSeed(changed));
});

test('pasiva compuesta y participio independiente no se confunden',async()=>{
 const rows=await analyze('Urbe capta, milites discesserunt. Missi erant. Est dictus.');
 assert.ok(find(rows,'capta','part.perfecto.pasivo'));
 assert.ok(find(rows,'Missi erant','verbo.pluscuamperfecto.indicativo.pasivo'));
 assert.ok(find(rows,'Est dictus','verbo.perfecto.indicativo.pasivo'));
 assert.ok(!find(rows,'Missi','part.perfecto.pasivo'));
 assert.ok(!find(rows,'dictus','part.perfecto.pasivo'));
 const deponent=await analyze('Profectus est.');
 assert.ok(!deponent.some(row=>row.tagId==='gram.verbo.perfecto.indicativo.pasivo'));
});

test('el selector audita el catálogo integrado completo sin repetir etiquetas', async () => {
  const { GRAMMAR_CATALOGUE } = await import('../dist/modulos/cuaderno-integrado/core/grammar-tags.js');
  const { isRetiredTag, plannerTagTree } = await import('../scripts/bank-curriculum.js');
  const tree = plannerTagTree(GRAMMAR_CATALOGUE);
  const flatten = branches => branches.flatMap(branch => [...branch.tags.map(tag => tag.id), ...flatten(branch.children)]);
  const ids = flatten(tree);
  assert.equal(ids.length, new Set(ids).size);
  assert.deepEqual(new Set(ids), new Set(GRAMMAR_CATALOGUE.map(tag => tag.id).filter(id => !isRetiredTag(id))));
  assert.deepEqual(GRAMMAR_CATALOGUE.filter(tag => isRetiredTag(tag.id)).map(tag => tag.id), [
    'gram.concordancia.nominal', 'gram.interrogativa.indirecta', 'gram.gerundio', 'gram.gerundivo'
  ]);
  assert.deepEqual(tree.map(branch => branch.label), [
    'Tiempos personales', 'Deponentes', 'Infinitivos', 'Participios',
    'Pronombres', 'Otras subordinadas', 'Funciones sintácticas', 'Etiquetas propias'
  ]);
  assert.deepEqual(tree[0].children.slice(0, 9).map(branch => branch.label), [
    'Infectum · indicativo activo', 'Infectum · indicativo pasivo', 'Infectum · subjuntivo activo',
    'Infectum · subjuntivo pasivo', 'Perfectum · indicativo activo', 'Perfectum · indicativo pasivo',
    'Perfectum · subjuntivo activo', 'Perfectum · subjuntivo pasivo', 'Imperativo'
  ]);
  const branch = (section, label) => tree.find(entry => entry.label === section).children.find(entry => entry.label === label);
  const branchIds = (section, label) => flatten([branch(section, label)]);
  assert.deepEqual(branchIds('Infinitivos', 'Construcciones'), ['gram.infinitivo']);
  assert.deepEqual(branchIds('Participios', 'Construcciones'), ['gram.ablativo.absoluto.datacion', 'gram.participio', 'gram.ablativo.absoluto']);
  assert.deepEqual(branchIds('Pronombres', 'Relativo'), ['gram.relativo', 'gram.relativo.enlace', 'gram.pron.relativo']);
  assert.deepEqual(branchIds('Pronombres', 'Personales, reflexivos y anafóricos'), [
    'gram.pron.reflexivo', 'gram.pron.personal', 'gram.pron.personal.primera', 'gram.pron.personal.segunda', 'gram.pron.anaforico'
  ]);
  assert.deepEqual(branchIds('Pronombres', 'Posesivos'), [
    'gram.pron.posesivo', 'gram.pron.posesivo.suus', 'gram.pron.posesivo.otros'
  ]);
  assert.deepEqual(branchIds('Pronombres', 'Interrogativos e indefinidos'), [
    'gram.pron.interrogativo', 'gram.pron.indefinido'
  ]);
  assert.deepEqual(branchIds('Otras subordinadas', 'Finales con ut o ne'), ['gram.ut.final', 'gram.ne.final']);
  assert.ok(branch('Infinitivos', 'Filtros históricos').historical);
  assert.ok(branchIds('Infinitivos', 'Filtros históricos').includes('gram.inf.forma'));
  assert.ok(branchIds('Participios', 'Filtros históricos').includes('gram.part.forma'));
});


test('las huellas de revisión se reutilizan solo para el mismo texto e identificador', async () => {
  const {bankReviewKey} = await import('../dist/modulos/cuaderno-integrado/ui/atl-bank-review.js');
  const text = {id: 'cache-test', latin: 'Suas copias.'};
  const first = bankReviewKey(text);
  assert.equal(bankReviewKey(text), first, 'reutiliza incluso una huella todavía pendiente');
  const before = await first;
  text.latin = 'Suam copiam.';
  assert.notEqual(await bankReviewKey(text), before);
  text.latin = 'Suas copias.';
  assert.equal(await bankReviewKey(text), before);
  text.id = 'cache-test-2';
  assert.notEqual(await bankReviewKey(text), before);
});

test('la importación indexada conserva las decisiones del detector de duplicados', async () => {
  const {mergeBank} = await import('../dist/partial-backup.js');
  const {emptyCorpus} = await import('../dist/modulos/cuaderno-integrado/core/model.js');
  const {validateCorpus} = await import('../dist/modulos/cuaderno-integrado/core/validation.js');
  const {upsertText} = await import('../dist/modulos/cuaderno-integrado/core/editor-operations.js');
  const {findPossibleDuplicates, normalizedLatinKey} = await import('../dist/modulos/cuaderno-integrado/core/text-duplicates.js');
  const base = emptyCorpus();
  const date = '2026-01-01T00:00:00.000Z';
  const insert = (corpus, id, latin, reference) => upsertText(corpus, {
    id, title: id, latin, author: 'Caesar', work: 'Bellum Gallicum', reference
  }, id, date);
  const passage = 'Omnes homines qui sese student praestare ceteris animalibus summa ope niti decet.';
  const local = insert(base, 'local.1', passage, '1');
  let incoming = insert(base, 'in.1', 'omnes homines qui sese student praestare ceteris animalibus', '2');
  incoming = insert(incoming, 'in.2', 'Puella rosas pulchras in horto videt et legit.', '1');
  incoming = insert(incoming, 'in.3', 'Puella rosas pulchras in horto videt et legit.', '3');
  incoming = insert(incoming, 'in.4', 'Vltra montes exercitus procedit et castra magna ponit.', '4');
  const added = [], conflicts = [];
  for (const text of incoming.texts) {
    const deposits = [...local.texts, ...added];
    if (deposits.some(old => old.id === text.id || normalizedLatinKey(old.latin) === normalizedLatinKey(text.latin)) ||
        findPossibleDuplicates(deposits, {latin: text.latin, ...text.source}).some(item => item.kind === 'overlap')) conflicts.push(text.id);
    else added.push(text);
  }
  const result = mergeBank(validateCorpus(local), local.texts, validateCorpus(incoming), (a,b) => JSON.stringify(a) === JSON.stringify(b));
  assert.deepEqual(result.added.map(text => text.id), added.map(text => text.id));
  assert.deepEqual(result.conflicts.map(value => value.split(' · ')[0]), conflicts);
});

test('datación: la importación filológica conserva el texto y distingue el subtipo', async () => {
  const { tagChanges, parseProposals } = await import('../dist/partial-backup.js');
  const { emptyCorpus } = await import('../dist/modulos/cuaderno-integrado/core/model.js');
  const { upsertText } = await import('../dist/modulos/cuaderno-integrado/core/editor-operations.js');
  const { allGrammarTags, attachGrammarTags, matchesGrammarFilters } = await import('../dist/modulos/cuaderno-integrado/core/grammar-tags.js');
  const id = 'doc.datacion';
  const date = '2026-12-03T00:00:00.000Z';
  const latin = 'M. Messala M. Pisone consulibus, Orgetorix coniurationem fecit.';
  const parent = 'gram.ablativo.absoluto', child = parent + '.datacion';
  const local = attachGrammarTags(upsertText(emptyCorpus(), { id, title: 'Datación', latin,
    author: 'Caesar', work: 'De bello Gallico', reference: 'I 2' }, id, date), id, [parent]);
  const proposals = parseProposals([{ id, tagIds: [child] }], local.texts);
  const rows = await tagChanges(local, local, proposals, { getItem: () => null }, false);
  assert.equal(rows[0].issue, '');
  assert.deepEqual(rows[0].added, [child]);
  assert.deepEqual(rows[0].removed, [parent]);
  const changed = attachGrammarTags(local, id, rows[0].next);
  assert.equal(changed.texts[0].latin, latin);
  assert.deepEqual(changed.texts[0].tagIds, [child]);
  const tags = allGrammarTags(changed);
  assert.equal(matchesGrammarFilters([child], [parent], tags), true);
  assert.equal(matchesGrammarFilters([parent], [child], tags), false);
  assert.equal(matchesGrammarFilters([child], ['gram.participio'], tags), false);
  assert.equal(matchesGrammarFilters([child], ['gram.part.perfecto.pasivo'], tags), false);
});

test('las copias parciales admiten las etiquetas contextuales sin depender del orden de sus claves', async () => {
  const { mergeBank, sameGrammarTag } = await import('../dist/partial-backup.js');
  const { emptyCorpus } = await import('../dist/modulos/cuaderno-integrado/core/model.js');
  const { validateCorpus } = await import('../dist/modulos/cuaderno-integrado/core/validation.js');
  const { upsertText } = await import('../dist/modulos/cuaderno-integrado/core/editor-operations.js');
  const { allGrammarTags, attachGrammarTags } = await import('../dist/modulos/cuaderno-integrado/core/grammar-tags.js');
  const { contextualTags } = await import('../scripts/bank-context.js');
  const base = emptyCorpus(), id = 'doc.import-contextual';
  const date = '2026-12-03T00:00:00.000Z';
  const latin = 'Cicerone consule, omnes consenserunt.';
  const tags = contextualTags.map(tag => tag.id);
  const incoming = validateCorpus(attachGrammarTags(upsertText(base,
    { id, title: 'Prueba de importación', latin, author: 'Caesar', work: 'Test', reference: '1' },
    id, date), id, tags));
  const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const catalogue = allGrammarTags(base);
  const result = mergeBank(base, [], incoming, equal, catalogue);
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.added.length, 1);
  assert.equal(result.corpus.texts[0].latin, latin);
  assert.deepEqual(result.corpus.texts[0].tagIds, tags);
  for (const tag of contextualTags) {
    const normalized = incoming.tags.find(t => t.id === tag.id);
    assert.ok(normalized);
    assert.equal(sameGrammarTag(tag, normalized), true, tag.id);
    for (const change of [{ label: 'Distinta' }, { kind: 'custom' }, { parentId: null }]) {
      assert.equal(sameGrammarTag(tag, { ...normalized, ...change }), false, tag.id);
      const incompatible = catalogue.map(t => t.id === tag.id ? { ...t, ...change } : t);
      assert.ok(mergeBank(base, [], incoming, equal, incompatible).conflicts.includes(tag.label + ' · definición de etiqueta incompatible'));
    }
  }
  assert.ok(mergeBank(result.corpus, result.corpus.texts,
    { ...incoming, texts: incoming.texts.map(t => ({ ...t, title: 'Otro título' })) },
    equal, catalogue).conflicts.some(s => s.includes('identificador o pasaje coincidente')));
});

test('la importación puede conservar pasajes coincidentes con identificadores distintos', async () => {
  const { mergeBank } = await import('../dist/partial-backup.js');
  const { emptyCorpus } = await import('../dist/modulos/cuaderno-integrado/core/model.js');
  const { upsertText } = await import('../dist/modulos/cuaderno-integrado/core/editor-operations.js');
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const draft = { title: 'Pasaje existente', latin: 'Cicerone consule, omnes consenserunt.',
    author: 'Caesar', work: 'Test', reference: '1' };
  const date = '2026-12-03T00:00:00.000Z';
  const base = upsertText(emptyCorpus(), draft, 'doc.existente', date);
  const incoming = upsertText(emptyCorpus(), { ...draft, title: 'Ficha propia' }, 'doc.propia', date);
  const simulate = (source, options) => mergeBank(base, base.texts, source, equal, undefined, options);
  assert.equal(simulate(incoming).conflicts.length, 1);
  const allowed = simulate(incoming, { allowPassageMatches: true });
  assert.deepEqual(allowed.conflicts, []);
  assert.deepEqual(allowed.passageMatches, ['doc.propia']);
  assert.deepEqual(allowed.corpus.texts, [...base.texts, ...incoming.texts]);
  const duplicateId = upsertText(emptyCorpus(), { ...draft, title: 'Ficha discrepante' }, 'doc.existente', date);
  assert.equal(simulate(duplicateId, { allowPassageMatches: true }).conflicts.length, 1);
});

test('incorporar una ficha conserva su referencia documental y exporta la bibliografía y procedencia PAU', async () => {
  const { placementFromCorpus, createEdition } = await import('../dist/modulos/cuaderno-integrado/core/edition-factory.js');
  const { createNotebookDocx } = await import('../dist/modulos/cuaderno-integrado/export/notebook-documents.js');
  const timestamp = '2026-12-05T00:00:00.000Z';
  let seq = 0;
  const nextId = () => 'item.' + ++seq;
  const text = { id: 'pau.fixture', title: 'Caso PAU', latin: 'Roma est.', tagIds: [],
    source: { author: null, work: null, reference: null },
    teacherDocx: { author: 'Caes.', work: 'Guerra de las Galias', reference: 'I, 1', underlines: [] },
    selectividad: { year: 2026, community: 'Aragón', session: 'Ordinaria', model: 'Examen oficial' } };
  const placement = placementFromCorpus(text, 'place.1', timestamp, nextId);
  const edition = createEdition({ id: 'ed.1', legacyNotebookId: null, title: 'Caso PAU', timestamp, placements: [placement] });
  assert.equal(edition.placements[0].text.author, 'Caes.');
  assert.equal(edition.placements[0].text.work, 'Guerra de las Galias');
  assert.match(edition.placements[0].pauSource, /2026.*Aragón/);
  const word = new TextDecoder().decode(createNotebookDocx(edition));
  for (const expected of [/César/, /De bello Gallico/, /I, 1/, /Selectividad.*Aragón/])
    assert.match(word, expected);
});
