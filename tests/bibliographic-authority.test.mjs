import test from 'node:test';
import assert from 'node:assert/strict';
import { exportBibliography, authorityOfText, bibliographySearch, resolveBibliography } from '../scripts/bibliographic-authority.js';
import { legacyQuarterlyAuthor, quarterlyAuthor, quarterlyAuthorAllowed } from '../scripts/quarterly-readings.js';

test('variants share an authority and Latin work title without changing the source', () => {
  for (const author of ['Caes.', 'Caesar', 'César', 'Julio César', 'Juli Cèsar']) {
    const source = { author, work: 'Guerra de las Galias', reference: 'I, 1' };
    const catalogue = authorityOfText({ source });
    assert.equal(catalogue.author.id, 'julio cesar');
    assert.equal(catalogue.author.label, 'César');
    assert.equal(catalogue.work, 'De bello Gallico');
    assert.equal(catalogue.reference, 'I, 1');
    assert.equal(exportBibliography(source).author, 'Julio César');
    assert.equal(source.author, author);
    assert.match(bibliographySearch({ source }), /Caes\./);
  }
  assert.equal(authorityOfText({ source: {}, teacherDocx: { author: 'Caes.' } }).author.label, 'César');
});

test('context, anonymity and missing metadata remain distinct', () => {
  const author = (name, work) => resolveBibliography({ author: name, work }).author;
  assert.equal(author('Plin.', 'Nat.').id, 'plinio el viejo');
  assert.equal(author('Plin.', 'Ep.').id, 'plinio el joven');
  assert.equal(author('Plin.').kind, 'ambiguous');
  assert.equal(author('Caesar', 'Bellum Africum').kind, 'corpus-group');
  assert.equal(author('[Caes.]', 'De bello Hispaniensi').id, 'pseudo-cesar');
  assert.equal(author('Séneca', 'Controversiae').id, 'seneca el viejo');
  assert.equal(author('Séneca', 'Octavia').id, 'pseudo-seneca');
  assert.equal(author(null, 'Rhetorica ad Herennium').kind, 'anonymous-work');
  assert.equal(author(null, 'De bello Gallico').kind, 'uncredited');
});

test('legacy programmes keep their original interpretation of an authority group', () => {
  const text = { source: { author: 'Caes.' } };
  const old = { mode: 'only', ids: ['julio cesar'] };
  const newer = { ...old, catalogue: 1 };
  const data = {
    termSettings: [{ authors: old }, { authors: newer }],
    readingAuthors: new Map([['text', quarterlyAuthor(text).id]]),
    legacyReadingAuthors: new Map([['text', legacyQuarterlyAuthor(text).id]])
  };
  assert.equal(quarterlyAuthorAllowed(data, 'text', 1), false);
  assert.equal(quarterlyAuthorAllowed(data, 'text', 2), true);
});
