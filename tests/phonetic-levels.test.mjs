import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { phoneticProfile } from '../scripts/phonetic-profile.mjs';
const path=file=>new URL('../dist/modulos/'+file,import.meta.url);
const available=existsSync(path('academic/teacher-bank.js'));
test('La dificultad depende de la voz castellana',()=>{
 const classify=phoneticProfile();
 const row={castellano:'ojo',normas:['N01','N16','N20']};
 assert.deepEqual(classify(row).normas,['N01','N20']);
 assert.equal(classify(row).dificultad,'F');
 assert.equal(classify({castellano:'céfiro',normas:['N10']}).dificultad,'D');
 assert.equal(classify({castellano:'sin clasificar',normas:['N01']}).dificultad,'D');
 assert.equal(classify({castellano:'leal',normas:['N03']}).dificultad,'M');
 assert.deepEqual(classify({castellano:'milagro',normas:['N01','N11','N16','N17']}).normas,['N01','N21']);
});
test('Examinator y Cuadernos coinciden en los niveles de fábrica',{skip:!available},async()=>{
 const context=vm.createContext({M:{shuffle:a=>a,fold:a=>a.toLowerCase()}});
 context.window=context;
 const run=file=>vm.runInContext(readFileSync(path(file),'utf8'),context);
 for(const file of ['academic/teacher-bank.js','examinator/js/bancos-datos.js','examinator/js/bancos-loader.js','examinator/js/atl-exam-filters.js','examinator/js/atl-exam-propose.js'])run(file);
 context.M.lists=context.EXACADEMIC_BANKS;
 const f=context.M.LexicalFilters;
 const { createOfflineTeacherBankV1 }=await import(path('cuaderno-integrado/core/academic-teacher-bank.js'));
 const { notebookLevels }=await import(path('shared/personal-academic.js'));
 const bank=createOfflineTeacherBankV1().bank;
 assert.equal(f.normas.length,21);
 assert.equal(f.evolCandidates({}).length,547);
 assert.ok(f.normasSeleccionadas({evolNormas:['N20']}).has('N21'));
 assert.ok(!f.normasSeleccionadas({evolNormas:['N20'],evolVersion:21}).has('N21'));
 for(const codes of ['F','M','D','FM','FMD','']){
  notebookLevels().clear();
  for(const code of codes)notebookLevels().add(code);
  const state={evolLevels:[...codes]};
  const words=new Set(f.evolCandidates(state).map(x=>x.w));
  assert.deepEqual(words,new Set(bank.verified('phonetics').map(x=>x.value)));
  assert.equal(context.M.Propose.evol(state),!!codes);
  if(codes){
   context.M.Propose.evolOne(state,0);
   assert.equal(new Set(state.evol.map(e=>e.w)).size,4);
   assert.ok(state.evol.every(e=>words.has(e.w)));
  }
 }
});
