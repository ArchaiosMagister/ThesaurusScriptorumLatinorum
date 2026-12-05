import test from 'node:test';
import assert from 'node:assert/strict';
import { bibliographyOfText, recoverNotebookBibliography } from '../scripts/pau-bibliography.js';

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

test('restaura bibliografía de cuadernos existentes sin alterar sus ediciones ni su secuencia', () => {
  const source = { id: 'pau.test', latin: 'Roma est.', source: { author: 'Eutropio', work: null, reference: 'I 1' },
    teacherDocx: { work: 'Breviarium' } };
  const placement = { id: 'p1', period: 'trimestre-1', curriculumBlock: 1, source: { kind: 'corpus', sourceId: source.id },
    text: { title: 'Título docente · Selectividad', latin: source.latin, author: 'Autor editado', work: null, reference: null, markup: [] },
    questions: [{ id: 'q1' }], vocabulary: [{ id: 'v1' }] };
  const changedLatin = { ...placement, id: 'p2', text: { ...placement.text, latin: 'Roma magna est.' } };
  const manual = { ...placement, id: 'p3', source: { kind: 'manual', sourceId: null } };
  const edition = { curriculumProgram: 'programa', placements: [placement, changedLatin, manual] };
  const result = recoverNotebookBibliography(edition, [source]);
  assert.equal(result.count, 1);
  assert.deepEqual(result.placements[0], { ...placement, text: { ...placement.text, work: 'Breviarium', reference: 'I 1' } });
  assert.equal(result.placements[1], changedLatin);
  assert.equal(result.placements[2], manual);
  assert.equal(edition.placements[0].text.work, null);
  assert.equal(recoverNotebookBibliography({ ...edition, placements: result.placements }, [source]).count, 0);
});
