import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPauCorpus, projectPauEditor, restorePauRows} from '../app/pau-corpus-policy.js';
import {reconcilePauCorpus} from '../scripts/pau-canonical.js';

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
