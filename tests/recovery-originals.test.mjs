import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeRecoveryOriginals, validateRecoveryOriginal } from '../app/recovery-history.js';

const entry=(suffix,raw,key='atl-v1:docente:profile:repaired')=>{
 const id='00000000-0000-4000-8000-00000000000'+suffix;
 return [id,{id,key,raw,date:'2026-12-13T00:00:00.000Z'}];
};
test('originales dañados: conserva exactamente cadenas brutas y acepta solo orígenes docentes',()=>{
 const [,row]=entry(1,'{bad\u0000\n');
 assert.equal(validateRecoveryOriginal(row),row);
 assert.equal(validateRecoveryOriginal(entry(2,'{broken','atl-v1:examinator.current')[1]).raw,'{broken');
 for(const bad of [{...row,id:'x'},{...row,key:'atl-v1:dropbox:connection'},{...row,key:'unknown'},
  {...row,raw:{}},{...row,date:'bad'},{...row,extra:'x'}])
  assert.throws(()=>validateRecoveryOriginal(bad),/Original docente/);
});
test('el archivo de originales es acumulativo, idempotente y rechaza colisiones',()=>{
 const a=entry(1,'{bad'),b=entry(2,'{}'),c=entry(3,'old');
 assert.deepEqual(mergeRecoveryOriginals([b,a],[c,b]),[a,b,c]);
 assert.deepEqual(mergeRecoveryOriginals([a,b],[]),[a,b]);
 assert.deepEqual(mergeRecoveryOriginals([],[b,a]),[a,b]);
 assert.deepEqual(mergeRecoveryOriginals([a],[a]),[a]);
 assert.throws(()=>mergeRecoveryOriginals([a],[[a[0],{...a[1],raw:'other'}]]),/incompatibles/);
 assert.throws(()=>mergeRecoveryOriginals([],[[b[0],a[1]]]),/incoherente/);
 assert.equal(a[1].raw,'{bad');
});
