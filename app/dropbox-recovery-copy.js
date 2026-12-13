import { checkpointWithdrawals, unionWithdrawals, validCheckpointRows, validateWithdrawals } from './dropbox-plan.js';
import { readEmergencyDatabase } from './recovery-history.js';

export const dropboxRecoveryName = 'atl-v1:dropbox-recovery';
const syncName = 'atl-v1:dropbox-state';
const legacyPrefix = 'atl-v1:dropbox:';
const stateKey = /^(withdrawn|checkpoint|checkpoint-pending):(.+)$/u;
const digestPattern = /^[a-f0-9]{64}$/u;
const isDigest = value => typeof value === 'string' && digestPattern.test(value);
const isRevision = value => typeof value === 'string' && /^[a-zA-Z0-9:_-]{1,256}$/u.test(value);
const nullable = (value, validate) => value === null || validate(value);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fields = (value, allowed) => isObject(value) && Object.keys(value).every(key => Object.hasOwn(allowed, key) && allowed[key](value[key]));
const isOptionalRows = rows => rows === null || validCheckpointRows(rows) !== null;
const canonical = value => JSON.stringify(value, (_, entry) => isObject(entry) ?
  Object.fromEntries(Object.keys(entry).sort().map(key => [key, entry[key]])) : entry);
const collection = {
  teacher: isOptionalRows, usages: isOptionalRows, bankReviews: isOptionalRows,
  templates: isOptionalRows, pauProgress: isOptionalRows
};
const checkpoint = { revision: isRevision, hash: isDigest, editor: isDigest, comparisonHash: isDigest,
  comparisonEditor: isDigest, editorParts: isOptionalRows, ...collection };
const areas = new Set(['atl-v1:cuaderno-textos-latinos', 'atl-v1:cuaderno-textos-latinos-workspace',
  'atl-v1:exam-archive', 'teacher', 'bankReviews', 'templates', 'pauProgress']);
const validAreas = value => isObject(value) && Object.keys(value).length > 0 &&
  Object.entries(value).every(([key, hash]) => areas.has(key) && isDigest(hash));
const preferenceHistory = Object.fromEntries(Object.keys(collection).map(key => [key, value =>
  fields(value, { before: isOptionalRows, after: isOptionalRows }) && Object.keys(value).length === 2]));
const pending = { hash: isDigest, revision: value => nullable(value, isRevision),
  previousHash: value => nullable(value, isDigest), applyLocal: value => typeof value === 'boolean',
  restore: value => typeof value === 'boolean', before: validAreas, after: validAreas,
  preferences: value => fields(value, preferenceHistory) };

function validateValue(kind, value) {
  if (kind === 'withdrawn') return validateWithdrawals(value);
  if (kind === 'checkpoint' && fields(value, checkpoint) && isDigest(value.hash) && isRevision(value.revision)) return value;
  if (kind === 'checkpoint-pending' && fields(value, pending) && isDigest(value.hash) &&
      validAreas(value.before) && validAreas(value.after)) return value;
  throw Error('El diario de Dropbox no tiene un formato verificable.');
}

export function validateDropboxRecoveryRow(row) {
  if (!isObject(row) || Object.keys(row).length !== 4 || !isDigest(row.scope) ||
      typeof row.kind !== 'string' || typeof row.id !== 'string' ||
      !row.id.startsWith(row.kind + ':' + row.scope + ':') || !isDigest(row.id.split(':').at(-1)) ||
      row.id.split(':').length !== 3)
    throw Error('Identificador de diario de Dropbox inválido.');
  validateValue(row.kind, row.value);
  return row;
}

export function mergeDropboxRecoveryRows(...archives) {
  const rows = new Map();
  for (const archive of archives) for (const [id, row] of archive) {
    if (validateDropboxRecoveryRow(row).id !== id) throw Error('Identificador de diario de Dropbox incoherente.');
    const previous = rows.get(id);
    if (previous && canonical(previous) !== canonical(row))
      throw Error('Dos diarios de Dropbox con la misma identidad difieren.');
    rows.set(id, row);
  }
  return [...rows].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

export async function verifyDropboxRecoveryRows(rows, fingerprint) {
  for (const [id, row] of rows) {
    if (id !== [row.kind, row.scope, await fingerprint(row.value)].join(':'))
      throw Error('La huella del diario de Dropbox no coincide.');
  }
}

export async function collectDropboxRecovery(fingerprint, storage = localStorage) {
  const included = key => typeof key === 'string' && stateKey.test(key);
  const { stores, issues } = await readEmergencyDatabase(syncName, { state: included });
  if (issues.length) throw Error('No se pudieron leer todos los diarios de Dropbox para la copia.');
  const stored = stores.state ?? [];
  const legacy = Object.keys(storage).flatMap(key => key.startsWith(legacyPrefix) && included(key.slice(legacyPrefix.length))
    ? [[key.slice(legacyPrefix.length), JSON.parse(storage.getItem(key))]] : []);
  const rows = [];
  for (const [key, raw] of [...stored, ...legacy]) {
    const [, kind, origin] = key.match(stateKey);
    const value = validateValue(kind, JSON.parse(JSON.stringify(raw)));
    const scope = await fingerprint(origin);
    const id = [kind, scope, await fingerprint(value)].join(':');
    rows.push([id, { id, kind, scope, value }]);
  }
  return mergeDropboxRecoveryRows(rows);
}

export function archivedDropboxWithdrawals(rows, scope) {
  return unionWithdrawals(...rows.flatMap(([, row]) => {
    if (scope !== undefined && scope !== row.scope) return [];
    if (row.kind === 'withdrawn') return [row.value];
    if (row.kind === 'checkpoint') return [checkpointWithdrawals(row.value)];
    return [];
  }));
}
