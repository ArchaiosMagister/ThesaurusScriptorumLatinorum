import test from 'node:test';
import assert from 'node:assert/strict';
import {r29DocumentaryRows,applyR29DocumentaryCorrection,assertR29DocumentaryCoverage} from '../scripts/r29-documentary.js';
test('cotejo R29: censo exacto, anclas UTF-16 y corrección idempotente',()=>{
 assert.equal(r29DocumentaryRows.length,30);
 assert.equal(new Set(r29DocumentaryRows.map(r=>r[0])).size,30);
 assert.equal(r29DocumentaryRows.reduce((n,r)=>n+r[4].length,0),89);
 assert.equal(r29DocumentaryRows.reduce((n,r)=>n+r[5].length,0),9);
 for(const [id,hash,pdf,page,bold,underlines] of r29DocumentaryRows){
  assert.match(hash,/^[a-f0-9]{64}$/);assert.match(pdf,/^[a-f0-9]{64}$/);assert.ok(page>=1);
  const a=[...bold,...underlines],chars=Array(Math.max(0,...a.map(x=>x[2]))).fill(' ');
  for(const [exact,start,end] of a){assert.equal(end-start,exact.length);chars.splice(start,end-start,...exact);}
  const text={id,latin:chars.join(''),source:{},teacherDocx:{underlines:[],warnings:['nota previa']}};
  const data={r29Scope:'public-pau',hashes:new Map([[id,hash]]),annotations:new Map([[id,{PAU:true}]])};
  const before=structuredClone(text);const next=applyR29DocumentaryCorrection(data,text);
  assert.deepEqual(text,before);assert.equal(next.latin,text.latin);
  assert.deepEqual(applyR29DocumentaryCorrection(data,next),next);
  assert.equal(next.facsimileBold?.length??0,bold.length);assert.equal(next.teacherDocx.underlines.length,underlines.length);
  assert.ok(next.teacherDocx.warnings.includes('nota previa'));
  assert.throws(()=>applyR29DocumentaryCorrection({...data,hashes:new Map()},text),/incompatible/);
  assert.equal(applyR29DocumentaryCorrection({...data,r29Scope:undefined},text),text);
 }
 assert.throws(()=>assertR29DocumentaryCoverage({r29Scope:'local',texts:new Map()}),/Falta/);
});
