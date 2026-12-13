// Physical PAU storage for the integrated app. The logical CorpusV1 contract
// stays unchanged for notebooks, backups and Dropbox, including row order.
export const PAU_STORE = 'pau-sources';
export const PAU_DATABASE_VERSION = 2;
const KEY = 'current';
// This is the persisted v2 placement rule, NOT the documentary classifier.
// A change requires a schema migration; old databases can legitimately have
// a source with incomplete metadata in the personal half.
const belongsToV2PauStore = text => Boolean(text?.selectividad) ||
  (typeof text?.id === 'string' && (text.id.startsWith('pau.cv.') || text.id.startsWith('pau.national.seed.')));

export function splitCorpusRow(row) {
  if (!row || row.key !== KEY || !Number.isSafeInteger(row.revision) || row.revision < 1 ||
      !Array.isArray(row.corpus?.texts)) throw Error('Registro de corpus inválido durante la separación PAU.');
  const personal = [], entries = [];
  row.corpus.texts.forEach((text, index) => {
    if (belongsToV2PauStore(text)) entries.push([index, text]); else personal.push(text);
  });
  return { personal: {...row, corpus:{...row.corpus, texts:personal}},
    pau:{key:KEY, revision:row.revision, entries} };
}

export function joinCorpusRow(personal, pau) {
  if (personal === undefined && pau === undefined) return undefined;
  if (!personal || personal.key !== KEY || !pau || pau.key !== KEY ||
      !Number.isSafeInteger(personal.revision) || personal.revision < 1 ||
      personal.revision !== pau.revision || !Array.isArray(personal.corpus?.texts) ||
      !Array.isArray(pau.entries) || personal.corpus.texts.some(belongsToV2PauStore))
    throw Error('Almacenamiento PAU incompleto o incoherente. No se sobrescriben los datos.');
  const count = personal.corpus.texts.length + pau.entries.length;
  const byIndex = new Map();
  for (const entry of pau.entries) {
    if (!Array.isArray(entry) || entry.length !== 2 || !Number.isSafeInteger(entry[0]) ||
        entry[0] < 0 || entry[0] >= count || byIndex.has(entry[0]) || !belongsToV2PauStore(entry[1]))
      throw Error('Índice del corpus PAU inválido.');
    byIndex.set(entry[0],entry[1]);
  }
  let pos = 0;
  const texts = Array.from({length:count}, (_, index) =>
    byIndex.has(index) ? byIndex.get(index) : personal.corpus.texts[pos++]);
  return {...personal, corpus:{...personal.corpus,texts}};
}

// Called only in the versionchange transaction. All writes and the schema
// upgrade commit together; an abort leaves the original v1 database intact.
export function upgradePauStore(db, tx) {
  if (db.objectStoreNames.contains(PAU_STORE)) return;
  if (!db.objectStoreNames.contains('corpus')) db.createObjectStore('corpus', {keyPath:'key'});
  const source = tx.objectStore('corpus');
  const target = db.createObjectStore(PAU_STORE, {keyPath:'key'});
  const old = source.getAll();
  old.onsuccess = () => {
    try {
      if (old.result.length > 1) throw Error('Más de un corpus legado.');
      if (!old.result.length) return;
      const {personal,pau} = splitCorpusRow(old.result[0]);
      // Verify exact round-trip before replacing the old representation.
      if (JSON.stringify(joinCorpusRow(personal,pau)) !== JSON.stringify(old.result[0]))
        throw Error('La separación PAU no conserva el corpus.');
      target.add(pau);
      source.put(personal);
    } catch { tx.abort(); }
  };
}

export function pauTransaction(db, stores, mode, options) {
  const names = typeof stores === 'string' ? [stores] : [...stores];
  if (names.includes('corpus') && db.objectStoreNames.contains(PAU_STORE) &&
      !names.includes(PAU_STORE)) names.push(PAU_STORE);
  return db.transaction(names, mode, options);
}

// Keep request-style callbacks synchronous within the active IDB transaction.
// No await between read and write, including Safari/WebKit.
function joinedRequest(tx, personal, officialRows, convert) {
  const request = {result:undefined,error:null,onsuccess:null,onerror:null};
  let pending = 2, failed = false;
  function fail(error,event) {
    if (failed) return;
    failed = true;
    request.error = error;
    request.onerror?.(event);
    try { tx.abort(); } catch { /* already aborted */ }
  }
  const done = event => {
    if (--pending || failed) return;
    try { request.result = convert(personal.result,officialRows.result); }
    catch (error) { fail(error,event); return; }
    request.onsuccess?.(event);
  };
  personal.onsuccess = done;
  officialRows.onsuccess = done;
  personal.onerror = event => fail(personal.error,event);
  officialRows.onerror = event => fail(officialRows.error,event);
  return request;
}
function joinRows(a,b) {
  if (a.length > 1 || b.length > 1) throw Error('Más de un registro de corpus.');
  const row = joinCorpusRow(a[0],b[0]);
  return row ? [row] : [];
}

export function pauObjectStore(tx,name) {
  const personal = tx.objectStore(name);
  if (name !== 'corpus' || !tx.objectStoreNames.contains(PAU_STORE)) return personal;
  const pau = tx.objectStore(PAU_STORE);
  const readAll = convert => joinedRequest(tx,personal.getAll(),pau.getAll(),(a,b)=>convert(joinRows(a,b)));
  return {
    keyPath:personal.keyPath,
    get(key) {
      if (key !== KEY) throw Error('Clave de corpus inesperada.');
      return joinedRequest(tx,personal.get(key),pau.get(key),joinCorpusRow);
    },
    getAll:()=>readAll(rows=>rows),
    // The paired getAll checks both stores; no need to clone the entire
    // official payload a second time just to enumerate the logical keys.
    getAllKeys:()=>personal.getAllKeys(),
    count:()=>readAll(rows=>rows.length),
    put(row) {
      const split=splitCorpusRow(row);
      pau.put(split.pau);
      return personal.put(split.personal);
    },
    add(row) {
      const split=splitCorpusRow(row);
      pau.add(split.pau);
      return personal.add(split.personal);
    },
    delete(key) { pau.delete(key); return personal.delete(key); },
    clear() { pau.clear(); return personal.clear(); }
  };
}
