import test from 'node:test';
import assert from 'node:assert/strict';
import { absent, present, uncertain, unaudited, evaluatePlacement, sha256, validateRatifiedPackage } from '../scripts/ratified-data.js';
import { verifyProductionBank } from '../scripts/verify-production-bank.mjs';

import { fixture } from './production-bank-fixture.mjs';
test('valida por separado una entrega de producción sellada y demuestra la cobertura sin verso', async()=>{
  const {bundle,seal,bytes}=await fixture();
  const data=await validateRatifiedPackage(bundle,seal);
  assert.equal(data.productionCertified,true);
  assert.equal(data.concepts.size,87);
  await assert.rejects(validateRatifiedPackage(bundle),/entrega ratificada de pruebas/);
  const report=await verifyProductionBank(bytes,seal);
  assert.deepEqual(report.coverage,{withoutPau:0,withPau:57});
});
test('rechaza una huella falsa, recuentos ajenos y un banco provisional',async()=>{
  const {bundle,seal,bytes}=await fixture();
  await assert.rejects(verifyProductionBank(bytes,{...seal,packageSha256:'b'.repeat(64)}),/huella/);
  await assert.rejects(validateRatifiedPackage(bundle,{...seal,counts:{...seal.counts,evidence:4}}),/Recuentos/);
  bundle.productionCertified=false;
  await assert.rejects(validateRatifiedPackage(bundle,seal),/certificación/);
});
test('rechaza modelos orientativos, datos personales y cuadernos en una entrega pública',async()=>{
  const {bundle,seal}=await fixture();
  const text=bundle.exchange.bank.payload.corpus.texts[0];
  text.selectividad.model='Modelo orientativo';
  await assert.rejects(validateRatifiedPackage(bundle,seal),/Fuente no autorizada/);
  text.selectividad.model='Examen oficial';
  text.bankProvenance='personal';
  await assert.rejects(validateRatifiedPackage(bundle,seal),/Fuente no autorizada/);
  text.bankProvenance='selectividad';
  bundle.exchange.bank.payload.corpus.notebooks.push({id:'privado'});
  await assert.rejects(validateRatifiedPackage(bundle,seal),/cuadernos/);
});
test('rechaza indeterminaciones, ausencia sin revisión y anclas tipográficas inválidas',async()=>{
  const {bundle,seal}=await fixture();
  const annotation=bundle.exchange.annotations[0];
  const id='numeral';
  annotation.featureStates[id]={state:uncertain,evidence:{}};
  await assert.rejects(validateRatifiedPackage(bundle,seal),/Estado no cerrado/);
  annotation.featureStates[id]={state:absent};
  await assert.rejects(validateRatifiedPackage(bundle,seal),/Ausencia sin revisión/);
  annotation.featureStates[id]={state:absent,reviewRef:'synthetic-review'};
  bundle.exchange.bank.payload.corpus.texts[0].facsimileBold=[{startUtf16:0,endUtf16:6,exact:'Otro'}];
  await assert.rejects(validateRatifiedPackage(bundle,seal),/Ancla UTF-16/);
});
test('D26 mantiene el veto pendiente y no se admite una lectura indeterminada',async()=>{
  const {bundle,seal}=await fixture();
  const a=bundle.exchange.annotations[0];
  a.profile.imperativeD26=uncertain;
  await assert.rejects(validateRatifiedPackage(bundle,seal),/D26 sin revisión/);
  a.profile.imperativeD26=present;
  bundle.matrix.rows[0].slots=bundle.matrix.rows[0].slots.map(s=>evaluatePlacement(a,bundle.catalogue.concepts,s.slot));
  seal.counts.blockedD26=1;
  const data=await validateRatifiedPackage(bundle,seal);
  assert.ok(data.placements.get(a.id).every(s=>s.status==='bloqueado'));
  const bytes=new TextEncoder().encode(JSON.stringify(bundle));
  seal.packageSha256=await sha256(bytes);
  await assert.rejects(verifyProductionBank(bytes,seal),/Cobertura curricular insuficiente/);
});
