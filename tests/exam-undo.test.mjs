import test from 'node:test';
import assert from 'node:assert/strict';
import { createExamUndoHistory } from '../scripts/exam-undo-model.mjs';
import { validateExamStructure } from '../app/exam-file-validation.js';
const passage=texto=>({texto,textAnalyzed:texto,titulo:'Título',tokens:[],subr:[],vocabItems:[],prev:[]});
const exam=()=>({...passage('Roma est.'),textoB:passage('Gallia est.'),literatura:{texto:'Liber.'},
  fuente:'Palatino Linotype',tamano:10.5,atlArchiveId:'archivo',atlArchiveRevision:'1d79c676-202b-4dd4-a335-adef9c4901b0'});
function move(history,state,scope,direction){
 const proposal=history.prepare(state,scope,direction);
 assert.ok(proposal);
 validateExamStructure(proposal.next);
 return history.commit(state,proposal);
}
test('A, B, formato y literatura conservan sus propios pasos y la revisión archivada',()=>{
 let state=exam();const h=createExamUndoHistory();h.reset(state);
 state.titulo='Título A nuevo';h.observe(state);
 state.textoB.titulo='Título B nuevo';h.observe(state);
 state.fuente='Georgia';state.literatura.texto='Liber novus.';h.observe(state);
 const B=state.textoB,L=state.literatura;
 state=move(h,state,'a','undo');
 assert.equal(state.titulo,'Título');assert.equal(state.textoB,B);assert.equal(state.literatura,L);assert.equal(state.fuente,'Georgia');
 state=move(h,state,'b','undo');assert.equal(state.textoB.titulo,'Título');
 state=move(h,state,'document','undo');assert.equal(state.fuente,'Palatino Linotype');
 state=move(h,state,'literature','undo');assert.equal(state.literatura.texto,'Liber.');
 state=move(h,state,'a','redo');assert.equal(state.titulo,'Título A nuevo');
 assert.equal(state.atlArchiveId,'archivo');assert.equal(state.atlArchiveRevision,exam().atlArchiveRevision);
 assert.equal(h.counts('b').redo,1);
});
test('un análisis pendiente se reúne con su edición y no se recuperan tokens de otro texto',()=>{
 let state=exam();const h=createExamUndoHistory();h.reset(state);
 state.texto='Roma fuit.';h.observe(state);
 assert.equal(h.counts('a').undo,0);assert.equal(h.counts('a').pending,true);
 assert.equal(h.prepare(state,'a','undo'),null);
 state.textoB.titulo='B durante análisis';h.observe(state);
 state.textAnalyzed=state.texto;h.observe(state,{defer:['a']});
 assert.equal(h.counts('a').undo,0);
 h.observe(state);assert.equal(h.counts('a').undo,1);
 state=move(h,state,'a','undo');
 assert.equal(state.texto,'Roma est.');assert.equal(state.textAnalyzed,state.texto);
 assert.equal(state.textoB.titulo,'B durante análisis');
 state=move(h,state,'a','redo');assert.equal(state.texto,'Roma fuit.');
});
test('la retirada de B estable se puede deshacer; la retirada durante análisis no recupera un estado antiguo',()=>{
 let state=exam();const h=createExamUndoHistory();h.reset(state);
 const original=JSON.stringify(state.textoB);
 delete state.textoB;h.observe(state);state=move(h,state,'b','undo');
 assert.equal(JSON.stringify(state.textoB),original);
 state=move(h,state,'b','redo');assert.equal(state.textoB,undefined);
 state=move(h,state,'b','undo');state.textoB.texto='Pendiente.';h.observe(state);
 delete state.textoB;h.observe(state);assert.equal(h.counts('b').undo,0);
});
test('coalescencia de escritura, nuevas ramas, límites y frontera de documento',()=>{
 let state=exam();const h=createExamUndoHistory({maxSteps:2});h.reset(state);
 state.titulo='a';h.observe(state,{group:{id:1,at:0}});
 state.titulo='ab';h.observe(state,{group:{id:1,at:100}});
 assert.equal(h.counts('a').undo,1);
 state=move(h,state,'a','undo');assert.equal(state.titulo,'Título');
 state=move(h,state,'a','redo');assert.equal(state.titulo,'ab');
 for(const title of ['c','d','e']){state.titulo=title;h.observe(state);}
 assert.equal(h.counts('a').undo,2);
 state=move(h,state,'a','undo');state.titulo='f';h.observe(state);
 assert.equal(h.counts('a').redo,0);
 h.reset(exam());assert.equal(h.counts('a').undo,0);
 const limited=createExamUndoHistory({maxChars:30});limited.reset(state);assert.equal(limited.counts('a').oversize,true);
});
test('rechaza una propuesta obsoleta incluso si cambió otro ámbito',()=>{
 const state=exam();const h=createExamUndoHistory();h.reset(state);
 state.titulo='Nuevo';h.observe(state);
 const proposal=h.prepare(state,'a','undo');
 state.textoB.titulo='Otra edición';
 assert.throws(()=>h.commit(state,proposal),/cambió/);
 assert.equal(state.titulo,'Nuevo');assert.equal(state.textoB.titulo,'Otra edición');
 h.observe(state);assert.equal(h.counts('a').undo,1);assert.equal(h.counts('b').undo,1);
});
