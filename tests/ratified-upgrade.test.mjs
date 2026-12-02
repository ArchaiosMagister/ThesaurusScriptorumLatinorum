import test from 'node:test';
import assert from 'node:assert/strict';
import { planRatifiedUpgrade, rollbackLocalSeed } from '../scripts/ratified-bank.js';
const empty = () => ({schemaVersion:1,texts:[],tags:[],notebooks:[]});
const row = (id,latin,official=false) => ({id,latin,tagIds:[],bankProvenance:official?'selectividad':'personal',
  ...(official&&{selectividad:{year:2025}})});
test('la ampliación aditiva conserva el corpus, los cuadernos y el historial de reversión',()=>{
  const first=row('first','Roma est.',true), personal=row('personal','Gallia est.'), added=row('new','Aqua est.',true);
  const current={...empty(),texts:[first,personal],notebooks:[{id:'book',textIds:['first','personal']}],
    textRevisions:[{id:'old',text:personal}]};
  const previous={active:true,additions:[first],tags:[],classified:[]};
  const original=structuredClone(current);
  const seed={...empty(),texts:[first,added]};
  const plan=planRatifiedUpgrade(current,empty(),seed,previous);
  assert.deepEqual(plan.additions,[added]);
  assert.deepEqual(plan.corpus.texts,[first,personal,added]);
  assert.deepEqual(plan.corpus.notebooks,current.notebooks);
  assert.deepEqual(plan.corpus.textRevisions,current.textRevisions);
  const journal={...previous,additions:[...previous.additions,...plan.additions]};
  assert.deepEqual(rollbackLocalSeed(plan.corpus,journal,[]),original);
  assert.deepEqual(current,original);
});
test('una colisión oficial o la reintroducción de una ficha retirada detiene la migración',()=>{
  const first=row('first','Roma est.',true), changed={...first,latin:'Roma fuit.'};
  const previous={active:true,additions:[first],tags:[]};
  const current={...empty(),texts:[first]};
  assert.throws(()=>planRatifiedUpgrade(current,empty(),{...empty(),texts:[changed]},previous),/conciliación/);
  assert.throws(()=>planRatifiedUpgrade(empty(),empty(),{...empty(),texts:[first]},previous),/retiradas/);
  assert.deepEqual(current.texts,[first]);
});
test('una modificación personal se conserva y no se toma por evidencia del banco',()=>{
  const personal=row('personal','Roma est.'), changed={...personal,latin:'Roma fuit.'};
  const current={...empty(),texts:[personal]};
  const plan=planRatifiedUpgrade(current,empty(),{...empty(),texts:[changed]}, {active:true,additions:[],tags:[]});
  assert.deepEqual(plan.conflicts,['personal']);
  assert.deepEqual(plan.corpus.texts,[personal]);
});
