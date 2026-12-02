import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyCoverage } from '../scripts/verify-webkit-shards.mjs';
import { identities } from '../scripts/webkit-inventory-reporter.mjs';

test('el inventario distingue la misma prueba en distintos perfiles de navegador', () => {
  const ids = identities({allTests:()=>[{id:'ipad:a',title:'Prueba'},{id:'desktop:a',title:'Prueba'}]});
  assert.equal(ids.length,2);
  assert.notEqual(ids[0],ids[1]);
  assert.deepEqual(identities({allTests:()=>[{id:'ipad:a',location:{file:'/different/path/a.spec.mjs'}}]}),[ids[0]]);
  assert.throws(()=>identities({allTests:()=>[{}]}),/sin identificador/);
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
