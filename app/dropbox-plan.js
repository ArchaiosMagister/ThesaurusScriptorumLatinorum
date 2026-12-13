import { ratifiedJournalKey } from './ratified-journal.js';

export class SyncConflict extends Error {}

export function selectEditor(localHash, remoteHash, checkpoint, localIsEmpty, preference) {
  if (localHash === remoteHash) return 'same';
  if (localHash === checkpoint || (!checkpoint && localIsEmpty)) return 'download';
  if (remoteHash === checkpoint) return 'upload';
  if (preference === 'local') return 'upload';
  if (preference === 'remote') return 'download';
  throw new SyncConflict('El banco o los cuadernos difieren entre este dispositivo y Dropbox.');
}

/** Reconciliación de tres vías: ausencia + huella anterior equivale a una baja, no a un alta. */
export function mergeUsages(local, remote, checkpoints, fingerprint, conflict = null, preference, { requireKnownBase = false } = {}) {
  const localRows = new Map(local), remoteRows = new Map(remote);
  const merged = new Map();
  const ids = new Set([...localRows.keys(), ...remoteRows.keys(), ...checkpoints.keys()]);
  for (const id of ids) {
    const localHash = localRows.has(id) ? fingerprint(localRows.get(id)) : null;
    const remoteHash = remoteRows.has(id) ? fingerprint(remoteRows.get(id)) : null;
    if (localHash === remoteHash) {
      if (localRows.has(id)) merged.set(id, localRows.get(id));
      continue;
    }
    const oldHash = checkpoints.get(id);
    const changedLocally = oldHash === undefined ? localHash !== null : localHash !== oldHash;
    const changedRemotely = oldHash === undefined ? remoteHash !== null : remoteHash !== oldHash;
    const choice = typeof preference === 'function' ? preference(id) : preference;
    const uncertain = oldHash === null || (oldHash === undefined && requireKnownBase);
    if ((uncertain || (changedLocally && changedRemotely)) && !choice) {
      const localRow = localRows.get(id), remoteRow = remoteRows.get(id);
      const title = localRow?.title ?? remoteRow?.title ?? id;
      const details = {
        local: describeSyncRecord(localRow, id, oldHash === undefined),
        remote: describeSyncRecord(remoteRow, id, oldHash === undefined)
      };
      const message = typeof conflict === 'function' ? conflict(id, localRow, remoteRow) : conflict;
      const error = new SyncConflict(uncertain ? 'No se puede distinguir un alta de una reaparición de un registro retirado: «' + title + '». Elige expresamente qué versión conservar.' : message || 'El uso del examen «' + title + '» cambió o se eliminó en ambos dispositivos. Se han conservado las dos versiones.');
      error.item = id;
      error.details = details;
      throw error;
    }
    const useLocal = uncertain && choice ? choice === 'local' : changedLocally && (!changedRemotely || choice === 'local');
    const winner = useLocal ? localRows : remoteRows;
    if (winner.has(id)) merged.set(id, winner.get(id));
  }
  return [...merged].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

// Preserve known deletions even when both devices no longer contain the record.
export function retainKnownAbsences(previous, current) {
  const next = new Map(current);
  for (const [id] of previous ?? []) if (!next.has(id)) next.set(id, null);
  return [...next].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);
}

export function validCheckpointRows(rows) {
  return Array.isArray(rows) && rows.every(row => Array.isArray(row) && row.length === 2 &&
    typeof row[0] === 'string' && (row[1] === null || (typeof row[1] === 'string' && /^[a-f0-9]{64}$/i.test(row[1])))) &&
    new Set(rows.map(([id]) => id)).size === rows.length ? rows : null;
}

export const withdrawalCollections = ['teacher', 'usages'];

export function checkpointWithdrawals(checkpoint) {
  return Object.fromEntries(withdrawalCollections.map(name => [
    name, (validCheckpointRows(checkpoint?.[name]) ?? []).filter(([, hash]) => hash === null).map(([id]) => id)
  ]));
}

export function validateWithdrawals(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(name => !withdrawalCollections.includes(name)))
    throw Error('El registro de bajas de Dropbox no es válido.');
  for (const ids of Object.values(value)) {
    if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length)
      throw Error('El registro de bajas de Dropbox contiene identificadores inválidos.');
  }
  return value;
}

export function unionWithdrawals(...sources) {
  const result = {};
  for (const name of withdrawalCollections) {
    const ids = new Set();
    for (const source of sources) for (const id of source?.[name] ?? []) ids.add(id);
    if (ids.size) result[name] = [...ids].sort();
  }
  return result;
}

export function withoutWithdrawn(data, withdrawn, localTeacher) {
  const result = { ...data };
  if (Object.keys(withdrawn).length) result.withdrawn = withdrawn;
  for (const name of withdrawalCollections) {
    if (!withdrawn[name]?.length) continue;
    const rows = data[name] ?? (name === 'teacher' ? localTeacher : undefined);
    if (!rows) continue;
    const ids = new Set(withdrawn[name]);
    result[name] = rows.filter(([id]) => !ids.has(id));
  }
  return result;
}

function describeSyncRecord(record,id,newRecord) {
  if (!record) return 'Eliminado o ausente';
  if (typeof record.done === 'boolean') return record.done ? 'Hecho' : 'Pendiente';
  const row=record.row?.edition ?? record;
  const title=row.title || row.label || row.name || row.textId || row.snapshot?.titulo || '';
  const src=row.source || {};
  const reference=[src.author,src.work,src.reference].filter(Boolean).join(', ');
  const exam=row.selectividad;
  const pau=exam?[exam.community,exam.year,exam.session,exam.option].filter(Boolean).join(' · '):'';
  const changed=newRecord?'Alta distinta':'Modificado';
  return [changed,title||String(id),reference,pau].filter(Boolean).join(' — ');
}

/** Una sincronización interrumpida solo puede reanudarse sobre estados conocidos. */
export function isRecoverableSync(current, before, after) {
  return Object.keys(before).length > 0 && Object.keys(before).length === Object.keys(after).length &&
    Object.keys(current).length === Object.keys(before).length &&
    Object.keys(before).every(name => typeof before[name] === 'string' &&
      typeof after[name] === 'string' && (current[name] === before[name] || current[name] === after[name]));
}

export function isRecoverablePreferenceCollection(current, before, after) {
  const maps = [current, before, after].map(rows => new Map(rows));
  const [present, previous, target] = maps;
  return [...new Set(maps.flatMap(rows => [...rows.keys()]))].every(key => {
    const hash = present.get(key);
    return hash === previous.get(key) || hash === target.get(key);
  });
}

export function changedBankReviewKeys(before, after) {
  const previous = new Map(before ?? []);
  const target = new Map(after ?? []);
  return [...new Set([...previous.keys(), ...target.keys()])]
    .filter(key => JSON.stringify(previous.get(key)) !== JSON.stringify(target.get(key)));
}

export function projectBankReviewChanges(current, after, changed) {
  const reviews = new Map(current);
  const target = new Map(after);
  for (const key of changed) {
    if (target.has(key)) reviews.set(key, target.get(key));
    else reviews.delete(key);
  }
  return [...reviews].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

const reviewKey = row => [row.start, row.end, row.tagId].join(':');
export function applyBankReviewDecision(cached, decision) {
  if (!decision) return null;
  const existing = new Map((Array.isArray(cached?.pending) ? cached.pending : []).map(row => [reviewKey(row), row]));
  const pending = decision.pending.map(row => {
    const old = cached?.version === decision.version ? existing.get(reviewKey(row)) : null;
    return old && old.state === row.state ? { ...row, evidence: old.evidence ?? [], alternatives: old.alternatives ?? [] } : row;
  });
  // Do not inherit stale versions or old, deleted pending rows.
  return { ...decision, pending };
}

export function editorForComparison(editor) {
  const internalKeys = [ratifiedJournalKey, 'migration-legacy-v1', 'workspace-revision'];
  return Object.fromEntries(Object.entries(editor).map(([name, stores]) => [name, {
    ...stores,
    corpus: stores.corpus.map(([key, { revision, ...row }]) => [key, row]),
    ...(stores.meta && { meta: stores.meta.filter(([key]) => !internalKeys.includes(key)) })
  }]));
}

// Keep each editorial notebook together with the history that validates its revision.
function editorParts(editor) {
  // Copy only the containers that are modified below. The previous full
  // structuredClone doubled the live bank on every fingerprint operation.
  const remainder = Object.fromEntries(Object.entries(editor).map(([name,original]) => {
    const stores = { ...original };
    if (stores.corpus?.length) {
      const [key,row] = stores.corpus[0];
      stores.corpus = [[key,{ ...row, corpus: { ...row.corpus } }], ...stores.corpus.slice(1)];
    }
    return [name,stores];
  }));
  const parts = [];
  for (const [name, stores] of Object.entries(remainder)) {
    if (stores.editions) {
      const histories = new Map();
      for (const entry of stores.history) {
        const id = entry[0][0];
        if (!histories.has(id)) histories.set(id, []);
        histories.get(id).push(entry);
      }
      for (const [id, row] of stores.editions)
        parts.push([JSON.stringify([name, 'edition', id]), { row, history: histories.get(id) ?? [] }]);
      stores.editions = [];
      stores.history = [];
    }
    const corpus = stores.corpus[0]?.[1]?.corpus;
    if (!corpus) continue;
    for (const field of ['texts', 'notebooks', 'tags', 'textRevisions']) {
      if (!corpus[field]) continue;
      for (const row of corpus[field]) parts.push([JSON.stringify([name, field, row.id]), row]);
      corpus[field] = [];
    }
  }
  return { remainder, parts };
}

// Bound transient serialized buffers and outstanding crypto operations.
export async function mapInBatches(rows, transform, batchSize = 16) {
  const result = [];
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = await Promise.all(rows.slice(start,start+batchSize).map(transform));
    result.push(...batch);
  }
  return result;
}
export async function fingerprintEditorParts(editor, fingerprint) {
  const { parts } = editorParts(editor);
  return mapInBatches(parts, async ([key, row]) => [key, await fingerprint(row)]);
}

export async function mergeEditorParts(local, remote, baseline, fingerprint, preference) {
  const left = editorParts(local), right = editorParts(remote);
  // Revision counters only constrain the merged records, so retain the higher counter.
  const revisionKeys = new Map();
  for (const side of [left, right]) {
    for (const [name, stores] of Object.entries(side.remainder)) {
      const corpus = stores.corpus[0]?.[1];
      if (corpus) revisionKeys.set(name, Math.max(revisionKeys.get(name) ?? 0, corpus.revision));
      const revision = stores.meta?.find(([key]) => key === 'workspace-revision')?.[1];
      if (revision) {
        const key = name + ':workspace';
        revisionKeys.set(key, Math.max(revisionKeys.get(key) ?? 0, revision.value));
      }
    }
  }
  if (await fingerprint(editorForComparison(left.remainder)) !== await fingerprint(editorForComparison(right.remainder))) return null;
  const hashes = new Map(await mapInBatches([...left.parts, ...right.parts],
    async ([, row]) => [row, await fingerprint(row)]));
  const merged = mergeUsages(left.parts, right.parts, new Map(baseline), row => hashes.get(row),
    key => 'Conflicto de ' + keyTitle(key, left.parts, right.parts) + ': cambió o se eliminó en ambos dispositivos', preference);
  for (const [key, value] of merged) {
    const [name, field, id] = JSON.parse(key);
    const stores = left.remainder[name];
    if (field === 'edition') {
      stores.editions.push([id, value.row]);
      stores.history.push(...value.history);
    } else {
      stores.corpus[0][1].corpus[field].push(value);
    }
  }
  for (const [name, stores] of Object.entries(left.remainder)) {
    const corpus = stores.corpus[0]?.[1];
    if (corpus) corpus.revision = revisionKeys.get(name);
    const value = revisionKeys.get(name + ':workspace');
    if (value !== undefined) {
      const meta = new Map(stores.meta);
      meta.set('workspace-revision', { key: 'workspace-revision', value });
      stores.meta = [...meta].sort(([a], [b]) => a.localeCompare(b, 'en'));
    }
  }
  for (const stores of Object.values(left.remainder))
    stores.history?.sort(([a], [b]) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]);
  // Keep the result independent of both input snapshots, as before.
  return structuredClone(left.remainder);
}

function keyTitle(key, local, remote) {
  const row = local.find(([id]) => id === key)?.[1] ?? remote.find(([id]) => id === key)?.[1];
  const [,kind,id]=JSON.parse(key);
  const labels={texts:'ficha del banco',notebooks:'cuaderno',edition:'cuaderno',tags:'etiqueta gramatical',textRevisions:'revisión de ficha'};
  return (labels[kind] || 'registro') + ' «' + (row?.row?.edition?.title ?? row?.title ?? row?.label ?? id) + '»';
}

/** Solo se omite la descarga sobre una revisión y huella previamente verificadas. */
export function unchangedCheckpoint(checkpoint, localHash, remoteRevision, pending) {
  return !pending && typeof remoteRevision === 'string' && remoteRevision.length > 0 &&
    checkpoint?.revision === remoteRevision && (checkpoint.comparisonHash ?? checkpoint.hash) === localHash;
}

/** Todas las restauraciones y sincronizaciones comparten este bloqueo del origen. */
let workspaceQueue = Promise.resolve();
export function withWorkspaceLock(work, locks = globalThis.navigator?.locks) {
  if (locks) return locks.request('atl-v1:dropbox', work);
  // Sin Web Locks, al menos serializa las operaciones del mismo documento.
  const next = workspaceQueue.then(work);
  workspaceQueue = next.catch(() => {});
  return next;
}
