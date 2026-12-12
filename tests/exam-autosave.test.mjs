import test from 'node:test';
import assert from 'node:assert/strict';
import { createExamAutosave, integrateExamAutosave } from '../scripts/exam-autosave.mjs';
import { readFile } from 'node:fs/promises';

test('a clean stale session never overwrites a newer document; a dirty one reports conflict', async () => {
  let disk = JSON.stringify({texto:'Original'}), writes = 0;
  const session = () => createExamAutosave({lock:work=>work(),read:()=>disk,write:raw=>{writes++;disk=raw;}});
  const a=session(), b=session();
  a.start(); b.start();
  assert.equal(await a.save({texto:'Original'}),'unchanged');
  assert.equal(await b.save({texto:'Original'}),'unchanged');
  assert.equal(await a.save({texto:'Nuevo'}),'saved');
  assert.equal(await b.save({texto:'Original'}),'unchanged');
  assert.equal(await b.save({texto:'Edición independiente'}),'conflict');
  assert.equal(JSON.parse(disk).texto,'Nuevo');
  assert.equal(writes,1);
});
test('failed writes do not advance the baseline; storage changes before first save are protected', async () => {
  let disk=null, fail=true;
  const state=createExamAutosave({lock:work=>work(),read:()=>disk,write:raw=>{if(fail)throw Error('quota');disk=raw;}});
  state.start();
  assert.equal(await state.save({texto:'Uno'}),'error');
  fail=false;
  assert.equal(await state.save({texto:'Uno'}),'saved');
  disk=JSON.stringify({texto:'Dos'});
  assert.equal(await state.save({texto:'Tres'}),'conflict');
  const late=createExamAutosave({lock:work=>work(),read:()=>disk,write:()=>{throw Error('must not write');}});
  late.start();disk=JSON.stringify({texto:'Cuatro'});
  assert.equal(await late.save({texto:'Dos'}),'conflict');
});
test('the source patch targets the original editor exactly once', async () => {
  const source=await readFile(new URL('../vendor/examinator/js/exam.js',import.meta.url),'utf8');
  const integrated=integrateExamAutosave(source);
  assert.match(integrated,/M\.atlStartAutosave/);
  assert.match(integrated,/const result = await autosave\.save\(M\.S\)/);
  assert.doesNotMatch(integrated,/const saved = M\.store\.set\('current', M\.S\)/);
});

test('damaged draft protection keeps exact bytes and does not advance the baseline',async()=>{
  let raw='{bad',writes=0;
  const state=createExamAutosave({lock:work=>work(),read:()=>raw,write:value=>{writes++;raw=value;}});
  state.start();assert.equal(state.original(),'{bad');state.protect();
  assert.equal(await state.save({texto:'Nuevo'}),'protected');assert.equal(raw,'{bad');assert.equal(writes,0);
  state.release();raw='external';
  assert.equal(await state.save({texto:'Nuevo'}),'conflict');assert.equal(raw,'external');
});