import test from 'node:test';
import assert from 'node:assert/strict';
import { bibliographyOfText } from '../scripts/pau-bibliography.js';

test('la atribución oficial del banco prevalece sobre la copia documental', () => {
  const text = {
    source: { author: 'Eutropio', work: 'Breviarium', reference: 'VI, 10' },
    teacherDocx: { author: 'Otro autor', work: 'Otra obra', reference: '1' },
    selectividad: { year: 2026, community: 'Aragón' },
  };
  assert.deepEqual(bibliographyOfText(text), {
    author: 'Eutropio', work: 'Breviarium', reference: 'VI, 10',
  });
});

test('la ficha PAU incompleta recupera únicamente la bibliografía documental conservada', () => {
  const text = {
    title: 'La expedición a Hispania · Selectividad 2026',
    source: { author: null, work: '', reference: '  III 7  ' },
    teacherDocx: { author: '  Nepote ', work: '  Cato ', reference: 'dato antiguo' },
  };
  assert.deepEqual(bibliographyOfText(text), {
    author: 'Nepote', work: 'Cato', reference: 'III 7',
  });
});

test('no inventa atribuciones cuando faltan en ambas fuentes', () => {
  assert.deepEqual(bibliographyOfText({
    title: 'César atraviesa el Rubicón',
    selectividad: { community: 'Galicia', year: 2026 },
    source: { author: null, work: null, reference: null },
  }), { author: null, work: null, reference: null });
});

test('no modifica la ficha original ni sus metadatos PAU', () => {
  const original = Object.freeze({
    title: 'Los triunfos de Roma',
    source: Object.freeze({ author: null, work: '  Breviario ', reference: '' }),
    teacherDocx: Object.freeze({ author: 'Eutropio', work: 'Breviario', reference: null }),
  });
  const result = bibliographyOfText(original);
  assert.equal(result.author, 'Eutropio');
  assert.equal(result.work, 'Breviario');
  assert.equal(original.source.author, null);
  assert.equal(original.source.work, '  Breviario ');
});
