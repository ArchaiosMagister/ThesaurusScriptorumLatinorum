
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectTeacherRecords, localTeacherRecords } from '../app/teacher-records.js';
test('valid records remain readable while malformed raw records remain intact and strict sync refuses partial data',()=>{
  const valid='atl-v1:docente:profile:ok', broken='atl-v1:docente:profile:broken', wrong='atl-v1:docente:exam:wrong';
  const good=JSON.stringify({title:'Ficha',favorite:true,note:''});
  const data={[valid]:good,[broken]:'{bad',[wrong]:'{}',other:'ignored'};
  const storage=Object.assign({},data);
  Object.defineProperty(storage,'getItem',{value:key=>storage[key]??null});
  const result=inspectTeacherRecords(storage);
  assert.deepEqual(result.records,[[valid,JSON.parse(good)]]);
  assert.deepEqual(result.invalid.map(({key,raw})=>[key,raw]),[[wrong,'{}'],[broken,'{bad']]);
  assert.throws(()=>localTeacherRecords(storage),/2 registros docentes dañados/);
  assert.deepEqual({...storage},data);
});
