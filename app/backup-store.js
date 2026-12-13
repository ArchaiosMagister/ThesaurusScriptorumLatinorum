import { withExamDraftLock } from './exam-draft-lock.js';
import { examLexicalId, literatureLexicalId, validateLexicalRevisions } from './modulos/shared/scrinium-lexico/vocabulary-projection.mjs';
import { validateExamStructure } from './exam-file-validation.js';
import { isExamFormatProfileKey } from './exam-format-model.js';
import { isBankCollectionKey } from './bank-collections-model.js';
import { retainExamVersions, validateExamVersionArchive } from './exam-versions-model.js';
import { isTeacherKey, isTeacherWithdrawalKey, teacherWithdrawalPrefix, localTeacherRecords, pendingTeacherWithdrawals, validateTeacherRow } from './teacher-records.js';
import { PAU_DATABASE_VERSION, PAU_STORE, upgradePauStore, pauTransaction, pauObjectStore } from './pau-storage.js';
import { pauProgressKey, readPauProgress, writePauProgress, validatePauProgress, syncProgressProjection } from './pau-progress.js';
import { projectPauEditor, restorePauRows, restorePauJournal, keepsInstalledTeachingJournal } from './pau-corpus-policy.js';
import { reconcilePauCorpus } from './modulos/cuaderno-integrado/ui/pau-canonical.js';
import { ratifiedJournalKey, r30JournalSchema, validRatifiedId, validateRatifiedJournal, assertR30RestoreCompatible } from './ratified-journal.js';
import { maxQuarterlyTexts, validateQuarterlyReadingPreferences } from './modulos/cuaderno-integrado/ui/quarterly-readings.js';
import { openLocalDatabase, saveRecoveryCopy, finalizeRecoveryCopy, readRecoveryCopy, readLocalWithdrawalLedgers, captureEmergencySnapshot, emergencyFormat, emergencySyncKey, teacherRecoveryName, validateRecoveryOriginal, mergeRecoveryOriginals } from './recovery-history.js';
import { assertNoPendingRestore, hasPendingRestore, readRestoreJournal, startRestoreJournal, updateRestoreJournal } from './workspace-restore-journal.js';
import { archivedDropboxWithdrawals, collectDropboxRecovery, dropboxRecoveryName, mergeDropboxRecoveryRows, validateDropboxRecoveryRow, verifyDropboxRecoveryRows } from './dropbox-recovery-copy.js';
import { isTemplateKey, localTemplates, validateTemplate } from './curriculum-templates.js';
import { applyBankReviewDecision, changedBankReviewKeys, editorForComparison, projectBankReviewChanges, validateWithdrawals, unionWithdrawals, withoutWithdrawn, withdrawalCollections, withWorkspaceLock } from './dropbox-plan.js';
import { isPristineSeed } from './modulos/cuaderno-integrado/ui/atl-pau-cv-seed.js';
import { isPristinePauFactory } from './modulos/cuaderno-integrado/ui/pau-national-seed.js';
import nationalSeedSignatures from './modulos/cuaderno-integrado/ui/atl-pau-national-signatures.js';
import { validateCorpus } from './modulos/cuaderno-integrado/core/validation.js';
import { validateWorkspaceSnapshot } from './modulos/cuaderno-integrado/storage/workspace-repository.js';
import { readBackup } from './modulos/cuaderno-integrado/core/backup.js';
import { allGrammarTags, attachGrammarTags } from './modulos/cuaderno-integrado/core/grammar-tags.js';
import { emptyCorpus } from './modulos/cuaderno-integrado/core/model.js';
import { bankReviewKey } from './modulos/cuaderno-integrado/ui/atl-bank-review.js';
import { partialFormat, partialTypes, subsetCorpus, mergeBank, parseProposals, tagChanges, validateTemplateRows, sameGrammarTag } from './partial-backup.js';
import { combineNotebookCorpora, createNotebookBackup, readWorkspaceBackup } from './modulos/cuaderno-integrado/storage/workspace-backup.js';

const isFactoryCorpus = corpus => isPristinePauFactory(corpus, nationalSeedSignatures, isPristineSeed, allGrammarTags(corpus));
const format = 'administrator-textorum-latinorum';
export const maxBackupSize = 128 * 1024 * 1024;
const schemas = {
  'atl-v1:cuaderno-textos-latinos': { corpus: 'key' },
  'atl-v1:cuaderno-textos-latinos-workspace': { corpus: 'key', editions: 'key', history: 'key', meta: 'key' },
  'atl-v1:cuaderno-original-examinator2-obras': { works: 'urn' },
  'atl-v1:cuaderno-textos-latinos-biblioteca-examinator2': { works: 'urn' },
  'atl-v1:examinator': { fs: null },
  'atl-v1:cuaderno-collatinus-examinator-v1': { fs: null },
  'atl-v1:exam-archive': { exams: 'id' },
  [teacherRecoveryName]: { records: 'id' },
  [dropboxRecoveryName]: { entries: 'id' }
};
const optionalDatabases = new Set([teacherRecoveryName, dropboxRecoveryName]);
const workspaceName = 'atl-v1:cuaderno-textos-latinos-workspace';
async function verifyQuarterlyRows(workspace) {
  const editions = [ ...(workspace?.editions ?? []).map(([, row]) => row.edition),
    ...(workspace?.history ?? []).flatMap(([, row]) => [row.event.before, row.event.after]) ];
  if (!editions.some(edition => {
    try {
      const program = JSON.parse(edition?.curriculumProgram ?? 'null');
      return program && (Object.hasOwn(program, 'sequenceVersion') || Object.hasOwn(program, 'acceptance'));
    }
    catch { return false; }
  })) return;
  const { assertPortableQuarterlyEditions } = await import('./modulos/cuaderno-integrado/ui/quarterly-portability.js');
  await assertPortableQuarterlyEditions(editions);
}

const workspaceJournal = data => data.databases[workspaceName]?.meta?.find(([key]) => key === ratifiedJournalKey);

const corpusName = 'atl-v1:cuaderno-textos-latinos';
const examKeys = new Set(['asig', 'current', 'config', 'espacioPreguntas', 'espacioVocabularioPuntos',
  'fuente', 'hueco', 'interlineado', 'interlineadoPuntos', 'qty', 'tamano', 'theme', 'trimestre', 'vocabulario']);
const scopedLocal = /^(?:atl-v1:examinator\.fs:\/datos\/listas\/(?:preverbios|evolucion|prefijos|latinismos)\.json|atl-v1:cuaderno-(?:ui-theme-v1|examinator-ultimo-v1|examinator\.vocabulario\.v1|banco-review-v1:.+|collatinus-revision-v1:.+))$/u;
const isQuarterlyKey = key => /^atl-v1:programacion:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u.test(key);
function validateQuarterlyPreference(value) {
  const record = JSON.parse(value), p = record?.program;
  // The editor additionally validates concept IDs and curricular constraints against the frozen catalogue.
  const title = x => typeof x === 'string' && x.trim() && x.length <= 140;
  const count = x => Number.isInteger(x) && x >= 0 && x <= maxQuarterlyTexts;
  const goal = g => validRatifiedId(g?.id) && count(g.quota);
  const roleCount = Object.keys(p?.roles ?? {}).length;
  const degreeCount = ['grado.comparativo','grado.superlativo'].filter(id=>Object.hasOwn(p?.roles ?? {},id)).length;
  if (new TextEncoder().encode(value).length > 256 * 1024 || !validRevision(record?.revision) || p?.version !== 1 || !title(p.title) ||
      !p.roles || !((roleCount===87 && degreeCount===0) || (roleCount===89 && degreeCount===2)) || Object.entries(p.roles).some(([id, role]) =>
        !validRatifiedId(id) || !['fondo', 'progresivo', 'excluido', 'interno'].includes(role)) ||
      !['personal', 'supplement', 'library'].every(k => typeof p.origins?.[k] === 'boolean') ||
      (p.origins.selectividad !== undefined && typeof p.origins.selectividad !== 'boolean') || typeof p.rescue !== 'boolean' || (p.scope !== undefined && ![0,1,2,3].includes(p.scope)) ||
      !Array.isArray(p.terms) || p.terms.length !== 3 || p.terms.some(t => !title(t?.title) ||
        !(t.count === null || count(t.count)) || !count(t.reinforcement) || !Array.isArray(t.blocks) || t.blocks.length > 40 ||
        t.blocks.some(b => !title(b?.title) || (b.count != null && !count(b.count)) || !Array.isArray(b.goals) || !b.goals.every(goal) ||
          (b.joint && (!count(b.joint.quota) || !['any', 'all'].includes(b.joint.mode)))) ||
        (t.reviews !== undefined && (!Array.isArray(t.reviews) || !t.reviews.every(goal))))) {
    throw Error('Programación trimestral inválida en la copia.');
  }
  validateQuarterlyReadingPreferences(p);
}
function safeLocal(key) {
  const prefix = 'atl-v1:examinator.';
  return isTeacherKey(key) || isTeacherWithdrawalKey(key) || key === pauProgressKey || isTemplateKey(key) || isQuarterlyKey(key) || scopedLocal.test(key) || (key.startsWith(prefix) && examKeys.has(key.slice(prefix.length)));
}

const request = req => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const transactionDone = transaction => new Promise((resolve, reject) => {
  transaction.oncomplete = resolve;
  transaction.onabort = () => reject(transaction.error ?? new Error('La transacción se canceló.'));
});
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const validRevision = value => Number.isSafeInteger(value) && value > 0;

async function database(name) {
  const separated = name === corpusName || name === workspaceName;
  return openLocalDatabase(name, (db, tx) => {
    for (const [store, keyPath] of Object.entries(schemas[name])) {
      if (!db.objectStoreNames.contains(store))
        db.createObjectStore(store, keyPath ? { keyPath } : undefined);
    }
    if (separated) upgradePauStore(db, tx);
  }, 'Otra pestaña impide actualizar el almacenamiento. Ciérrala y vuelve a intentarlo.',
  indexedDB, separated ? PAU_DATABASE_VERSION : 1);
}

async function readDatabase(name, stores = Object.keys(schemas[name])) {
  const db = await database(name);
  try {
    const tx = pauTransaction(db, stores, 'readonly');
    const done = transactionDone(tx);
    const results = stores.map(async store => {
      const values = pauObjectStore(tx, store);
      const [keys, rows] = await Promise.all([request(values.getAllKeys()), request(values.getAll())]);
      return [store, rows.map((row, index) => [keys[index], row])];
    });
    return Object.fromEntries((await Promise.all([Promise.all(results), done]))[0]);
  } finally { db.close(); }
}

async function sha256(data, replacer) {
  const bytes = new TextEncoder().encode(JSON.stringify(data, replacer));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function desktopExam(value) {
  validateExamStructure(value);
  validateLexicalRevisions(value.scriniumLexical, examLexicalId);
  validateLexicalRevisions(value.textoB?.scriniumLexical, examLexicalId);
  validateLexicalRevisions(value.literatura?.scriniumLexical, literatureLexicalId);
}

const recordObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function validateData(data) {
  if (!recordObject(data) || !recordObject(data.databases) || !recordObject(data.preferences)) throw new Error('La copia no contiene un espacio de trabajo.');
  for (const [name, stores] of Object.entries(data.databases)) {
    if (!Object.hasOwn(schemas, name) || !recordObject(stores)) throw new Error('Almacén ajeno a Administrator.');
    if (optionalDatabases.has(name) && Object.keys(schemas[name]).some(store => !Array.isArray(stores[store])))
      throw Error('Archivo de recuperación incompleto.');
    for (const [store, rows] of Object.entries(stores)) {
      if (!Object.hasOwn(schemas[name], store) || !Array.isArray(rows)) throw new Error('Colección inválida en la copia.');
      const keyPath = schemas[name][store];
      const seen = new Set();
      for (const entry of rows) {
        if (!Array.isArray(entry) || entry.length !== 2) throw new Error('Registro inválido.');
        const [key, row] = entry;
        if (typeof key !== 'string' && !(store === 'history' && Array.isArray(key) &&
            typeof key[0] === 'string' && validRevision(key[1]) && key.length === 2)) throw new Error('Identificador inválido.');
        const identifier = JSON.stringify(key);
        if (seen.has(identifier) || (keyPath && !equal(row?.[keyPath], key))) throw new Error('Identificador duplicado o incoherente.');
        seen.add(identifier);
        if (name === teacherRecoveryName) validateRecoveryOriginal(row);
        if (name === dropboxRecoveryName) validateDropboxRecoveryRow(row);
        if (store === 'works' && (!Array.isArray(row.lines) || !row.lines.length)) throw new Error('Obra descargada inválida.');
        if (store === 'fs' && (typeof row !== 'string' || !key.startsWith('/datos/textos/'))) throw new Error('Archivo local inválido.');
        if (store === 'exams') {
          if (!recordObject(row) || typeof row.title !== 'string') throw new Error('Título de examen inválido.');
          for (const flag of ['usageOnly','syncSuppressed']) if (Object.hasOwn(row,flag) && typeof row[flag] !== 'boolean')
            throw Error('Estado de archivo de examen inválido.');
          desktopExam(row.snapshot);
          if (row.usage !== undefined) desktopExam(row.usage);
          validateExamVersionArchive(row,desktopExam);
          if ([row.snapshot, row.usage].some(item => item?.atlArchiveRevision && item.atlArchiveId !== key))
            throw Error('Identidad del archivo de examen incoherente.');
        }
      }
    }
  }
  const corpus = data.databases[corpusName]?.corpus ?? [];
  if (corpus.length > 1 || corpus.some(([key, row]) => key !== 'current' || !validRevision(row.revision))) {
    throw new Error('Revisión del banco inválida.');
  }
  if (corpus.length) validateCorpus(corpus[0][1].corpus);
  const workspace = data.databases[workspaceName];
  if (workspace) {
    const meta = Object.fromEntries(workspace.meta ?? []);
    const row = workspace.corpus?.[0]?.[1];
    if (Object.keys(meta).some(key => !['workspace-revision', 'migration-legacy-v1', ratifiedJournalKey].includes(key)) ||
        (workspace.corpus?.length ?? 0) > 1 || (row && row.key !== 'current')) throw new Error('Metadatos editoriales inválidos.');
    if (meta[ratifiedJournalKey]) validateRatifiedJournal(meta[ratifiedJournalKey]);
    validateWorkspaceSnapshot({
      workspaceRevision: meta['workspace-revision']?.value ?? 0,
      migration: meta['migration-legacy-v1']?.value ?? null,
      corpus: row ? { revision: row.revision, corpus: row.corpus } : null,
      editions: (workspace.editions ?? []).map(([key, edition]) => {
        if (key !== edition.edition?.id) throw new Error('Identificador de cuaderno incoherente.');
        return { revision: edition.revision, edition: edition.edition };
      }),
      history: (workspace.history ?? []).map(([key, row]) => {
        if (!equal(key, [row.event?.editionId, row.event?.sequence])) throw new Error('Historial incoherente.');
        return row.event;
      })
    });
  }
  for (const [key, val] of Object.entries(data.preferences)) {
    if (!safeLocal(key) || typeof val !== 'string') throw new Error('Preferencia ajena a esta copia.');
    if (isTeacherKey(key)) validateTeacherRow(key, JSON.parse(val));
    if (isTeacherWithdrawalKey(key)) validateTeacherRow(key.slice(teacherWithdrawalPrefix.length), JSON.parse(val));
    if (isTemplateKey(key)) validateTemplate(JSON.parse(val));
    if (key === pauProgressKey) validatePauProgress(JSON.parse(val));
    if (isQuarterlyKey(key)) validateQuarterlyPreference(val);
    if (key === 'atl-v1:examinator.current') desktopExam(JSON.parse(val));
  }
  return data;
}

const ancestryKey = 'atl-v1:backup-ancestry';
const metadata = new WeakMap();
const hashPattern = /^[a-f0-9]{64}$/u;
let ancestryUsable = true;
function ancestry() {
  if (!ancestryUsable) return [];
  try {
    const values = JSON.parse(localStorage.getItem(ancestryKey));
    return Array.isArray(values) ? values.filter(value => hashPattern.test(value)).slice(-128) : [];
  } catch { return []; }
}
function remember(hashes) {
  try {
    localStorage.setItem(ancestryKey, JSON.stringify([...new Set(hashes)].slice(-128)));
    ancestryUsable = true;
    return true;
  } catch (error) {
    // Ancestry is an optional ordering hint, not teacher data or the signed
    // backup. Never let a quota error prevent rescue or roll back verified data.
    // Discard stale hints (especially after restoring an older branch).
    ancestryUsable = false;
    try { localStorage.removeItem(ancestryKey); } catch { /* storage unavailable */ }
    console.warn('No se pudo guardar el historial auxiliar de copias:', error.message);
    return false;
  }
}
function orderedObject(_, value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const ordered = Object.create(null);
  for (const field of Object.keys(value).sort()) ordered[field] = value[field];
  return ordered;
}
// Order one JSON object at a time instead of retaining a full sorted clone.
const fingerprint = data => sha256(data, orderedObject);

async function readLocal({ validate = true } = {}) {
  const databases = Object.fromEntries(await Promise.all(Object.keys(schemas).map(async name => [name, await readDatabase(name)])));
  // An empty optional archive must preserve the historical fingerprint.
  for (const name of optionalDatabases)
    if (Object.values(databases[name]).every(rows => !rows.length)) delete databases[name];
  const preferences = Object.fromEntries(Object.keys(localStorage).filter(safeLocal).map(key => [key, localStorage.getItem(key)]));
  const data = { databases, preferences };
  return validate ? validateData(data) : data;
}

// Manual rescue only. Capture the ordinary known stores, both raw halves
// of the PAU corpus and auxiliary recovery journals. Credentials, caches,
// old recovery copies and unrelated origin data are deliberately excluded.
export async function captureEmergencyBackup() {
  const sources = Object.fromEntries(Object.entries(schemas).map(([name, stores]) => [name,
    Object.fromEntries(Object.keys(stores).map(store => [store,
      store === 'fs' ? key => typeof key === 'string' && key.startsWith('/datos/textos/') : null]))]));
  sources[corpusName][PAU_STORE] = null;
  sources[workspaceName][PAU_STORE] = null;
  sources[teacherRecoveryName] = {records:null};
  sources['atl-v1:dropbox-state'] = {state:emergencySyncKey};
  sources['atl-v1:exam-draft-revision'] = {revision:key => key === 'atl-v1:examinator.current'};
  const sync = 'atl-v1:dropbox:';
  return captureEmergencySnapshot({sources, allowedPreference:key => safeLocal(key) ||
    (key.startsWith(sync) && emergencySyncKey(key.slice(sync.length)))});
}

export async function captureBackup({ track = true, onTrackingFailure, includeDropboxRecovery = true } = {}) {
  return createBackup(await readLocal(), { track, onTrackingFailure, includeDropboxRecovery });
}

async function createBackup(payload, { track, onTrackingFailure, includeDropboxRecovery }) {
  const exportedAt = new Date().toISOString();
  const ancestors = ancestry();
  const contentHash = await fingerprint(payload);
  const dropboxRecovery = includeDropboxRecovery ? await collectDropboxRecovery(fingerprint) : [];
  const signed = { exportedAt, ancestors, contentHash, payload, teacherRecords: true,
    ...(dropboxRecovery.length && { dropboxRecovery }) };
  const backup = { format, version: 2, ...signed, sha256: await sha256(signed) };
  if (track && !remember([...ancestors, contentHash])) onTrackingFailure?.();
  return backup;
}

export function protectLocal(reason) {
  return protectWorkspaceSnapshot(reason);
}

async function protectWorkspaceSnapshot(reason, snapshot) {
  await assertNoPendingRestore();
  const copy = await createBackup(snapshot ?? await readLocal(), { track: false, includeDropboxRecovery: false });
  const verified = await saveRecoveryCopy(copy, reason);
  await readBackupFile(JSON.stringify(verified), { verifyCurriculum: false });
  await finalizeRecoveryCopy(verified);
  return copy.contentHash;
}

export async function previewExactRestore(payload) {
  const version = metadata.get(payload);
  if (!version?.complete) throw Error('Solo una copia integral verificada admite sustituir todo el espacio.');
  const local = await readLocal();
  assertR30RestoreCompatible(workspaceJournal(payload)?.[1].value, workspaceJournal(local)?.[1].value);
  return fingerprint(local);
}

export async function restoreExact(payload, baseline) {
  await previewExactRestore(payload);
  if (await protectLocal('Antes de sustituir el espacio local') !== baseline)
    throw Error('Los datos locales cambiaron. Vuelve a comparar la copia.');
  await installNewer(payload, baseline);
}

function workspaceRows(snapshot) {
  return {
    corpus: snapshot.corpus ? [['current', { key: 'current', ...snapshot.corpus }]] : [],
    editions: snapshot.editions.map(row => [row.edition.id, { key: row.edition.id, ...row }]),
    history: snapshot.history.map(event => {
      const key = [event.editionId, event.sequence];
      return [key, { key, event }];
    }),
    meta: [
      ...(snapshot.workspaceRevision ? [['workspace-revision', { key: 'workspace-revision', value: snapshot.workspaceRevision }]] : []),
      ...(snapshot.migration ? [['migration-legacy-v1', { key: 'migration-legacy-v1', value: snapshot.migration }]] : [])
    ]
  };
}

export async function readBackupFile(contents, { verifyCurriculum = true } = {}) {
  const data = JSON.parse(contents);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('El JSON no contiene una copia de Scrinium.');
  if (data.format === emergencyFormat) throw Error('Es una descarga de emergencia para recuperación manual, no una copia integral restaurable. No se ha modificado ningún dato.');
  if (data.format === format) {
    const { exportedAt, ancestors, contentHash, payload, teacherRecords, dropboxRecovery } = data;
    const validTime = typeof exportedAt === 'string' && Number.isFinite(Date.parse(exportedAt));
    const validAncestors = Array.isArray(ancestors) && ancestors.length <= 128 &&
      ancestors.every(hash => typeof hash === 'string' && hashPattern.test(hash));
    const signed = data.version === 2 && validAncestors ? { exportedAt, ancestors, contentHash, payload,
      ...(teacherRecords === true && { teacherRecords }), ...(dropboxRecovery !== undefined && { dropboxRecovery }) }
      : data.version === 1 ? { exportedAt, payload } : null;
    if (!validTime || !signed || (teacherRecords !== undefined && teacherRecords !== true) || data.sha256 !== await sha256(signed) ||
        (dropboxRecovery !== undefined && (data.version !== 2 || !Array.isArray(dropboxRecovery)))) {
      throw new Error('La versión o la huella SHA-256 de la copia es incorrecta.');
    }
    const payloadHash = await fingerprint(payload);
    if (data.version === 2 && contentHash !== payloadHash) throw Error('La versión o la huella SHA-256 de la copia es incorrecta.');
    validateData(payload);
    if (verifyCurriculum) await verifyQuarterlyRows(payload.databases[workspaceName]);
    if (data.version === 2 && Object.entries(schemas).some(([name, stores]) =>
      (!optionalDatabases.has(name) || Object.hasOwn(payload.databases, name)) &&
      Object.keys(stores).some(store => !Object.hasOwn(payload.databases[name] ?? {}, store)))) {
      throw new Error('La copia integral está incompleta.');
    }
    const recovery = mergeDropboxRecoveryRows(payload.databases[dropboxRecoveryName]?.entries ?? [], dropboxRecovery ?? []);
    await verifyDropboxRecoveryRows(recovery, fingerprint);
    metadata.set(payload, { complete: data.version === 2, teacherRecords, exportedAt, ancestors: data.version === 2 ? ancestors : [],
      contentHash: payloadHash, dropboxRecovery: recovery });
    return payload;
  }
  const payload = { databases: {}, preferences: {} };
  if (['cuaderno-textos-latinos-workspace', 'atl-v1:cuaderno-textos-latinos-workspace'].includes(data.format)) {
    const restored = await readWorkspaceBackup(JSON.stringify({ ...data, format: workspaceName }));
    payload.databases[workspaceName] = workspaceRows(restored.snapshot);
  } else if (['cuaderno-textos-latinos', 'atl-v1:cuaderno-textos-latinos'].includes(data.format)) {
    const { corpus } = await readBackup(JSON.stringify({ ...data, format: corpusName }));
    payload.databases[corpusName] = { corpus: [['current', { key: 'current', revision: 1, corpus }]] };
  } else {
    throw new Error('Formato desconocido. Para archivos .examen o copias de un solo cuaderno, usa Abrir o Importar en su sección.');
  }
  validateData(payload);
  if (verifyCurriculum) await verifyQuarterlyRows(payload.databases[workspaceName]);
  return payload;
}

// A backup is authenticated before this transformation. Its documentary data
// is never allowed to replace a locally installed official source. Personal
// editions and the progress register remain part of the backup.
async function protectedRestoreData(payload, local) {
  const localJournal = workspaceJournal(local);
  assertR30RestoreCompatible(workspaceJournal(payload)?.[1].value, localJournal?.[1].value);
  const result = structuredClone(payload);
  const originals = mergeRecoveryOriginals(local.databases[teacherRecoveryName]?.records ?? [],
    result.databases[teacherRecoveryName]?.records ?? []);
  if (originals.length) result.databases[teacherRecoveryName] = {records:originals};
  else delete result.databases[teacherRecoveryName];
  const journals = mergedRestoreJournals(payload, local);
  if (journals.length) result.databases[dropboxRecoveryName] = { entries: journals };
  else delete result.databases[dropboxRecoveryName];
  const workspace = result.databases[workspaceName];
  if (workspace && localJournal?.[1].value.provenanceSchema === r30JournalSchema) {
    const meta = new Map(workspace.meta ?? []);
    meta.set(ratifiedJournalKey, structuredClone(localJournal[1]));
    workspace.meta = [...meta];
  }
  // Earlier copies did not declare the completeness of these preferences.
  // A missing quarterly program is not a deletion: the planner has no such operation.
  // Named exam formats and bank collections did not exist in historical
  // backups. Only a known withdrawal, not absence in an older copy, may
  // remove these independently maintained teacher records.
  const completeTeacherRecords = metadata.get(payload)?.teacherRecords;
  for (const [key, value] of Object.entries(local.preferences)) {
    if ((isQuarterlyKey(key) || isExamFormatProfileKey(key) || isBankCollectionKey(key) || (!completeTeacherRecords && isTeacherKey(key))) &&
        !Object.hasOwn(result.preferences, key)) result.preferences[key] = value;
  }
  const confirmed = unionWithdrawals(archivedDropboxWithdrawals(journals),
    ...(await readLocalWithdrawalLedgers()).map(validateWithdrawals));
  const retiredTeacher = new Set((confirmed.teacher ?? []).filter(isTeacherKey));
  for (const data of [payload, local]) {
    for (const [marker, raw] of Object.entries(data.preferences)) {
      if (!isTeacherWithdrawalKey(marker)) continue;
      const key = marker.slice(teacherWithdrawalPrefix.length);
      if (Object.hasOwn(data.preferences, key)) continue;
      if (retiredTeacher.has(key) && Object.hasOwn(result.preferences, marker) && result.preferences[marker] !== raw)
        throw Error('Hay dos originales distintos para el mismo registro retirado.');
      retiredTeacher.add(key);
      result.preferences[marker] = raw;
    }
  }
  for (const key of retiredTeacher) delete result.preferences[key];
  if (result.databases[archiveName]) {
    const currentExams = new Map(local.databases[archiveName].exams);
    const restoredExams = new Map(result.databases[archiveName].exams);
    const retiredUsages = new Set(confirmed.usages ?? []);
    for (const [id, row] of currentExams) if (row.syncSuppressed) retiredUsages.add(id);
    for (const id of retiredUsages) {
      const current = currentExams.get(id);
      const incoming = restoredExams.get(id);
      const retained = incoming && !incoming.usageOnly ? incoming : current && !current.usageOnly ? current : incoming ?? current;
      if (retained) restoredExams.set(id, { ...retained, syncSuppressed: true });
    }
    for (const [id,incoming] of restoredExams) {
      restoredExams.set(id,retainExamVersions(currentExams.get(id),incoming));
    }
    result.databases[archiveName].exams = [...restoredExams].sort(([a], [b]) => indexedDB.cmp(a, b));
  }
  const editor = Object.fromEntries([corpusName, workspaceName]
    .filter(name => Object.hasOwn(result.databases, name))
    .map(name => [name, result.databases[name]]));
  const explicit = Object.hasOwn(result.preferences, pauProgressKey)
    ? JSON.parse(result.preferences[pauProgressKey]) : [];
  const { editor: withoutProgress, progress } = syncProgressProjection(editor, explicit);
  // Do not apply Dropbox's lossy projection to a full backup: on a fresh
  // installation it would erase old factory records before reconciliation.
  for (const [name, stores] of Object.entries(withoutProgress)) {
    result.databases[name] = restorePauRows(stores, local.databases[name] ?? {corpus:[]}, {
      validate: validateCorpus, equal, retainImported: true, preserveHistory: reconcilePauCorpus
    });
  }
  const incomingIds = new Set(Object.values(editor).flatMap(stores =>
    (stores.corpus?.[0]?.[1]?.corpus?.texts ?? []).map(text=>text.id)));
  const localProgress = Object.hasOwn(local.preferences,pauProgressKey)
    ? JSON.parse(local.preferences[pauProgressKey]) : [];
  const retainedProgress = syncProgressProjection(
    Object.fromEntries([corpusName,workspaceName].filter(name=>local.databases[name]).map(name=>[name,local.databases[name]])),
    localProgress).progress;
  const marks = new Map(progress);
  for (const [id,state] of retainedProgress)
    if (!incomingIds.has(id) && !marks.has(id)) marks.set(id,state);
  const combinedProgress = validatePauProgress([...marks]);
  if (combinedProgress.length) result.preferences[pauProgressKey] = JSON.stringify(combinedProgress);
  else delete result.preferences[pauProgressKey];
  return validateData(result);
}

function describeBackupConflict(store, key, local, incoming) {
  const label = row => row?.edition?.title ?? row?.title ?? row?.label ?? row?.name ?? row?.program?.title;
  if (store === 'corpus') {
    const differences = [];
    for (const [field, type] of [['texts', 'Ficha'], ['tags', 'Etiqueta'], ['notebooks', 'Cuaderno']]) {
      const current = new Map((local.corpus[field] ?? []).map(row => [row.id, row]));
      const saved = new Map((incoming.corpus[field] ?? []).map(row => [row.id, row]));
      for (const id of new Set([...current.keys(), ...saved.keys()])) {
        if (JSON.stringify(current.get(id), orderedObject) === JSON.stringify(saved.get(id), orderedObject)) continue;
        differences.push(type + ' «' + (label(saved.get(id) ?? current.get(id)) ?? id) + '»');
        if (differences.length === 3) return differences.join(', ');
      }
    }
    return differences.length ? differences.join(', ') : 'Revisión del banco';
  }
  const name = label(incoming) ?? label(local);
  return name ? '«' + name + '»' : String(key);
}

const teachingMigrationBaseline = databases => fingerprint([databases[corpusName], databases[workspaceName]]);

function mergedRestoreJournals(payload, local) {
  return mergeDropboxRecoveryRows(local.databases[dropboxRecoveryName]?.entries ?? [],
    payload.databases[dropboxRecoveryName]?.entries ?? [], metadata.get(payload)?.dropboxRecovery ?? []);
}

export async function planRestore(payload) {
  validateData(payload);
  const version = metadata.get(payload);
  let comparison = 'legacy';
  let baseline;
  const local = await readLocal();
  const incoming = { editor: payload.databases };
  if (needsTeachingBankForDropbox(incoming, local.databases)) {
    await teachingBankForDropbox(incoming);
    return { comparison: 'migration', baseline: await teachingMigrationBaseline(local.databases), conflicts: [] };
  }
  assertR30RestoreCompatible(workspaceJournal(payload)?.[1].value, workspaceJournal(local)?.[1].value);
  if (version) {
    baseline = await fingerprint(local);
    comparison = baseline === version.contentHash ? 'same' :
      ancestry().includes(version.contentHash) ? 'older' :
      version.ancestors.includes(baseline) ? 'newer' : 'unknown';
    const journals = local.databases[dropboxRecoveryName]?.entries ?? [];
    if (comparison === 'same' && mergedRestoreJournals(payload, local).length > journals.length) comparison = 'unknown';
    if (['same', 'older', 'newer'].includes(comparison))
      return { comparison, baseline, databases: {}, preferences: {}, conflicts: [] };
  }
  const databases = {};
  const preferences = {};
  const conflicts = [];
  let pristineReplacement;
  const effective = await protectedRestoreData(payload, local);
  for (const [name, stores] of Object.entries(effective.databases)) {
    const existing = local.databases[name] ?? (name === teacherRecoveryName ? {records:[]} : undefined);
    // On a fresh installation only, the bundled corpus is a default, not
    // teacher data. A verified backup may replace it, with a guarded rollback.
    if (name === corpusName && stores.corpus?.length === 1 && existing.corpus.length === 1 &&
        isFactoryCorpus(existing.corpus[0][1].corpus) && !equal(existing.corpus, stores.corpus)) {
      pristineReplacement = { before: existing, after: { corpus: stores.corpus } };
      continue;
    }
    const additions = {};
    for (const [store, rows] of Object.entries(stores)) {
      const byKey = new Map(existing[store].map(([key, row]) => [JSON.stringify(key), row]));
      for (const [key, value] of rows) {
        const signature = JSON.stringify(key);
        if (!byKey.has(signature)) (additions[store] ??= []).push([key, value]);
        else if (!equal(byKey.get(signature), value)) conflicts.push(describeBackupConflict(store, key, byKey.get(signature), value));
      }
    }
    if (name === workspaceName && Object.keys(additions).length &&
        Object.values(existing).some(rows => rows.length)) {
      conflicts.push('Espacio editorial existente con un historial distinto');
    }
    if (Object.keys(additions).length) databases[name] = additions;
  }
  for (const [key, value] of Object.entries(effective.preferences)) {
    const existing = localStorage.getItem(key);
    if (existing === null) preferences[key] = value;
    else if (existing !== value) conflicts.push(isQuarterlyKey(key) || isTemplateKey(key) || isTeacherKey(key)
      ? describeBackupConflict('preference', key, JSON.parse(existing), JSON.parse(value)) : key);
  }
  return { comparison, baseline, databases, preferences, conflicts, ...(pristineReplacement && { pristineReplacement }) };
}

async function replaceDatabase(name, before, after) {
  const db = await database(name);
  try {
    const tx = pauTransaction(db, Object.keys(before), 'readwrite', { durability: 'strict' });
    const done = transactionDone(tx);
    const checks = Object.entries(before).map(async ([store, rows]) => {
      const collection = pauObjectStore(tx, store);
      const [keys, values] = await Promise.all([request(collection.getAllKeys()), request(collection.getAll())]);
      const expected = new Map(rows.map(([key, value]) => [JSON.stringify(key), value]));
      if (keys.length !== expected.size || keys.some((key, i) =>
        !expected.has(JSON.stringify(key)) || !equal(values[i], expected.get(JSON.stringify(key))))) {
        tx.abort();
        throw new Error('Hay cambios locales en otra pestaña. Vuelve a comparar la copia.');
      }
      // Conserva la comprobación completa de la revisión dentro de la
      // transacción, pero no reescribe registros cuyo contenido no cambió.
      const target = new Map(after[store].map(([key, row]) => [JSON.stringify(key), row]));
      for (const key of keys) if (!target.has(JSON.stringify(key))) collection.delete(key);
      for (const [key, row] of after[store]) {
        const index = JSON.stringify(key);
        if (expected.has(index) && equal(expected.get(index), row)) continue;
        if (collection.keyPath) collection.put(row); else collection.put(row, key);
      }
    });
    await Promise.all([...checks, done]);
  } finally { db.close(); }
}

async function replacePreference(key, before, after) {
  const write = () => {
    if (localStorage.getItem(key) !== before) throw Error('Una preferencia local cambió durante la importación.');
    if (before === after) return;
    if (after === null) localStorage.removeItem(key);
    else localStorage.setItem(key, after);
  };
  if (before === after) return write();
  if (key === 'atl-v1:examinator.current') return withExamDraftLock(({ current, stale, write }) => {
    if (stale || current !== before) throw Error('Una preferencia local cambió durante la importación.');
    return write(after);
  });
  if (['atl-v1:examinator.vocabulario', 'atl-v1:cuaderno-examinator.vocabulario.v1'].includes(key))
    return navigator.locks.request(key, write);
  return write();
}

const restoreConflict = 'Hay cambios locales ajenos a la restauración interrumpida. Conserva la copia de recuperación.';

function restoreDatabases(data, name) {
  return data.databases[name] ?? (optionalDatabases.has(name)
    ? Object.fromEntries(Object.keys(schemas[name]).map(store => [store, []])) : undefined);
}

// Each database commits on its own. Recognize both journaled versions of
// the affected data. Other databases and preferences can change independently.
async function applyRestoreVersion(before, after, current, expectedHash) {
  const databases = Object.keys(schemas).flatMap(name => {
    const previous = restoreDatabases(before, name);
    const target = restoreDatabases(after, name);
    return equal(previous, target) ? [] : [{ name, previous, target, current: restoreDatabases(current, name) }];
  });
  const preferences = [...new Set([before, after].flatMap(data => Object.keys(data.preferences)))].flatMap(key => {
    const previous = before.preferences[key] ?? null;
    const target = after.preferences[key] ?? null;
    return previous === target ? [] : [{ key, previous, target, current: current.preferences[key] ?? null }];
  });
  if (databases.some(row => !equal(row.current, row.previous) && !equal(row.current, row.target)) ||
      preferences.some(row => row.current !== row.previous && row.current !== row.target))
    throw Error(restoreConflict);

  for (const row of databases)
    if (!equal(row.current, row.target)) await replaceDatabase(row.name, row.current, row.target);
  for (const row of preferences)
    await replacePreference(row.key, row.current, row.target);
  const observed = await readLocal({ validate: false });
  const observedHash = await fingerprint(observed);
  if (observedHash === expectedHash) return observedHash;
  const verified = await Promise.all(databases.map(async ({ name, target }) =>
    await fingerprint(restoreDatabases(observed, name)) === await fingerprint(target)));
  if (verified.some(matches => !matches) ||
      preferences.some(({ key, target }) => (observed.preferences[key] ?? null) !== target))
    throw Error('La verificación posterior detectó diferencias.');
  return observedHash;
}

function validRestorePayload(data) {
  validateData(data);
  if (Object.entries(schemas).some(([name, stores]) => {
    const rows = restoreDatabases(data, name);
    return !rows || Object.keys(stores).some(store => !Object.hasOwn(rows, store));
  })) throw Error('La restauración interrumpida no contiene un espacio completo.');
  return data;
}

export async function recoverPendingWorkspaceRestore() {
  if (!await hasPendingRestore()) return;
  await withWorkspaceLock(async () => {
    const operation = await readRestoreJournal();
    if (!operation) return;
    if (operation.version !== 1 || typeof operation.id !== 'string' ||
        !['apply', 'revert'].includes(operation.direction) ||
        ![operation.baseline, operation.targetHash].every(value => typeof value === 'string' && hashPattern.test(value)) ||
        (operation.ancestry !== null && (!Array.isArray(operation.ancestry) || operation.ancestry.length > 130 ||
        operation.ancestry.some(value => typeof value !== 'string' || !hashPattern.test(value)))))
      throw Error('El diario de restauración no es válido.');
    const saved = await readRecoveryCopy(operation.baseline);
    const before = saved?.verified === true && validRestorePayload(saved.copy?.payload);
    const after = validRestorePayload(operation.target);
    if (!before || await fingerprint(before) !== operation.baseline || await fingerprint(after) !== operation.targetHash)
      throw Error('Las huellas de la restauración interrumpida no coinciden.');
    const reverting = operation.direction === 'revert';
    const observed = await readLocal({ validate: false });
    const completedHash = await applyRestoreVersion(reverting ? after : before, reverting ? before : after, observed,
      reverting ? operation.baseline : operation.targetHash);
    if (!reverting && operation.ancestry) remember([...operation.ancestry, completedHash]);
    await updateRestoreJournal(operation, null);
  });
}

async function installNewer(payload, baseline) {
  const local = await readLocal();
  if (await fingerprint(local) !== baseline) throw Error('La versión local cambió. Vuelve a comparar la copia.');
  const target = await protectedRestoreData(payload, local);
  const version = metadata.get(payload);
  await commitWorkspaceRestore(local, target, baseline, [...version.ancestors, version.contentHash]);
}

async function commitWorkspaceRestore(local, target, baseline, previousAncestry = null) {
  validRestorePayload(target);
  const targetHash = await fingerprint(target);
  const ancestry = previousAncestry && [...previousAncestry, targetHash];
  if (targetHash === baseline) {
    if (ancestry) remember(ancestry);
    return;
  }
  const operation = { version: 1, id: crypto.randomUUID(), direction: 'apply', baseline, targetHash, target, ancestry };
  await startRestoreJournal(operation);
  let completedHash;
  try {
    completedHash = await applyRestoreVersion(local, target, local, targetHash);
  } catch (error) {
    try {
      await updateRestoreJournal(operation, 'revert');
      await applyRestoreVersion(target, local, await readLocal({ validate: false }), baseline);
      await updateRestoreJournal({ ...operation, direction: 'revert' }, null);
    } catch (cause) {
      throw Error('La reversión sigue pendiente. Conserva la copia de recuperación.', { cause });
    }
    throw error;
  }
  if (ancestry) remember([...ancestry, completedHash]);
  await updateRestoreJournal(operation, null);
}

export async function restoreBackup(payload, preview) {
  const protectedBaseline = preview.comparison === 'migration' ? undefined :
    await protectLocal('Antes de importar una copia integral');
  const plan = await planRestore(payload);
  if (plan.conflicts.length || !equal(plan, preview)) throw new Error('El estado local ha cambiado. Vuelve a revisar la copia.');
  if (plan.comparison === 'same' || plan.comparison === 'older')
    throw new Error('Esta copia no actualiza la versión local.');
  if (plan.comparison === 'migration') {
    const local = await readLocal();
    if (await teachingMigrationBaseline(local.databases) !== plan.baseline)
      throw Error('El banco o los cuadernos locales cambiaron. Vuelve a comparar la copia.');
    if (await migrateTeachingBankForDropbox({ editor: payload.databases }, local.databases)) return { migrated: true };
    throw Error('El banco local cambió. Vuelve a abrir la copia.');
  }
  if (plan.baseline !== undefined && plan.baseline !== protectedBaseline)
    throw Error('El estado local ha cambiado. Vuelve a revisar la copia.');
  if (plan.comparison === 'newer') return installNewer(payload, protectedBaseline);
  const local = await readLocal();
  if (await fingerprint(local) !== protectedBaseline) throw Error('El estado local ha cambiado. Vuelve a revisar la copia.');
  const databases = { ...local.databases };
  if (plan.pristineReplacement) databases[corpusName] = plan.pristineReplacement.after;
  for (const [name, stores] of Object.entries(plan.databases)) {
    const before = restoreDatabases(local, name);
    const target = { ...before };
    for (const [store, rows] of Object.entries(stores))
      target[store] = [...before[store], ...rows].sort(([a], [b]) => indexedDB.cmp(a, b));
    databases[name] = target;
  }
  const target = { databases, preferences: { ...local.preferences, ...plan.preferences } };
  const version = metadata.get(payload);
  await commitWorkspaceRestore(local, target, protectedBaseline,
    version ? [...version.ancestors, version.contentHash] : null);
}

const archiveName = 'atl-v1:exam-archive';
const syncNames = [corpusName, workspaceName, archiveName];

function examPassageUsage({ texto, atlBankSource }) {
  return {
    texto,
    ...(typeof atlBankSource?.id === 'string' && { atlBankSource: {
      id: atlBankSource.id,
      ...(typeof atlBankSource.updatedAt === 'string' && { updatedAt: atlBankSource.updatedAt })
    } })
  };
}

function examUsage(row) {
  const snapshot = row.usage ?? row.snapshot;
  return {
    ...examPassageUsage(snapshot),
    ...(snapshot.atlArchiveRevision && { atlArchiveId: row.id, atlArchiveRevision: snapshot.atlArchiveRevision }),
    ...(['parcial', 'final', 'repaso'].includes(snapshot.documento) && { documento: snapshot.documento }),
    ...(typeof snapshot.textoB?.texto === 'string' && { textoB: examPassageUsage(snapshot.textoB) }),
    ...(typeof snapshot.literatura?.texto === 'string' && { literatura: { texto: snapshot.literatura.texto } })
  };
}

function syncPauTexts(rows) {
  return syncNames.slice(0, 2).flatMap(name => rows[name]?.corpus?.[0]?.[1]?.corpus?.texts ?? []);
}
function scopedSync(rows) {
  const { editor, progress } = syncProgressProjection(
    Object.fromEntries(syncNames.slice(0, 2).map(name => [name, rows[name]])), rows.pauProgress ?? []);
  return {
    editor: projectPauEditor(editor), ...(progress.length && { pauProgress: progress }),
    usages: rows[archiveName].exams.filter(([, row]) => !row.syncSuppressed)
      .map(([id, row]) => [id, { id, title: row.title, snapshot: examUsage(row) }])
  };
}

const bankReviewPattern = /^atl-v1:cuaderno-banco-review-v1:.+:[a-f0-9]{64}$/u;
const decisionKey = proposal => [proposal.start, proposal.end, proposal.tagId].join(':');

function bankDecisions(record) {
  const rejected = [...new Set((record?.rejected ?? []).filter(key => typeof key === 'string'))].sort();
  const corrected = (record?.corrected ?? []).filter(row =>
    Array.isArray(row) && row.length === 2 && row.every(value => typeof value === 'string'))
    .sort(([a], [b]) => a.localeCompare(b));
  const keys = new Set([...rejected, ...corrected.map(([key]) => key)]);
  // Sincronizar la clasificación automática además de las decisiones humanas.
  // Las explicaciones del motor son recuperables y se omiten para ahorrar espacio.
  const version = Number.isSafeInteger(record?.version) && record.version >= 0
    ? record.version : undefined;
  const pending = (record?.pending ?? []).filter(row =>
    row && Number.isSafeInteger(row.start) && Number.isSafeInteger(row.end) &&
    row.end > row.start && typeof row.tagId === 'string' &&
    (version || keys.has(decisionKey(row))))
    .map(({ start, end, tagId, state, syntaxReview }) => ({
      start, end, tagId, state: state === 'automatic' ? 'automatic' : 'pending',
      ...(syntaxReview && { syntaxReview: true }), evidence: [], alternatives: []
    })).sort((a, b) => decisionKey(a).localeCompare(decisionKey(b)));
  return { rejected, corrected, pending, ...(version !== undefined && { version }) };
}

function localBankDecisions(storage) {
  return Object.keys(storage).filter(key => bankReviewPattern.test(key)).sort().flatMap(key => {
    try {
      const decision = bankDecisions(JSON.parse(storage.getItem(key)));
      return decision.rejected.length || decision.corrected.length || decision.version !== undefined
        ? [[key, decision]] : [];
    } catch {
      return [];
    }
  });
}

function localSyncRows(databases, storage) {
  const rows = Object.fromEntries(syncNames.map(name => [name, databases[name]]));
  rows.bankReviews = localBankDecisions(storage);
  rows.templates = localTemplates(storage);
  rows.teacher = localTeacherRecords(storage);
  rows.pauProgress = readPauProgress(storage, syncPauTexts(rows));
  return rows;
}

export async function readSyncData() {
  const databases = Object.fromEntries(await Promise.all(syncNames.map(async name => [name, await readDatabase(name)])));
  const rows = localSyncRows(databases, localStorage);
  const withdrawals = {
    teacher: pendingTeacherWithdrawals(),
    usages: rows[archiveName].exams.filter(([, row]) => row.syncSuppressed)
      .map(([id, row]) => [id, { id, title: row.title, snapshot: examUsage(row) }])
  };
  return { withdrawals, data: { ...scopedSync(rows), ...(rows.bankReviews.length && { bankReviews: rows.bankReviews }),
    ...(rows.templates.length && { templates: rows.templates }), teacher: rows.teacher }, rows };
}

export function validateSyncData(data) {
  if (!recordObject(data) || !recordObject(data.editor) || !Array.isArray(data.usages) ||
      Object.keys(data.editor).length !== 2 || syncNames.slice(0, 2).some(name =>
        !recordObject(data.editor[name]) || Object.keys(data.editor[name]).length !== Object.keys(schemas[name]).length ||
        Object.keys(schemas[name]).some(store => !Object.hasOwn(data.editor[name], store)))) {
    throw new Error('El archivo de Dropbox no contiene un espacio de Scrinium válido.');
  }
  // Omission is compatible with older clients; null or a different type is
  // corruption, not an instruction to erase an entire collection.
  for (const name of ['teacher','bankReviews','templates','pauProgress']) {
    if (Object.hasOwn(data,name) && !Array.isArray(data[name]))
      throw Error('Colección de Dropbox inválida: ' + name + '.');
  }
  const withdrawn = Object.hasOwn(data, 'withdrawn') ? unionWithdrawals(validateWithdrawals(data.withdrawn)) : {};
  const rows = { ...data.editor, [archiveName]: { exams: data.usages } };
  validateData({ databases: rows, preferences: {} });
  rows.pauProgress = validatePauProgress(data.pauProgress ?? []);
  // Reconstruye los registros de uso con los únicos campos admitidos.
  const reviews = data.bankReviews ?? [];
  if (!Array.isArray(reviews) || new Set(reviews.map(row => row?.[0])).size !== reviews.length ||
      reviews.some(row => {
        if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' || !bankReviewPattern.test(row[0])) return true;
        const { rejected, corrected, pending, version } = row[1] ?? {};
        return (version !== undefined && (!Number.isSafeInteger(version) || version < 0)) ||
          !Array.isArray(rejected) || rejected.some(key => typeof key !== 'string') ||
          !Array.isArray(corrected) || corrected.some(pair =>
            !Array.isArray(pair) || pair.length !== 2 || !pair.every(value => typeof value === 'string')) ||
          !Array.isArray(pending) || pending.some(proposal => !Number.isSafeInteger(proposal?.start) ||
            proposal.start < 0 || !Number.isSafeInteger(proposal.end) || proposal.end <= proposal.start ||
            typeof proposal.tagId !== 'string');
      })) {
    throw new Error('El historial de etiquetas de Dropbox no es válido.');
  }
  const templates = data.templates ?? [];
  if (!Array.isArray(templates) || new Set(templates.map(row => row?.[0])).size !== templates.length ||
      templates.some(row => !Array.isArray(row) || row.length !== 2 || !isTemplateKey(row[0])))
    throw Error('Las plantillas de Dropbox no son válidas.');
  const teacher = data.teacher ?? [];
  if (!Array.isArray(teacher) || new Set(teacher.map(row => row?.[0])).size !== teacher.length ||
      teacher.some(row => !Array.isArray(row) || row.length !== 2))
    throw Error('El historial docente de Dropbox no es válido.');
  for (const [key, record] of teacher) validateTeacherRow(key, record);
  return { ...scopedSync(rows), ...(Object.keys(withdrawn).length && { withdrawn }), ...(Object.hasOwn(data, 'teacher') && { teacher }), ...(reviews.length && { bankReviews: reviews.map(([key, review]) => [key, bankDecisions(review)]) }),
    ...(templates.length && { templates: templates.map(([key, value]) => [key, validateTemplate(value)]) }) };
}

export async function verifySyncData(data) {
  const validated = validateSyncData(data);
  await verifyQuarterlyRows(validated.editor[workspaceName]);
  return validated;
}

export async function readDropboxBackup(contents) {
  const envelope = JSON.parse(contents);
  if (envelope?.format !== 'thesaurus-dropbox-v1') return null;
  if (envelope.hash !== await fingerprint(envelope.data ?? null))
    throw Error('La huella SHA-256 de la copia de Dropbox es incorrecta.');
  return verifySyncData(envelope.data);
}

// The cloud carries personal records, not authority to install its bank. A
// device opened directly in Examinator may still have the R29 local journal.
export function needsTeachingBankForDropbox(data, before) {
  const incoming = workspaceJournal({databases:data.editor})?.[1].value;
  const installed = workspaceJournal({databases:before})?.[1].value;
  return incoming?.active === true && incoming.teachingBank === true &&
    incoming.provenanceSchema === r30JournalSchema &&
    !(installed?.active === true && installed.teachingBank === true &&
      installed.provenanceSchema === r30JournalSchema);
}

async function teachingBankForDropbox(data) {
  const remote = validateRatifiedJournal(workspaceJournal({databases:data.editor})[1]);
  // Use only the bundled, locally verified release. Do not copy the remote
  // journal, tags or official rows into the local installation.
  let installer;
  try { installer = await import('./modulos/cuaderno-integrado/ui/ratified-install.js'); }
  catch (error) {
    throw Error('Esta versión de Scrinium no contiene el instalador del banco docente. Pulsa Actualizar. Tus datos se conservan.', {cause:error});
  }
  const release = await installer.loadRatifiedRelease();
  const ids = new Set(release.seed.texts.filter(t=>t.bankProvenance==='selectividad').map(t=>t.id));
  if (release.data.teachingBank !== true || release.releaseSha256 !== remote.releaseSha256 ||
      remote.factoryPauIds.length !== ids.size || !remote.factoryPauIds.every(id=>ids.has(id)))
    throw Error('Dropbox contiene un banco docente distinto de la versión distribuida con Scrinium. Actualiza la aplicación en ambos dispositivos. Tus datos se conservan.');
  return { installer, release };
}

export async function migrateTeachingBankForDropbox(data, before) {
  if (!needsTeachingBankForDropbox(data, before)) return false;
  const { installer, release } = await teachingBankForDropbox(data);
  const {WorkspaceRepository} = await import('./modulos/cuaderno-integrado/storage/workspace-repository.js');
  const {IndexedDbCorpusRepository} = await import('./modulos/cuaderno-integrado/storage/indexeddb-corpus-repository.js');
  const workspace = new WorkspaceRepository();
  const {corpus:historical} = await new IndexedDbCorpusRepository().load();
  const journal = await installer.installRatifiedSeed(workspace, historical, release.seed, true,
    {release, protect:protectLocal});
  if (journal?.active !== true || journal.teachingBank !== true ||
      journal.provenanceSchema !== r30JournalSchema || journal.releaseSha256 !== release.releaseSha256)
    throw Error('No se pudo confirmar la migración del banco docente local. Tus datos se conservan.');
  return true;
}

async function withdrawalsForRestore(data, local) {
  const localDeletions = Object.fromEntries(withdrawalCollections.map(name =>
    [name, local.withdrawals[name].map(([id]) => id)]));
  const saved = (await readLocalWithdrawalLedgers()).map(validateWithdrawals);
  return unionWithdrawals(data.withdrawn, localDeletions, await readArchivedDropboxWithdrawals(), ...saved);
}

export async function readArchivedDropboxWithdrawals(scope) {
  const data = await readDatabase(dropboxRecoveryName);
  return archivedDropboxWithdrawals(data.entries, scope === undefined ? undefined : await fingerprint(scope));
}

export async function previewDropboxRestore(data) {
  const local = await readSyncData();
  const known = await withdrawalsForRestore(data, local);
  data = withoutWithdrawn(data, known, local.rows.teacher);
  const migration = needsTeachingBankForDropbox(data, local.rows);
  if (migration) await teachingBankForDropbox(data);
  else syncTargetRows(data, local.rows);
  return { baseline: await fingerprint([local.rows, known]), migration,
    same: !migration && await syncComparisonFingerprint(data) === await syncComparisonFingerprint(local.data) };
}

export async function restoreDropboxBackup(data, baseline) {
  const local = await readSyncData();
  const known = await withdrawalsForRestore(data, local);
  if (await fingerprint([local.rows, known]) !== baseline) throw Error('Los datos locales cambiaron. Vuelve a comparar la copia.');
  data = withoutWithdrawn(data, known, local.rows.teacher);
  if (await migrateTeachingBankForDropbox(data, local.rows)) return { migrated: true };
  const protectedBaseline = await protectLocal('Antes de importar una copia de Dropbox');
  await applySyncData(data, local.rows, protectedBaseline);
}

export function isEmptySyncEditor(editor) {
  return syncNames.slice(0, 2).every(name => {
    const stores = editor[name];
    return !stores.editions?.length && !stores.history?.length && stores.corpus.every(([, { corpus }]) =>
      (isFactoryCorpus(corpus) || (!corpus.pauCvSeedVersion && !corpus.pauNationalSeedVersion && !corpus.texts.length && !corpus.tags.length && !corpus.notebooks.length)));
  });
}

export const syncFingerprint = fingerprint;
export const syncComparisonFingerprint = ({ withdrawn, ...data }) =>
  fingerprint({ ...data, teacher: data.teacher ?? [], editor: editorForComparison(data.editor) });

export function assertSyncJournalCompatible(data, before) {
  // Keep the installed teaching bank when the personal snapshot predates its
  // journal or comes from a compatible R30 census. Never install a release
  // from Dropbox, and retain the old guard for incompatible/legacy banks.
  const localJournalRow = before[workspaceName]?.meta?.find(([key]) => key === ratifiedJournalKey)?.[1];
  const localJournal = localJournalRow?.value;
  const remoteJournal = data.editor[workspaceName]?.meta?.find(([key]) => key === ratifiedJournalKey)?.[1]?.value;
  const keepJournal = keepsInstalledTeachingJournal(data.editor[workspaceName], before[workspaceName]);
  if (keepJournal) validateRatifiedJournal(localJournalRow);
  if (localJournal && !keepJournal && (localJournal.teachingBank || !remoteJournal || remoteJournal.releaseSha256 !== localJournal.releaseSha256 ||
      (localJournal.active && !remoteJournal.active))) {
    // The short digests and schema numbers identify the versions without
    // disclosing any teacher text or Dropbox credentials.
    const version = journal => !journal ? 'sin diario' :
      'esquema ' + (journal.provenanceSchema ?? 1) + ', ' +
      (journal.teachingBank ? 'docente' : 'histórico') + ', ' + journal.releaseSha256.slice(0,12) +
      (journal.active ? '' : ', inactivo');
    throw Error('La copia de Dropbox tiene un registro de migración incompatible. Local: ' +
      version(localJournal) + '; Dropbox: ' + version(remoteJournal) +
      '. No se ha sustituido el espacio. Comprueba que Scrinium está actualizado en ambos dispositivos.');
  }
  return keepJournal;
}

export function syncTargetRows(data, before) {
  data = validateSyncData(data);
  data = withoutWithdrawn(data, data.withdrawn ?? {}, before.teacher);
  const keepJournal = assertSyncJournalCompatible(data, before);
  const exams = new Map(before[archiveName].exams);
  const combined = new Map(data.usages.map(([id, row]) => {
    const local = exams.get(id);
    return [id, local && !local.usageOnly
      ? [id, { ...local, title: row.title, usage: row.snapshot, syncSuppressed: false }]
      : [id, { ...row, usageOnly: true }]];
  }));
  // Borrar una referencia compartida nunca debe borrar el examen completo de este dispositivo.
  // Su contenido local se conserva, pero deja de publicarse hasta que el docente lo guarde de nuevo.
  for (const [id, local] of exams) {
    if (!combined.has(id) && (!local.usageOnly || local.syncSuppressed))
      combined.set(id, [id, { ...local, syncSuppressed: true }]);
  }
  const editor = Object.fromEntries(syncNames.slice(0, 2).map(name => {
    const installed = before[name];
    const restored = restorePauJournal(restorePauRows(data.editor[name], installed, {
      validate: validateCorpus, equal,
      // Old linked PAU sources must retain an exact historical snapshot, not
      // block the pull merely because the installed grammatical tags changed.
      ...(keepJournal && {preserveHistory: reconcilePauCorpus})
    }), installed);
    if (restored.meta) {
      const meta = new Map(restored.meta);
      const previous = new Map(installed.meta);
      const legacy = 'migration-legacy-v1';
      if (previous.has(legacy)) meta.set(legacy, previous.get(legacy));
      else meta.delete(legacy);
      const revision = 'workspace-revision';
      if ((previous.get(revision)?.value ?? 0) > (meta.get(revision)?.value ?? 0))
        meta.set(revision, previous.get(revision));
      restored.meta = [...meta].sort(([a], [b]) => a.localeCompare(b, 'en'));
    }
    return [name, restored];
  }));
  return { ...editor, teacher: data.teacher ?? before.teacher ?? [], bankReviews: data.bankReviews ?? [], templates: data.templates ?? [], pauProgress: data.pauProgress ?? [], [archiveName]: {
    exams: [...combined.values()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  } };
}

function preferenceStorage(preferences) {
  const storage = { ...preferences };
  return Object.defineProperties(storage, {
    getItem: { value: key => storage[key] ?? null },
    setItem: { value: (key, value) => { storage[key] = value; } },
    removeItem: { value: key => { delete storage[key]; } }
  });
}

function projectSyncPreferences(storage, before, after) {
  writePauProgress(storage, after.pauProgress);
  for (const name of ['teacher', 'templates', 'bankReviews']) {
    const previous = new Map(before[name] ?? []);
    const target = new Map(after[name]);
    for (const key of new Set([...previous.keys(), ...target.keys()])) {
      if (equal(previous.get(key), target.get(key))) continue;
      let value = target.get(key) ?? null;
      if (name === 'bankReviews') {
        let cached = {};
        try { cached = JSON.parse(storage.getItem(key) ?? '{}') ?? {}; } catch { /* The verified decision replaces this cache. */ }
        value = applyBankReviewDecision(cached, target.get(key));
      }
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(value));
    }
  }
}

function retainIndependentBankReviews(before, after, current) {
  const previous = new Map(before);
  const target = new Map(after);
  const present = new Map(current);
  const changed = changedBankReviewKeys(before, after);
  for (const key of changed) {
    if (!equal(present.get(key), previous.get(key)) && !equal(present.get(key), target.get(key)))
      throw Error('Una decisión del banco cambió durante la sincronización.');
  }
  return projectBankReviewChanges(current, after, changed);
}

export async function applySyncData(data, before, protectedBaseline) {
  const after = syncTargetRows(data, before);
  await verifyQuarterlyRows(after[workspaceName]);
  const local = await readLocal();
  const storage = preferenceStorage(local.preferences);
  const current = localSyncRows(local.databases, storage);
  const compared = { ...before, bankReviews: current.bankReviews, teacher: before.teacher ?? [],
    templates: before.templates ?? [], pauProgress: before.pauProgress ?? [] };
  if (await fingerprint(current) !== await fingerprint(compared))
    throw Error('Los datos locales cambiaron durante la sincronización.');
  after.bankReviews = retainIndependentBankReviews(before.bankReviews, after.bankReviews, current.bankReviews);
  projectSyncPreferences(storage, current, after);
  const databases = { ...local.databases, ...Object.fromEntries(syncNames.map(name => [name, after[name]])) };
  if (await fingerprint(localSyncRows(databases, storage)) !== await fingerprint(after))
    throw Error('No se pudo verificar el resultado local de la sincronización.');
  const baseline = await fingerprint(local);
  if (await fingerprint({ databases, preferences: { ...storage } }) === baseline) return;
  if (protectedBaseline !== baseline) await protectWorkspaceSnapshot('Antes de sincronizar con Dropbox', local);
  await commitWorkspaceRestore(local, { databases, preferences: { ...storage } }, baseline);
}

function corpora(data) {
  const historical = data.databases[corpusName].corpus[0]?.[1]?.corpus ?? emptyCorpus();
  const editorial = data.databases[workspaceName].corpus[0]?.[1]?.corpus ?? emptyCorpus();
  return { historical, editorial, combined: combineNotebookCorpora(editorial, historical) };
}

export async function describeBackup() {
  const data = await readLocal();
  return {
    texts: corpora(data).combined.texts.length,
    editions: data.databases[workspaceName].editions.map(([id, row]) => [id, row.edition.title]),
    templates: Object.entries(data.preferences).filter(([key]) => isTemplateKey(key))
      .map(([key, value]) => [key, validateTemplate(JSON.parse(value)).name]),
    exams: data.databases[archiveName].exams.length,
    preferences: Object.keys(data.preferences).length,
    recoveryOriginals: data.databases[teacherRecoveryName]?.records.length ?? 0
  };
}

export async function capturePartial(type, scope = 'all', ids = null) {
  if (!partialTypes.includes(type) || !['all', 'selected', 'filtered'].includes(scope)) throw Error('Tipo o alcance no válido.');
  const data = await readLocal();
  const { combined } = corpora(data);
  const selected = new Set(ids ?? []);
  const take = id => scope === 'all' || selected.has(id);
  let payload;
  if (type === 'templates') {
    payload = { templates: localTemplates().filter(([key]) => take(key)) };
  } else if (type === 'bank' || type === 'tag-exchange') {
    const texts = combined.texts.filter(text => take(text.id));
    const keys = await Promise.all(texts.map(bankReviewKey));
    const reviews = Object.fromEntries(keys.flatMap(key => Object.hasOwn(data.preferences, key) ? [[key, data.preferences[key]]] : []));
    payload = { corpus: subsetCorpus(combined, texts, type === 'tag-exchange' ? allGrammarTags(combined).map(tag => tag.id) : []),
      reviews, latinHashes: Object.fromEntries(texts.map((text, index) => [text.id, keys[index].split(':').at(-1)])) };
  } else {
    const source = data.databases[workspaceName];
    const editions = source.editions.filter(([id]) => take(id));
    const history = source.history.filter(([[id]]) => take(id));
    const neededTexts = new Map();
    const neededTags = new Set();
    const versions = [...editions.map(([, row]) => row.edition),
      ...history.flatMap(([, { event }]) => [event.before, event.after].filter(Boolean))];
    for (const edition of versions) {
      const { payload: { dependencies } } = JSON.parse(await createNotebookBackup(edition, combined));
      for (const text of dependencies.texts) neededTexts.set(text.id, text);
      for (const tag of dependencies.tags) neededTags.add(tag.id);
    }
    // A partial notebook backup must not export the full-bank migration journal.
    // It is only meaningful for integral backups and contains unrelated texts.
    const meta = source.meta.filter(([key]) => key !== ratifiedJournalKey).map(([key, row]) => {
      if (key !== 'migration-legacy-v1') return [key, row];
      const notebookIdMap = Object.fromEntries(Object.entries(row.value.notebookIdMap).filter(([, id]) => take(id)));
      return [key, { ...row, value: { ...row.value, notebookIdMap, notebookCount: Object.keys(notebookIdMap).length } }];
    }).filter(([key, row]) => key !== 'migration-legacy-v1' || Object.keys(row.value.notebookIdMap).length);
    const dependencies = subsetCorpus(combined, [...neededTexts.values()], [...neededTags]);
    const corpus = dependencies.texts.length || dependencies.tags.length || meta.some(([key]) => key === 'migration-legacy-v1')
      ? [['current', { key: 'current', revision: 1, corpus: dependencies }]] : [];
    payload = { workspace: { editions, history, meta, corpus } };
  }
  const size = payload.corpus?.texts.length ?? payload.workspace?.editions.length ?? payload.templates?.length;
  if (!size) throw Error('No hay elementos para exportar.');
  if (scope !== 'all' && size !== selected.size) throw Error('La selección cambió. Vuelve a comprobar los elementos.');
  const signed = { format: partialFormat, version: 1, type, scope, exportedAt: new Date().toISOString(), payload };
  return { ...signed, sha256: await fingerprint(signed),
    ...(type === 'tag-exchange' && { proposals: payload.corpus.texts.map(({ id, tagIds }) => ({ id, tagIds })) }) };
}

export async function readPartial(contents) {
  const envelope = JSON.parse(contents);
  if (envelope?.format !== partialFormat) return null;
  const { format, version, type, scope, exportedAt, payload, sha256: hash } = envelope;
  const signed = { format, version, type, scope, exportedAt, payload };
  if (version !== 1 || !partialTypes.includes(type) || !['all', 'selected', 'filtered'].includes(scope) ||
      typeof exportedAt !== 'string' || !Number.isFinite(Date.parse(exportedAt)) || hash !== await fingerprint(signed))
    throw Error('La versión o la huella SHA-256 de la copia parcial es incorrecta.');
  if (type === 'templates') validateTemplateRows(payload.templates);
  if (type === 'notebooks') {
    if (Object.keys(payload.workspace ?? {}).length !== 4 ||
        Object.keys(schemas[workspaceName]).some(key => !Array.isArray(payload.workspace[key])))
      throw Error('La copia de cuadernos está incompleta.');
    validateData({ databases: { [workspaceName]: payload.workspace }, preferences: {} });
    await verifyQuarterlyRows(payload.workspace);
  }
  if (type === 'bank' || type === 'tag-exchange') {
    const corpus = validateCorpus(payload.corpus);
    if (corpus.notebooks.length || corpus.textRevisions?.length) throw Error('El archivo del banco contiene otros datos.');
    const keys = await Promise.all(corpus.texts.map(bankReviewKey));
    const keySet = new Set(keys);
    if (!payload.latinHashes || Object.keys(payload.latinHashes).length !== corpus.texts.length ||
        !corpus.texts.every((text, index) => payload.latinHashes[text.id] === keys[index].split(':').at(-1)) ||
        !payload.reviews || Object.entries(payload.reviews).some(([key, value]) => !keySet.has(key) || typeof value !== 'string'))
      throw Error('La huella del latín o las revisiones de la copia son incoherentes.');
    if (type === 'tag-exchange') parseProposals(envelope.proposals, corpus.texts);
  }
  return envelope;
}

function withCorpus(stores, corpus, editorial = false) {
  const actual = stores.corpus[0]?.[1]?.revision ?? 0;
  const next = { ...stores, corpus: [['current', { key: 'current', revision: actual + 1, corpus }]] };
  if (editorial) {
    const meta = new Map(stores.meta);
    const key = 'workspace-revision';
    meta.set(key, { key, value: (meta.get(key)?.value ?? 0) + 1 });
    next.meta = [...meta].sort(([a], [b]) => a.localeCompare(b, 'en'));
  }
  return next;
}

function notebookImport(stores, incoming, historical, editorial) {
  const conflicts = [];
  const localEditions = new Map(stores.editions);
  const history = new Map(stores.history.map(([key, row]) => [JSON.stringify(key), row]));
  let changed = 0;
  for (const [id, row] of incoming.editions) {
    const previous = localEditions.get(id);
    if (previous && equal(previous, row)) continue;
    const events = incoming.history.filter(([[edition]]) => edition === id);
    const extension = events.find(([[, sequence]]) => sequence === (previous?.revision ?? 0) + 1)?.[1];
    if (previous && (!extension || !equal(extension.event.before, previous.edition) ||
        events.some(([key, item]) => history.has(JSON.stringify(key)) && !equal(history.get(JSON.stringify(key)), item)))) {
      conflicts.push(row.edition.title + ' · historial distinto o más antiguo');
      continue;
    }
    localEditions.set(id, row);
    for (const [key, item] of events) history.set(JSON.stringify(key), item);
    changed++;
  }
  const incomingCorpus = incoming.corpus[0]?.[1]?.corpus ?? emptyCorpus();
  const combined = combineNotebookCorpora(editorial, historical);
  const catalogue = allGrammarTags(combined);
  const deps = mergeBank(editorial, combined.texts, incomingCorpus, equal, catalogue);
  conflicts.push(...deps.conflicts);
  const tags = new Map(deps.corpus.tags.map(tag => [tag.id, tag]));
  const all = new Map(catalogue.map(tag => [tag.id, tag]));
  for (const tag of incomingCorpus.tags) {
    if (all.has(tag.id) && !sameGrammarTag(all.get(tag.id), tag)) conflicts.push(tag.label + ' · definición incompatible');
    else tags.set(tag.id, tag);
  }
  const meta = new Map(stores.meta);
  const migrationKey = 'migration-legacy-v1';
  const imported = incoming.meta.find(([key]) => key === migrationKey)?.[1]?.value;
  const current = meta.get(migrationKey)?.value;
  if (imported) {
    const notebookIdMap = { ...current?.notebookIdMap };
    for (const [old, id] of Object.entries(imported.notebookIdMap)) {
      if (Object.hasOwn(notebookIdMap, old) && notebookIdMap[old] !== id) conflicts.push('Referencia histórica ocupada: ' + old);
      else notebookIdMap[old] = id;
    }
    meta.set(migrationKey, { key: migrationKey, value: { ...(current ?? imported), notebookIdMap,
      notebookCount: Object.keys(notebookIdMap).length } });
  }
  const next = withCorpus({ ...stores, meta: [...meta], editions: [...localEditions],
    history: [...history.values()].map(row => [row.key, row]) }, { ...deps.corpus, tags: [...tags.values()] }, true);
  const epoch = next.meta.find(([key]) => key === 'workspace-revision')[1];
  epoch.value = Math.max(epoch.value, ...incoming.editions.map(([, row]) => row.revision));
  return { conflicts, changed, next };
}

export async function planPartial(envelope, { removeCustom = false, selected = null, allowPassageMatches = false } = {}) {
  const { type, payload } = envelope;
  const data = await readLocal();
  const { combined, historical, editorial } = corpora(data);
  const banks = {};
  const preferences = {};
  let changes = 0, conflicts = [], items = [], passageMatches = [];
  const replace = (name, after, stores = Object.keys(after)) => {
    // IndexedDB reads records in key order, not insertion order. Preserve
    // the order of content inside a record; normalize only storage keys.
    const pick = database => Object.fromEntries(stores.map(store => [store,
      [...database[store]].sort(([a], [b]) => indexedDB.cmp(a, b))]));
    banks[name] = { before: pick(data.databases[name]), after: pick(after) };
  };
  const preference = (key, value) => {
    const current = data.preferences[key] ?? null;
    if (current === value) return;
    if (current !== null) conflicts.push('Datos locales distintos: ' + key);
    else preferences[key] = { before: current, after: value };
  };
  if (type === 'templates') {
    for (const [key, value] of validateTemplateRows(payload.templates)) {
      const existing = data.preferences[key];
      if (existing && equal(validateTemplate(JSON.parse(existing)), value)) continue;
      preference(key, JSON.stringify(value));
    }
    changes = Object.keys(preferences).length;
  } else if (type === 'bank') {
    const result = mergeBank(historical, combined.texts, payload.corpus, equal, allGrammarTags(combined), { allowPassageMatches });
    passageMatches = result.passageMatches;
    conflicts = result.conflicts;
    changes = result.added.length;
    if (changes) replace(corpusName, withCorpus(data.databases[corpusName], result.corpus));
    const addedKeys = new Set(await Promise.all(result.added.map(bankReviewKey)));
    for (const [key, value] of Object.entries(payload.reviews)) if (addedKeys.has(key)) preference(key, value);
  } else if (type === 'notebooks') {
    const result = notebookImport(data.databases[workspaceName], payload.workspace, historical, editorial);
    conflicts = result.conflicts;
    changes = result.changed;
    if (changes) replace(workspaceName, result.next);
  } else if (type === 'tag-exchange') {
    const proposals = parseProposals(envelope.proposals, payload.corpus.texts);
    items = await tagChanges(payload.corpus, combined, proposals, localStorage, removeCustom);
    const addressed = items.filter(row => !row.issue && (row.added.length || row.removed.length));
    const currentById = new Map(combined.texts.map(text => [text.id, text]));
    for (const row of addressed) {
      const copies = [historical, editorial].flatMap(corpus => corpus.texts.filter(text => text.id === row.id));
      const current = currentById.get(row.id);
      if (copies.some(text => text.latin !== current.latin || !equal(text.tagIds, current.tagIds)))
        row.issue = 'Hay dos versiones locales de la ficha';
    }
    const compatible = addressed.filter(row => !row.issue && (!selected || selected.includes(row.id)));
    changes = compatible.length;
    const catalogue = allGrammarTags(combined);
    for (const [name, corpus] of [[corpusName, historical], [workspaceName, editorial]]) {
      let next = corpus;
      for (const row of compatible) {
        if (next.texts.some(text => text.id === row.id)) next = attachGrammarTags(next, row.id, row.next, catalogue);
      }
      if (next !== corpus) {
        const editorial = name === workspaceName;
        replace(name, withCorpus(data.databases[name], next, editorial), editorial ? ['corpus', 'meta'] : ['corpus']);
      }
    }
  }
  if (!conflicts.length) {
    const databases = { ...data.databases };
    for (const [name, { after }] of Object.entries(banks)) databases[name] = { ...databases[name], ...after };
    validateData({ databases, preferences: { ...data.preferences,
      ...Object.fromEntries(Object.entries(preferences).map(([key, value]) => [key, value.after])) } });
  }
  return { type, changes, conflicts, items, banks, preferences, passageMatches };
}

export async function restorePartial(envelope, expected, options) {
  const baseline = await protectLocal('Antes de una importación parcial');
  const next = await planPartial(envelope, options);
  const comparison = plan => ({ ...plan, banks: Object.fromEntries(
    Object.entries(plan.banks).map(([name, { before }]) => [name, before])) });
  if (!next.changes || next.conflicts.length || !equal(comparison(next), comparison(expected)))
    throw Error('La copia no tiene cambios aplicables o los datos locales cambiaron. Repite la comparación.');
  const local = await readLocal();
  if (await fingerprint(local) !== baseline)
    throw Error('Los datos locales cambiaron durante la importación. Repite la comparación.');
  const databases = { ...local.databases };
  const preferences = { ...local.preferences };
  for (const [name, { before, after }] of Object.entries(next.banks)) {
    const current = restoreDatabases(local, name);
    if (Object.entries(before).some(([store, rows]) => !equal(current[store], rows)))
      throw Error('El banco cambió durante la importación.');
    databases[name] = { ...current, ...after };
  }
  if (next.items.some(row => row.reviewKey && localStorage.getItem(row.reviewKey) !== row.localReview))
    throw Error('Cambió una decisión docente durante la importación.');
  for (const [key, { before, after }] of Object.entries(next.preferences)) {
    if ((local.preferences[key] ?? null) !== before) throw Error('Los datos locales cambiaron durante la importación.');
    preferences[key] = after;
  }
  await commitWorkspaceRestore(local, { databases, preferences }, baseline);
}
