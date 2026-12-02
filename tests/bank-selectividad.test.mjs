import assert from 'node:assert/strict';
import test from 'node:test';
import { compareSelectividadYear, matchesSelectividad, selectividadLabel, selectividadMetadata, unknownSelectividad } from '../scripts/bank-curriculum.js';

const own = { origin: { kind: 'own' } };

test('la clasificación de Selectividad lee ambos formatos y conserva el registro original', () => {
  assert.equal(selectividadMetadata(own), null);
  const historical = Object.freeze({ ...own, teacherDocx: Object.freeze({ pauCv: '2006 SEPTIEMBRE / B' }) });
  assert.equal(selectividadLabel(historical), 'Selectividad · 2006 · Extraordinaria (septiembre) · Opción B · Comunidad Valenciana');
  assert.equal(matchesSelectividad(historical, '2006', 'Comunidad Valenciana', true), true);
  assert.equal(matchesSelectividad(historical, '', '', false, true), false);
  assert.equal(historical.selectividad, undefined);
  const topLevel = { ...own, pauCv: '2007 JUNIO (reserva) / A' };
  assert.match(selectividadLabel(topLevel), /Ordinaria \(junio\) · Reserva · Opción A/u);
  assert.equal(selectividadMetadata(topLevel).model, undefined);
  const noted = { ...own, selectividad: {}, notes: 'PAU CV · JUNIO 2019 · Opción A' };
  assert.match(selectividadLabel(noted), /2019 · Ordinaria \(junio\) · Opción A/u);
});

test('los campos estructurados prevalecen y los datos indeterminados se pueden filtrar', () => {
  const incomplete = { ...own, selectividad: {} };
  const official = { ...own, selectividad: { year: 2025, community: 'Aragón', session: 'Ordinaria', model: 'Examen oficial', option: '2' },
    pauCv: '2024 SEPTIEMBRE / B' };
  const model = { ...own, selectividad: { year: 2025, community: 'Aragón', model: 'Modelo orientativo' } };
  assert.equal(selectividadLabel(official), 'Selectividad · 2025 · Ordinaria · Examen oficial · Opción 2 · Aragón');
  assert.equal(selectividadLabel(incomplete), 'Selectividad · Año sin indicar · Comunidad sin indicar');
  assert.equal(matchesSelectividad(incomplete, unknownSelectividad, unknownSelectividad, true), true);
  assert.equal(matchesSelectividad(own, unknownSelectividad, unknownSelectividad, true), false);
  assert.ok(compareSelectividadYear(official, model) < 0);
  assert.ok(compareSelectividadYear(incomplete, model, true) > 0);
  assert.equal(selectividadMetadata(model).session, undefined);
  const conflictingCall = { ...own, pauCv: '2025 JUNIO (reserva) / A',
    selectividad: { year: 2025, community: 'Comunidad Valenciana', session: 'Extraordinaria' } };
  assert.equal(selectividadMetadata(conflictingCall).reserve, false);
  assert.equal(selectividadMetadata(conflictingCall).option, undefined);
});
