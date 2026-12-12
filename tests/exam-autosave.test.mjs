import test from 'node:test';
import assert from 'node:assert/strict';
import { createExamAutosave, integrateExamAutosave } from '../scripts/exam-autosave.mjs';
import { readFile } from 'node:fs/promises';

test('a clean stale session never overwrites a newer document; a dirty one reports conflict', () => {
  let disk = JSON.stringify({texto:'Original'}), writes = 0;
  const session = () => createExamAutosave({read:()=>disk,write:exam=>{writes++;disk=JSON.stringify(exam);return true;}});
  const a=session(), b=session();
  a.start(); b.start();
  assert.equal(a.save({texto:'Original'}),'unchanged');
  assert.equal(b.save({texto:'Original'}),'unchanged');
  assert.equal(a.save({texto:'Nuevo'}),'saved');
  assert.equal(b.save({texto:'Original'}),'unchanged');
  assert.equal(b.save({texto:'Edición independiente'}),'conflict');
  assert.equal(JSON.parse(disk).texto,'Nuevo');
  assert.equal(writes,1);
});
test('failed writes do not advance the baseline; storage changes before first save are protected', () => {
  let disk=null, fail=true;
  const state=createExamAutosave({read:()=>disk,write:exam=>{if(fail)return false;disk=JSON.stringify(exam);return true;}});
  state.start();
  assert.equal(state.save({texto:'Uno'}),'error');
  fail=false;
  assert.equal(state.save({texto:'Uno'}),'saved');
  disk=JSON.stringify({texto:'Dos'});
  assert.equal(state.save({texto:'Tres'}),'conflict');
  const late=createExamAutosave({read:()=>disk,write:()=>{throw Error('must not write');}});
  late.start();disk=JSON.stringify({texto:'Cuatro'});
  assert.equal(late.save({texto:'Dos'}),'conflict');
});
test('the source patch targets the original editor exactly once', async () => {
  const source=await readFile(new URL('../vendor/examinator/js/exam.js',import.meta.url),'utf8');
  const integrated=integrateExamAutosave(source);
  assert.match(integrated,/M\.atlStartAutosave/);
  assert.match(integrated,/const result = autosave\.save\(M\.S\)/);
  assert.doesNotMatch(integrated,/const saved = M\.store\.set\('current', M\.S\)/);
});

test('damaged draft protection keeps exact bytes and does not advance the baseline',()=>{
  let raw='{bad',writes=0;
  const state=createExamAutosave({read:()=>raw,write:doc=>{writes++;raw=JSON.stringify(doc);return true;}});
  state.start();assert.equal(state.original(),'{bad');state.protect();
  assert.equal(state.save({texto:'Nuevo'}),'protected');assert.equal(raw,'{bad');assert.equal(writes,0);
  state.release();raw='external';
  assert.equal(state.save({texto:'Nuevo'}),'conflict');assert.equal(raw,'external');
});