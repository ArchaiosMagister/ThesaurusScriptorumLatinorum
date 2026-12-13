import { isTeacherKey } from './teacher-records.js';
import { checkpointWithdrawals } from './dropbox-plan.js';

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

async function access(mode, work, {existingOnly = false} = {}) {
  const db = mode === 'readonly' && existingOnly ? await openEmergencyDatabase(name) :
    await openLocalDatabase(name, db => db.createObjectStore('copies', { keyPath: 'id' }),
      'Otra pestaña bloquea el historial de recuperación. Ciérrala y vuelve a intentarlo.');
  if (!db) return undefined;
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('copies', mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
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

export async function listRecoveryCopies({existingOnly = false} = {}) {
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
  }, {existingOnly});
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
      const tx = db.transaction('state', mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
      const request = work(tx.objectStore('state'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? Error('No se pudo guardar el estado de Dropbox.'));
    });
  } finally { db.close(); }
}

const legacyStateKey = name => 'atl-v1:dropbox:' + name;

export async function readLocalWithdrawalLedgers() {
  const [ledgers, checkpoints] = await Promise.all(['withdrawn', 'checkpoint'].map(async kind => {
    const keys = IDBKeyRange.bound(kind + ':', kind + ';', false, true);
    const stored = await syncStateAccess('readonly', store => store.getAll(keys));
    const legacy = Object.keys(localStorage).filter(key => key.startsWith(legacyStateKey(kind + ':')))
      .map(key => localStorage.getItem(key)).filter(raw => raw !== null).map(raw => JSON.parse(raw));
    return [...stored, ...legacy];
  }));
  return [...ledgers, ...checkpoints.map(checkpointWithdrawals)];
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

// Archived originals remain raw strings: their contents are deliberately
// never parsed or installed as current teacher records or examination drafts.
export const teacherRecoveryName = 'atl-v1:teacher-recovery';

export function validateRecoveryOriginal(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row) ||
      Object.keys(row).length !== 4 || !['id','key','raw','date'].every(key => Object.hasOwn(row,key)) ||
      typeof row.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(row.id) ||
      !(isTeacherKey(row.key) || row.key === 'atl-v1:examinator.current') ||
      typeof row.raw !== 'string' || typeof row.date !== 'string' ||
      !Number.isFinite(Date.parse(row.date))) throw Error('Original docente de recuperación inválido.');
  return row;
}

// Recovery originals form an append-only archive. Older full copies may
// lack it entirely; identical IDs must never overwrite different raw bytes.
export function mergeRecoveryOriginals(local, incoming) {
  const known = new Map();
  for (const [id,row] of [...local,...incoming]) {
    validateRecoveryOriginal(row);
    if (row.id !== id) throw Error('Identidad del original docente incoherente.');
    const previous = known.get(id);
    if (previous && ['key','raw','date'].some(field => previous[field] !== row[field]))
      throw Error('Hay originales docentes incompatibles con el mismo identificador.');
    if (!previous) known.set(id,row);
  }
  return [...known].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);
}

// Store damaged raw strings independently of validated backup envelopes.
async function teacherRecoveryAccess(mode, work) {
  const db = await openLocalDatabase(teacherRecoveryName,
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
  const row = validateRecoveryOriginal({ id: crypto.randomUUID(), key, raw, date: new Date().toISOString() });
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

// The rescue envelope is intentionally not accepted by any restore or sync
// path. Read committed data without installing schemas or repairing anything.
export const emergencyFormat = 'administrator-textorum-latinorum-emergency';
export const emergencySyncKey = key => typeof key === 'string' &&
  /^(?:withdrawn|checkpoint|checkpoint-pending|damaged-checkpoint|damaged-checkpoint-pending):.+$/u.test(key);

export function openEmergencyDatabase(name, factory = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    const request = factory.open(name);
    let absent = false, abandoned = false;
    request.onblocked = () => {
      abandoned = true;
      reject(Error('Otra ventana bloquea la lectura de emergencia.'));
    };
    request.onupgradeneeded = () => {
      // Opening a nonexistent database would create it. Abort instead.
      absent = !abandoned;
      request.transaction.abort();
    };
    request.onerror = () => {
      if (absent) resolve(null);
      else reject(request.error ?? Error('No se pudo abrir el almacén.'));
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (abandoned) db.close();
      else resolve(db);
    };
  });
}

// Read the physical stores individually so that a damaged or mismatched
// PAU split cannot prevent access to the other half or unrelated collections.
export async function readEmergencyDatabase(name, allowed, factory = globalThis.indexedDB) {
  const db = await openEmergencyDatabase(name, factory);
  const stores = {}, absentStores = [], issues = [];
  if (!db) return { status:'absent', stores, absentStores, issues };
  try {
    for (const [store, include] of Object.entries(allowed)) {
      if (!db.objectStoreNames.contains(store)) { absentStores.push(store); continue; }
      try {
        const rows = await new Promise((resolve,reject) => {
          const tx = db.transaction(store,'readonly');
          const result = [];
          tx.oncomplete = () => resolve(result);
          tx.onabort = () => reject(tx.error ?? Error('Lectura cancelada.'));
          const request = tx.objectStore(store).openCursor();
          request.onerror = () => reject(request.error ?? Error('No se pudo leer la colección.'));
          request.onsuccess = () => {
            const cursor = request.result;
            if (!cursor) return;
            try {
              if (!include || include(cursor.key)) {
                const entry = [cursor.key,cursor.value];
                // Most persisted values are already JSON. Do not lose an
                // entire collection if one row cannot be serialized.
                let nonJson = false;
                JSON.stringify(entry, function(key,value) {
                  const raw = this[key];
                  if (raw === undefined || (typeof raw === 'number' && !Number.isFinite(raw)) ||
                      (raw && typeof raw === 'object' && !Array.isArray(raw) &&
                       ![Object.prototype,null].includes(Object.getPrototypeOf(raw)))) nonJson = true;
                  return value;
                });
                result.push(entry);
                if (nonJson) issues.push({store, message:'Un registro tiene valores fuera del modelo JSON; se conserva su representación JSON.'});
              }
            } catch {
              issues.push({store, message:'Un registro no se pudo representar como JSON.'});
            }
            cursor.continue();
          };
        });
        stores[store] = rows;
      } catch (error) {
        issues.push({store,message:error.message});
      }
    }
    return { status:issues.length ? 'partial' : 'read', version:db.version, stores, absentStores, issues };
  } finally { db.close(); }
}

export async function captureEmergencySnapshot({ storage = globalThis.localStorage,
  allowedPreference, sources, reader = readEmergencyDatabase, now = () => new Date().toISOString() }) {
  const exportedAt = now(), preferences = {}, databases = {}, issues = [];
  // The caller supplies the same allowlist as ordinary backups plus the
  // explicit recovery keys. Never enumerate arbitrary origin data into JSON.
  try {
    for (const key of Object.keys(storage).filter(allowedPreference)) {
      try {
        const raw = storage.getItem(key);
        if (typeof raw === 'string') preferences[key] = raw;
        else issues.push({section:'preferences',message:'Un registro desapareció durante la lectura.'});
      } catch (error) { issues.push({section:'preferences',message:error.message}); }
    }
  } catch (error) { issues.push({section:'preferences',message:error.message}); }
  // Read sequentially to limit peak memory and retain every accessible store
  // even when an independent database cannot be opened.
  for (const [name, allowed] of Object.entries(sources)) {
    try {
      const {issues:problems, ...result} = await reader(name, allowed);
      databases[name] = result;
      issues.push(...problems.map(problem => ({section:name,...problem})));
    } catch (error) {
      databases[name] = {status:'unavailable'};
      issues.push({section:name,message:error.message});
    }
  }
  return {format:emergencyFormat,version:1,exportedAt,restorable:false,
    preferences,databases,issues};
}
