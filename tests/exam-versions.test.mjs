import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveNextExamVersion, examVersionsForRow, retainExamVersions, validateExamVersionArchive, retireExamVersions, visibleExamVersionCount, completedExamIds, archiveExamDelivery, deliveredExamRevision } from '../app/exam-versions-model.js';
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

test('retirar una versión exacta no cambia el documento ni el registro de uso y rechaza selecciones obsoletas',()=>{
 const first=archiveNextExamVersion(null,id,'Examen',A,date);
 const second=archiveNextExamVersion(first,id,'Examen',B,date);
 const local={...archiveNextExamVersion(second,id,'Examen',C,date),usage:B,syncSuppressed:true};
 const visible=examVersionsForRow(local);
 const next=retireExamVersions(local,visible,1);
 assert.deepEqual(examVersionsForRow(next).map(e=>e.snapshot),[C,A]);
 assert.equal(visibleExamVersionCount(next),2);
 assert.deepEqual(next.snapshot,C);
 assert.deepEqual(next.usage,B);
 assert.equal(next.syncSuppressed,true);
 assert.deepEqual(next.versions.map(e=>e.snapshot),[A,B]);
 assert.equal(local.versions[1].retired,undefined);
 assert.throws(()=>retireExamVersions(next,visible,1));
 assert.throws(()=>retireExamVersions(next,examVersionsForRow(next),-1));
 const all=retireExamVersions(next,examVersionsForRow(next));
 assert.deepEqual(examVersionsForRow(all),[]);
 assert.equal(visibleExamVersionCount(all),0);
 assert.deepEqual(all.snapshot,C);
 assert.deepEqual(all.usage,B);
 assert.throws(()=>retireExamVersions(all,[]));
});
test('retiradas de versiones persisten al guardar y restaurar copias anteriores del mismo documento',()=>{
 const first=archiveNextExamVersion(null,id,'Examen',A,date);
 const second=archiveNextExamVersion(first,id,'Examen',B,date);
 const third=archiveNextExamVersion(second,id,'Examen',C,date);
 const removed=retireExamVersions(third,examVersionsForRow(third));
 for(const restored of [retainExamVersions(removed,first),retainExamVersions(removed,second),retainExamVersions(third,removed)]){
  assert.deepEqual(examVersionsForRow(restored),[]);
  assert.equal(visibleExamVersionCount(restored),0);
 }
 const fourthSnapshot={...C,atlArchiveRevision:'44444444-4444-4444-8444-444444444444'};
 const fourth=archiveNextExamVersion(removed,id,'Examen',fourthSnapshot,date);
 assert.deepEqual(examVersionsForRow(fourth).map(e=>e.snapshot),[fourthSnapshot]);
 assert.equal(visibleExamVersionCount(fourth),1);
 const legacy={id,title:'Legado',snapshot:{texto:'Sin fecha ni revisión.'}};
 const legacyRemoved=retireExamVersions(legacy,examVersionsForRow(legacy));
 assert.deepEqual(examVersionsForRow(retainExamVersions(legacyRemoved,legacy)),[]);
 const remote={id,title:'Remoto',snapshot:B,usageOnly:true};
 const combined=retainExamVersions(removed,remote);
 assert.deepEqual(examVersionsForRow(combined),[]);
 assert.deepEqual(combined.usage,B);
 assert.deepEqual(combined.snapshot,C);
});
test('valida las marcas de retirada y no permite marcarlas en referencias reducidas',()=>{
 const first=archiveNextExamVersion(null,id,'Examen',A,date);
 const second=archiveNextExamVersion(first,id,'Examen',B,date);
 assert.throws(()=>validateExamVersionArchive({...first,versionRetired:false}));
 assert.throws(()=>validateExamVersionArchive({...first,usageOnly:true,versionRetired:true}));
 assert.throws(()=>validateExamVersionArchive({...second,versions:[{...second.versions[0],retired:'true'}]}));
 assert.doesNotThrow(()=>validateExamVersionArchive(retireExamVersions(second,examVersionsForRow(second))));
});
test('el filtro docente distingue realizaciones, repasos entregados y preparaciones por identidad exacta',()=>{
 const records=[
  ['atl-v1:docente:exam:a',{documentId:'realizado',status:'held'}],
  ['atl-v1:docente:exam:b',{documentId:'preparado',status:'prepared'}],
  ['atl-v1:docente:notebook:c',{documentId:'repaso',editor:'examinator',status:'delivered'}],
  ['atl-v1:docente:notebook:d',{documentId:'repaso-archivado',editor:'examinator',status:'archived'}],
  ['atl-v1:docente:notebook:e',{documentId:'cuaderno',status:'delivered'}],
  ['atl-v1:docente:reservation:f',{documentId:'reserva',status:'held'}]
 ];
 assert.deepEqual([...completedExamIds(records)],['realizado','repaso','repaso-archivado']);
});

test('una entrega fija el documento completo sin sustituir el archivo de trabajo ni crear versiones visibles',()=>{
 const first=archiveNextExamVersion(null,id,'Examen',A,date);
 const delivery={...B,vocabItems:[{head:'Roma',trad:'Roma',manual:true,on:true}],pref:['praesidium']};
 const saved=archiveExamDelivery(first,id,'Examen',delivery,date);
 assert.deepEqual(saved.snapshot,A);
 assert.deepEqual(examVersionsForRow(saved),examVersionsForRow(first));
 assert.deepEqual(deliveredExamRevision(saved,b),delivery);
 const changed=archiveNextExamVersion(saved,id,'Examen',C,date);
 assert.deepEqual(deliveredExamRevision(changed,b),delivery);
 const removed=retireExamVersions(changed,examVersionsForRow(changed));
 assert.deepEqual(examVersionsForRow(removed),[]);
 assert.deepEqual(deliveredExamRevision(removed,b),delivery);
 const restored=retainExamVersions(removed,first);
 assert.deepEqual(deliveredExamRevision(restored,b),delivery);
 assert.equal(visibleExamVersionCount(restored),0);
 assert.throws(()=>archiveExamDelivery(saved,id,'Examen',delivery,date));
});
test('la primera entrega guarda una base local oculta y una referencia remota no se sustituye',()=>{
 const first=archiveExamDelivery(null,id,'Examen',A,date);
 assert.deepEqual(examVersionsForRow(first),[]);
 assert.deepEqual(deliveredExamRevision(first,a),A);
 const second=archiveNextExamVersion(first,id,'Examen',B,date);
 assert.deepEqual(examVersionsForRow(second).map(e=>e.snapshot),[B]);
 assert.deepEqual(deliveredExamRevision(second,a),A);
 const reduced={id,title:'Remoto',snapshot:C,usageOnly:true,syncSuppressed:true};
 const local=archiveExamDelivery(reduced,id,'Examen',A,date);
 assert.equal(local.syncSuppressed,true);
 assert.deepEqual(local.usage,C);
 assert.deepEqual(local.snapshot,A);
 assert.equal(local.usageOnly,false);
 assert.equal(deliveredExamRevision(local,c),undefined);
 assert.equal(deliveredExamRevision(reduced,c),undefined);
 assert.deepEqual(deliveredExamRevision(local,a),A);
});
