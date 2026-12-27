import { withWorkspaceLock } from './dropbox-plan.js';

// Public release label only. Worker, cache and update checks use the build revision.
export const releaseVersion = '1.6.2';
export const updatedMessage = 'Scrinium actualizado · versión ' + releaseVersion + '.';

const base = new URL('./', import.meta.url);
let installation;
let registration;
let registrationRequest;

addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installation = event;
});
addEventListener('appinstalled', () => { installation = null; });

export async function startApplicationWorker() {
  if (registration) return registration;
  const worker = navigator.serviceWorker;
  if (!worker) return null;
  // Navigation starts registration in the background. Every header action must
  // await that same request, including the first click after a fresh install.
  if (!registrationRequest) {
    let timer;
    const pending = (async () => {
      const legacy = ['modulos/cuaderno/', 'modulos/cuaderno/examinator-cuadernos/',
        'modulos/cuaderno-integrado/', 'modulos/cuaderno-integrado/examinator-cuadernos/', 'modulos/examinator/'];
      const scopes = new Set(legacy.map(path => new URL(path, base).href));
      const registrations = await worker.getRegistrations();
      await Promise.all(registrations.filter(item => scopes.has(item.scope)).map(item => item.unregister()));
      const existing = registrations.find(item => item.scope === base.href);
      const script = new URL('sw.js', base);
      // Old installations may retain the browser's original cache policy or
      // an obsolete script URL. Re-register only this scope; never clear data.
      if (existing?.updateViaCache === 'none' &&
          [existing.active, existing.waiting, existing.installing].filter(Boolean)
            .every(item => item.scriptURL === script.href)) return existing;
      return worker.register(script, { updateViaCache: 'none' });
    })();
    registrationRequest = Promise.race([pending, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('El registro del modo sin conexión ha tardado demasiado. Vuelve a intentarlo.')), 12000);
    })]).then(item => {
      registration = item;
      return item;
    }).finally(() => {
      clearTimeout(timer);
      registrationRequest = undefined;
    });
  }
  return registrationRequest;
}

// The deadline includes waiting for the first worker to become active. A failed
// installation must not leave the action disabled for the rest of the session.
export function requestOfflinePreparation(current, ready, limit = 120000, report = () => {}) {
  return new Promise((resolve, reject) => {
    let channel, finished = false, sent = false;
    const timeout = setTimeout(() => finish(new Error(sent
      ? 'La descarga sigue en curso. Comprueba de nuevo al terminar.'
      : 'No se ha activado el modo sin conexión. Vuelve a intentarlo o recarga la aplicación.')), limit);
    function finish(error, summary) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      channel?.port1.close();
      channel?.port2.close();
      if (error) reject(error);
      else resolve(summary);
    }
    void (async () => {
      try {
        const worker = current.active ?? (await ready)?.active;
        if (finished) return;
        if (!worker) throw Error('No hay un trabajador activo para preparar los recursos.');
        channel = new MessageChannel();
        channel.port1.onmessage = ({ data }) => {
          if (data?.progress === true) {
            report(data);
            return;
          }
          finish(data?.ok === true ? null : new Error(data?.message || 'No se pudieron descargar los recursos.'), data);
        };
        channel.port1.onmessageerror = () => finish(new Error('No se pudo recibir el resultado de la descarga.'));
        worker.postMessage('prepare-offline', [channel.port2]);
        sent = true;
      } catch (error) { finish(error); }
    })();
  });
}

export async function prepareOffline(report) {
  const current = await startApplicationWorker();
  if (!current) throw new Error('El modo sin conexión no está disponible en este navegador.');
  return requestOfflinePreparation(current, navigator.serviceWorker.ready, undefined, report);
}

export async function installApplication() {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'La aplicación ya está instalada.';
  if (!installation) return 'En Safari, abre Compartir y elige «Añadir a pantalla de inicio» o «Añadir al Dock».';
  const prompt = installation;
  installation = null;
  await prompt.prompt();
  return (await prompt.userChoice).outcome === 'accepted' ? 'Instalación iniciada.' : 'Instalación cancelada.';
}

// registration.update() need not wait for the install event (including the
// verified offline pack). A single click must follow the actual worker state.
export function waitForWorkerInstallation(worker, limit = 90000) {
  if (!worker || ['installed', 'activated', 'redundant'].includes(worker.state))
    return Promise.resolve(worker?.state);
  return new Promise(resolve => {
    const timeout = setTimeout(finish, limit);
    function finish() {
      clearTimeout(timeout);
      worker.removeEventListener('statechange', changed);
      resolve(worker.state);
    }
    function changed() {
      if (['installed', 'activated', 'redundant'].includes(worker.state)) finish();
    }
    worker.addEventListener('statechange', changed);
    changed();
  });
}

export function runningRevision(worker, limit = 3000) {
  if (!worker) return Promise.resolve(null);
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => finish(null), limit);
    function finish(value) {
      clearTimeout(timeout);
      channel.port1.close();
      channel.port2.close();
      resolve(value);
    }
    channel.port1.onmessage = ({ data }) => finish(/^[a-f0-9]{20}$/.test(data?.revision ?? '') ? data.revision : null);
    channel.port1.onmessageerror = () => finish(null);
    try { worker.postMessage('revision', [channel.port2]); }
    catch { finish(null); }
  });
}

export function supportsExclusiveActivation(worker, limit = 1500) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => finish(false), limit);
    function finish(supported) {
      clearTimeout(timeout);
      channel.port1.close();
      channel.port2.close();
      resolve(supported);
    }
    channel.port1.onmessage = ({ data }) => finish(data?.policy === 'exclusive-window-v1');
    channel.port1.onmessageerror = () => finish(false);
    try { worker.postMessage('activation-policy', [channel.port2]); }
    catch { finish(false); }
  });
}

function reloadUpdatedApplication() {
  try { sessionStorage.setItem('atl-v1:app-updated', '1'); } catch { /* Optional display state. */ }
  location.reload();
}

async function confirmPublishedRevision() {
  let onlineRevision;
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 12000);
  try {
    const url = new URL('version.json', base);
    url.searchParams.set('check', String(Date.now()));
    const response = await fetch(url, { cache: 'no-store', signal: abort.signal });
    if (response.ok) onlineRevision = (await response.json()).revision;
  } catch { /* Without a network answer we cannot certify the current release. */ }
  finally { clearTimeout(timeout); }
  const localRevision = await runningRevision(navigator.serviceWorker.controller);
  if (!/^[a-f0-9]{20}$/.test(onlineRevision ?? ''))
    return 'No se ha podido comprobar la versión publicada. Tus datos se conservan.';
  if (localRevision !== onlineRevision)
    return 'La versión publicada aún no está activa en esta ventana. Cierra las demás ventanas de Scrinium y vuelve a comprobar la actualización.';
  return updatedMessage;
}

// A manual update should never reload unexpectedly after a long cloud sync.
function withUpdateLock(work) {
  if (!navigator.locks) return withWorkspaceLock(work);
  return navigator.locks.request('atl-v1:dropbox', { ifAvailable: true }, lock =>
    lock ? work() : 'Hay un guardado en curso. Vuelve a pulsar Actualizar cuando termine.');
}

export async function updateApplication(prepareReload, report = () => {}) {
  const initialController = navigator.serviceWorker?.controller;
  if (navigator.onLine === false) throw Error('Conéctate a internet para comprobar la actualización.');
  let timer;
  try {
    await Promise.race([(async () => {
      if (!registration) await startApplicationWorker();
      if (!registration) throw new Error('La actualización todavía no está disponible. Vuelve a intentarlo.');
      if (!registration.waiting && !registration.installing) await registration.update();
    })(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('No se pudo comprobar la actualización. Vuelve a intentarlo.')), 12000);
    })]);
  } finally { clearTimeout(timer); }
  if (!registration.waiting && registration.installing) {
    report('Preparando la nueva versión de Scrinium…');
    const state = await waitForWorkerInstallation(registration.installing);
    if (!registration.waiting && state === 'redundant')
      throw Error('La nueva versión no ha podido instalarse. Se conserva la versión anterior; vuelve a pulsar Actualizar.');
    if (!registration.waiting && registration.installing)
      return 'La nueva versión sigue descargándose. No se han borrado tus datos.';
  }
  if (!registration.waiting) {
    // Another client can activate the new worker while this action waits.
    if (initialController && navigator.serviceWorker.controller !== initialController)
      return withUpdateLock(async () => {
        await prepareReload();
        reloadUpdatedApplication();
        return 'Recargando Scrinium…';
      });
    return confirmPublishedRevision();
  }
  if (!await supportsExclusiveActivation(registration.waiting))
    return 'Actualización pendiente. Cierra todas las ventanas de Scrinium y vuelve a abrir la aplicación.';
  if (!window.confirm('¿Aplicar la actualización y recargar la aplicación?')) return 'Actualización pendiente.';
  const activate = async () => {
    const roots = [document.body, ...Array.from(document.querySelectorAll('iframe'),
      frame => frame.contentDocument?.documentElement).filter(Boolean)];
    const states = roots.map(root => [root, root.inert]);
    try {
      for (const [root] of states) root.inert = true;
      await prepareReload();
      const waiting = registration.waiting;
      if (!waiting) {
        reloadUpdatedApplication();
        return 'Recargando Scrinium…';
      }
      if (!await supportsExclusiveActivation(waiting))
        return 'Actualización pendiente. Cierra todas las ventanas de Scrinium y vuelve a abrir la aplicación.';
      const channel = new MessageChannel();
      // Keep the write lock until the controller changes or activation is refused.
      return await new Promise((resolve, reject) => {
        let completed = false;
        const timeout = setTimeout(() => finish(new Error('No se pudo confirmar la actualización. Vuelve a intentarlo.')), 30000);
        const changed = () => {
          if (completed || navigator.serviceWorker.controller !== waiting) return;
          finish(null, 'Aplicando actualización…');
          reloadUpdatedApplication();
        };
        function finish(error, message) {
          if (completed) return;
          completed = true;
          clearTimeout(timeout);
          channel.port1.close();
          channel.port2.close();
          navigator.serviceWorker.removeEventListener('controllerchange', changed);
          if (error) reject(error); else resolve(message);
        }
        navigator.serviceWorker.addEventListener('controllerchange', changed);
        channel.port1.onmessage = ({ data }) => {
          if (!data?.ok) finish(new Error(data?.message || 'No se pudo activar la actualización.'));
        };
        channel.port1.onmessageerror = () => finish(new Error('No se pudo recibir el resultado de la actualización.'));
        try { waiting.postMessage('activate', [channel.port2]); }
        catch (error) { finish(error); }
      });
    } finally {
      for (const [root, previous] of states) root.inert = previous;
    }
  };
  return withUpdateLock(activate);
}
