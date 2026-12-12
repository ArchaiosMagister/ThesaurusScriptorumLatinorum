import assert from 'node:assert/strict';
import { test } from 'node:test';
import { retainKnownAbsences, validCheckpointRows, mapInBatches, editorForComparison, fingerprintEditorParts, mergeEditorParts, isRecoverableSync, isRecoverablePreferenceCollection, mergeUsages, selectEditor, applyBankReviewDecision, unchangedCheckpoint, withWorkspaceLock, validateWithdrawals, unionWithdrawals, withoutWithdrawn } from '../app/dropbox-plan.js';

test('Dropbox solo sustituye el espacio editorial si sigue la revisión conocida o está vacío', () => {
  assert.equal(selectEditor('a', 'a', null, false), 'same');
  assert.equal(selectEditor('a', 'b', null, true), 'download');
  assert.equal(selectEditor('a', 'b', 'a', false), 'download');
  assert.equal(selectEditor('a', 'b', 'b', false), 'upload');
  assert.throws(() => selectEditor('a', 'b', null, false), /difieren/);
  assert.throws(() => selectEditor('a', 'b', 'c', false), /difieren/);
  assert.equal(selectEditor('a', 'b', 'c', false, 'remote'), 'download');
  assert.equal(selectEditor('a', 'b', 'c', false, 'local'), 'upload');
  assert.equal(selectEditor('a', 'b', 'b', false, 'remote'), 'upload');
});

test('Dropbox reúne los usos de ambos dispositivos y detecta modificaciones simultáneas', () => {
  const before = { title: 'Primer examen', snapshot: { texto: 'Gallia' } };
  const after = { ...before, snapshot: { texto: 'Roma' } };
  const another = { title: 'Segundo examen', snapshot: { texto: 'Hispania' } };
  const fingerprint = JSON.stringify;
  const checkpoint = new Map([['a', fingerprint(before)]]);
  assert.deepEqual(mergeUsages([['a', before]], [['a', after], ['b', another]], checkpoint, fingerprint),
    [['a', after], ['b', another]]);
  assert.deepEqual(mergeUsages([['a', after], ['b', another]], [['a', before]], checkpoint, fingerprint),
    [['a', after], ['b', another]]);
  assert.throws(() => mergeUsages([['a', after]], [['a', another]], checkpoint, fingerprint), /cambió/);
});

test('Dropbox propaga bajas conocidas en ambos sentidos y nunca las restaura silenciosamente', () => {
  const old = { title: 'Examen original', snapshot: { texto: 'Gallia' } };
  const modified = { ...old, snapshot: { texto: 'Roma' } };
  const fingerprint = JSON.stringify;
  const base = new Map([['x', fingerprint(old)]]);
  assert.deepEqual(mergeUsages([], [['x', old]], base, fingerprint), []);
  assert.deepEqual(mergeUsages([['x', old]], [], base, fingerprint), []);
  assert.deepEqual(mergeUsages([['x', modified]], [['x', old]], base, fingerprint), [['x', modified]]);
  assert.deepEqual(mergeUsages([['x', old]], [['x', modified]], base, fingerprint), [['x', modified]]);
  assert.throws(() => mergeUsages([], [['x', modified]], base, fingerprint), /eliminó/);
  assert.throws(() => mergeUsages([['x', modified]], [], base, fingerprint), /eliminó/);
  assert.deepEqual(mergeUsages([['x', modified]], [], base, fingerprint, null, 'remote'), []);
  assert.deepEqual(mergeUsages([], [['x', modified], ['y', old]], base, fingerprint, null, 'local'), [['y', old]]);
  assert.deepEqual(mergeUsages([], [['y', old]], new Map(), fingerprint), [['y', old]]);
  assert.deepEqual(mergeUsages([['y', old]], [], new Map(), fingerprint), [['y', old]]);
});

test('Una sincronización interrumpida solo se reanuda si cada almacén coincide con antes o después', () => {
  const before = { corpus: 'a', editions: 'b', exams: 'c' };
  const after = { corpus: 'A', editions: 'B', exams: 'C' };
  assert.equal(isRecoverableSync({ corpus: 'A', editions: 'b', exams: 'c' }, before, after), true);
  assert.equal(isRecoverableSync({ corpus: 'A', editions: 'B', exams: 'C' }, before, after), true);
  assert.equal(isRecoverableSync({ corpus: 'A', editions: 'tercero', exams: 'c' }, before, after), false);
  assert.equal(isRecoverableSync({ corpus: 'A' }, before, after), false);
});

test('Dropbox reanuda una colección de preferencias parcialmente escrita y respeta cambios ajenos', () => {
  const before = [['editada', 'a'], ['baja', 'b'], ['pendiente', 'c']];
  const after = [['editada', 'A'], ['alta', 'D'], ['pendiente', 'C']];
  const partial = [['editada', 'A'], ['pendiente', 'c']];
  assert.equal(isRecoverablePreferenceCollection(partial, before, after), true);
  assert.equal(isRecoverablePreferenceCollection([...partial, ['alta', 'otro']], before, after), false);
  assert.equal(isRecoverablePreferenceCollection(partial.slice(0, 1), before, after), false);
});

test('las bajas de revisiones no se recrean y no se heredan versiones obsoletas',()=>{
 const row={start:0,end:4,tagId:'gram.x',state:'automatic',evidence:[],alternatives:[]};
 const cached={version:2,rejected:[],corrected:[],pending:[{...row,evidence:['prueba']}]};
 assert.equal(applyBankReviewDecision(cached,undefined),null);
 const downgraded=applyBankReviewDecision(cached,{rejected:['0:4:gram.x'],corrected:[],pending:[]});
 assert.equal(downgraded.version,undefined);
 assert.deepEqual(downgraded.pending,[]);
 const current=applyBankReviewDecision(cached,{version:2,rejected:[],corrected:[],pending:[row]});
 assert.deepEqual(current.pending[0].evidence,['prueba']);
});

test('Dropbox combina fichas independientes y solicita elección para una baja incompatible', async () => {
  const editor = (texts, revision) => ({ bank: { corpus: [['current', { revision, corpus: { texts } }]] } });
  const a = { id: 'a', title: 'A' };
  const b = { id: 'b', title: 'B' };
  const localA = { ...a, title: 'A local' };
  const remoteB = { ...b, title: 'B Dropbox' };
  const hash = async data => JSON.stringify(data);
  const baseline = await fingerprintEditorParts(editor([a, b], 1), hash);
  assert.deepEqual(await mergeEditorParts(editor([localA, b], 2), editor([a, remoteB], 3), baseline, hash),
    editor([localA, remoteB], 3));
  await assert.rejects(mergeEditorParts(editor([b], 2), editor([localA, remoteB], 3), baseline, hash), /A local/);
  assert.deepEqual(await mergeEditorParts(editor([b], 2), editor([localA, remoteB], 3), baseline, hash, () => 'local'),
    editor([remoteB], 3));
});

test('Dropbox ignora revisiones y diarios locales al comparar y combinar el contenido editorial', async () => {
  const editor = (texts, revision, digest) => ({ bank: {
    corpus: [['current', { key: 'current', revision, corpus: { texts } }]],
    meta: [['migration-ratified-v1', { value: digest }], ['workspace-revision', { value: revision }]]
  } });
  const a = { id: 'a', title: 'A' };
  const b = { id: 'b', title: 'B' };
  const base = editor([a, b], 1, 'R16');
  const migrated = editor([a, b], 7, 'R29');
  assert.notDeepEqual(base, migrated);
  assert.deepEqual(editorForComparison(base), editorForComparison(migrated));
  const localA = { ...a, title: 'A local' };
  const remoteB = { ...b, title: 'B Dropbox' };
  const hash = async data => JSON.stringify(data);
  const baseline = await fingerprintEditorParts(base, hash);
  const local = editor([localA, b], 8, 'R29');
  const remote = editor([a, remoteB], 9, 'R30');
  assert.notDeepEqual(editorForComparison(local), editorForComparison(remote));
  const merged = await mergeEditorParts(local, remote, baseline, hash);
  assert.deepEqual(merged.bank.corpus[0][1].corpus.texts, [localA, remoteB]);
  assert.equal(merged.bank.corpus[0][1].revision, 9);
  assert.equal(merged.bank.meta.find(([key]) => key === 'migration-ratified-v1')[1].value, 'R29');
  assert.equal(merged.bank.meta.find(([key]) => key === 'workspace-revision')[1].value, 9);
});

test('solo omite la descarga cuando la revisión remota y la huella local coinciden y no hay diario pendiente', () => {
  const checkpoint = { revision: 'rev1', hash: 'a' };
  assert.equal(unchangedCheckpoint(checkpoint, 'a', 'rev1', null), true);
  assert.equal(unchangedCheckpoint(checkpoint, 'b', 'rev1', null), false);
  assert.equal(unchangedCheckpoint(checkpoint, 'a', 'rev2', null), false);
  assert.equal(unchangedCheckpoint(checkpoint, 'a', undefined, null), false);
  assert.equal(unchangedCheckpoint(checkpoint, 'a', 'rev1', {}), false);
  assert.equal(unchangedCheckpoint(null, 'a', 'rev1', null), false);
});

test('restauración y sincronización comparten la cola y la liberan incluso ante errores', async () => {
  const log = [];
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  const first = withWorkspaceLock(async () => {
    log.push('restauración');
    await barrier;
    throw Error('interrumpida');
  }, null);
  const second = withWorkspaceLock(async () => { log.push('sincronización'); }, null);
  await Promise.resolve();
  assert.deepEqual(log, ['restauración']);
  release();
  await assert.rejects(first, /interrumpida/);
  await second;
  assert.deepEqual(log, ['restauración', 'sincronización']);
  const names = [];
  const locks = { request: (name, work) => { names.push(name); return work(); } };
  await withWorkspaceLock(() => {}, locks);
  await withWorkspaceLock(() => {}, locks);
  assert.deepEqual(names, ['atl-v1:dropbox', 'atl-v1:dropbox']);
});


test('Dropbox identifica la ficha PAU y distingue una baja de una edición', async () => {
  const editor = texts => ({bank:{corpus:[['current',{revision:1,corpus:{texts}}]]}});
  const row={id:'pau-1',title:'Pasaje de César',source:{author:'César',work:'De bello Gallico'},selectividad:{community:'Comunidad Valenciana',year:2025}};
  const hash=async data=>JSON.stringify(data);
  const base=await fingerprintEditorParts(editor([row]),hash);
  await assert.rejects(mergeEditorParts(editor([]),editor([{...row,title:'Pasaje revisado'}]),base,hash), error=>{
    assert.match(error.message,/ficha del banco.*Pasaje revisado/);
    assert.equal(error.details.local,'Eliminado o ausente');
    assert.match(error.details.remote,/César, De bello Gallico.*Comunidad Valenciana.*2025/);
    return true;
  });
});

test('fingerprints run in bounded batches and preserve order and errors',async()=>{
  let active=0, peak=0;
  const rows=Array.from({length:101},(_,i)=>i);
  const result=await mapInBatches(rows,async i=>{
    active++;peak=Math.max(active,peak);
    await Promise.resolve();
    active--;
    return i*2;
  });
  assert.equal(peak,16);
  assert.deepEqual(result,rows.map(i=>i*2));
  await assert.rejects(mapInBatches(rows,async i=>{if(i===20)throw Error('hash failed');return i;}),/hash failed/);
});
test('fingerprinting the editor does not mutate or clone all its bank rows',async()=>{
  const editor={bank:{corpus:[['current',{revision:2,corpus:{texts:[{id:'a',title:'A'}],notebooks:[],tags:[],textRevisions:[]}}]]}};
  const before=JSON.stringify(editor);
  const original=editor.bank.corpus[0][1].corpus.texts[0];
  const parts=await fingerprintEditorParts(editor,async row=>{assert.equal(row,original);return 'hash';});
  assert.equal(JSON.stringify(editor),before);
  assert.deepEqual(parts,[[JSON.stringify(['bank','texts','a']),'hash']]);
});

test('las bajas confirmadas sobreviven a los puntos de control sucesivos y su reaparición exige una elección',()=>{
  const row={title:'Examen antiguo'}, hash=JSON.stringify;
  const previous=[['x',hash(row)]];
  const deleted=retainKnownAbsences(previous,[]);
  assert.deepEqual(deleted,[['x',null]]);
  assert.deepEqual(retainKnownAbsences(deleted,[]),deleted);
  const base=new Map(deleted);
  for(const [local,remote] of [[[],[['x',row]]],[[['x',row]],[]]]) {
    assert.throws(()=>mergeUsages(local,remote,base,hash),/reaparición/);
    assert.deepEqual(mergeUsages(local,remote,base,hash,null,'local'),local);
    assert.deepEqual(mergeUsages(local,remote,base,hash,null,'remote'),remote);
  }
  assert.deepEqual(mergeUsages([],[],base,hash),[]);
});
test('un punto de control perdido no acredita que un registro unilateral sea nuevo',()=>{
  const row={title:'Sin punto de control'}, hash=JSON.stringify, options={requireKnownBase:true};
  assert.throws(()=>mergeUsages([], [['x',row]],new Map(),hash,null,undefined,options),/reaparición/);
  assert.deepEqual(mergeUsages([], [['x',row]],new Map(),hash,null,'remote',options),[['x',row]]);
  assert.deepEqual(mergeUsages([['x',row]], [['x',row]],new Map(),hash,null,undefined,options),[['x',row]]);
  assert.equal(validCheckpointRows(undefined),null);
  assert.equal(validCheckpointRows([['x','invalid']]),null);
  assert.equal(validCheckpointRows([['x',null],['x',null]]),null);
  assert.deepEqual(validCheckpointRows([['x',null],['y','a'.repeat(64)]]),[['x',null],['y','a'.repeat(64)]]);
});

test('dos revisiones del examen compiten aunque sus pasajes y su título coincidan', () => {
  const snapshot = { texto:'Roma ardet.', atlArchiveId:'exam', atlArchiveRevision:'primera' };
  const entry = revision => ({ id:'exam', title:'Examen', snapshot:{ ...snapshot, atlArchiveRevision:revision } });
  const fingerprint = JSON.stringify;
  const previous = new Map([['exam', fingerprint(entry('primera'))]]);
  assert.throws(() => mergeUsages([['exam', entry('local')]], [['exam', entry('remota')]], previous, fingerprint), /cambió/);
});

test('la proyección de una copia antigua respeta las bajas con o sin colección docente', () => {
  const protectedRows = unionWithdrawals({usages:['exam']}, {teacher:['teacher']}, {usages:['exam']});
  assert.throws(() => validateWithdrawals({usages:['exam','exam']}), /identificadores/);
  const old = {usages:[['exam', {}], ['active', {}]]};
  assert.deepEqual(withoutWithdrawn(old, protectedRows, [['teacher',{}], ['new',{}]]), {
    withdrawn: protectedRows, usages:[['active',{}]], teacher:[['new',{}]]
  });
  assert.equal(old.usages.length, 2);
});
