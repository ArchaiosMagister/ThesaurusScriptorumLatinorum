import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveNextExamVersion, examVersionsForRow, retainExamVersions, validateExamVersionArchive } from '../app/exam-versions-model.js';
const id='exam',a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',c='33333333-3333-4333-8333-333333333333';
const date='2026-12-13T21:00:00.000Z';
const snapshot=(texto,rev)=>({texto,titulo:'Examen',atlArchiveId:id,...(rev&&{atlArchiveRevision:rev}),textoB:{texto:'B conserva su texto.'},literatura:{texto:'Liber.'}});
const A=snapshot('Roma est.',a),B=snapshot('Roma fuit.',b),C=snapshot('Roma manet.',c);
test('el guardado conserva revisiones completas e identidad sin inventar fechas antiguas',()=>{
 const legacy={id,title:'Examen',snapshot:A};
 const second=archiveNextExamVersion(legacy,id,'Examen',B,date);
 const third=archiveNextExamVersion(second,id,'Examen',C,date);
 assert.deepEqual(third.versions.map(e=>e.snapshot),[A,B]);
 assert.equal(third.versions[0].savedAt,null);
 assert.equal(third.savedAt,date);
 assert.deepEqual(examVersionsForRow(third).map(e=>[e.current,e.snapshot]),[[true,C],[false,B],[false,A]]);
 assert.equal(legacy.versions,undefined);
});
test('recuperar una copia anterior del mismo documento mantiene todas las versiones posteriores',()=>{
 const first=archiveNextExamVersion(null,id,'Examen',A,date);
 const second=archiveNextExamVersion(first,id,'Examen',B,date);
 const third=archiveNextExamVersion(second,id,'Examen',C,date);
 const restored=retainExamVersions(third,first);
 assert.deepEqual(restored.snapshot,A);
 assert.deepEqual(restored.versions.map(e=>e.snapshot),[B,C]);
 assert.deepEqual(retainExamVersions(third,restored),restored);
 const again=archiveNextExamVersion(restored,id,'Examen',{...A,atlArchiveRevision:'44444444-4444-4444-8444-444444444444'},date);
 assert.deepEqual(again.versions.map(e=>e.snapshot),[B,C,A]);
});
test('las referencias reducidas no son versiones, ni destruyen una copia local completa',()=>{
 const first=archiveNextExamVersion(null,id,'Examen',A,date);
 const local=archiveNextExamVersion(first,id,'Examen',B,date);
 const reduced={id,title:'Remoto',snapshot:{texto:'Otro texto',atlArchiveId:id,atlArchiveRevision:c},usageOnly:true,syncSuppressed:true};
 const restored=retainExamVersions(local,reduced);
 assert.deepEqual(restored.snapshot,B);
 assert.deepEqual(restored.versions,local.versions);
 assert.deepEqual(restored.usage,reduced.snapshot);
 assert.equal(restored.syncSuppressed,true);
 assert.deepEqual(examVersionsForRow(reduced),[]);
});
test('rechaza versiones forjadas o repetidas y colisiones de revisión',()=>{
 const first=archiveNextExamVersion(null,id,'Examen',A,date);
 const second=archiveNextExamVersion(first,id,'Examen',B,date);
 for(const entry of [{...second.versions[0],savedAt:'inválida'},
   {...second.versions[0],snapshot:{...A,atlArchiveId:'otro'}},
   {...second.versions[0],snapshot:B}])
   assert.throws(()=>validateExamVersionArchive({...second,versions:[entry]}));
 assert.throws(()=>validateExamVersionArchive({...second,versions:[second.versions[0],second.versions[0]]}));
 assert.throws(()=>retainExamVersions(second,{...first,snapshot:{...A,texto:'Manipulado'}}));
});
