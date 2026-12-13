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

// WebKit can grant the lock before the winning tab's localStorage update
// reaches the next tab. IndexedDB shares the receipt without copying the draft.
export function withExamDraftLock(work, locks = globalThis.navigator?.locks) {
  if (!locks?.request) throw Error('Este navegador no puede coordinar el guardado del examen entre ventanas.');
  return locks.request(key, async () => {
    const db = await openLocalDatabase('atl-v1:exam-draft-revision', db => db.createObjectStore(store), storageError);
    try {
      const receipt = await readRevision(db);
      const current = localStorage.getItem(key);
      const before = await fingerprint(current);
      const stale = receipt !== undefined && receipt.previous === before && receipt.current !== before;
      const set = raw => raw === null ? localStorage.removeItem(key) : localStorage.setItem(key, raw);
      return await work({ current, stale, revision: receipt?.current, async write(raw) {
        const next = await fingerprint(raw);
        let changed = false;
        try {
          await new Promise((resolve, reject) => {
            const transaction = db.transaction(store, 'readwrite');
            const request = transaction.objectStore(store).put({ previous: before, current: next }, key);
            let failure;
            request.onsuccess = () => {
              try {
                if (localStorage.getItem(key) !== current) throw Error(storageError);
                set(raw);
                changed = true;
              } catch (error) {
                failure = error;
                transaction.abort();
              }
            };
            transaction.oncomplete = resolve;
            transaction.onabort = () => reject(failure ?? transaction.error ?? Error(storageError));
          });
        } catch (error) {
          if (changed && localStorage.getItem(key) === raw) set(current);
          throw error;
        }
        return next;
      } });
    } finally { db.close(); }
  });
}
