import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {unpackCollatinus,loadMotor} from '../scripts/scrinium-lexico/verb-audit.mjs';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const sandbox={};
vm.runInNewContext(await read('dist/modulos/shared/scrinium-lexico/verb-headwords.js'),sandbox);
const X=loadMotor(await read('vendor/examinator/js/motor.js'),unpackCollatinus(await read('vendor/examinator/js/datos.js')));
const core=X.lat('/app/data'),api=sandbox.ScriniumVerbHeads;
const plain=s=>s.normalize('NFD').replace(/\p{M}/gu,'');
test('real motor: canonical dictionary cases and complete reversible format',()=>{
 for(const [key,want] of Object.entries({mitto:'mitto, misi, missum (3ª)',capio:'capio, cepi, captum (mx.)',sum:'sum, fui – (irr.)',proficiscor:'proficiscor, profectus sum (3ª)',influo:'influo, influxi, influxum (3ª)'})){
   const l=core.lemmes.get(key),head=X.enunciado(l,'ninguna');
   const row={head,lid:l.uid};
   assert.equal(plain(api.examHead({qty:'ninguna',vocabularyHeadwordMode:'dictionary'},row)),want,key);
   assert.equal(api.examHead({qty:'ninguna',vocabularyHeadwordMode:'complete'},row),head,key);
 }
});
test('both editors and exports use same registry and offline cache',async()=>{
 for(const p of ['dist/modulos/examinator/js/atl-exam-editor.js','dist/modulos/cuaderno-integrado/ui/atl-edition.js']){
  const s=await read(p);
  assert.match(s,/atl-verb-switch|makeSwitch/);
  assert.match(s,/vocabularyHeadwordMode/);
 }
 assert.match(await read('dist/modulos/cuaderno-integrado/export/notebook-documents.js'),/ScriniumVerbHeads\.headRuns/);
 assert.match(await read('dist/modulos/examinator/js/render.js'),/ScriniumVerbHeads\.headRuns/);
 assert.match(await read('dist/sw.js'),/verb-headwords\.js/);
});
