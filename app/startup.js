// Inline in the compiled HTML, including the independent recovery page.
// No imports, storage writes or workspace access before activation.
(() => {
  const base = new URL('./', location.href);
  const recovery = document.body.hasAttribute('data-scrinium-recovery');
  const root = document.documentElement;
  const status = document.getElementById('app-status');
  const help = document.getElementById('startup-recovery');
  const button = document.getElementById('app-update');
  const sw = navigator.serviceWorker;
  const startupControls = [...document.querySelectorAll('[data-startup-control]')];
  let busy = false;
  let reopening = false;
  const bootController = sw?.controller;
  sw?.addEventListener('controllerchange', () => {
    const state = root.dataset.scriniumStartup;
    if (bootController && bootController !== sw.controller && ['checking', 'loading'].includes(state)) {
      root.dataset.scriniumStartup = 'recovering';
      openApplication();
    }
  });

  let noticeTimer;
  function show(message, failed = false, pending = false) {
    clearTimeout(noticeTimer);
    status.textContent = message;
    status.hidden = !message;
    if (help) help.hidden = !failed;
    // The independent recovery page keeps its actionable error in flow.
    // On the main shell the recovery link remains even after the notice ends.
    if (message && !(recovery && !pending)) noticeTimer = setTimeout(() => {
      if (status.textContent !== message) return;
      status.textContent = '';
      status.hidden = true;
    }, pending ? 180000 : 12000);
  }

  // A slow connection, a failed installation or blocked SW support must not
  // leave the header permanently inert.
  function bounded(promise, ms, message) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    })]).finally(() => clearTimeout(timer));
  }

  async function registration() {
    if (!sw || (location.hostname === '127.0.0.1' && base.pathname.startsWith('/ThesaurusLocal/'))) return null;
    const item = await bounded(sw.getRegistration(base.href), 3000, 'No se pudo consultar la actualización.');
    if (item?.scope !== base.href) return null;
    const script = new URL('sw.js', base);
    if (item.updateViaCache !== 'none' ||
        [item.active, item.waiting, item.installing].filter(Boolean).some(worker => worker.scriptURL !== script.href))
      return bounded(sw.register(script, { updateViaCache: 'none' }), 12000, 'No se pudo renovar el registro de Scrinium.');
    return item;
  }

  function waitForInstallation(worker, ms) {
    if (!worker || ['installed', 'activated', 'redundant'].includes(worker.state)) return Promise.resolve();
    return new Promise(resolve => {
      const timer = setTimeout(finish, ms);
      function finish() {
        clearTimeout(timer);
        worker.removeEventListener('statechange', changed);
        resolve();
      }
      function changed() {
        if (['installed', 'activated', 'redundant'].includes(worker.state)) finish();
      }
      worker.addEventListener('statechange', changed);
      changed();
    });
  }

  async function check(item, manual) {
    if (!item || item.waiting) return item?.waiting ?? null;
    if (navigator.onLine === false) return null;
    if (!item.active) return null; // first installation activates normally
    if (!item.installing) {
      try {
        await bounded(item.update(), manual ? 12000 : 4000, 'La comprobación de la versión ha tardado demasiado.');
      } catch (error) {
        if (manual && !item.waiting && !item.installing) throw error;
      }
    }
    if (!item.waiting && item.installing) {
      const installing = item.installing;
      await waitForInstallation(installing, manual ? 90000 : 8000);
      if (manual && !item.waiting && installing.state === 'redundant')
        throw Error('No se pudo instalar la nueva versión. Tus datos se conservan; vuelve a comprobar la actualización.');
    }
    return item.waiting;
  }

  // The worker refuses activation if a different editing window is open.
  // Never start the editor after an activation request of uncertain outcome.
  async function activate(item, worker) {
    const compatible = await new Promise(resolve => {
      const probe = new MessageChannel();
      const timeout = setTimeout(() => finish(false), 1500);
      function finish(result) {
        clearTimeout(timeout);
        probe.port1.close();
        probe.port2.close();
        resolve(result);
      }
      probe.port1.onmessage = ({ data }) => finish(data?.policy === 'exclusive-window-v1');
      probe.port1.onmessageerror = () => finish(false);
      try { worker.postMessage('activation-policy', [probe.port2]); }
      catch { finish(false); }
    });
    if (!compatible) return { ok:false, message:'Actualización pendiente. Cierra todas las ventanas de Scrinium y vuelve a abrir la aplicación.' };
    // Another window can hold the lock for an entire cloud transfer. Never
    // queue a late activation after this window has started editing.
    if (!navigator.locks) return requestActivation(item, worker);
    return navigator.locks.request('atl-v1:dropbox', { ifAvailable: true }, lock =>
      lock ? requestActivation(item, worker) :
        { ok: false, message: 'Hay un guardado en curso. Vuelve a pulsar Actualizar cuando termine.' });
  }

  function requestActivation(item, worker) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      let done = false;
      const timer = setTimeout(() => finish(new Error('No se ha confirmado la activación. Comprueba de nuevo la actualización.')), 20000);
      function finish(error, result) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        channel.port1.close();
        channel.port2.close();
        sw.removeEventListener('controllerchange', changed);
        worker.removeEventListener('statechange', changed);
        if (error) reject(error); else resolve(result);
      }
      function changed() {
        if (sw.controller === worker || (item.active === worker && worker.state === 'activated'))
          finish(null, { ok: true });
        else if (worker.state === 'redundant') finish(new Error('La actualización no se pudo activar.'));
      }
      sw.addEventListener('controllerchange', changed);
      worker.addEventListener('statechange', changed);
      channel.port1.onmessage = ({ data }) => {
        if (data?.ok === false) finish(null, { ok: false, message: data.message });
        else if (!data?.ok) finish(new Error('Respuesta de actualización no válida.'));
        else changed();
      };
      channel.port1.onmessageerror = () => finish(new Error('No se pudo recibir la respuesta de actualización.'));
      try {
        // A different client may have activated it since the check.
        changed();
        if (!done) worker.postMessage('activate', [channel.port2]);
      } catch (error) { finish(error); }
    });
  }

  function openApplication() {
    // controllerchange and the activation reply can arrive in either order.
    if (reopening) return;
    reopening = true;
    root.dataset.scriniumStartup = 'recovering';
    try { sessionStorage.setItem('atl-v1:app-updated', '1'); } catch { /* Optional display state. */ }
    if (recovery) location.replace(base.href);
    else location.reload();
  }

  async function recover() {
    if (busy) return;
    if (!recovery && document.querySelector('iframe')) return;
    busy = true;
    root.dataset.scriniumStartup = 'recovering';
    show('Comprobando la versión de Scrinium…', !recovery, true);
    try {
      const item = await registration();
      const worker = await check(item, true);
      if (worker) {
        show('Aplicando actualización…', false, true);
        const result = await activate(item, worker);
        if (!result.ok) throw new Error(result.message || 'Cierra las otras ventanas de Scrinium.');
        openApplication();
        return;
      }
      if (item?.installing) {
        show('La actualización sigue preparándose. Pulsa Actualizar de nuevo cuando termine.', !recovery);
        return;
      }
      if (navigator.onLine === false) {
        show('No hay conexión. Conéctate a internet para recuperar el arranque.', !recovery);
        return;
      }
      // A current worker can recover evicted resources from the same deployment.
      if (recovery) location.replace(base.href);
      else location.reload();
    } catch (error) {
      show(error.message || 'No se pudo actualizar Scrinium.', !recovery);
    } finally { busy = false; }
  }

  // This handler is installed before the application imports any modules.
  // Once navigation has started, the normal update action protects pending edits.
  button.addEventListener('click', event => {
    if (!recovery && (root.dataset.scriniumStartup === 'ready' || document.querySelector('iframe'))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void recover();
  }, true);

  async function start() {
    busy = true;
    root.dataset.scriniumStartup = 'checking';
    show('Abriendo Scrinium…', false, true);
    let item = null;
    try { item = await registration(); }
    catch { /* The current application may still work without SW support. */ }
    let updated = false;
    try { updated = sessionStorage.getItem('atl-v1:app-updated') === '1'; } catch { /* Optional. */ }
    if (item?.active && (!updated || item.waiting)) {
      show('Comprobando actualizaciones…', false, true);
      const waiting = await check(item, false);
      if (reopening) return;
      if (waiting) {
        show('Aplicando actualización…', false, true);
        try {
          const result = await activate(item, waiting);
          if (result.ok) { openApplication(); return; }
          // An already-open editor refused activation: keep this revision.
        } catch (error) {
          if (reopening) return;
          root.dataset.scriniumStartup = 'recovering';
          show(error.message, true);
          busy = false;
          return;
        }
      }
    }
    if (root.dataset.scriniumStartup === 'recovering') return;
    busy = false;
    root.dataset.scriniumStartup = 'loading';
    show('Abriendo Scrinium…', false, true);
    const watchdog = setTimeout(() => {
      if (root.dataset.scriniumStartup === 'loading' && !document.querySelector('iframe'))
        show('El arranque está tardando demasiado. Puedes pulsar Actualizar.', true);
    }, 12000);
    try {
      await import('./navigation.js');
      if (root.dataset.scriniumStartup === 'recovering') return;
      root.dataset.scriniumStartup = 'ready';
      try { sessionStorage.removeItem('atl-v1:boot-retry'); } catch { /* Optional. */ }
      for (const control of startupControls) control.disabled = false;
      document.querySelector('header')?.removeAttribute('aria-busy');
      if (status.textContent === 'Abriendo Scrinium…') show('');
      if (help) help.hidden = true;
    } catch (error) {
      if (root.dataset.scriniumStartup !== 'recovering') {
        // A failed module import remains rejected for the document's lifetime.
        // Retry the new revision once, before there can be an editor or edits.
        if (updated && !document.querySelector('iframe')) {
          try {
            if (!sessionStorage.getItem('atl-v1:boot-retry')) {
              sessionStorage.setItem('atl-v1:boot-retry', '1');
              openApplication();
              return;
            }
          } catch { /* Without a persistent guard only offer manual recovery. */ }
        }
        root.dataset.scriniumStartup = 'failed';
        show('No se pudo iniciar Scrinium. Pulsa Actualizar o recupera el arranque.', true);
        console.error('Scrinium: error de arranque', error);
      }
    } finally { clearTimeout(watchdog); }
  }

  if (recovery) void recover();
  else void start().catch(error => {
    busy = false;
    root.dataset.scriniumStartup = 'failed';
    show('No se pudo iniciar Scrinium. Pulsa Actualizar.', true);
    console.error('Scrinium: error de arranque', error);
  });
})();
