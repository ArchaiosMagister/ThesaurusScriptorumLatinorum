import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { maxQuarterlyTexts, validateQuarterlyReadingPreferences } from '../scripts/quarterly-readings.js';
import { maxTexts, checkQuarterlyProgram } from '../scripts/quarterly-program.js';
import { assertRatifiedJournalCompatibility } from '../scripts/ratified-bank.js';

test('la programación y el filtro de autores admiten la ampliación sin perder límites', () => {
  assert.equal(maxTexts, 10000);
  assert.equal(maxTexts, maxQuarterlyTexts);
  const program = {version:1, title:'Curso', roles:{}, origins:{personal:true,supplement:true,library:true,selectividad:true},
    rescue:false, terms:[1,2,3].map(n=>({title:'T'+n,count:null,reinforcement:0,blocks:[]}))};
  program.terms[0].count = 10000;
  program.terms[0].blocks = [{title:'Bloque',goals:[],count:10000}];
  program.terms[0].authors = {mode:'only',ids:Array.from({length:10000},(_,i)=>'autor'+i)};
  assert.doesNotThrow(()=>checkQuarterlyProgram(program,new Map(),false));
  program.terms[0].count = 10001;
  assert.throws(()=>checkQuarterlyProgram(program,new Map(),false));
  program.terms[0].authors.ids.push('excedente');
  assert.throws(()=>validateQuarterlyReadingPreferences(program));
});
test('la restauración de la programación conserva el límite del editor', async () => {
  const source = await readFile(new URL('../app/backup-store.js',import.meta.url),'utf8');
  assert.match(source,/x <= maxQuarterlyTexts/);
});

test('una huella diferente no se confunde con un banco ya instalado', () => {
  const prior = {active:true,releaseSha256:'a'.repeat(64),provenanceSchema:1};
  const original = structuredClone(prior);
  assert.throws(()=>assertRatifiedJournalCompatibility(prior,'b'.repeat(64)),/migración verificada/);
  assert.deepEqual(prior,original);
  assert.doesNotThrow(()=>assertRatifiedJournalCompatibility(prior,prior.releaseSha256));
  assert.doesNotThrow(()=>assertRatifiedJournalCompatibility({...prior,active:false},'b'.repeat(64)));
  assert.doesNotThrow(()=>assertRatifiedJournalCompatibility(undefined,'b'.repeat(64)));
});
