import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const ui = resolve(process.env.THESAURUS_DIST || 'dist-candidate','modulos/cuaderno-integrado/ui');
test('bundled release and automatic migration work with fetch permanently unavailable', async () => {
  const old = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; throw new TypeError('Load failed'); };
  try {
    const {loadRatifiedRelease, installRatifiedSeed} = await import(pathToFileURL(resolve(ui,'ratified-install.js')));
    const {emptyCorpus} = await import(pathToFileURL(resolve(ui,'../core/model.js')));
    const {data, seed} = await loadRatifiedRelease();
    assert.equal(data.productionCertified,false); assert.equal(seed.texts.length,401);
    const initial = emptyCorpus(); let corpus=initial, journal, revision=0;
    const workspace={readRatifiedSeed:async()=>journal,loadCorpus:async()=>({corpus,revision}),saveCorpus:async(next,expected,migration)=>{assert.equal(expected,revision);corpus=next;journal=migration.journal;revision++;}};
    assert.equal((await installRatifiedSeed(workspace,initial,seed)).active,true);
    assert.equal(corpus.texts.length,401); assert.equal(corpus.tags.length,87);
    await installRatifiedSeed(workspace,initial,seed);
    assert.equal(revision,1); assert.equal(corpus.texts.length,401); assert.equal(calls,0);
  } finally {globalThis.fetch=old;}
});
