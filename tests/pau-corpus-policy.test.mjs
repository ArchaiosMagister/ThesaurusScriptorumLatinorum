import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPauCorpus, projectPauEditor, restorePauRows, restorePauJournal, isPauSource, isOfficialPauSource, isBundledPau, isPauModel} from '../app/pau-corpus-policy.js';
import {reconcilePauCorpus,requiresPauRecovery} from '../scripts/pau-canonical.js';
import {isPauPassage} from '../scripts/pau-national-storage.js';
import {selectividadMetadata,matchesPauFilters} from '../scripts/bank-curriculum.js';
import {updatePauProgress} from '../app/pau-progress.js';
import {splitCorpusRow,joinCorpusRow} from '../app/pau-storage.js';

const factory = {id:'pau.cv.2026.junio.a',latin:'Roma est.',tagIds:['gram.nom'],selectividad:{year:2026}};
const imported = {id:'doc.a',latin:'Caesar venit.',tagIds:[],selectividad:{year:2010}};
const model = {id:'pau.national.seed.model.a',latin:'Modelum.',tagIds:['gram.nom'],selectividad:{model:'Modelo orientativo'}};
const tag = {id:'gram.nom',parentId:'gram',kind:'catalogue'};
const parent = {id:'gram',parentId:null,kind:'catalogue'};
const custom = {id:'custom.a',parentId:null,kind:'custom'};
const corpus = {schemaVersion:1,texts:[factory,imported,model],tags:[tag,parent,custom],notebooks:[],pauCvSeedVersion:3,pauNationalSeedVersion:2};
const stores = corpus => ({corpus:[['current',{key:'current',revision:4,corpus}]]});
const get = stores => stores.corpus[0][1].corpus;
const validate = value => value;
test('Dropbox no distribuye los textos de fábrica ni los modelos sin dependencias',()=>{
  const projected=projectPauCorpus(corpus);
  assert.deepEqual(projected.texts,[imported]);
  assert.deepEqual(projected.tags,[custom]);
  assert.equal(projected.pauCvSeedVersion,undefined);
  assert.equal(corpus.texts.length,3);
  assert.deepEqual(projectPauCorpus(projected),projected);
});
test('rehidrata fuentes oficiales instaladas sin aceptar cambios en textos importados',()=>{
  const incoming=stores(projectPauCorpus(corpus)), local=stores(corpus);
  const restored=get(restorePauRows(incoming,local,{validate}));
  assert.deepEqual(restored.texts,[imported,factory]);
  assert.equal(restored.pauCvSeedVersion,3);
  assert.deepEqual(projectPauCorpus(restored),projectPauCorpus(corpus));
  assert.throws(()=>restorePauRows(stores({...get(incoming),texts:[{...imported,latin:'Mutatus.'}]}),local,{validate}),/modificar/);
});
test('mantiene una dependencia histórica y no cambia su contenido silenciosamente',()=>{
  const historical={...corpus,notebooks:[{id:'old',textIds:[factory.id,model.id]}]};
  assert.deepEqual(projectPauCorpus(historical).texts,[factory,imported,model]);
  const incoming=stores({...historical,texts:[{...factory,latin:'Alteratum.'},imported,model]});
  assert.throws(()=>restorePauRows(incoming,stores(corpus),{validate}),/cuaderno histórico/);
});

test('una restauración integral conserva fuentes importadas ausentes sin borrar el corpus',()=>{
  const incoming=stores({...projectPauCorpus(corpus),texts:[]});
  const restored=get(restorePauRows(incoming,stores(corpus),{validate,retainImported:true}));
  assert.deepEqual(restored.texts,[factory,imported]);
  assert.throws(()=>restorePauRows(incoming,stores(corpus),{validate}),/no contiene/);
});

test('una copia integral antigua conserva la fuente modificada aun sin instalación previa',()=>{
  const edited={...factory,latin:'Roma magna est.',notes:'Anotación antigua'};
  const old={...corpus,texts:[edited,imported],notebooks:[{id:'old',textIds:[factory.id]}]};
  const restored=get(restorePauRows(stores(old),{corpus:[]},{validate,retainImported:true,preserveHistory:reconcilePauCorpus}));
  assert.deepEqual(restored,old);
  const repaired=get(restorePauRows(stores(old),stores(corpus),{validate,retainImported:true,preserveHistory:reconcilePauCorpus}));
  assert.deepEqual(repaired.texts.find(t=>t.id===factory.id),factory);
  assert.deepEqual(repaired.textRevisions[0].text,edited);
  assert.equal(repaired.notebooks[0].retainedTexts[0].revisionId,repaired.textRevisions[0].id);
});

test('la recuperación canónica no importa etiquetas locales ajenas a las fuentes PAU',()=>{
 const old={...corpus,texts:[factory,imported],tags:[tag,parent]};
 const result=get(restorePauRows(stores(old),stores(corpus),{validate,retainImported:true,preserveHistory:reconcilePauCorpus}));
 assert.deepEqual(result.tags,[tag,parent]);
});

test('R29 excluye las copias PAU del diario de Dropbox y restaura el diario local exacto',()=>{
 const personal={id:'doc.personal',latin:'Texto personal',tagIds:[]};
 const expanded={...factory,id:'pau.national.ampliacion.fixture',latin:'Testis nouus'};
 const local={...stores({...corpus,texts:[factory,expanded,personal]}),meta:[['migration-ratified-v1',{key:'migration-ratified-v1',value:{
  active:true,provenanceSchema:2,releaseSha256:'a'.repeat(64),additions:[factory,personal,expanded],tags:[],classified:[],conflicts:[],retained:0,seedIds:[factory.id,expanded.id,personal.id]
 }}]]};
 const original=structuredClone(local);
 const projected=projectPauEditor({workspace:local}).workspace;
 assert.deepEqual(projected.meta[0][1].value.additions,[personal]);
 assert.ok(!JSON.stringify(projected).includes(expanded.latin));
 assert.ok(!JSON.stringify(projected).includes(factory.latin));
 assert.deepEqual(projectPauEditor({workspace:projected}).workspace,projected);
 assert.deepEqual(restorePauJournal(projected,local).meta,original.meta);
 assert.deepEqual(local,original);
 assert.throws(()=>restorePauJournal(projected,{meta:[]}),/Incorpora primero/);
 const other=structuredClone(local);
 other.meta[0][1].value.releaseSha256='b'.repeat(64);
 assert.throws(()=>restorePauJournal(projected,other),/Incorpora primero/);
});

test('Dropbox admite las mismas etiquetas antiguas con los campos JSON en otro orden',()=>{
  const definition={id:tag.id,label:'Nominativo',kind:'catalogue',parentId:parent.id};
  const ancestor={id:parent.id,label:'Gramática',kind:'catalogue',parentId:null};
  const local=stores({...corpus,tags:[definition,ancestor,custom]});
  const oldTag={parentId:definition.parentId,kind:definition.kind,label:definition.label,id:definition.id};
  const oldParent={parentId:null,kind:ancestor.kind,label:ancestor.label,id:ancestor.id};
  const own={id:'doc.personal',latin:'Roma magna.',tagIds:[definition.id]};
  const incoming=stores({...projectPauCorpus(get(local)),texts:[imported,own],tags:[oldTag,oldParent,custom]});
  const original=structuredClone(incoming);
  assert.notEqual(JSON.stringify(oldTag),JSON.stringify(definition));
  // Exercise both the older restore path and the protected teaching-bank path.
  for(const preserveHistory of [undefined,reconcilePauCorpus]){
    const restored=restorePauRows(incoming,local,{validate,preserveHistory});
    assert.deepEqual(get(restored).texts.find(row=>row.id===own.id),own);
    assert.deepEqual(get(restored).texts.find(row=>row.id===factory.id),factory);
    assert.deepEqual(get(restored).tags.find(row=>row.id===definition.id),definition);
    assert.deepEqual(get(restored).tags.find(row=>row.id===ancestor.id),ancestor);
    assert.deepEqual(restorePauRows(incoming,restored,{validate,preserveHistory}),restored);
  }
  assert.deepEqual(incoming,original);
  for(const changed of [{label:'Otra categoría'},{kind:'custom'},{parentId:null}]){
    const incompatible=stores({...get(incoming),tags:[{...oldTag,...changed},oldParent,custom]});
    for(const preserveHistory of [undefined,reconcilePauCorpus])
      assert.throws(()=>restorePauRows(incompatible,local,{validate,preserveHistory}),/incompatible/i);
  }
});

test('procedencia PAU histórica: filtros, progreso, auditoría y protección comparten criterio',()=>{
 const expanded={id:'pau.national.ampliacion.legacy',latin:'Roma.',tagIds:[]};
 const provenance={id:'doc.legacy',latin:'Caesar.',tagIds:[],bankProvenance:'selectividad'};
 const cv={id:'doc.cv',latin:'Gallia.',tagIds:[],pauCv:'2026 JUNIO / A'};
 const model={id:'pau.national.seed.extremadura-2025-ordinaria.texto',latin:'Modelum.',tagIds:[],selectividad:{model:'Examen oficial'}};
 const own={id:'doc.own',latin:'Roma.',tagIds:[]};
 const texts=[expanded,provenance,cv,model,own];
 for(const row of [expanded,provenance,cv]){
   assert.ok(isPauSource(row));
   assert.ok(isOfficialPauSource(row));
   assert.ok(isPauPassage(row));
   assert.ok(selectividadMetadata(row));
   assert.ok(matchesPauFilters(row,{exam:true}));
   assert.ok(!matchesPauFilters(row,{excludeExam:true}));
 }
 assert.equal(selectividadMetadata(expanded).year,undefined);
 assert.ok(isBundledPau(expanded));
 assert.ok(!isBundledPau(provenance));
 assert.ok(isPauSource(model)&&isPauModel(model)&&!isOfficialPauSource(model));
 assert.ok(!isPauSource(own));
 assert.equal(selectividadMetadata(own),null);
 assert.deepEqual(updatePauProgress([],texts,null,true).map(([id])=>id),[cv.id,provenance.id,expanded.id]);
 const state={...corpus,texts,tags:[],notebooks:[]};
 const removed={...state,texts:[own]};
 assert.equal(requiresPauRecovery(state,removed),true);
 assert.throws(()=>restorePauRows(stores(removed),stores(state),{validate}),/no contiene/);
 const restored=get(restorePauRows(stores(removed),stores(state),{validate,retainImported:true}));
 assert.deepEqual(restored.texts,[own,expanded,provenance,cv]);
 // Physical v2 storage retains the precise historical placement rule.
 const row={key:'current',revision:1,corpus:state};
 const {personal,pau}=splitCorpusRow(row);
 assert.ok(personal.corpus.texts.includes(expanded));
 assert.deepEqual(joinCorpusRow(personal,pau),row);
});
