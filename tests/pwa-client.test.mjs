import test from 'node:test';
import assert from 'node:assert/strict';
// pwa.js registers browser install listeners when loaded; use only its real
// request helper in Node without pretending to execute a browser.
const old = globalThis.addEventListener;
globalThis.addEventListener = () => {};
const { requestOfflinePreparation } = await import('../app/pwa.js');
if (old === undefined) delete globalThis.addEventListener; else globalThis.addEventListener = old;

test('la espera del primer Service Worker también tiene límite y no envía una petición tardía', async () => {
  let activate, posted = 0;
  const ready = new Promise(resolve => { activate = resolve; });
  await assert.rejects(requestOfflinePreparation({}, ready, 20), /No se ha activado/);
  activate({ active: { postMessage() { posted++; } } });
  await Promise.resolve();
  assert.equal(posted, 0);
});

test('preparación sin conexión: éxito, respuesta inválida y fallo síncrono recuperables', async () => {
  const respond = data => ({ active: { postMessage(message, [port]) {
    assert.equal(message, 'prepare-offline'); port.postMessage(data); port.close();
  } } });
  assert.deepEqual(await requestOfflinePreparation(respond({ ok: true, downloaded: 3 }), undefined, 1000), { ok: true, downloaded: 3 });
  await assert.rejects(requestOfflinePreparation(respond(null), undefined, 1000), /No se pudieron/);
  await assert.rejects(requestOfflinePreparation({ active: { postMessage() { throw Error('desactivado'); } } }, undefined, 1000), /desactivado/);
  await assert.rejects(requestOfflinePreparation({ active: { postMessage() {} } }, undefined, 20), /descarga sigue/);
});
