import { openEmergencyDatabase, openLocalDatabase } from './recovery-history.js';

const name = 'atl-v1:workspace-restore';
const store = 'operations';
const payloadKey = 'active';
const stateKey = 'state';
const storageError = 'No se pudo verificar el diario de restauración.';

async function access(mode, work) {
  const db = mode === 'readonly' ? await openEmergencyDatabase(name) :
    await openLocalDatabase(name, database => database.createObjectStore(store), storageError);
  if (!db) return undefined;
  try {
    return await new Promise((resolve, reject) => {
      const tx = mode === 'readwrite' ? db.transaction(store, mode, { durability: 'strict' }) :
        db.transaction(store, mode);
      const readResult = work(tx.objectStore(store), tx);
      tx.oncomplete = () => resolve(readResult());
      tx.onabort = () => reject(tx.error ?? Error(storageError));
    });
  } finally { db.close(); }
}

export async function hasPendingRestore() {
  return Boolean(await access('readonly', records => {
    const request = records.count();
    return () => request.result;
  }));
}

export async function assertNoPendingRestore() {
  if (await hasPendingRestore()) throw Error('Hay una restauración pendiente. Vuelve a abrir Scrinium para recuperarla.');
}

export async function readRestoreJournal() {
  const rows = await access('readonly', records => {
    const payload = records.get(payloadKey);
    const state = records.get(stateKey);
    return () => [payload.result, state.result];
  });
  if (!rows || rows.every(row => row === undefined)) return undefined;
  const [payload, state] = rows;
  if (!payload || payload.id !== state?.id) throw Error(storageError);
  return { ...payload, direction: state.direction };
}

export function startRestoreJournal(operation) {
  return access('readwrite', records => {
    records.add(operation, payloadKey);
    records.add({ id: operation.id, direction: operation.direction }, stateKey);
    return () => undefined;
  });
}

export function updateRestoreJournal(operation, next) {
  return access('readwrite', (records, tx) => {
    // The direction can be updated under quota pressure without rewriting the
    // potentially large target snapshot.
    const request = records.get(stateKey);
    request.onsuccess = () => {
      const pending = request.result;
      if (pending?.id !== operation.id || pending?.direction !== operation.direction) {
        tx.abort();
        return;
      }
      if (next === null) {
        records.delete(payloadKey);
        records.delete(stateKey);
      } else records.put({ ...pending, direction: next }, stateKey);
    };
    return () => undefined;
  });
}
