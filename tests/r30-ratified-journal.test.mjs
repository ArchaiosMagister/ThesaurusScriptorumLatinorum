import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { assertR30RestoreCompatible, ratifiedJournalKey, validateRatifiedJournal } from '../app/ratified-journal.js';
import { projectPauEditor, restorePauJournal, restorePauRows, keepsInstalledTeachingJournal } from '../app/pau-corpus-policy.js';

const digest = '2'.repeat(64);
const makeText = index => ({ id: 'public.test.' + index, title: 'Prueba', latin: 'Milites exspectabant.',
  tagIds: [], selectividad: { year: 2011, option: 'B' } });
const ids = size => Array.from({ length: size }, (_, i) => makeText(i).id);
const journal = (size = 1219, provenanceSchema = 3) => ({
  active: true, provenanceSchema, releaseSha256: digest, seedIds: ids(size),
  ...(provenanceSchema === 3 && { factoryPauIds: ids(size) }), retained: size - 1,
  additions: [makeText(0)], tags: [], classified: [], conflicts: [],
});
const metaRow = value => ({ key: ratifiedJournalKey, value });
const validate = value => validateRatifiedJournal(metaRow(value));

test('la copia admite el diario R30 y conserva el límite anterior de R29', () => {
  assert.doesNotThrow(() => validate(journal(968, 2)));
  assert.throws(() => validate(journal(969, 2)), /inválido/u);
  assert.doesNotThrow(() => validate(journal()));
  assert.doesNotThrow(() => validate(journal(1373)));
  assert.throws(() => validate(journal(1374)), /inválido/u);
  assert.throws(() => validate({ ...journal(), seedIds: [...ids(1219), makeText(0).id] }), /inválido/u);
  assert.throws(() => validate({ ...journal(), factoryPauIds: ['public.test.foreign'] }), /ajenas/u);
});

test('una copia R30 no instala un banco de otro sello ni sustituye un diario R29', () => {
  const r30 = journal();
  assert.doesNotThrow(() => assertR30RestoreCompatible(r30, structuredClone(r30)));
  assert.doesNotThrow(() => assertR30RestoreCompatible(journal(814, 2), r30));
  assert.throws(() => assertR30RestoreCompatible(r30, journal(814, 2)), /misma versión/u);
  assert.throws(() => assertR30RestoreCompatible(r30, { ...r30, releaseSha256: '3'.repeat(64) }), /misma versión/u);
  assert.throws(() => assertR30RestoreCompatible(r30, undefined), /misma versión/u);
  assert.throws(() => assertR30RestoreCompatible(r30, { ...r30, active: false }), /misma versión/u);
});

test('Dropbox omite las altas de fábrica R30 y conserva sus referencias y el diario local', () => {
  const canonical = makeText(0);
  const oldAlias = makeText(1);
  const own = { ...makeText(2), id: 'doc.personal', selectividad: undefined };
  const notebook = { id: 'historico.prueba', textIds: [oldAlias.id], title: 'Cuaderno histórico' };
  const local = {
    corpus: [['current', { key: 'current', revision: 1, corpus: { texts: [canonical, oldAlias, own], tags: [], notebooks: [notebook] } }]],
    meta: [[ratifiedJournalKey, metaRow(journal(2))], ['workspace-revision', { key: 'workspace-revision', value: 1 }]],
  };
  const remote = projectPauEditor({ workspace: local }).workspace;
  assert.deepEqual(remote.corpus[0][1].corpus.texts, [oldAlias, own]);
  assert.deepEqual(remote.meta[0][1].value.additions, []);
  assert.deepEqual(local.corpus[0][1].corpus.texts, [canonical, oldAlias, own]);
  const restored = restorePauJournal(restorePauRows(remote, local, { validate: value => value }), local);
  assert.deepEqual(restored.corpus[0][1].corpus.notebooks, [notebook]);
  assert.deepEqual(restored.corpus[0][1].corpus.texts.find(text => text.id === canonical.id), canonical);
  assert.deepEqual(restored.meta, local.meta);
});

test('un banco docente instalado admite restaurar un censo anterior sin instalar su sello',()=>{
  const old=journal(1219);
  const current={...journal(1220),releaseSha256:'3'.repeat(64),teachingBank:true};
  assert.doesNotThrow(()=>validate(current));
  assert.doesNotThrow(()=>assertR30RestoreCompatible(old,current));
  assert.throws(()=>assertR30RestoreCompatible({...old,factoryPauIds:['externo']},current),/misma versión/u);
  assert.throws(()=>assertR30RestoreCompatible({...old,active:false},{...current,active:false}),/misma versión/u);
  const remote={meta:[[ratifiedJournalKey,metaRow(old)]]};
  const local={meta:[[ratifiedJournalKey,metaRow(current)]]};
  const restored=restorePauJournal(remote,local);
  assert.deepEqual(restored.meta,local.meta);
  assert.deepEqual(remote.meta[0][1].value,old);
});

 
test('Dropbox conserva el diario docente incluso si la copia anterior no lo contiene', () => {
  const installed = {...journal(3), teachingBank:true};
  const local = {meta:[[ratifiedJournalKey,metaRow(installed)]]};
  const older = {meta:[['workspace-revision',{key:'workspace-revision',value:1}]]};
  const untouched = structuredClone(older);
  assert.equal(keepsInstalledTeachingJournal(older,local),true);
  const restored = restorePauJournal(older,local);
  assert.deepEqual(restored.meta, [...local.meta,...older.meta]);
  assert.deepEqual(older,untouched);
  assert.deepEqual(restorePauJournal(older,restored),restored);
  assert.equal(keepsInstalledTeachingJournal(older,{meta:[[ratifiedJournalKey,metaRow(journal(3))]]}),false);
});

test('Dropbox distingue un censo docente anterior compatible de otro banco', () => {
  const current={...journal(3),teachingBank:true};
  const prior={...journal(2),releaseSha256:'3'.repeat(64),teachingBank:true};
  const local={meta:[[ratifiedJournalKey,metaRow(current)]]};
  const old={meta:[[ratifiedJournalKey,metaRow(prior)]]};
  assert.equal(keepsInstalledTeachingJournal(old,local),true);
  assert.deepEqual(restorePauJournal(old,local),local);
  const alien={...prior,seedIds:['foreign.id'],factoryPauIds:['foreign.id'],additions:[]};
  const foreign={meta:[[ratifiedJournalKey,metaRow(alien)]]};
  assert.equal(keepsInstalledTeachingJournal(foreign,local),false);
  assert.throws(()=>restorePauJournal(foreign,local),/Incorpora primero/);
  const inactive={meta:[[ratifiedJournalKey,metaRow({active:false,releaseSha256:current.releaseSha256,provenanceSchema:3})]]};
  assert.deepEqual(restorePauJournal(inactive,local),local);
});
