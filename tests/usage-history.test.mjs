import test from 'node:test';
import assert from 'node:assert/strict';
import { historyRows, filterHistoryRows, createHistoryFilter, historyRecord, passageSignature, normalizeHistorySession, groupHistoryDocuments, examRegistrationChoices, examRegistrationPassages, examPassageStates, matchesExamDelivery, fulfilledPreparationKeys, isHistoryPending } from '../app/usage-history-model.js';
import { validateTeacherRow } from '../app/teacher-records.js';

const passages = [{ latin: 'Cæsar in Galliam venit.', position: 'Texto A', sourceId: 'caesar' },
  { latin: 'Romani pontem fecerunt.', position: 'Texto B', sourceId: 'bridge' }];
const key = 'atl-v1:docente:exam:test';
const record = { title: 'Prueba', year: '2026-2027', level: 'latin-ii', evaluation: '1', type: 'final', status: 'held',
  date: '2026-12-01', recordedAt: '2026-12-01T10:00:00.000Z', documentId: 'doc', passages };
test('el historial distingue usos explícitos, repeticiones y archivos con versiones distintas', () => {
  const archive = { id: 'doc', title: 'Archivo', mode: 'final', passages };
  assert.equal(historyRows([[key, record]], [archive]).length, 1);
  const revised = { ...archive, passages: [passages[0], { ...passages[1], latin: 'Roma ardet.' }] };
  const rows = historyRows([[key, record], [key + '2', { ...record, date: '2026-12-02' }]], [revised]);
  assert.equal(rows.length, 3);
  assert.equal(rows[2].status, 'unregistered');
  assert.equal(rows[2].passages.length, 2);
  assert.equal(filterHistoryRows(rows, { query: 'caesar pontem', status: 'held' }).length, 2);
  assert.equal(filterHistoryRows(rows, { query: 'puente' }, new Map([['bridge', 'El puente']])).length, 3);
  assert.equal(filterHistoryRows(rows, { mode: 'exam', year: 'unknown' }).length, 1);
  assert.equal(filterHistoryRows(rows, { order: 'oldest' })[2].status, 'unregistered');
  assert.notEqual(passageSignature(passages), passageSignature(revised.passages));
});
test('corregir un uso cambia sus datos académicos y conserva íntegra la instantánea A/B', () => {
  const [row] = historyRows([[key, record]], []);
  const fields = { title: 'Repaso', mode: 'review', year: record.year, level: record.level,
    evaluation: '2', status: 'delivered', date: '2026-12-05' };
  const converted = historyRecord(row, fields);
  assert.equal(converted.kind, 'notebook');
  validateTeacherRow('atl-v1:docente:notebook:test', converted.record);
  assert.deepEqual(converted.record.passages, passages);
  assert.notEqual(converted.record.passages, passages);
  assert.equal(converted.record.recordedAt, record.recordedAt);
  assert.equal(converted.record.documentId, record.documentId);
  assert.equal(converted.record.purpose, 'repaso');
  assert.equal(converted.record.type, undefined);
  const [review] = historyRows([['atl-v1:docente:notebook:test', converted.record]], []);
  const exam = historyRecord(review, { ...fields, mode: 'partial', status: 'prepared' });
  validateTeacherRow(key, exam.record);
  assert.equal(exam.record.purpose, undefined);
  assert.deepEqual(exam.record.passages, passages);
});

test('el índice del historial conserva orden y filtros y solo usa la bibliografía de su instantánea', () => {
  const rows = historyRows([[key, record], [key + '2', { ...record, title: 'Álbum' }]], [
    { id: 'sin-fecha', title: 'Anonimo', mode: 'final', passages }
  ]);
  rows[0].bibliography = [{ title: 'Gāllia', author: 'Júlio Cæsar' }];
  const titles = new Map([['bridge', 'El puente']]);
  const search = createHistoryFilter(rows, titles);
  for (const filters of [{}, { query: 'caesar puente', order: 'title' }, { query: 'julio gallia' },
    { query: 'romani', year: 'unknown', mode: 'exam' }, { query: 'cesar', status: 'held' }]) {
    assert.deepEqual(search(filters), filterHistoryRows(rows, filters, titles));
    assert.deepEqual(search(filters), filterHistoryRows(rows, filters, titles));
  }
  assert.deepEqual(search({ query: 'julio gallia' }), [rows[0]]);
  const refreshed = createHistoryFilter(rows, new Map([['bridge', 'El arco']]));
  assert.equal(refreshed({ query: 'puente' }).length, 0);
  assert.equal(refreshed({ query: 'arco' }).length, 3);
  assert.equal(search({ query: 'puente' }).length, 3);
});

test('la sesión de Historial conserva únicamente filtros, vista y posición acotados',()=>{
 const state=normalizeHistorySession({filters:{query:'Cæsar',mode:'final',status:'held',year:'2026-2027',level:'latin-ii',evaluation:'2',order:'oldest',extra:'x'},
  view:'list',advanced:true,limit:80,opened:['id:text:0','id:text:0'],position:{scroll:490,identity:'id',offset:-40},record:{title:'No debe persistir'}});
 assert.deepEqual(state,{filters:{query:'Cæsar',mode:'final',status:'held',year:'2026-2027',level:'latin-ii',evaluation:'2',order:'oldest'},
  view:'list',advanced:true,limit:80,opened:['id:text:0'],position:{scroll:490,identity:'id',offset:-40}});
 const damaged=normalizeHistorySession({filters:{mode:{},status:'fake',order:'unknown',query:'x'.repeat(1200)},limit:1e9,opened:['x',null,'y'.repeat(1025)],position:{scroll:-1,offset:Infinity}});
 assert.equal(damaged.filters.query.length,1000);
 assert.equal(damaged.filters.mode,'');
 assert.equal(damaged.filters.order,'newest');
 assert.equal(damaged.limit,1000);
 assert.deepEqual(damaged.opened,['x']);
 assert.deepEqual(damaged.position,{scroll:0,identity:'',offset:0});
 assert.deepEqual(normalizeHistorySession(null),normalizeHistorySession('broken'));
});

test('la vista por documento agrupa por identidad exacta y conserva separadas las entregas y las preparaciones',()=>{
 const archive={id:'doc',title:'Archivo actual',mode:'final',passages};
 const another={...archive,id:'otro-doc'};
 const rows=historyRows([
  [key,{...record,title:'Solo B realizado',passages:[passages[1]]}],
  [key+'-prepared',{...record,status:'prepared',title:'A preparado',passages:[passages[0]]}]
 ],[archive,another]);
 const before=structuredClone(rows);
 const groups=groupHistoryDocuments(rows);
 assert.equal(groups.length,2);
 assert.deepEqual(groups[0].members,rows.filter(row=>row.documentId==='doc'));
 assert.equal(groups[0].members.length,3);
 assert.equal(groups[1].members.length,1);
 assert.deepEqual(rows,before);
 const filter=createHistoryFilter(rows);
 assert.deepEqual(filter({status:'used'}).map(row=>row.title),['Solo B realizado']);
 assert.equal(filter({status:'pending'}).length,3);
 assert.equal(groupHistoryDocuments(filter({status:'pending'})).length,2);
 assert.equal(filter({status:'held'})[0].passages[0].position,'Texto B');
});
test('la agrupación no mezcla los cuadernos con Examinator ni fusiona títulos o textos iguales',()=>{
 const archive={id:'doc',title:'Prueba',mode:'final',passages};
 const rows=historyRows([
  [key,record],
  ['atl-v1:docente:notebook:same-id',{...record,title:'Cuaderno independiente',status:'delivered',passages}],
  ['atl-v1:docente:notebook:same-id-2',{...record,title:'Cuaderno independiente',status:'archived',passages}],
  [key+'-other',{...record,documentId:'other'}]
 ],[archive]);
 const groups=groupHistoryDocuments(rows);
 assert.equal(groups.length,4);
 assert.ok(groups.every(group=>group.members.length===1));
 assert.equal(normalizeHistorySession({view:'records',filters:{status:'used'}}).view,'records');
 assert.equal(normalizeHistorySession({filters:{status:'pending'}}).filters.status,'pending');
});

test('Registrar uso conserva la selección exacta, también si hay literatura o falta A o B',()=>{
 const literature={position:'Literatura',latin:'Liber.'};
 const all=[...passages,literature];
 assert.deepEqual(examRegistrationChoices(all).map(([id])=>id),['both','a','b','literature']);
 assert.deepEqual(examRegistrationPassages(all,'both'),all);
 assert.deepEqual(examRegistrationPassages(all,'a'),[passages[0]]);
 assert.deepEqual(examRegistrationPassages(all,'b'),[passages[1]]);
 assert.deepEqual(examRegistrationPassages(all,'literature'),[literature]);
 const single=[{latin:'Roma est.'}];
 assert.deepEqual(examRegistrationChoices(single).map(([id])=>id),['both']);
 assert.throws(()=>examRegistrationPassages(single,'b'));
 assert.deepEqual(examRegistrationPassages([passages[1],literature],'b'),[passages[1]]);
 assert.deepEqual(examRegistrationPassages([...single,literature],'a'),single);
});
test('el estado docente refleja la realización exacta de A y B y no atribuye usos de otros documentos',()=>{
 const prepared={...record,status:'prepared',passages:[passages[0]]};
 const usedB={...record,passages:[passages[1]]};
 const records=[[key+'-prep',prepared],[key+'-B',usedB],
  [key+'-other',{...record,documentId:'other'}],
  ['atl-v1:docente:notebook:unrelated',{...record,status:'delivered'}]];
 assert.deepEqual(examPassageStates(passages,records,'doc'),[
  {position:'Texto A',status:'prepared'},{position:'Texto B',status:'used'}]);
 assert.deepEqual(examPassageStates([{...passages[1],latin:'Roma ardet.'}],records,'doc'),[{position:'Texto B',status:'unregistered'}]);
 assert.deepEqual(examPassageStates([{...passages[1],sourceVersion:'v2'}],records,'doc'),[{position:'Texto B',status:'unregistered'}]);
 assert.deepEqual(examPassageStates(passages,records,undefined).map(p=>p.status),['unregistered','unregistered']);
 const review={...record,status:'delivered',purpose:'repaso',editor:'examinator',passages:[{...passages[0],position:undefined}]};
 const withReview=[...records,['atl-v1:docente:notebook:review',review]];
 assert.deepEqual(examPassageStates(passages,withReview,'doc').map(p=>p.status),['used','used']);
});

test('una revisión entregada debe acreditar documento, revisión y pasajes exactos, no solo el latín de una opción',()=>{
 const revision='11111111-1111-4111-8111-111111111111';
 const full={texto:passages[0].latin,atlBankSource:{id:'caesar'},textoB:{texto:passages[1].latin,atlBankSource:{id:'bridge'}},
   atlArchiveId:'doc',atlArchiveRevision:revision};
 const used={...record,editor:'examinator',deliveryRevision:revision,passages:[passages[1]]};
 assert.equal(matchesExamDelivery(full,used),true);
 assert.equal(matchesExamDelivery({...full,atlArchiveRevision:'22222222-2222-4222-8222-222222222222'},used),false);
 assert.equal(matchesExamDelivery({...full,atlArchiveId:'other'},used),false);
 assert.equal(matchesExamDelivery({...full,textoB:{...full.textoB,atlBankSource:{id:'other'}}},used),false);
 assert.equal(matchesExamDelivery(full,{...used,passages:[passages[1],passages[0]]}),false);
 assert.equal(matchesExamDelivery(full,{...used,deliveryRevision:undefined}),false);
 assert.doesNotThrow(()=>validateTeacherRow(key,used));
 assert.throws(()=>validateTeacherRow(key,{...used,deliveryRevision:'incorrecta'}));
 const [row]=historyRows([[key,used]],[]);
 const updated=historyRecord(row,{...used,mode:'review',status:'delivered'});
 assert.equal(updated.record.deliveryRevision,revision);
 assert.equal(updated.record.editor,'examinator');
 assert.deepEqual(updated.record.passages,[passages[1]]);
 assert.doesNotThrow(()=>validateTeacherRow('atl-v1:docente:notebook:converted',updated.record));
});


test('una preparación realizada sale de Pendientes sin borrar su registro histórico',()=>{
 const prepared={...record,status:'prepared',date:'2026-12-01',recordedAt:'2026-11-30T12:00:00.000Z'};
 const held={...record,status:'held',recordedAt:'2026-12-01T12:00:00.000Z'};
 const records=[[key+'-prep',prepared],[key+'-held',held]];
 const rows=historyRows(records,[{id:'doc',title:'Archivo',mode:'final',passages}]);
 assert.equal(rows.length,2);
 assert.equal(rows[0].fulfilledPreparation,true);
 assert.equal(isHistoryPending(rows[0]),false);
 assert.deepEqual(filterHistoryRows(rows,{status:'pending'}),[]);
 assert.deepEqual(createHistoryFilter(rows)({status:'pending'}),[]);
 assert.deepEqual(filterHistoryRows(rows,{status:'prepared'}),[rows[0]]);
 assert.deepEqual(filterHistoryRows(rows,{status:'used'}),[rows[1]]);
 assert.equal(prepared.status,'prepared');
 assert.equal(Object.hasOwn(prepared,'fulfilledPreparation'),false);
});
test('la preparación solo se completa por usos posteriores de todos sus pasajes y del mismo curso, evaluación y tipo',()=>{
 const prepared={...record,status:'prepared',date:'2026-12-01',recordedAt:'2026-11-30T12:00:00.000Z'};
 const held={...record,status:'held',recordedAt:'2026-12-01T12:00:00.000Z'};
 const prep=[key+'-prep',prepared],a=[key+'-a',{...held,passages:[passages[0]]}],b=[key+'-b',{...held,passages:[passages[1]]}];
 assert.deepEqual([...fulfilledPreparationKeys([prep,a])],[]);
 assert.deepEqual([...fulfilledPreparationKeys([prep,a,b])],[prep[0]]);
 for(const change of [{year:'2027-2028'},{evaluation:'2'},{level:'latin-i'},{type:'partial'},
   {documentId:'other'},{recordedAt:'2026-11-29T12:00:00.000Z'},{date:'2026-11-29'},
   {passages:[passages[0],{...passages[1],sourceVersion:'v2'}]}]){
  assert.deepEqual([...fulfilledPreparationKeys([prep,[key+'-held',{...held,...change}]])],[]);
 }
 const newer={...prepared,recordedAt:'2026-12-02T12:00:00.000Z'};
 assert.deepEqual([...fulfilledPreparationKeys([[key+'-new',newer],a,b])],[]);
});
