import test from 'node:test';
import assert from 'node:assert/strict';
import {projectR29} from '../scripts/r29-projection.mjs';
import {projectAuditedTags} from '../scripts/ratified-bank.js';
import {evaluatePlacement,absent} from '../scripts/ratified-data.js';
test('la proyección R29 rechaza datos no sellados y alcances ambiguos',async()=>{
  await assert.rejects(projectR29(new TextEncoder().encode('{}'),'local'),/huella/);
  await assert.rejects(projectR29(new Uint8Array(),'public'),/alcance/);
});
test('las etiquetas ratificadas sustituyen las gramaticales antiguas solo en la vista y con latín idéntico',()=>{
  const text={id:'a',latin:'Roma est.',tagIds:['gram.relativo','gram.ratified.old','custom.own']};
  const canonical={id:'a',latin:text.latin,tagIds:['gram.ratified.new']};
  assert.deepEqual(projectAuditedTags(text,canonical).tagIds,['custom.own','gram.ratified.new']);
  assert.deepEqual(text.tagIds,['gram.relativo','gram.ratified.old','custom.own']);
  assert.deepEqual(projectAuditedTags({...text,latin:'Roma fuit.'},canonical).tagIds,['gram.relativo','custom.own']);
});
test('el veto preventivo de futuro no depende de la presencia morfológica de futuro',()=>{
  const a={profile:{imperativeD26:absent,precautionaryBlockers:['VETO_PREVENTIVO_FUTURO']},featureStates:{}};
  const v=evaluatePlacement(a,[],[3,4]);
  assert.equal(v.status,'bloqueado');
  assert.deepEqual(v.otherBlockers,['VETO_PREVENTIVO_FUTURO']);
});
