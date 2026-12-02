import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const dir = resolve(process.env.THESAURUS_DIST || 'dist-candidate','modulos/cuaderno-integrado');
test('real bundled bank loads after a transient failure and is automatically installed without duplicates', async () => {
  const originalFetch = globalThis.fetch; let fetches = 0;
  globalThis.fetch = async url => { if (++fetches === 1) throw Error('Load failed'); return new Response(await readFile(url)); };
  try {
    const {loadRatifiedRelease, installRatifiedSeed} = await import(pathToFileURL(resolve(dir,'ui/ratified-install.js')));
    const {emptyCorpus} = await import(pathToFileURL(resolve(dir,'core/model.js')));
    await assert.rejects(loadRatifiedRelease(), /Load failed/);
    const {data, seed} = await loadRatifiedRelease();
    assert.equal(data.productionCertified, false); assert.equal(seed.texts.length, 401);
    const initial = emptyCorpus(); let corpus = initial, journal, revision = 0;
    const workspace = {readRatifiedSeed: async () => journal, loadCorpus: async () => ({corpus, revision}), saveCorpus: async (next, expected, migration) => { assert.equal(expected, revision); corpus = next; journal = migration.journal; revision++; }};
    assert.equal((await installRatifiedSeed(workspace, initial, seed)).active, true);
    assert.equal(corpus.texts.length, 401); assert.equal(corpus.tags.length, 87);
    await installRatifiedSeed(workspace, initial, seed); assert.equal(revision, 1); assert.equal(corpus.texts.length, 401);
    assert.equal(fetches, 2);
  } finally { globalThis.fetch = originalFetch; }
});
