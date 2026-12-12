const name = 'atl-v1:recovery-history';

// A blocked open is not cancelled by rejecting its promise. Close a late
// connection (and abort a late schema upgrade) so it cannot block another tab.
export function openLocalDatabase(name, upgrade, message, factory = globalThis.indexedDB, version = 1) {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, version);
    let abandoned = false;
    request.onblocked = () => { abandoned = true; reject(Error(message)); };
    request.onerror = () => reject(request.error ?? Error(message));
    request.onupgradeneeded = () => {
      if (abandoned) { request.transaction.abort(); return; }
      upgrade(request.result, request.transaction);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (abandoned) db.close(); else resolve(db);
    };
  });
}

async function access(mode, work) {
  const db = await openLocalDatabase(name, db => db.createObjectStore('copies', { keyPath: 'id' }),
    'Otra pestaña bloquea el historial de recuperación. Ciérrala y vuelve a intentarlo.');
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('copies', mode);
      const request = work(tx.objectStore('copies'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? Error('No se pudo guardar el historial.'));
    });
  } finally {
    db.close();
  }
}

const routineReason = 'Antes de sincronizar con Dropbox';
const newestFirst = (a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
function recoveryMetadata(row) {
  return { id: row.id, date: row.date, reason: row.reason, bytes: row.bytes,
    retention: row.retention, verified: row.verified === true, digest: row.copy?.sha256 };
}

// Only verified routine snapshots created under this policy may expire.
// Historical and destructive-operation copies must never be auto-deleted.
export function recoveryEvictions(rows, currentId, {limit=12,maxBytes=128*1024*1024}={}) {
  const automatic = rows.filter(row => row.retention === 'routine' && row.verified === true &&
    Number.isSafeInteger(row.bytes) && row.bytes >= 0).sort(newestFirst);
  const keep = new Set();
  if (automatic.length) keep.add(automatic[0].id);
  if (automatic.some(row=>row.id===currentId)) keep.add(currentId);
  let bytes = automatic.filter(row=>keep.has(row.id)).reduce((n,row)=>n+row.bytes,0);
  for (const row of automatic) {
    if (keep.has(row.id)) continue;
    if (keep.size < limit && bytes + row.bytes <= maxBytes) {
      keep.add(row.id);
      bytes += row.bytes;
    }
  }
  return automatic.filter(row=>!keep.has(row.id)).map(row=>row.id);
}

export async function saveRecoveryCopy(copy, reason) {
  const record = { id: copy.contentHash, date: copy.exportedAt, reason, copy,
    bytes: new Blob([JSON.stringify(copy)]).size, verified: false };
  await access('readwrite', store => {
    const request = store.get(record.id);
    request.onsuccess = () => {
      const previous = request.result;
      // The same content can be captured for a later sync: never downgrade
      // the protection of a previously critical or pre-policy snapshot.
      const retention = reason === routineReason && (!previous || previous.retention === 'routine')
        ? 'routine' : 'protected';
      store.put({ ...record, retention });
    };
    return request;
  });
  const saved = await readRecoveryCopy(record.id);
  if (!saved || saved.copy.sha256 !== copy.sha256)
    throw Error('La copia de recuperación cambió mientras se verificaba. Vuelve a intentarlo.');
  return saved.copy;
}

// Called only after the caller has verified the read-back copy's full hash.
// Mark and prune in the same IDB transaction; never prune if verification of
// the newly created copy fails or its contents have been replaced.
export async function finalizeRecoveryCopy(copy) {
  let confirmed = false;
  await access('readwrite', store => {
    const rows = [];
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        const row = cursor.value;
        if (row.id === copy.contentHash && row.copy?.sha256 === copy.sha256) {
          row.verified = true;
          cursor.update(row);
          confirmed = true;
        }
        rows.push(recoveryMetadata(row));
        cursor.continue();
      } else if (confirmed) {
        for (const id of recoveryEvictions(rows,copy.contentHash)) store.delete(id);
      }
    };
    return request;
  });
  if (!confirmed) throw Error('La copia de recuperación ya no coincide con la versión verificada.');
}

export function readRecoveryCopy(id) {
  return access('readonly', store => store.get(id));
}

export async function listRecoveryCopies() {
  const entries = [];
  await access('readonly', store => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      entries.push(recoveryMetadata(cursor.value));
      cursor.continue();
    };
    return request;
  });
  return entries.sort(newestFirst);
}

// Explicit, non-destructive cleanup of local recovery snapshots. Verify the
// card revision and always retain the most recent recovery point.
export async function removeRecoveryCopy(expected) {
  let problem = 'La copia de recuperación ya no está disponible.';
  await access('readwrite', store => {
    const rows = [];
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        rows.push(recoveryMetadata(cursor.value));
        cursor.continue();
        return;
      }
      rows.sort(newestFirst);
      const current = rows.find(row=>row.id===expected.id);
      if (!current) return;
      if (current.date !== expected.date || current.digest !== expected.digest || current.reason !== expected.reason) {
        problem = 'La copia ha cambiado. Vuelve a abrir el historial de recuperación.';
        return;
      }
      if (rows[0].id === current.id) {
        problem = 'Se debe conservar la copia de recuperación más reciente.';
        return;
      }
      store.delete(current.id);
      problem = null;
    };
    return request;
  });
  if (problem) throw Error(problem);
}


// Separate database: the sync journal is potentially much larger than the
// browser's localStorage quota. Credentials remain in their original store.
async function syncStateAccess(mode, work) {
  const db = await openLocalDatabase('atl-v1:dropbox-state', db => db.createObjectStore('state'),
    'Otra pestaña bloquea el estado de Dropbox.');
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('state', mode);
      const request = work(tx.objectStore('state'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? Error('No se pudo guardar el estado de Dropbox.'));
    });
  } finally { db.close(); }
}

const legacyStateKey = name => 'atl-v1:dropbox:' + name;

export function readLocalWithdrawalLedgers() {
  const keys = IDBKeyRange.bound('withdrawn:', 'withdrawn;', false, true);
  return syncStateAccess('readonly', store => store.getAll(keys));
}

export async function readSyncState(name, {ignoreInvalidLegacy = false} = {}) {
  const existing = await syncStateAccess('readonly', store => store.get(name));
  const legacy = localStorage.getItem(legacyStateKey(name));
  if (legacy === null) return existing ?? null;
  let previous;
  try { previous = JSON.parse(legacy); }
  catch (error) {
    if (!ignoreInvalidLegacy) throw error;
    if (localStorage.getItem(legacyStateKey(name)) !== legacy) throw error;
    const recoveryKey = legacyStateKey('damaged-' + name);
    if (localStorage.getItem(recoveryKey) === null) localStorage.setItem(recoveryKey, legacy);
    else if (localStorage.getItem(recoveryKey) !== legacy) throw error;
    localStorage.removeItem(legacyStateKey(name));
    return existing ?? null;
  }
  if (existing !== undefined && JSON.stringify(existing) !== JSON.stringify(previous))
    throw Error('El estado de Dropbox cambió desde una versión anterior. Cierra las otras pestañas antes de continuar.');
  if (existing === undefined) await syncStateAccess('readwrite', store => store.put(previous, name));
  // Only retire the old copy after the new transaction has committed.
  if (localStorage.getItem(legacyStateKey(name)) !== legacy)
    throw Error('Otra pestaña modificó el estado de Dropbox durante la migración.');
  localStorage.removeItem(legacyStateKey(name));
  return previous;
}

export async function saveSyncState(name, value) {
  if (localStorage.getItem(legacyStateKey(name)) !== null)
    throw Error('Otra versión de la aplicación modificó el estado de Dropbox.');
  await syncStateAccess('readwrite', store => store.put(value, name));
}

export async function removeSyncState(name) {
  if (localStorage.getItem(legacyStateKey(name)) !== null)
    throw Error('Otra versión de la aplicación modificó el estado de Dropbox.');
  await syncStateAccess('readwrite', store => store.delete(name));
}

// Store damaged raw strings independently of validated backup envelopes.
async function teacherRecoveryAccess(mode, work) {
  const db = await openLocalDatabase('atl-v1:teacher-recovery',
    db => db.createObjectStore('records', { keyPath: 'id' }),
    'Otra ventana bloquea la recuperación de registros docentes.');
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction('records',mode);
      const request = work(tx.objectStore('records'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? Error('No se pudo guardar el original dañado.'));
    });
  } finally { db.close(); }
}

export async function preserveDamagedTeacherRecord({ key, raw }) {
  const row = { id: crypto.randomUUID(), key, raw, date: new Date().toISOString() };
  await teacherRecoveryAccess('readwrite', store => store.add(row));
  const verified = await teacherRecoveryAccess('readonly', store => store.get(row.id));
  if (!verified || verified.key !== key || verified.raw !== raw || verified.date !== row.date)
    throw Error('No se pudo verificar la copia exacta del registro dañado.');
  return row.id;
}

export function readDamagedTeacherOriginals() {
  // Materialize the raw strings on explicit export, not on history refresh.
  return teacherRecoveryAccess('readonly', store => store.getAll());
}

export function preserveDamagedExamDraft(raw) {
  if (typeof raw !== 'string') throw Error('No se puede conservar una copia automática sin sus bytes originales.');
  return preserveDamagedTeacherRecord({key:'atl-v1:examinator.current',raw});
}
