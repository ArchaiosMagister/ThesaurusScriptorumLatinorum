const deadlines = { status: 15000, consult: 30000, consultAt: 30000, importOriginal: 60000, remove: 15000 };

export function createGaffiotWorkerClient({
  createWorker = () => new Worker(new URL('./gaffiot-worker.mjs', import.meta.url), { type: 'module' }),
  timeout = action => deadlines[action]
} = {}) {
  let worker, serial = 0, disposed = false;
  const pending = new Map();
  function fail(error) {
    worker?.terminate();
    worker = undefined;
    for (const { timer, reject } of pending.values()) {
      clearTimeout(timer);
      reject(error);
    }
    pending.clear();
  }
  function getWorker() {
    if (disposed) throw Error('Cliente del Gaffiot cerrado.');
    if (worker) return worker;
    const next = createWorker();
    worker = next;
    next.addEventListener('message', ({ data }) => {
      if (worker !== next) return;
      const request = pending.get(data?.id);
      if (!request) return;
      pending.delete(data.id);
      clearTimeout(request.timer);
      if (data.ok === true) request.resolve(data.value);
      else {
        const error = Error(data.error?.message ?? 'Error de consulta.');
        error.name = data.error?.name ?? 'Error';
        request.reject(error);
      }
    });
    for (const type of ['error', 'messageerror']) next.addEventListener(type, () => {
      if (worker === next) fail(Error('No se pudo abrir Gaffiot. Vuelve a intentarlo.'));
    });
    return next;
  }
  async function request(action, args) {
    if (action !== 'status' && args?.requested !== true) throw Error('Esta operación requiere acción expresa.');
    const active = getWorker(), id = ++serial;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (worker === active && pending.has(id)) fail(Error('Gaffiot no ha respondido a tiempo. Vuelve a intentarlo.'));
      }, timeout(action));
      pending.set(id, { resolve, reject, timer });
      try { active.postMessage({ id, action, args }); }
      catch (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(error);
      }
    });
  }
  return {
    status: () => request('status'), importOriginal: args => request('importOriginal', args),
    remove: args => request('remove', args), consult: args => request('consult', args),
    consultAt: args => request('consultAt', args),
    close() { disposed = true; fail(Error('Cliente del Gaffiot cerrado.')); }
  };
}
