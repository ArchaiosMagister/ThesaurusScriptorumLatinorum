import test from 'node:test';
import assert from 'node:assert/strict';
import { identities, verifyCoverage } from '../scripts/verify-webkit-shards.mjs';

test('el inventario distingue la misma prueba en distintos perfiles de navegador', () => {
  const ids = identities({suites:[{suites:[{specs:[{file:'a.spec.mjs',line:1,column:1,title:'Prueba',tests:[{projectName:'iPad'},{projectName:'escritorio'}]}]}]}]});
  assert.equal(ids.length,2);
  assert.notEqual(ids[0],ids[1]);
});
test('acepta una partición exacta', () => {
  assert.deepEqual(verifyCoverage(['a','b','c'],{prioritarias:['a'],resto:['b','c']}),{total:3,groups:{prioritarias:1,resto:2}});
});
test('rechaza omisiones, duplicados, grupos vacíos y pruebas ajenas', () => {
  assert.throws(()=>verifyCoverage(['a','b'],{g:['a']}),/omitidas/);
  assert.throws(()=>verifyCoverage(['a','b'],{g:['a'],h:['a','b']}),/duplicada/);
  assert.throws(()=>verifyCoverage(['a'],{g:[]}),/vacío/);
  assert.throws(()=>verifyCoverage(['a'],{g:['b']}),/ajena/);
});
