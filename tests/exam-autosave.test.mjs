import test from 'node:test';
import assert from 'node:assert/strict';
import { createExamAutosave, integrateExamAutosave } from '../scripts/exam-autosave.mjs';
import { readFile } from 'node:fs/promises';

function session(read,write) {
  return createExamAutosave({read,lock:work=>work({current:read(),write})});
}

test('a clean stale session never overwrites a newer document; a dirty one reports conflict', async () => {
  let disk = JSON.stringify({texto:'Original'}), writes = 0;
  const open = () => session(()=>disk,raw=>{writes++;disk=raw;});
  const a=open(), b=open();
  await a.start(); await b.start();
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
  const state=session(()=>disk,raw=>{if(fail)throw Error('quota');disk=raw;});
  await state.start();
  assert.equal(await state.save({texto:'Uno'}),'error');
  fail=false;
  assert.equal(await state.save({texto:'Uno'}),'saved');
  disk=JSON.stringify({texto:'Dos'});
  assert.equal(await state.save({texto:'Tres'}),'conflict');
  const late=session(()=>disk,()=>{throw Error('must not write');});
  await late.start();disk=JSON.stringify({texto:'Cuatro'});
  assert.equal(await late.save({texto:'Dos'}),'conflict');
});
test('a late localStorage read cannot win after another window commits', async () => {
  const original=JSON.stringify({texto:'Original'});
  let revision='original', stale=false;
  const state=createExamAutosave({read:()=>original,lock:work=>work({
    current:original,revision,stale,write:()=>assert.fail('stale tab must not write'),
  })});
  await state.start();
  revision='newer';
  assert.equal(await state.save({texto:'Edición independiente'}),'conflict');
  // A tab can open just as the revision changes, while it still sees the previous value.
  stale=true;
  await state.start();
  assert.equal(await state.save({texto:'Edición independiente'}),'conflict');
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
  const state=session(()=>raw,value=>{writes++;raw=value;});
  await state.start();assert.equal(state.original(),'{bad');state.protect();
  assert.equal(await state.save({texto:'Nuevo'}),'protected');assert.equal(raw,'{bad');assert.equal(writes,0);
  state.release();raw='external';
  assert.equal(await state.save({texto:'Nuevo'}),'conflict');assert.equal(raw,'external');
});

test('undo verification checks the persisted revision even when the editor is clean',async()=>{
 let raw=JSON.stringify({texto:'Original'}),revision='one',stale=false;
 const state=createExamAutosave({read:()=>raw,lock:work=>work({current:raw,revision,stale,write:()=>assert.fail('read only')})});
 await state.start();state.markClean({texto:'Original'});
 assert.equal(await state.verify({texto:'Original'}),true);
 assert.equal(await state.verify({texto:'Dirty'}),false);
 revision='two';
 assert.equal(await state.verify({texto:'Original'}),false);
 revision='one';stale=true;
 assert.equal(await state.verify({texto:'Original'}),false);
 stale=false;state.protect();
 assert.equal(await state.verify({texto:'Original'}),false);
});
