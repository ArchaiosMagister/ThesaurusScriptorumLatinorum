import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { makeRecognizer } from '../../scripts/scrinium-lexico/recognizer.mjs';

const root = new URL('../../', import.meta.url);

test('el cotejo PAU cubre todas las concordancias y conserva el anclaje de la retirada', () => {
  const output = execFileSync(process.execPath, [
    'scripts/scrinium-lexico/audit-corpus.mjs', 'data/pau/bank.json', '--visible',
    '--decisions', 'docs/scrinium-cotejo-pau.json',
  ], { cwd: fileURLToPath(root), maxBuffer: 8 * 1024 * 1024 });
  const result = JSON.parse(output);
  assert.equal(result.cards, 1194);
  assert.equal(result.review.length, 867);
  assert.equal(result.review.filter(row => row.decision === 'pending').length, 0);
  assert.deepEqual(result.contextualReview.totals, { compatible: 707, precisar: 160, descartar: 0 });
  assert.equal(result.contextualReview.withdrawn.length, 10);
  assert.ok(result.contextualReview.withdrawn.some(row => row.exact === 'simul ac'));
  assert.ok(result.contextualReview.withdrawn.some(row => row.exact === 'Q. Fabius Maximus Tarentum'));
});

test('la coordinación nominal de Curcio no activa la glosa temporal de simul ac', () => {
  const read = name => JSON.parse(readFileSync(new URL('scripts/scrinium-lexico/' + name, root)));
  const recognizer = makeRecognizer(read('phrases.json'), read('names.json'));
  const temporal = latin => recognizer.detect(latin, { automaticPolicy: 'suggest-only' })
    .suggestions.some(hit => hit.id === 'phrase:simul-atque');
  assert.equal(temporal('Puluere simul ac sudore perfusum regem inuitauit liquor.'), false);
  assert.equal(temporal('Nostri, simul ac in arido constiterunt, impetum fecerunt.'), true);
  assert.equal(temporal('Simul ac sudore fessus erat, requieuit.'), true);
});

test('los complementos del testimonio no prolongan nombres válidos', () => {
  const read = name => JSON.parse(readFileSync(new URL('scripts/scrinium-lexico/' + name, root)));
  const recognizer = makeRecognizer(read('phrases.json'), read('names.json'));
  const dec = latin => recognizer.detect(latin, { automaticPolicy: 'suggest-only' });
  const result = dec('Interea in Italia consul Q. Fabius Maximus Tarentum recepit.');
  assert.ok(result.suggestions.some(hit => hit.id === 'name:quintus-fabius-maximus'));
  assert.equal(result.unresolvedNames.length, 0);
  assert.equal(dec('A Cicerone urbe expulsus est.').unresolvedNames.length, 0);
  assert.equal(dec('P. Vergilius Maro Mantuanus parentibus modicis fuit.').unresolvedNames.length, 1);
});
