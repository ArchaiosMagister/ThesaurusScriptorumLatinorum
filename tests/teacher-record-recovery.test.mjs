
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectTeacherRecords, localTeacherRecords, repairTeacherRecord, validateTeacherRow } from '../app/teacher-records.js';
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

test('repair requires a verified original, rechecks the exact bytes and never changes other records',async()=>{
  const key='atl-v1:docente:profile:broken', other='atl-v1:docente:profile:other';
  const raw='{bad', replacement=JSON.stringify({title:'Ficha',favorite:true,note:''});
  const values=new Map([[key,raw],[other,replacement]]);
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const original={key,raw}, copies=[];
  const preserve=async row=>{copies.push(row);return 'verified';};
  await assert.rejects(repairTeacherRecord(original,'{}',preserve,storage),/inválido/);
  assert.equal(copies.length,0);
  await assert.rejects(repairTeacherRecord(original,replacement,async()=>{throw Error('quota');},storage),/quota/);
  assert.equal(values.get(key),raw);
  await assert.rejects(repairTeacherRecord(original,replacement,async()=>{values.set(key,'newer');return 'verified';},storage),/cambió/);
  assert.equal(values.get(key),'newer');
  values.set(key,raw);
  await assert.rejects(repairTeacherRecord(original,replacement,async()=>null,storage),/verificar/);
  assert.equal(values.get(key),raw);
  assert.equal(await repairTeacherRecord(original,replacement,preserve,storage),'verified');
  assert.deepEqual(copies,[original]);
  assert.equal(values.get(key),replacement);
  assert.equal(values.get(other),replacement);
  await assert.rejects(repairTeacherRecord({key,raw:replacement},replacement,preserve,storage),/ya es válido/);
});
test('teacher search criteria must be a real object, not an empty array or string',()=>{
  const key='atl-v1:docente:search:broken';
  for(const criteria of [[], '', 'x', null])
    assert.throws(()=>validateTeacherRow(key,{title:'Consulta',section:'general',criteria}),/inválido/);
  assert.equal(validateTeacherRow(key,{title:'Consulta',section:'general',criteria:{}}).title,'Consulta');
});
