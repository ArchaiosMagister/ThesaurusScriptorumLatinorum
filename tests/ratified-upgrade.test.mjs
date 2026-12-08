import test from 'node:test';
import assert from 'node:assert/strict';
import { planRatifiedUpgrade, rollbackLocalSeed, mergeRatifiedTagJournal } from '../scripts/ratified-bank.js';
import { projectPauEditor, restorePauRows, restorePauJournal } from '../app/pau-corpus-policy.js';
import { ratifiedJournalKey, validateRatifiedJournal } from '../app/ratified-journal.js';
const empty = () => ({schemaVersion:1,texts:[],tags:[],notebooks:[]});
const row = (id,latin,official=false) => ({id,latin,tagIds:[],bankProvenance:official?'selectividad':'personal',
  ...(official&&{selectividad:{year:2025}})});
test('la ampliación aditiva conserva el corpus, los cuadernos y el historial de reversión',()=>{
  const first=row('first','Roma est.',true), personal=row('personal','Gallia est.'), added=row('new','Aqua est.',true);
  const current={...empty(),texts:[first,personal],notebooks:[{id:'book',textIds:['first','personal']}],
    textRevisions:[{id:'old',text:personal}]};
  const previous={active:true,additions:[first],tags:[],classified:[]};
  const original=structuredClone(current);
  const seed={...empty(),texts:[first,added]};
  const plan=planRatifiedUpgrade(current,empty(),seed,previous);
  assert.deepEqual(plan.additions,[added]);
  assert.deepEqual(plan.corpus.texts,[first,personal,added]);
  assert.deepEqual(plan.corpus.notebooks,current.notebooks);
  assert.deepEqual(plan.corpus.textRevisions,current.textRevisions);
  const journal={...previous,additions:[...previous.additions,...plan.additions]};
  assert.deepEqual(rollbackLocalSeed(plan.corpus,journal,[]),original);
  assert.deepEqual(current,original);
});
test('una colisión oficial o la reintroducción de una ficha retirada detiene la migración',()=>{
  const first=row('first','Roma est.',true), changed={...first,latin:'Roma fuit.'};
  const previous={active:true,additions:[first],tags:[]};
  const current={...empty(),texts:[first]};
  assert.throws(()=>planRatifiedUpgrade(current,empty(),{...empty(),texts:[changed]},previous),/conciliación/);
  assert.throws(()=>planRatifiedUpgrade(empty(),empty(),{...empty(),texts:[first]},previous),/retiradas/);
  assert.deepEqual(current.texts,[first]);
});
test('una modificación personal se conserva y no se toma por evidencia del banco',()=>{
  const personal=row('personal','Roma est.'), changed={...personal,latin:'Roma fuit.'};
  const current={...empty(),texts:[personal]};
  const plan=planRatifiedUpgrade(current,empty(),{...empty(),texts:[changed]}, {active:true,additions:[],tags:[]});
  assert.deepEqual(plan.conflicts,['personal']);
  assert.deepEqual(plan.corpus.texts,[personal]);
});

const officialTag = (id, label) => ({id:'gram.ratified.'+id,label,kind:'catalogue',parentId:null});
const previousDigest = '1957edaaf1ad18564b59d6063b7aed080030e057dbe4f7adef157b01ea408097';
const newDigest = 'a'.repeat(64);
const migrationOptions = {restoreOfficialTags:true};
const meta = value => [[ratifiedJournalKey,{key:ratifiedJournalKey,value}],['workspace-revision',{key:'workspace-revision',value:1}]];
const stores = (corpus,journal) => ({corpus:[['current',{key:'current',revision:1,corpus}]],meta:meta(journal)});
const fromStores = value => value.corpus[0][1].corpus;
const fromJournal = value => value.meta[0][1].value;

test('una copia histórica de Dropbox con etiquetas omitidas migra sin duplicar su diario ni reintroducir fichas retiradas',()=>{
  const existing = officialTag('subordinada','Subordinada');
  const removed = officialTag('infinitivo','Infinitivo');
  const obsolete = officialTag('historica','Histórica');
  const newTag = officialTag('grado.comparativo','Comparativo');
  const custom = {id:'teacher.tag',label:'Etiqueta docente',kind:'custom',parentId:null};
  const first = {...row('pau.cv.2024.junio.a','Roma est.',true),tagIds:[removed.id]};
  const own = {...row('doc.personal','Gallia est.'),tagIds:[custom.id,existing.id]};
  const retired = row('pau.cv.2023.junio.a','Aqua est.',true);
  const added = {...row('pau.cv.2025.junio.a','Caesar venit.',true),tagIds:[removed.id,newTag.id]};
  const previous = {active:true,provenanceSchema:2,releaseSha256:previousDigest,retained:0,
    seedIds:[first.id,retired.id],conflicts:[],classified:[],additions:[first],
    tags:[existing,{parentId:null,kind:'catalogue',label:removed.label,id:removed.id},obsolete]};
  const original = {...empty(),texts:[first,own],tags:[existing,removed,custom],
    notebooks:[{id:'teacher.book',textIds:[own.id]}],textRevisions:[{id:'revision.own',text:own}]};
  const portable = projectPauEditor({workspace:stores(original,previous)}).workspace;
  const current = fromStores(portable), prior = fromJournal(portable);
  assert.deepEqual(current.tags,[existing,custom]);
  assert.ok(prior.tags.some(tag=>tag.id===removed.id));
  assert.doesNotThrow(()=>validateRatifiedJournal(portable.meta[0][1]));
  const before = structuredClone(portable);
  const seed = {...empty(),texts:[first,retired,added],tags:[existing,removed,newTag]};
  assert.throws(()=>planRatifiedUpgrade(current,empty(),seed,prior,prior.seedIds),/etiquetas retiradas/);
  const plan=planRatifiedUpgrade(current,empty(),seed,prior,prior.seedIds,new Set(),migrationOptions);
  assert.deepEqual(plan.tags,[removed,newTag]);
  assert.deepEqual(plan.additions,[added]);
  assert.deepEqual(plan.corpus.texts,[own,added]);
  assert.deepEqual(plan.corpus.notebooks,original.notebooks);
  assert.deepEqual(plan.corpus.textRevisions,original.textRevisions);
  assert.deepEqual(plan.corpus.tags,[existing,custom,removed,newTag]);
  const next={...prior,releaseSha256:newDigest,provenanceSchema:3,teachingBank:true,
    factoryPauIds:seed.texts.map(t=>t.id),seedIds:seed.texts.map(t=>t.id),additions:plan.additions,
    tags:mergeRatifiedTagJournal(prior.tags,plan.tags)};
  assert.deepEqual(next.tags,[existing,removed,obsolete,newTag]);
  assert.equal(new Set(next.tags.map(t=>t.id)).size,next.tags.length);
  assert.doesNotThrow(()=>validateRatifiedJournal({key:ratifiedJournalKey,value:next}));
  assert.deepEqual(portable,before);
  assert.deepEqual(mergeRatifiedTagJournal(next.tags,plan.tags),next.tags);
  const installed=stores(plan.corpus,next);
  const remote=projectPauEditor({workspace:installed}).workspace;
  const restored=restorePauJournal(restorePauRows(remote,installed,{validate:c=>c}),installed);
  assert.deepEqual(fromStores(restored).texts,plan.corpus.texts);
  assert.deepEqual(fromJournal(restored),next);
  assert.deepEqual(projectPauEditor({workspace:restored}).workspace,remote);
  assert.deepEqual(planRatifiedUpgrade(plan.corpus,empty(),seed,next,next.seedIds,new Set(),migrationOptions).tags,[]);
});

test('la recuperación docente no relaja las protecciones de etiquetas personales ni las colisiones semánticas',()=>{
  const canonical=officialTag('infinitivo','Infinitivo');
  const prior={active:true,additions:[],tags:[canonical]};
  const seed={...empty(),tags:[canonical]};
  for(const incompatible of [{...canonical,label:'Otra categoría'},{...canonical,kind:'custom'},{...canonical,parentId:'otro'}]){
    assert.throws(()=>planRatifiedUpgrade({...empty(),tags:[incompatible]},empty(),seed,prior,[],new Set(),migrationOptions),/identificadores reservados/);
    assert.throws(()=>planRatifiedUpgrade(empty(),{...empty(),tags:[incompatible]},seed,prior,[],new Set(),migrationOptions),/identificadores reservados/);
    assert.throws(()=>planRatifiedUpgrade(empty(),empty(),seed,{...prior,tags:[incompatible]},[],new Set(),migrationOptions),/etiquetas retiradas/);
    assert.throws(()=>mergeRatifiedTagJournal([incompatible],[canonical]),/incompatible/);
  }
  const personal={id:'teacher.tag',label:'Personal',kind:'custom',parentId:null};
  assert.throws(()=>planRatifiedUpgrade(empty(),empty(),{...empty(),tags:[personal]},
    {...prior,tags:[personal]},[],new Set(),migrationOptions),/etiquetas retiradas/);
  assert.throws(()=>mergeRatifiedTagJournal([canonical,canonical],[]),/duplicadas/);
  const retired=row('pau.cv.2023.junio.a','Roma est.',true);
  assert.throws(()=>planRatifiedUpgrade(empty(),empty(),{...seed,texts:[retired]},
    {...prior,additions:[retired]},undefined,new Set(),migrationOptions),/fichas retiradas/);
});

test('el catálogo restaurado conserva definiciones históricas y no añade dos veces la misma etiqueta',()=>{
  const canonical=officialTag('infinitivo','Infinitivo');
  const old=officialTag('retirada','Histórica');
  const seed={...empty(),tags:[canonical]};
  const prior={active:true,additions:[],tags:[canonical,old]};
  const historical={...empty(),tags:[canonical,old]};
  const before=structuredClone(historical);
  const plan=planRatifiedUpgrade(empty(),historical,seed,prior,[],new Set(),migrationOptions);
  assert.deepEqual(plan.corpus.tags,[canonical]);
  assert.deepEqual(mergeRatifiedTagJournal(prior.tags,plan.tags),[canonical,old]);
  assert.deepEqual(historical,before);
});
