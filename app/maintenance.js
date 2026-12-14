import { listRecoveryCopies } from './recovery-history.js';
import { hasPendingRestore } from './workspace-restore-journal.js';

const unknown = 'No disponible';
export const fullExportReceipt = 'atl-v1:maintenance:last-full-export';
const validDate = date => typeof date === 'string' && date.length <= 40 && Number.isFinite(Date.parse(date));
export function recordFullExport(date, storage) {
  try {
    if (validDate(date)) (storage ?? globalThis.localStorage).setItem(fullExportReceipt,date);
  } catch { /* Optional receipt; the export itself remains successful. */ }
}
export function readFullExport(storage) {
  try {
    const date = (storage ?? globalThis.localStorage).getItem(fullExportReceipt);
    return validDate(date) ? date : null;
  } catch { return null; }
}
function dateLabel(date, missing = 'Sin constancia en este dispositivo') {
  return validDate(date) ? new Date(date).toLocaleString('es-ES') : missing;
}
const bytes = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const mib = value => (value / 1048576).toLocaleString('es-ES',{maximumFractionDigits:1}) + ' MiB';
export function storageEstimateLabel(value) {
  if (!bytes(value?.usage)) return unknown;
  return mib(value.usage) + (bytes(value.quota) && value.quota > 0 ? ' de ' + mib(value.quota) : '') +
    ' (aprox., origen compartido)';
}

const validRevision = value => typeof value === 'string' && /^[a-f0-9]{20}$/u.test(value);
export function validCacheStatus(value) {
  return value?.ok === true && validRevision(value.revision) &&
    Number.isSafeInteger(value.total) && value.total > 0 &&
    Number.isSafeInteger(value.present) && value.present >= 0 && value.present <= value.total &&
    typeof value.marker === 'boolean' && typeof value.preparing === 'boolean';
}
export function offlineStatusLabel(value) {
  if (!validCacheStatus(value)) return 'Estado de la caché no disponible';
  const count = value.present + '/' + value.total + ' recursos';
  if (value.preparing) return 'Preparación en curso · ' + count;
  if (value.present < value.total) return 'Caché parcial · ' + count;
  return (value.marker ? 'Descarga completa registrada' : 'Descarga completa no acreditada') +
    ' · ' + count + ' presentes; huellas no comprobadas ahora';
}
// Ask only the worker controlling this document. Never register, update,
// prepare a pack, or fetch the deployed version merely to show diagnostics.
export function queryMaintenanceWorker(worker, message, accept, limit = 3000) {
  if (!worker) return Promise.resolve(null);
  return new Promise(resolve => {
    let channel, timer, done = false;
    function finish(value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      channel?.port1.close();
      channel?.port2.close();
      resolve(value);
    }
    try {
      channel = new MessageChannel();
      timer = setTimeout(()=>finish(null),limit);
      channel.port1.onmessage = ({data})=>finish(accept(data) ? data : null);
      channel.port1.onmessageerror = ()=>finish(null);
      worker.postMessage(message,[channel.port2]);
    } catch { finish(null); }
  });
}
function readWithDeadline(task,limit = 6000) {
  let timer;
  return Promise.race([
    Promise.resolve().then(task).catch(()=>null),
    new Promise(resolve=>{timer=setTimeout(()=>resolve(null),limit);})
  ]).finally(()=>clearTimeout(timer));
}

export function setupMaintenance(dialog, readDropbox = () => null) {
  const details = dialog.querySelector('#maintenance-details');
  const refresh = details.querySelector('#maintenance-refresh');
  const status = details.querySelector('#maintenance-status');
  const set = (id,text) => { details.querySelector('#maintenance-'+id).textContent=text; };
  let ticket = 0;
  let reading = false;
  function active() { return dialog.open && details.open; }
  async function inspect() {
    if (!active() || reading) return;
    reading = true;
    const generation = ++ticket;
    refresh.disabled = true;
    status.textContent = 'Consultando el estado local…';
    set('network',navigator.onLine ? 'Con conexión (según el navegador)' : 'Sin conexión');
    for (const id of ['version','offline','usage','persistence','recovery','export','dropbox','sync','pending'])
      set(id,'Consultando…');
    try {
      const current = navigator.serviceWorker?.controller;
      const [cache,version,estimate,persisted,copies,pending,dropbox] = await Promise.all([
        queryMaintenanceWorker(current,'cache-status',validCacheStatus),
        queryMaintenanceWorker(current,'revision',data=>validRevision(data?.revision)),
        readWithDeadline(()=>navigator.storage?.estimate?.()),
        readWithDeadline(()=>navigator.storage?.persisted?.()),
        readWithDeadline(()=>listRecoveryCopies({existingOnly:true})),
        readWithDeadline(()=>hasPendingRestore()),
        readWithDeadline(readDropbox)
      ]);
      if (generation !== ticket || !active()) return;
      const changed = current !== navigator.serviceWorker?.controller;
      set('version',changed ? 'La revisión ha cambiado; vuelve a consultar' : (cache?.revision ?? version?.revision ?? unknown));
      set('offline',changed ? 'Vuelve a consultar la nueva revisión' : !current ? 'Sin trabajador activo' : offlineStatusLabel(cache));
      set('usage',storageEstimateLabel(estimate));
      set('persistence',persisted === true ? 'Concedida por el navegador' : persisted === false ? 'No concedida; el navegador puede liberar espacio' : unknown);
      const latest = Array.isArray(copies) ? copies.find(row=>row.verified === true && validDate(row.date)) : null;
      set('recovery',latest ? dateLabel(latest.date)+' · '+copies.length+' copias locales' :
        Array.isArray(copies) ? 'No consta una copia local verificada' : unknown);
      set('export',dateLabel(readFullExport()));
      set('dropbox',dropbox?.state ?? unknown);
      set('sync',dateLabel(dropbox?.lastSync,dropbox?.state === 'Sin vincular' ? 'No procede' : 'Sin constancia en este dispositivo'));
      set('pending',pending === true ? 'Hay una operación pendiente de recuperación' : pending === false ? 'Ninguna detectada' : unknown);
      status.textContent = 'Consultado a las '+new Date().toLocaleTimeString('es-ES')+'.';
    } catch {
      if (generation === ticket && active()) status.textContent = 'No se pudo completar el diagnóstico. Vuelve a consultar.';
    } finally {
      reading = false;
      refresh.disabled = false;
      // A new open may have arrived while an earlier read was still finishing.
      if (generation !== ticket && active()) void inspect();
    }
  }
  function changed() {
    ++ticket;
    if (active()) void inspect();
  }
  details.addEventListener('toggle',changed);
  refresh.addEventListener('click',()=>void inspect());
  // Both the backup entry point and the return from Dropbox open this modal.
  new MutationObserver(changed).observe(dialog,{attributes:true,attributeFilter:['open']});
  return { refresh:()=>{if(active()) void inspect();} };
}
