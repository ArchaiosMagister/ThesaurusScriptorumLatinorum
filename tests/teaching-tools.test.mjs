import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewExam} from '../scripts/teaching-tools.mjs';
import {createHistoryFilter,teachingSummary,historyRows,historyRecord,fulfilledPreparationKeys} from '../app/usage-history-model.js';
import {validateTeacherRow} from '../app/teacher-records.js';

test('La revisión respeta la puntuación impresa y los documentos sin puntos',()=>{
  const E={questionList:s=>s.atlNationalPau?['Traducción']:['Traducción (4p.)','Análisis (4p.)'],
    hasLiterature:s=>!!s.literatura,literatureQuestion:()=> 'Literatura (2p.)'};
  const exam={texto:'Gallia est omnis divisa',prev:[{txt:'do'}],evol:[{w:'aurum'}],pref:['in'],latin:['idem']};
  assert.equal(reviewExam(exam,E).points,8);
  assert.deepEqual(reviewExam({...exam,literatura:{traduccion:'Roma'}},E).issues,[]);
  assert.equal(reviewExam({...exam,atlNationalPau:true},E).points,null);
  assert.ok(reviewExam({...exam,textoB:exam},E).issues.some(i=>i.includes('mismo pasaje')));
});

test('Grupo opcional, entregas separadas y resumen sin preparaciones',()=>{
  const prefix='atl-v1:docente:exam:';
  const base={title:'Galia',recordedAt:'2026-10-10T00:00:00Z',year:'2026-2027',level:'latin-ii',evaluation:'1',documentId:'abc',
    status:'held',date:'2026-10-10',type:'partial',passages:[{latin:'Gallia est omnis divisa'}]};
  validateTeacherRow(prefix+'1',base);
  const records=[[prefix+'1',{...base,group:'A',status:'prepared'}],[prefix+'2',{...base,group:'B'}]];
  assert.equal(fulfilledPreparationKeys(records).size,0);
  const rows=historyRows(records,[]);
  const group=createHistoryFilter(rows)({group:'B'});
  assert.equal(group.length,1);
  const report=teachingSummary(rows,()=>({author:'César',title:'Galia'}));
  assert.deepEqual([...report.keys()],['2026-2027 · Latín II · B']);
  const edited=historyRecord(group[0],{...base,mode:'partial',group:' C '});
  assert.equal(edited.record.group,'C');
  validateTeacherRow(prefix+'2',edited.record);
});
