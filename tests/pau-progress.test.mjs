import test from 'node:test';
import assert from 'node:assert/strict';
import { readPauProgress, writePauProgress, updatePauProgress, syncProgressProjection, validatePauProgress } from '../app/pau-progress.js';
import { mergeUsages } from '../app/dropbox-plan.js';

const texts = [{id:'a', latin:'Roma est.', selectividad:{year:2025,hecho:true}},
  {id:'b', selectividad:{year:2026}}, {id:'c'}, {id:'model',selectividad:{model:'Modelo orientativo'}}];
function storage() {
  const values = new Map();
  return { getItem:key=>values.get(key)??null, setItem:(key,value)=>values.set(key,value), removeItem:key=>values.delete(key) };
}
test('migrar estado antiguo y reiniciarlo no altera el corpus', () => {
  const s = storage(), original = structuredClone(texts);
  assert.deepEqual(readPauProgress(s,texts), [['a',{done:true}]]);
  writePauProgress(s,updatePauProgress(readPauProgress(s,texts),texts,'a',false));
  assert.deepEqual(readPauProgress(s,texts), [['a',{done:false}]]);
  writePauProgress(s,updatePauProgress(readPauProgress(s,texts),texts,null,true));
  assert.deepEqual(readPauProgress(s,texts), [['a',{done:true}],['b',{done:true}]]);
  assert.deepEqual(texts,original);
  assert.throws(()=>validatePauProgress([['x',{done:'sí'}]]));
});
test('Dropbox proyecta Hecho separado y el estado explícito prevalece sobre una copia antigua', () => {
  const editor = { bank:{corpus:[['current',{corpus:{texts}}]]} };
  assert.deepEqual(syncProgressProjection(editor).progress,[['a',{done:true}]]);
  const projection = syncProgressProjection(editor,[['a',{done:false}]]);
  assert.deepEqual(projection.progress,[['a',{done:false}]]);
  assert.equal(projection.editor.bank.corpus[0][1].corpus.texts[0].selectividad.hecho,undefined);
  assert.equal(editor.bank.corpus[0][1].corpus.texts[0].selectividad.hecho,true);
  const previous = new Map([['a',JSON.stringify({done:true})]]);
  assert.deepEqual(mergeUsages([['a',{done:false}]],[['a',{done:true}],['b',{done:true}]],previous,JSON.stringify),[['a',{done:false}],['b',{done:true}]]);
});

test('una ficha PAU legada admite progreso sin alterar sus metadatos', () => {
  const legacy = [{id:'cv', pauCv:'2006 JUNIO / A'}, {id:'doc', teacherDocx:{nationalPau:true}}, {id:'personal'}];
  const original = structuredClone(legacy);
  assert.deepEqual(updatePauProgress([], legacy, null, true), [['cv',{done:true}],['doc',{done:true}]]);
  assert.deepEqual(legacy,original);
});
