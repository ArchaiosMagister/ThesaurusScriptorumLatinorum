import { openLocalDatabase } from './recovery-history.js';

const key = 'atl-v1:examinator.current';
const store = 'revision';
const storageError = 'No se pudo verificar el guardado del examen entre ventanas.';

async function fingerprint(raw) {
  if (raw === null) return null;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function readRevision(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function writeRevision(db, receipt, verifyMirror) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, 'readwrite', { durability: 'strict' });
    const request = transaction.objectStore(store).put(receipt, key);
    let failure;
    request.onsuccess = () => {
      try { verifyMirror(); }
      catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(failure ?? transaction.error ?? Error(storageError));
  });
}

// Keep the legacy mirror during the migration. The IndexedDB receipt includes
// the same bytes so a new editor can read a verified revision even if WebKit
// grants its lock before the updated mirror reaches that tab.
export function withExamDraftLock(work, locks = globalThis.navigator?.locks) {
  if (!locks?.request) throw Error('Este navegador no puede coordinar el guardado del examen entre ventanas.');
  return locks.request(key, async () => {
    const db = await openLocalDatabase('atl-v1:exam-draft-revision', db => db.createObjectStore(store), storageError);
    try {
      let receipt = await readRevision(db);
      const mirror = localStorage.getItem(key);
      const before = await fingerprint(mirror);
      const stale = receipt !== undefined && receipt.previous === before && receipt.current !== before;
      const assertMirror = () => {
        if (localStorage.getItem(key) !== mirror) throw Error(storageError);
      };
      if (mirror !== null && !stale && (!receipt || !Object.hasOwn(receipt, 'raw'))) {
        const migrated = { previous: receipt?.previous ?? null, current: before, raw: mirror };
        try {
          await writeRevision(db, migrated, assertMirror);
          receipt = migrated;
        } catch { /* A legacy draft stays readable if backfilling is unavailable. */ }
      }
      const raw = receipt?.raw;
      const verified = (raw === null || typeof raw === 'string') &&
        (receipt.current === before || stale) && await fingerprint(raw) === receipt.current;
      const current = verified ? raw : mirror;
      const set = raw => raw === null ? localStorage.removeItem(key) : localStorage.setItem(key, raw);
      return await work({ current, stale, revision: receipt?.current, async write(raw) {
        if (stale) throw Error(storageError);
        const next = await fingerprint(raw);
        let changed = false;
        try {
          await writeRevision(db, { previous: before, current: next, raw }, () => {
            assertMirror();
            set(raw);
            changed = true;
          });
        } catch (error) {
          if (changed && localStorage.getItem(key) === raw) set(mirror);
          throw error;
        }
        return next;
      } });
    } finally { db.close(); }
  });
}
