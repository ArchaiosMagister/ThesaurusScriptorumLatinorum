import test from 'node:test';
import assert from 'node:assert/strict';
import { displayMorphology } from '../scripts/context-reading-card.mjs';

test('La ficha completa el género nominal solo cuando es inequívoco', () => {
  assert.equal(displayMorphology('acusativo singular', 'i, n.'), 'acusativo neutro singular');
  assert.equal(displayMorphology('dativo plural', 'orum, n. pl.'), 'dativo neutro plural');
  assert.equal(displayMorphology('ablativo singular', 'ae, f.'), 'ablativo femenino singular');
  assert.equal(displayMorphology('genitivo plural', 'i, m.'), 'genitivo masculino plural');
  for (const im of [undefined, 'adj.', 'is, m., f.', 'is, m. o f.', 'n. pr.'])
    assert.equal(displayMorphology('acusativo singular', im), 'acusativo singular');
  assert.equal(displayMorphology('acusativo femenino singular', 'i, n.'), 'acusativo femenino singular');
});
