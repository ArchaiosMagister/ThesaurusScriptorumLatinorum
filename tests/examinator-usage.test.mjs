import test from 'node:test';
import assert from 'node:assert/strict';
import { examPassages, localDate, validateTeacherRow } from '../app/teacher-records.js';

test('el registro conjunto conserva copias independientes y su posición, incluso si se recorta una opción', () => {
  const exam = { texto: 'Caesar venit.', atlBankSource: { id: 'a', updatedAt: '2026-12-01T10:00:00.000Z' },
    textoB: { texto: 'Roma ardet.', atlBankSource: { id: 'b' } } };
  const passages = examPassages(exam);
  exam.texto = 'Aliud.';
  exam.textoB.texto = 'Mutatum.';
  assert.deepEqual(passages, [
    { latin: 'Caesar venit.', sourceId: 'a', sourceVersion: '2026-12-01T10:00:00.000Z', position: 'Texto A' },
    { latin: 'Roma ardet.', sourceId: 'b', position: 'Texto B' }
  ]);
  const record = { title: 'Repaso', documentId: 'ab', year: '2026-2027', level: 'latin-ii',
    evaluation: '1', status: 'delivered', purpose: 'repaso', editor: 'examinator',
    recordedAt: '2026-12-11T10:00:00.000Z', date: '2026-12-10', passages };
  const key = 'atl-v1:docente:notebook:ab';
  assert.deepEqual(validateTeacherRow(key, record), record);
  assert.throws(() => validateTeacherRow(key, { ...record, date: '2026-02-31' }));
  assert.throws(() => validateTeacherRow(key, { ...record, purpose: undefined }));
  const { editor, date, ...legacy } = record;
  assert.deepEqual(validateTeacherRow(key, legacy), legacy);
  assert.equal(localDate(new Date(2026, 0, 2, 0, 5)), '2026-01-02');
});
