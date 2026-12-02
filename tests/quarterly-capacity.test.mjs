import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { maxQuarterlyTexts, validateQuarterlyReadingPreferences } from '../scripts/quarterly-readings.js';
import { maxTexts, checkQuarterlyProgram } from '../scripts/quarterly-program.js';

test('la programación y el filtro de autores admiten la ampliación sin perder límites', () => {
  assert.equal(maxTexts, 968);
  assert.equal(maxTexts, maxQuarterlyTexts);
  const program = {version:1, title:'Curso', roles:{}, origins:{personal:true,supplement:true,library:true,selectividad:true},
    rescue:false, terms:[1,2,3].map(n=>({title:'T'+n,count:null,reinforcement:0,blocks:[]}))};
  program.terms[0].count = 968;
  program.terms[0].blocks = [{title:'Bloque',goals:[],count:968}];
  program.terms[0].authors = {mode:'only',ids:Array.from({length:968},(_,i)=>'autor'+i)};
  assert.doesNotThrow(()=>checkQuarterlyProgram(program,new Map(),false));
  program.terms[0].count = 969;
  assert.throws(()=>checkQuarterlyProgram(program,new Map(),false));
  program.terms[0].authors.ids.push('excedente');
  assert.throws(()=>validateQuarterlyReadingPreferences(program));
});
test('la restauración integral usa el mismo límite que el editor', async () => {
  const source = await readFile(new URL('../app/backup-store.js',import.meta.url),'utf8');
  assert.match(source,/rows\.length <= maxQuarterlyTexts/);
  assert.match(source,/j\.retained > maxQuarterlyTexts/);
  assert.match(source,/x <= maxQuarterlyTexts/);
});
