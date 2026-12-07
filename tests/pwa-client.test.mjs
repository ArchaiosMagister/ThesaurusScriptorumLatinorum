import test from 'node:test';
import assert from 'node:assert/strict';
// pwa.js registers browser install listeners when loaded; use only its real
// request helper in Node without pretending to execute a browser.
const old = globalThis.addEventListener;
globalThis.addEventListener = () => {};
const { requestOfflinePreparation, startApplicationWorker, prepareOffline, waitForWorkerInstallation } = await import('../app/pwa.js');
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

test('el progreso offline se anuncia sin resolver la preparación antes del resultado verificado', async () => {
  const updates = [];
  let sendCompletion;
  const worker = { postMessage(_, [port]) {
    port.postMessage({ progress: true, downloaded: 2, reused: 1, total: 4 });
    sendCompletion = () => { port.postMessage({ ok: true, downloaded: 3, reused: 1, total: 4 }); port.close(); };
  } };
  const pending = requestOfflinePreparation({ active: worker }, undefined, 1000, data => {
    updates.push(data);
    sendCompletion();
  });
  assert.deepEqual(await pending, { ok: true, downloaded: 3, reused: 1, total: 4 });
  assert.deepEqual(updates, [{ progress: true, downloaded: 2, reused: 1, total: 4 }]);
});
test('el primer clic sin conexión espera el registro que está iniciando la navegación', async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let release, registrations = 0, installs = 0;
  const active = { postMessage(message, [port]) {
    assert.equal(message, 'prepare-offline');
    port.postMessage({ ok: true, downloaded: 1 });
    port.close();
  } };
  const registration = { scope: new URL('../app/', import.meta.url).href, active };
  const wait = new Promise(resolve => { release = resolve; });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    serviceWorker: {
      getRegistrations() { registrations++; return wait; },
      async register(url) {
        installs++;
        assert.equal(url.href, new URL('../app/sw.js', import.meta.url).href);
        return registration;
      },
      ready: Promise.resolve(registration)
    }
  } });
  try {
    const started = startApplicationWorker();
    const clicked = prepareOffline();
    assert.equal(registrations, 1);
    release([]);
    assert.equal(await started, registration);
    assert.deepEqual(await clicked, { ok: true, downloaded: 1 });
    assert.equal(installs, 1);
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
  }
});

test('una actualización en instalación espera la activación o detecta un fallo real', async () => {
  const worker = new EventTarget();
  worker.state = 'installing';
  const installed = waitForWorkerInstallation(worker, 1000);
  worker.state = 'installed';
  worker.dispatchEvent(new Event('statechange'));
  assert.equal(await installed, 'installed');
  worker.state = 'installing';
  const failed = waitForWorkerInstallation(worker, 1000);
  worker.state = 'redundant';
  worker.dispatchEvent(new Event('statechange'));
  assert.equal(await failed, 'redundant');
  worker.state = 'installing';
  assert.equal(await waitForWorkerInstallation(worker, 10), 'installing');
});
