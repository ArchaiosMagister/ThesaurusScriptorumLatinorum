import { withWorkspaceLock } from './dropbox-plan.js';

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
      return registrations.find(item => item.scope === base.href) ??
        await worker.register(new URL('sw.js', base), { updateViaCache: 'none' });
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
export function requestOfflinePreparation(current, ready, limit = 120000) {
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
        channel.port1.onmessage = ({ data }) => finish(data?.ok === true ? null :
          new Error(data?.message || 'No se pudieron descargar los recursos.'), data);
        channel.port1.onmessageerror = () => finish(new Error('No se pudo recibir el resultado de la descarga.'));
        worker.postMessage('prepare-offline', [channel.port2]);
        sent = true;
      } catch (error) { finish(error); }
    })();
  });
}

export async function prepareOffline() {
  const current = await startApplicationWorker();
  if (!current) throw new Error('El modo sin conexión no está disponible en este navegador.');
  return requestOfflinePreparation(current, navigator.serviceWorker.ready);
}

export async function installApplication() {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'La aplicación ya está instalada.';
  if (!installation) return 'En Safari, abre Compartir y elige «Añadir a pantalla de inicio» o «Añadir al Dock».';
  const prompt = installation;
  installation = null;
  await prompt.prompt();
  return (await prompt.userChoice).outcome === 'accepted' ? 'Instalación iniciada.' : 'Instalación cancelada.';
}

export async function updateApplication(prepareReload) {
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
  if (!registration.waiting) {
    return registration.installing ? 'La actualización se está preparando. Vuelve a pulsar Actualizar.' : 'La aplicación está actualizada.';
  }
  if (!window.confirm('¿Aplicar la actualización y recargar la aplicación?')) return 'Actualización pendiente.';
  const activate = async () => {
    const roots = [document.body, ...Array.from(document.querySelectorAll('iframe'),
      frame => frame.contentDocument?.documentElement).filter(Boolean)];
    const states = roots.map(root => [root, root.inert]);
    try {
      for (const [root] of states) root.inert = true;
      await prepareReload();
      const waiting = registration.waiting;
      if (!waiting) return 'La actualización ya se ha aplicado. Puedes recargar.';
      const channel = new MessageChannel();
      // Keep the write lock until the controller changes or activation is refused.
      return await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => finish(new Error('No se pudo confirmar la actualización. Vuelve a intentarlo.')), 30000);
        const changed = () => {
          finish(null, 'Aplicando actualización…');
          location.reload();
        };
        function finish(error, message) {
          clearTimeout(timeout);
          channel.port1.close();
          navigator.serviceWorker.removeEventListener('controllerchange', changed);
          if (error) reject(error); else resolve(message);
        }
        navigator.serviceWorker.addEventListener('controllerchange', changed, { once: true });
        channel.port1.onmessage = ({ data }) => {
          if (!data?.ok) finish(new Error(data?.message || 'No se pudo activar la actualización.'));
        };
        try { waiting.postMessage('activate', [channel.port2]); }
        catch (error) { finish(error); }
      });
    } finally {
      for (const [root, previous] of states) root.inert = previous;
    }
  };
  return withWorkspaceLock(activate);
}
