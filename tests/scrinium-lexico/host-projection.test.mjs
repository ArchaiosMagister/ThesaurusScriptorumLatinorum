import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { makeRecognizer, tokenize } from '../../scripts/scrinium-lexico/recognizer.mjs';
import { createReadingCardBridge, mapPreviewHit } from '../../scripts/scrinium-lexico/scrinium-bridge.mjs';
import {
  examLexicalId, examVocabularyRows, notebookLexicalId, notebookVocabularyRows,
  prepareNotebookLexicalAnalysis, updateLexicalRevisions, validateLexicalRevisions,
} from '../../scripts/scrinium-lexico/vocabulary-projection.mjs';

const data = file => JSON.parse(readFileSync(new URL('../../scripts/scrinium-lexico/' + file, import.meta.url)));
const engine = makeRecognizer(data('phrases.json'), data('names.json'));
const latin = 'Postero die venit. Die legit.';
const ids = new Map([['postero', 1], ['die', 2], ['venit', 3], ['legit', 4]]);
const tokens = tokenize(latin).map(({ word, start, end }, i) => {
  const lemma = word.toLowerCase(), lid = ids.get(lemma);
  return { i, w: word, s: start, e: end, sel: { lid, morpho: '' }, cands: [{ lid, lemma, morphos: [''] }] };
});

function accepted(documentId) {
  const bridge = createReadingCardBridge({ engine, documentId, latin });
  const context = bridge.open({ start: 8, end: 11, word: 'die' }, { tokens });
  bridge.accept({ menuId: context.menuId, occurrenceId: context.suggestions[0].occurrenceId });
  return bridge.snapshot();
}

test('la proyección de Cuadernos conserva las identidades antiguas y las apariciones independientes', async () => {
  const live = (id, lid, extra) => ({
    id, collatinusLid: lid, explicitSelection: false, collatinusSource: true, origin: 'generated',
    reviewState: 'needs-review', included: true, ...extra,
  });
  const vocabulary = [
    live('covered', 1), live('independent', 2), live('preferred', 1, { collatinusPreferred: true }),
    live('historical', 1, { explicitSelection: undefined }), live('selected', 1, { explicitSelection: true }),
  ];
  const placement = { text: { latin }, vocabulary, scriniumLexical: [accepted(notebookLexicalId)] };
  assert.deepEqual(notebookVocabularyRows(placement).slice(0, -1), vocabulary);
  await prepareNotebookLexicalAnalysis(placement, async () => tokens);
  assert.deepEqual(notebookVocabularyRows(placement).slice(0, -1).map(row => row.id),
    ['independent', 'preferred', 'historical', 'selected']);
  assert.equal(placement.vocabulary.length, 5);
  assert.equal(notebookVocabularyRows(placement).at(-1).meaning, 'al día siguiente');
  const stale = { ...placement, text: { latin: latin + ' Ita.' } };
  assert.deepEqual(notebookVocabularyRows(stale), vocabulary);
});

test('la proyección de Examinator protege una fila escogida y conserva los componentes del grupo verbal', () => {
  const rows = [
    { lid: 1, head: 'postero', on: true, explicitSelection: false },
    { lid: 2, head: 'dies', on: true, explicitSelection: false },
    { lid: 1, head: 'elección', on: true, explicitSelection: true },
  ];
  const state = { texto: latin, textAnalyzed: latin, tokens, vocMode: 'todo', scriniumLexical: [accepted(examLexicalId)] };
  assert.deepEqual(examVocabularyRows(state, rows).map(row => row.head), ['dies', 'elección', 'postero die']);
  const compound = tokens.map((token, i) => i <= 1 ? { ...token, group: [0, 1] } : token);
  assert.deepEqual(examVocabularyRows({ ...state, tokens: compound }, rows).slice(0, -1), rows);
});

test('respeta límites de párrafo originales al alinear el examen aplanado y descarta guardados obsoletos', () => {
  assert.deepEqual(mapPreviewHit('Cæsar.\n\nPostero die.', {
    previewLatin: 'Caesar. Postero die.', start: 16, end: 19, word: 'die',
  }, 'Cæsar. Postero die.'), { start: 16, end: 19, exact: 'die' });
  assert.throws(() => mapPreviewHit('Cæsar. Postero die.', {
    previewLatin: 'Caesar Postero die.', start: 15, end: 18, word: 'die',
  }, 'Cæsar Postero die.'), /Transformación/);
  const old = accepted(examLexicalId);
  validateLexicalRevisions([old], examLexicalId);
  assert.throws(() => validateLexicalRevisions([old, old], examLexicalId), /inválida/);
  assert.throws(() => updateLexicalRevisions({ scriniumLexical: [old] }, old, undefined), /cambiado/);
  assert.deepEqual(updateLexicalRevisions({ scriniumLexical: [old] }, old, structuredClone(old)), [old]);
});
