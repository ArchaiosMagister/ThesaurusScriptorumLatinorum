import { clearTeacherWithdrawals } from './teacher-records.js';
import { findBlockingEditorDialog } from './shell-ui.js';
import { readSyncState, saveSyncState, removeSyncState } from './recovery-history.js';
import { assertNoPendingRestore } from './workspace-restore-journal.js';
import { applySyncData, assertSyncJournalCompatible, protectLocal, isEmptySyncEditor, maxBackupSize, readSyncData, syncComparisonFingerprint, syncFingerprint, syncTargetRows, validateSyncData, verifySyncData, needsTeachingBankForDropbox, migrateTeachingBankForDropbox, readArchivedDropboxWithdrawals } from './backup-store.js';
import { changedBankReviewKeys, checkpointWithdrawals, editorForComparison, fingerprintEditorParts, isRecoverablePreferenceCollection, isRecoverableSync, mergeEditorParts, mergeUsages, mapInBatches, projectBankReviewChanges, retainKnownAbsences, validCheckpointRows, selectEditor, SyncConflict, unchangedCheckpoint, withWorkspaceLock, withdrawalCollections, validateWithdrawals, unionWithdrawals, withoutWithdrawn } from './dropbox-plan.js';

const key = 'atl-v1:dropbox';
const file = '/thesaurus-sync-v1.json';
const recoveryFile = '/thesaurus-recovery-previous-v1.json';
const withdrawalFile = '/thesaurus-withdrawals-v1.json';
const withdrawalFormat = 'thesaurus-withdrawals-v1';
const redirect = new URL('./', location.href).href;
const format = 'thesaurus-dropbox-v1';
const preferenceCollections = ['bankReviews', 'templates', 'teacher'];
class RevisionConflict extends Error {}
class LocalSyncChanged extends Error {}
const tokenEndpoint = 'https://api.dropboxapi.com/oauth2/token';

function randomCode() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function read(store, name) {
  return JSON.parse(store.getItem(key + ':' + name) ?? 'null');
}
function save(store, name, value) {
  store.setItem(key + ':' + name, JSON.stringify(value));
}
function remove(store, name) {
  store.removeItem(key + ':' + name);
}

// Non-authoritative, device-local diagnostics. The receipt is deliberately
// outside the backup/sync preference lists and never contains a credential.
let diagnosticRuntime = {};
export function describeDropboxDevice() {
  try {
    const connection = read(localStorage,'connection');
    if (!connection) return {state:'Sin vincular',lastSync:null};
    const receipt = read(localStorage,'maintenance-success');
    const lastSync = typeof connection.id === 'string' && receipt?.id === connection.id &&
      typeof receipt.date === 'string' && Number.isFinite(Date.parse(receipt.date)) ? receipt.date : null;
    const runtime = diagnosticRuntime.id === connection.id ? diagnosticRuntime : {};
    const automatic = read(localStorage,'auto') !== false;
    const state = runtime.busy ? 'Sincronización en curso' : runtime.review ? 'Requiere revisión manual' :
      runtime.failed ? 'Último intento con incidencia' :
      'Vinculado · '+(automatic ? 'automática' : 'manual');
    return {state,lastSync};
  } catch { return {state:'Estado no disponible',lastSync:null}; }
}
function recordDropboxSuccess(connection) {
  try {
    if (typeof connection?.id === 'string' && read(localStorage,'connection')?.id === connection.id)
      save(localStorage,'maintenance-success',{id:connection.id,date:new Date().toISOString()});
  } catch { /* Diagnostic metadata must never fail a completed sync. */ }
}

async function connect(appKey) {
  const verifier = randomCode();
  const state = randomCode();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  save(sessionStorage, 'oauth', { appKey, verifier, state, time: Date.now(), section: location.hash });
  const url = new URL('https://www.dropbox.com/oauth2/authorize');
  url.search = new URLSearchParams({
    client_id: appKey, response_type: 'code', redirect_uri: redirect, state,
    code_challenge: base64url(new Uint8Array(hash)), code_challenge_method: 'S256',
    token_access_type: 'offline'
  });
  location.assign(url);
}

async function authorizeCallback() {
  const url = new URL(location.href);
  if (!url.searchParams.has('code') && !url.searchParams.has('error')) return false;
  const pending = read(sessionStorage, 'oauth');
  remove(sessionStorage, 'oauth');
  history.replaceState(null, '', redirect + (pending?.section ?? ''));
  if (!pending || pending.state !== url.searchParams.get('state') || Date.now() - pending.time > 600_000)
    throw new Error('La autorización de Dropbox ha caducado. Vuelve a vincular la cuenta.');
  if (url.searchParams.has('error')) throw new Error('Se canceló la autorización de Dropbox.');
  const response = await requestToken({
    code: url.searchParams.get('code'), grant_type: 'authorization_code', client_id: pending.appKey,
    code_verifier: pending.verifier, redirect_uri: redirect
  });
  if (!response.ok) throw new Error('Dropbox no pudo completar la autorización. Comprueba la clave y la URL de retorno.');
  const result = await response.json();
  if (typeof result.refresh_token !== 'string' || !result.refresh_token ||
      typeof result.account_id !== 'string' || !result.account_id) {
    throw new Error('Dropbox no concedió acceso persistente. Vuelve a autorizar la aplicación.');
  }
  const connection = {
    id: crypto.randomUUID(), refresh: result.refresh_token, account: result.account_id, appKey: pending.appKey
  };
  const session = accessSession(connection, result);
  save(localStorage, 'connection', connection);
  save(sessionStorage, 'session', session);
  return true;
}

async function requestToken(fields) {
  try {
    return await fetch(tokenEndpoint, {
      method: 'POST', signal: AbortSignal.timeout(30_000), body: new URLSearchParams(fields)
    });
  } catch {
    throw new Error('No se pudo conectar con Dropbox. Comprueba la conexión y vuelve a intentarlo.');
  }
}

function accessSession(connection, result) {
  const { access_token: token, expires_in: lifetime } = result;
  if (typeof token !== 'string' || !token || !Number.isFinite(lifetime) || lifetime <= 0 ||
      (result.account_id && result.account_id !== connection.account)) {
    throw new Error('Dropbox devolvió una sesión incompleta.');
  }
  return {
    id: connection.id, token, account: connection.account, appKey: connection.appKey,
    expires: Date.now() + lifetime * 1000
  };
}

async function activeSession(expected) {
  const connection = read(localStorage, 'connection');
  if (!connection || (expected && expected.id !== connection.id))
    throw new Error('Vuelve a vincular la cuenta de Dropbox.');
  const cached = read(sessionStorage, 'session');
  if (cached?.id === connection.id && cached.expires > Date.now() + 60_000) return cached;
  const response = await requestToken({
    grant_type: 'refresh_token', refresh_token: connection.refresh, client_id: connection.appKey
  });
  const result = await response.json().catch(() => ({}));
  if (read(localStorage, 'connection')?.id !== connection.id)
    throw new Error('La conexión de Dropbox cambió en otra pestaña.');
  if (!response.ok) {
    if (response.status === 400 && result.error === 'invalid_grant') {
      remove(localStorage, 'connection');
      remove(sessionStorage, 'session');
      throw new Error('Dropbox retiró el acceso. Vuelve a vincular la cuenta.');
    }
    throw new Error('No se pudo renovar la sesión de Dropbox (' + response.status + '). Vuelve a intentarlo.');
  }
  const session = accessSession(connection, result);
  save(sessionStorage, 'session', session);
  return session;
}

async function content(expected, route, args, body, retry = true) {
  const session = await activeSession(expected);
  let response;
  try {
    response = await fetch('https://content.dropboxapi.com/2/files/' + route, {
      method: 'POST', signal: AbortSignal.timeout(60_000),
      headers: { Authorization: 'Bearer ' + session.token, 'Dropbox-API-Arg': JSON.stringify(args),
        ...(body && { 'Content-Type': 'application/octet-stream' }) }, body
    });
  } catch { throw new Error('No se pudo conectar con Dropbox. Comprueba la conexión y vuelve a intentarlo.'); }
  if (response.ok) return response;
  if (response.status === 401) {
    remove(sessionStorage, 'session');
    if (retry) return content(expected, route, args, body, false);
    throw new Error('Dropbox rechazó la sesión renovada. Comprueba el acceso de la aplicación.');
  }
  if (response.status === 409) {
    const detail = await response.json().catch(() => null);
    if (route === 'download' && detail?.error?.path?.['.tag'] === 'not_found') return null;
    if (route === 'upload' && detail?.error?.path?.reason?.['.tag'] === 'conflict')
      throw new RevisionConflict('Otro dispositivo actualizó Dropbox durante la sincronización. Vuelve a intentarlo.');
  }
  throw new Error('Dropbox rechazó la operación (' + response.status + '). Comprueba los permisos y el espacio de la cuenta.');
}

// No se necesita ampliar los permisos de una conexión existente: si no dispone
// de files.metadata.read, se mantiene el camino completo de descarga y verificación.
let metadataUnavailableFor;
async function remoteRevision(expected, retry = true) {
  if (metadataUnavailableFor === expected.id) return undefined;
  const session = await activeSession(expected);
  let response;
  try {
    response = await fetch('https://api.dropboxapi.com/2/files/get_metadata', {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + session.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: file })
    });
  } catch {
    // Fall back to the existing verified download path (also reports network errors).
    return undefined;
  }
  if (response.status === 401 && retry) {
    remove(sessionStorage, 'session');
    return remoteRevision(expected, false);
  }
  if (response.status === 403 || response.status === 400) {
    metadataUnavailableFor = expected.id;
    return undefined;
  }
  if (!response.ok) return undefined;
  const metadata = await response.json().catch(() => null);
  return metadata?.['.tag'] === 'file' && typeof metadata.rev === 'string' ? metadata.rev : undefined;
}

async function readRemote(session, path = file) {
  const response = await content(session, 'download', { path });
  if (!response) return null;
  const revision = JSON.parse(response.headers.get('Dropbox-API-Result'))?.rev;
  const blob = await response.blob();
  if (!revision || blob.size > maxBackupSize) throw new Error('El archivo de Dropbox no es válido o supera el límite de tamaño.');
  const envelope = JSON.parse(await blob.text());
  if (envelope?.format !== format || envelope.hash !== await syncFingerprint(envelope.data ?? null))
    throw new Error('La huella del archivo de Dropbox es incorrecta.');
  return { revision, data: await verifySyncData(envelope.data), hash: envelope.hash, envelope };
}

async function publish(session, data, revision, hash) {
  const body = new Blob([JSON.stringify({ format, hash, data })]);
  if (body.size > maxBackupSize) throw new Error('Los datos de sincronización superan el límite de 128 MiB.');
  await content(session, 'upload', {
    path: file, autorename: false, strict_conflict: true, mute: true,
    mode: revision ? { '.tag': 'update', update: revision } : 'add'
  }, body);
}

async function readWithdrawalLedger(session) {
  const response = await content(session, 'download', { path: withdrawalFile });
  if (!response) return { rows: {}, revision: null };
  const revision = JSON.parse(response.headers.get('Dropbox-API-Result'))?.rev;
  const blob = await response.blob();
  if (!revision || blob.size > maxBackupSize) throw Error('El registro de bajas de Dropbox no se puede leer.');
  const envelope = JSON.parse(await blob.text());
  if (envelope?.format !== withdrawalFormat || envelope.hash !== await syncFingerprint(envelope.rows))
    throw Error('La huella del registro de bajas de Dropbox es incorrecta.');
  return { rows: validateWithdrawals(envelope.rows), revision };
}

async function persistWithdrawalLedger(session, known, ledger) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows = unionWithdrawals(ledger.rows, known);
    const hash = await syncFingerprint(rows);
    if (hash === await syncFingerprint(ledger.rows)) return rows;
    const body = new Blob([JSON.stringify({ format: withdrawalFormat, rows, hash })]);
    if (body.size > maxBackupSize) throw Error('El registro de bajas de Dropbox supera el límite de tamaño.');
    try {
      await content(session, 'upload', {
        path: withdrawalFile, autorename: false, strict_conflict: true, mute: true,
        mode: ledger.revision ? { '.tag': 'update', update: ledger.revision } : 'add'
      }, body);
    } catch (error) {
      if (!(error instanceof RevisionConflict)) throw error;
    }
    ledger = await readWithdrawalLedger(session);
  }
  throw Error('El registro de bajas cambió en Dropbox. Vuelve a sincronizar.');
}

async function archiveRemote(session, remote) {
  // Solo se renueva este archivo. Las recuperaciones antiguas por huella y
  // las copias guardadas a mano quedan fuera de la rotación.
  const copy = await readRemote(session, recoveryFile);
  if (copy?.hash === remote.hash) return;
  // Un cliente lento no debe desplazar una recuperación más reciente. Leemos
  // primero su revisión y después reconfirmamos la del archivo principal.
  const latest = await remoteRevision(session) ?? (await readRemote(session))?.revision;
  if (latest !== remote.revision) throw new RevisionConflict('Otro dispositivo actualizó Dropbox. Vuelve a sincronizar.');
  try {
    await content(session, 'upload', {
      path: recoveryFile, mode: copy ? { '.tag': 'update', update: copy.revision } : 'add',
      autorename: false, strict_conflict: true, mute: true
    }, new Blob([JSON.stringify(remote.envelope)]));
  } catch (error) {
    // Otro dispositivo puede haber protegido la misma versión.
    if (!(error instanceof RevisionConflict)) throw error;
  }
  const saved = await readRemote(session, recoveryFile);
  if (saved?.hash !== remote.hash) throw Error('No se pudo verificar la copia anterior de Dropbox.');
}

function reloadAfterSync(result, value = true) {
  try { save(sessionStorage, result, value); } catch { /* The write already committed. */ }
  location.reload();
}

async function synchronize(session, { prepareReload, lockLocal, report, resolution, restoreFromCloud, automatic }) {
  await assertNoPendingRestore();
  const scope = session.appKey + ':' + session.account;
  const checkpointKey = 'checkpoint:' + scope;
  const pendingKey = 'checkpoint-pending:' + scope;
  const checkpoint = await readSyncState(checkpointKey, { ignoreInvalidLegacy: true });
  let pending = await readSyncState(pendingKey);
  await prepareReload();
  const local = await readSyncData();
  const archived = await readArchivedDropboxWithdrawals(scope);
  const localHash = await syncFingerprint(local.data);
  const localComparison = await syncComparisonFingerprint(local.data);
  const checkpointCandidate = checkpoint?.comparisonHash === undefined ? localHash : localComparison;
  const unsyncedWithdrawals = withdrawalCollections.some(name => {
    const hashes = new Map(validCheckpointRows(checkpoint?.[name]) ?? []);
    return local.withdrawals[name].some(([id]) => hashes.get(id) !== null) ||
      (archived[name] ?? []).some(id => hashes.get(id) !== null);
  });
  if (automatic && !unsyncedWithdrawals && checkpoint?.revision && (checkpoint.comparisonHash ?? checkpoint.hash) === checkpointCandidate &&
      !pending && !restoreFromCloud && !resolution) {
    const revision = await remoteRevision(session);
    if (unchangedCheckpoint(checkpoint, checkpointCandidate, revision, pending)) {
      report('Sincronización con Dropbox completada.', false);
      return;
    }
  }
  const remote = await readRemote(session);
  if (remote && needsTeachingBankForDropbox(remote.data, local.rows) && !pending) {
    // Migrate before comparing or publishing either editorial snapshot. Do
    // not invalidate an interrupted synchronization's recovery journal.
    await lockLocal();
    report('Actualizando el banco docente de este dispositivo…');
    try { await migrateTeachingBankForDropbox(remote.data, local.rows); }
    catch (error) {
      throw Error('No se pudo actualizar el banco docente local: ' + error.message +
        ' No se ha modificado Dropbox.', {cause:error});
    }
    // Existing editor frames may still hold the R29 corpus in memory.
    // Reload after this local-only transaction; never reuse those snapshots.
    reloadAfterSync('bankMigrated', restoreFromCloud ? 'restore' : true);
    return;
  }
  if (!remote && checkpoint) throw new Error('El archivo de sincronización ya no está en Dropbox. Recupéralo desde Dropbox antes de continuar.');
  if (remote) assertSyncJournalCompatible(remote.data, local.rows);
  const localLedgerKey = 'withdrawn:' + scope;
  const [ledger, storedWithdrawals] = await Promise.all([
    readWithdrawalLedger(session), readSyncState(localLedgerKey)
  ]);
  const known = unionWithdrawals(ledger.rows, archived, storedWithdrawals && validateWithdrawals(storedWithdrawals),
    remote?.data.withdrawn, checkpointWithdrawals(checkpoint));
  if (Object.keys(known).length) await saveSyncState(localLedgerKey, known);
  const projectedRemote = remote && withoutWithdrawn(remote.data, known, local.rows.teacher);
  const localDeletions = Object.fromEntries(withdrawalCollections.map(name =>
    [name, local.withdrawals[name].map(([id]) => id)]));
  const restoreData = remote && withoutWithdrawn(remote.data, unionWithdrawals(known, localDeletions), local.rows.teacher);
  const names = Object.keys(local.rows);
  const fingerprints = async rows => Object.fromEntries(await Promise.all(
    names.map(async name => [name, await syncFingerprint(rows[name])])));
  const fingerprintRows = rows => mapInBatches(rows ?? [], async ([id, row]) => [id, await syncFingerprint(row)]);
  const preferenceFingerprints = async (before, after) => Object.fromEntries(await Promise.all(
    preferenceCollections.map(async name => [name, {
      before: await fingerprintRows(before[name]), after: await fingerprintRows(after[name])
    }])));
  const baseline = name => validCheckpointRows(checkpoint?.[name]);
  const checkpointRows = async (name, rows) => retainKnownAbsences(baseline(name), await fingerprintRows(rows));
  async function saveCheckpoint(data, revision) {
    await saveSyncState(checkpointKey, {
      revision, hash: await syncFingerprint(data),
      editor: await syncFingerprint(data.editor),
      comparisonHash: await syncComparisonFingerprint(data),
      comparisonEditor: await syncFingerprint(editorForComparison(data.editor)),
      editorParts: await fingerprintEditorParts(data.editor, syncFingerprint),
      bankReviews: await fingerprintRows(data.bankReviews),
      templates: await fingerprintRows(data.templates),
      pauProgress: await fingerprintRows(data.pauProgress),
      teacher: Object.hasOwn(data, 'teacher') ? await checkpointRows('teacher', data.teacher) : baseline('teacher'),
      usages: await checkpointRows('usages', data.usages)
    });
  }
  // Una restauración explícita es unidireccional: nunca publica ni combina datos.
  // También permite salir de una sincronización interrumpida, conservando una copia local.
  if (restoreFromCloud) {
    if (!remote) throw new Error('No existe una copia de Scrinium en Dropbox. No se han modificado los datos locales.');
    const before = await fingerprints(local.rows);
    const after = syncTargetRows(restoreData, local.rows);
    await lockLocal();
    const protectedBaseline = await protectLocal('Antes de sustituir este dispositivo por la copia de Dropbox');
    const current = await readSyncData();
    if (!isRecoverableSync(await fingerprints(current.rows), before, before))
      throw new Error('Los datos locales cambiaron durante la preparación. Vuelve a intentar la restauración.');
    const latest = await readRemote(session);
    if (latest?.revision !== remote.revision || latest?.hash !== remote.hash)
      throw new Error('La copia de Dropbox cambió durante la preparación. Vuelve a intentar la restauración.');
    const target = await fingerprints(after);
    // Conserva el diario hasta verificar la aplicación y actualizar el punto de control.
    await saveSyncState(pendingKey, {
      hash: remote.hash, applyLocal: true, restore: true, revision: remote.revision, previousHash: remote.hash,
      before, after: target, preferences: await preferenceFingerprints(local.rows, after)
    });
    await applySyncData(restoreData, current.rows, protectedBaseline);
    await saveCheckpoint(projectedRemote, remote.revision);
    await removeSyncState(pendingKey);
    report('Sincronización con Dropbox completada.');
    reloadAfterSync('completed');
    return;
  }
  // Recupera una aplicación interrumpida entre transacciones de IndexedDB.
  // Rechaza cambios ajenos y no sobrescribe una revisión nueva de Dropbox.
  if (pending && Object.hasOwn(pending, 'revision') && pending.hash !== remote?.hash &&
      pending.revision === (remote?.revision ?? null) && pending.previousHash === (remote?.hash ?? null)) {
    // Dropbox conserva el estado anterior. Volvemos a comparar antes de publicar.
    await removeSyncState(pendingKey);
    pending = null;
  }
  if (pending) {
    if (!remote || pending.hash !== remote.hash)
      throw new Error('Dropbox cambió mientras había una sincronización pendiente. Conserva una copia local y revisa ambas versiones.');
    if (pending.applyLocal !== false) await lockLocal();
    const current = (await readSyncData()).rows;
    for (const collection of ['bankReviews', 'templates', 'pauProgress', 'teacher']) {
      if (pending.before && pending.after && !Object.hasOwn(pending.before, collection) &&
          !Object.hasOwn(pending.after, collection)) {
        const empty = await syncFingerprint([]);
        pending.before[collection] = pending.after[collection] = empty;
      }
    }
    const observed = await fingerprints(current);
    for (const name of preferenceCollections) {
      const history = pending.preferences?.[name];
      if (observed[name] !== pending.before?.[name] && observed[name] !== pending.after?.[name] &&
          history && isRecoverablePreferenceCollection(await fingerprintRows(current[name]), history.before, history.after))
        observed[name] = pending.before[name];
    }
    const recovered = pending.restore === true ? restoreData : projectedRemote;
    const target = pending.applyLocal === false ? current : syncTargetRows(recovered, current);
    const targetHashes = await fingerprints(target);
    const history = pending.preferences?.bankReviews;
    const previousReviews = validCheckpointRows(history?.before);
    const plannedReviews = validCheckpointRows(history?.after);
    let recoveredReviews = target.bankReviews;
    // Apply the review keys recorded in the journal. Reviews completed
    // independently while the bank was open keep their local values.
    if (typeof pending.before?.bankReviews === 'string' && pending.before.bankReviews === pending.after?.bankReviews) {
      recoveredReviews = current.bankReviews;
      observed.bankReviews = pending.before.bankReviews;
      targetHashes.bankReviews = pending.after.bankReviews;
    } else if (previousReviews && plannedReviews &&
        typeof pending.before?.bankReviews === 'string' && typeof pending.after?.bankReviews === 'string') {
      const changed = new Set(changedBankReviewKeys(previousReviews, plannedReviews));
      const affected = rows => rows.filter(([key]) => changed.has(key));
      const currentReviews = await fingerprintRows(affected(current.bankReviews));
      const targetReviews = await fingerprintRows(affected(target.bankReviews));
      if (isRecoverablePreferenceCollection(currentReviews, affected(previousReviews), affected(plannedReviews)) &&
          await syncFingerprint(targetReviews) === await syncFingerprint(affected(plannedReviews))) {
        recoveredReviews = projectBankReviewChanges(current.bankReviews, target.bankReviews, changed);
        observed.bankReviews = pending.before.bankReviews;
        targetHashes.bankReviews = pending.after.bankReviews;
      }
    }
    if (!isRecoverableSync(observed, pending.before ?? {}, pending.after ?? {}) ||
        !isRecoverableSync(targetHashes, pending.after ?? {}, pending.after ?? {}))
      throw new Error('Se detectaron cambios durante una sincronización interrumpida. Conserva los datos locales y revisa ambas copias.');
    if (pending.restore !== true) await persistWithdrawalLedger(session, known, ledger);
    if (pending.applyLocal !== false) await applySyncData({ ...recovered, bankReviews: recoveredReviews }, current);
    await saveCheckpoint(projectedRemote, remote.revision);
    if (pending.restore !== true) clearTeacherWithdrawals(known.teacher ?? []);
    await removeSyncState(pendingKey);
    report('Sincronización con Dropbox completada.');
    if (pending.applyLocal !== false) reloadAfterSync('completed');
    return;
  }
  const remoteComparison = remote ? await syncComparisonFingerprint(remote.data) : null;
  const withdrawalHash = await syncFingerprint([known, local.withdrawals]);
  const embeddedLedgerMatches = remote && await syncFingerprint(remote.data.withdrawn ?? {}) === await syncFingerprint(known);
  const retiredRemoteRows = remote && withdrawalCollections.some(name =>
    (projectedRemote[name]?.length ?? 0) < (remote.data[name]?.length ?? 0));
  if (!resolution && !unsyncedWithdrawals && remoteComparison === localComparison && embeddedLedgerMatches && !retiredRemoteRows) {
    await persistWithdrawalLedger(session, known, ledger);
    if (!unchangedCheckpoint(checkpoint, localComparison, remote.revision, pending)) await saveCheckpoint(remote.data, remote.revision);
    report('Sincronización con Dropbox completada.', false);
    return;
  }
  const comparison = { connection: session.id, localHash, withdrawalHash, revision: remote?.revision, remoteHash: remote?.hash };
  const sameComparison = resolution && Object.keys(comparison).every(name => comparison[name] === resolution[name]);
  const choices = sameComparison ? resolution.choices : {};
  const preference = choices.editor;
  if (resolution && !sameComparison && !remote) {
    throw new Error('La copia de Dropbox ya no está disponible. Se han conservado los datos de este dispositivo.');
  }
  let data = local.data;
  if (remote) {
    const [editorHash, remoteEditorHash] = await Promise.all([local.data, remote.data]
      .map(value => syncFingerprint(editorForComparison(value.editor))));
    let editorBaseline = checkpoint?.comparisonEditor;
    if (checkpoint && editorBaseline === undefined) {
      if (checkpoint.revision === remote.revision) editorBaseline = remoteEditorHash;
      else if (checkpoint.editor === await syncFingerprint(local.data.editor)) editorBaseline = editorHash;
      else if (checkpoint.editor === await syncFingerprint(remote.data.editor)) editorBaseline = remoteEditorHash;
    }
    try {
      let editor;
      if (baseline('editorParts') && editorHash !== remoteEditorHash &&
          editorHash !== editorBaseline && remoteEditorHash !== editorBaseline && !preference) {
        const merged = await mergeEditorParts(local.data.editor, remote.data.editor, baseline('editorParts'),
          syncFingerprint, id => choices[id]);
        if (merged) {
          try { editor = validateSyncData({ editor: merged, usages: [] }).editor; }
          catch { /* Interdependent changes require choosing the complete editorial space. */ }
        }
      }
      if (!editor) {
        const action = selectEditor(editorHash, remoteEditorHash, editorBaseline ?? checkpoint?.editor,
          isEmptySyncEditor(local.data.editor), preference);
        editor = action === 'download' ? remote.data.editor : local.data.editor;
      }
      const hashes = new Map();
      for (const collection of ['usages', 'bankReviews', 'templates', 'pauProgress', 'teacher']) {
        await mapInBatches([...(local.data[collection] ?? []), ...(remote.data[collection] ?? [])], async ([, row]) => {
          hashes.set(row, await syncFingerprint(row));
        });
      }
      const deletionBases = Object.fromEntries(await Promise.all(withdrawalCollections.map(async name =>
        [name, await fingerprintRows(local.withdrawals[name])])));
      const merge = (name, conflict) => {
        try {
          const previous = baseline(name);
          const base = new Map(previous ?? []);
          for (const [id, hash] of deletionBases[name] ?? []) base.set(id, hash);
          const protectAbsences = withdrawalCollections.includes(name);
          const ids = new Set(known[name] ?? []);
          const active = rows => (rows ?? []).filter(([id]) => !ids.has(id));
          return mergeUsages(active(local.data[name]), active(remote.data[name]), base,
            row => hashes.get(row), conflict, id => choices[JSON.stringify([name, id])],
            { requireKnownBase: protectAbsences && previous === null });
        } catch (error) {
          if (error instanceof SyncConflict) error.item = JSON.stringify([name, error.item]);
          throw error;
        }
      };
      const textTitle = id => Object.values(local.rows).flatMap(stores => stores?.corpus?.[0]?.[1]?.corpus?.texts ?? [])
        .find(text => text.id === id)?.title ?? id;
      const bankReviews = merge('bankReviews', key =>
        'La revisión gramatical de «' + textTitle(key.slice('atl-v1:cuaderno-banco-review-v1:'.length, -65)) + '» cambió en ambos dispositivos.');
      const templates = merge('templates', (key, a, b) =>
        'La plantilla «' + (a?.name ?? b?.name ?? key) + '» cambió o se eliminó en ambos dispositivos.');
      const pauProgress = merge('pauProgress', id =>
        'El estado Hecho de «' + textTitle(id) + '» cambió en ambos dispositivos.');
      // An older device can omit a collection it does not understand. An
      // explicit empty collection is the only remote signal of a final deletion.
      const teacher = Object.hasOwn(remote.data, 'teacher')
        ? merge('teacher', (key, a, b) => 'El registro docente «' + (a?.title ?? b?.title ?? key) + '» cambió o se eliminó en ambos dispositivos.')
        : local.data.teacher;
      data = {
        teacher,
        ...(templates.length && { templates }),
        ...(pauProgress.length && { pauProgress }),
        ...(bankReviews.length && { bankReviews }),
        editor,
        usages: merge('usages')
      };
    } catch (error) {
      if (!(error instanceof SyncConflict)) throw error;
      error.comparison = { ...comparison, item: error.item ?? 'editor', choices, message:error.message, details:error.details };
      throw error;
    }
  }
  if (resolution && !sameComparison) {
    throw new Error('Una copia cambió desde la comparación. Pulsa «Sincronizar ahora» para volver a comparar.');
  }
  const newWithdrawals = Object.fromEntries(withdrawalCollections.map(name => {
    const liveIds = new Set((data[name] ?? []).map(([id]) => id));
    const previousIds = [...(baseline(name) ?? []).map(([id]) => id),
      ...(local.data[name] ?? []).map(([id]) => id), ...(remote?.data[name] ?? []).map(([id]) => id),
      ...local.withdrawals[name].map(([id]) => id)];
    return [name, previousIds.filter(id => !liveIds.has(id))];
  }));
  const withdrawn = unionWithdrawals(known, newWithdrawals);
  data = withoutWithdrawn(data, withdrawn, local.rows.teacher);
  const comparisonHash = await syncComparisonFingerprint(data);
  const localChanges = comparisonHash !== localComparison;
  const remoteChanges = comparisonHash !== remoteComparison || !embeddedLedgerMatches;
  let verifiedRevision = remote?.revision;
  if (localChanges || remoteChanges) {
    await verifySyncData(data);
    const hash = remoteChanges ? await syncFingerprint(data) : remote.hash;
    const after = localChanges ? syncTargetRows(data, local.rows) : { ...local.rows };
    let protectedBaseline;
    if (localChanges) {
      await lockLocal();
      protectedBaseline = await protectLocal('Antes de sincronizar con Dropbox');
    } else await prepareReload();
    if (remoteChanges && remote) await archiveRemote(session, remote);
    const current = await readSyncData();
    const before = await fingerprints(local.rows);
    const observed = await fingerprints(current.rows);
    // The bank can finish a review after the first snapshot. Rebase it
    // only when neither the local write nor the upload touches that key.
    const localReviewEdits = changedBankReviewKeys(local.rows.bankReviews, after.bankReviews);
    const remoteReviewEdits = remoteChanges ? changedBankReviewKeys(remote?.data.bankReviews, data.bankReviews) : [];
    const plannedReviews = new Set([...localReviewEdits, ...remoteReviewEdits]);
    if (!isRecoverableSync({ ...observed, bankReviews: before.bankReviews }, before, before) ||
        changedBankReviewKeys(local.rows.bankReviews, current.rows.bankReviews).some(key => plannedReviews.has(key)))
      throw new LocalSyncChanged('Los datos locales cambiaron durante la preparación. Vuelve a sincronizar.');
    before.bankReviews = observed.bankReviews;
    after.bankReviews = projectBankReviewChanges(current.rows.bankReviews, after.bankReviews, localReviewEdits);
    await saveSyncState(pendingKey, {
      hash, applyLocal: localChanges, revision: remote?.revision ?? null, previousHash: remote?.hash ?? null,
      before, after: await fingerprints(after),
      ...(localChanges && { preferences: await preferenceFingerprints(current.rows, after) })
    });
    if (remoteChanges) {
      try { await publish(session, data, remote?.revision, hash); }
      catch (error) {
        // Un 409 explícito demuestra que nuestra escritura no se aplicó.
        // Los fallos de red ambiguos conservan el diario de recuperación.
        if (error instanceof RevisionConflict) await removeSyncState(pendingKey);
        throw error;
      }
    }
    const saved = await readRemote(session);
    if (saved?.hash !== hash) {
      if (!remoteChanges) await removeSyncState(pendingKey);
      throw Error('Dropbox cambió antes de verificar la sincronización. Se ha conservado la copia local.');
    }
    verifiedRevision = saved.revision;
    const committedWithdrawals = await persistWithdrawalLedger(session, withdrawn, ledger);
    if (Object.keys(committedWithdrawals).length) await saveSyncState(localLedgerKey, committedWithdrawals);
    // If another device added withdrawals after the comparison, recompute
    // locally from the committed remote snapshot on the next attempt.
    if (await syncFingerprint(committedWithdrawals) !== await syncFingerprint(withdrawn))
      throw Error('Otro dispositivo retiró registros durante la sincronización. Vuelve a comparar las copias.');
    if (localChanges) await applySyncData({ ...data, bankReviews: after.bankReviews }, current.rows, protectedBaseline);
  }
  await saveCheckpoint(data, verifiedRevision);
  clearTeacherWithdrawals(withdrawn.teacher ?? []);
  await removeSyncState(pendingKey);
  report('Sincronización con Dropbox completada.', localChanges || remoteChanges);
  if (localChanges) reloadAfterSync('completed');
}

class AutoDeferred extends Error {}

export async function setupDropbox(prepareReload, setStatus, pauseAutosave) {
  const dialog = document.getElementById('dropbox-dialog');
  const backupDialog = document.getElementById('backup-dialog');
  const open = document.getElementById('app-dropbox');
  const back = document.getElementById('dropbox-back');
  const setup = document.getElementById('dropbox-setup');
  const connection = document.getElementById('dropbox-connection');
  const connectButton = document.getElementById('dropbox-connect');
  const syncButton = document.getElementById('dropbox-sync');
  const quickSync = document.getElementById('app-dropbox-sync');
  const restoreRemote = document.getElementById('dropbox-restore-remote');
  const disconnect = document.getElementById('dropbox-disconnect');
  const appKey = document.getElementById('dropbox-app-key');
  const message = document.getElementById('dropbox-status');
  const conflictPanel = document.getElementById('dropbox-conflict');
  const keepRemote = document.getElementById('dropbox-keep-remote');
  const keepLocal = document.getElementById('dropbox-keep-local');
  const autoToggle = document.getElementById('dropbox-auto');
  const autoSettings = document.getElementById('dropbox-auto-settings');
  const autoStatus = document.getElementById('dropbox-auto-status');
  const autoDelay = 3000;
  const autoInterval = 60000;
  let autoTimer = null;
  let lastActivity = 0;
  let autoPaused = false;
  let lastAutoError = '';
  let lastSuccess = '';
  let diagnosticFailure = false;
  let releaseLocal = null;
  let comparison;
  let busy = false;
  const observed = new WeakSet();
  function autoEnabled() {
    return Boolean(read(localStorage, 'connection')) && read(localStorage, 'auto') !== false;
  }
  function safeToSync() {
    if (document.visibilityState !== 'visible' || document.querySelector('dialog[open]')) return false;
    if (Date.now() - lastActivity < autoDelay) return false;
    const editable = 'input:not([type=button]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable]:not([contenteditable=false])';
    if (document.activeElement?.closest(editable)) return false;
    for (const frame of document.querySelectorAll('iframe')) {
      const child = frame.contentDocument;
      if (!child || child.readyState !== 'complete' ||
          findBlockingEditorDialog(child) ||
          (frame.getClientRects().length && ([...child.querySelectorAll('.modal-bg, dialog[open], [aria-modal=true], .atl-latin-context, .edition-lexical-card, .ex-latin-card')].some(element => element.getClientRects().length) ||
          child.activeElement?.closest(editable)))) return false;
    }
    return true;
  }
  function scheduleAuto(delay = autoDelay) {
    clearTimeout(autoTimer);
    autoTimer = null;
    if (!autoEnabled() || autoPaused) return;
    autoTimer = setTimeout(async () => {
      autoTimer = null;
      if (!autoEnabled() || autoPaused) return;
      if (busy || !navigator.onLine || !safeToSync()) {
        scheduleAuto(document.visibilityState === 'visible' && navigator.onLine ? autoDelay : autoInterval);
        return;
      }
      await syncNow(undefined, false, true);
      if (autoTimer === null) scheduleAuto(autoInterval);
    }, delay);
  }
  function activity(event) {
    if (!event.isTrusted) return;
    lastActivity = Date.now();
    if (!busy) scheduleAuto();
  }
  function observe(doc) {
    if (!doc || observed.has(doc)) return;
    observed.add(doc);
    for (const type of ['pointerdown', 'keydown', 'input', 'change', 'focusout', 'scroll'])
      doc.addEventListener(type, activity, { capture: true, passive: true });
  }
  function observeFrames() {
    observe(document);
    for (const frame of document.querySelectorAll('iframe')) {
      observe(frame.contentDocument);
      if (!observed.has(frame)) {
        observed.add(frame);
        frame.addEventListener('load', () => observe(frame.contentDocument));
      }
    }
  }
  async function lockForApply(automatic) {
    if (releaseLocal) return;
    if (automatic && (!safeToSync() || !autoEnabled())) throw new AutoDeferred();
    const roots = [document.body, ...document.querySelectorAll('dialog[open]'), ...[...document.querySelectorAll('iframe')]
      .map(frame => frame.contentDocument?.documentElement).filter(Boolean)];
    const states = roots.map(root => [root, root.inert]);
    releaseLocal = () => {
      for (const [root, previous] of states) root.inert = previous;
      pauseAutosave(false);
      releaseLocal = null;
    };
    report('Aplicando cambios de Dropbox…', { pending: true });
    for (const [root] of states) root.inert = true;
    await prepareReload();
    pauseAutosave(true);
  }
  let completionTimer = null;
  let pendingReport = false;
  function clearDialogReport() {
    clearTimeout(completionTimer);
    completionTimer = null;
    message.textContent = '';
  }
  function report(text, { pending = false, retain = false } = {}) {
    clearDialogReport();
    pendingReport = pending;
    message.textContent = text;
    setStatus(text, { pending });
    // Actionable errors and migration instructions remain in the dialog,
    // not in a permanent banner over the editor. Ordinary notices expire.
    if (!pending && !retain) {
      completionTimer = setTimeout(() => {
        if (message.textContent === text) clearDialogReport();
      }, text === 'Sincronización con Dropbox completada.' ? 5000 : 12000);
    }
  }
  function paint() {
    const currentConnection = read(localStorage, 'connection');
    const connected = Boolean(currentConnection);
    diagnosticRuntime = {id:currentConnection?.id,busy,review:autoPaused || Boolean(comparison),failed:diagnosticFailure};
    const info=describeDropboxDevice();
    const stamp=info.lastSync && new Date(info.lastSync).toLocaleString('es-ES',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});
    const indicator=document.getElementById('sync-indicator');
    if(indicator)indicator.textContent=!connected?'Sin vincular':busy?'En curso…':autoPaused||comparison?'Revisar':diagnosticFailure?'Incidencia':!navigator.onLine?'Sin conexión':stamp||'Sin confirmar';
    quickSync.title=info.state+(stamp?' · Última sincronización '+stamp:'');
    quickSync.setAttribute('aria-description',quickSync.title);
    autoSettings.hidden = !connected;
    autoToggle.checked = autoEnabled();
    autoToggle.disabled = busy || !connected;
    const pendingDialog = [...document.querySelectorAll('iframe')].some(frame => findBlockingEditorDialog(frame.contentDocument));
    autoStatus.textContent = !autoEnabled() ? 'Desactivada' : autoPaused ? 'Requiere revisión manual' : !navigator.onLine ? 'Sin conexión; se reanudará automáticamente' :
      pendingDialog ? 'En espera: hay un formulario abierto en uno de los editores. Se conserva su contenido.' : lastAutoError || lastSuccess || 'Activada';
    dialog.dataset.connected = String(connected);
    connection.textContent = connected ? 'Vinculado' : 'Sin vincular';
    setup.hidden = connectButton.hidden = connected;
    syncButton.hidden = disconnect.hidden = restoreRemote.hidden = !connected;
    restoreRemote.disabled = busy;
    connectButton.disabled = syncButton.disabled = disconnect.disabled = appKey.disabled = busy;
    back.disabled = quickSync.disabled = keepRemote.disabled = keepLocal.disabled = busy;
    conflictPanel.hidden = !connected || !comparison;
    document.getElementById('dropbox-conflict-detail').textContent = comparison?.message || '';
    document.getElementById('dropbox-conflict-local-detail').textContent = comparison?.details?.local || 'Espacio editorial de este dispositivo';
    document.getElementById('dropbox-conflict-remote-detail').textContent = comparison?.details?.remote || 'Espacio editorial de Dropbox';
    if (connected) quickSync.removeAttribute('aria-haspopup');
    else quickSync.setAttribute('aria-haspopup', 'dialog');
  }
  async function run(work, automatic = false) {
    if (busy) return;
    busy = true;
    paint();
    try { await work(); }
    catch (error) {
      if (error instanceof AutoDeferred || (automatic && error instanceof RevisionConflict)) { scheduleAuto(); return; }
      if (!automatic || lastAutoError !== error.message) report(error.message, { retain: true });
      if (automatic) lastAutoError = error.message;
      diagnosticFailure = true;
      if (error instanceof SyncConflict && error.comparison) {
        autoPaused = true;
        comparison = error.comparison;
        paint();
        if (!dialog.open && (!automatic || safeToSync())) openDialog();
        if (dialog.open) document.getElementById('dropbox-conflict-title').focus();
      }
    }
    finally {
      releaseLocal?.(); busy = false;
      if (pendingReport) {
        pendingReport = false;
        if (document.getElementById('app-status')?.textContent === message.textContent) setStatus('');
        clearDialogReport();
      }
      paint();
    }
  }
  appKey.value = read(localStorage, 'appKey') ?? '';
  function openDialog() {
    if (backupDialog.open) backupDialog.close();
    paint();
    dialog.showModal();
  }
  open.addEventListener('click', openDialog);
  dialog.addEventListener('close', () => {
    comparison = undefined;
    if (!busy) clearDialogReport();
    paint(); scheduleAuto();
  });
  autoToggle.addEventListener('change', () => {
    save(localStorage, 'auto', autoToggle.checked);
    autoPaused = false;
    lastAutoError = '';
    paint();
    scheduleAuto();
  });
  back.addEventListener('click', () => {
    dialog.close();
    backupDialog.showModal();
    open.focus();
  });
  connectButton.addEventListener('click', () => void run(async () => {
    const value = appKey.value.trim();
    if (!/^[a-z0-9]{5,64}$/i.test(value)) throw new Error('Introduce la clave pública de la aplicación de Dropbox.');
    save(localStorage, 'appKey', value);
    await prepareReload();
    await connect(value);
  }));
  disconnect.addEventListener('click', () => {
    remove(localStorage, 'connection');
    remove(sessionStorage, 'session');
    comparison = undefined;
    autoPaused = false;
    lastAutoError = lastSuccess = '';
    diagnosticFailure = false;
    try { remove(localStorage,'maintenance-success'); } catch { /* optional receipt */ }
    scheduleAuto();
    paint();
    report('Sesión de Dropbox cerrada en este navegador.');
  });
  function syncNow(preference, restoreFromCloud = false, automatic = false) {
    if (busy || (preference && !comparison)) return;
    if (!automatic) autoPaused = false;
    const resolution = preference ? {
      ...comparison, choices: { ...comparison.choices, [comparison.item]: preference }
    } : undefined;
    comparison = undefined;
    return run(async () => {
      const current = read(localStorage, 'connection');
      if (!current) throw new Error('Vuelve a vincular la cuenta de Dropbox.');
      if (!automatic) report(restoreFromCloud ? 'Verificando la copia de Dropbox…' : 'Comparando los datos con Dropbox…', { pending: true });
      const prepare = async () => {
        if (automatic && !releaseLocal && (!safeToSync() || !autoEnabled())) throw new AutoDeferred();
        await prepareReload();
      };
      const notify = (text, changed = true) => {
        if (!automatic || changed) report(text, { pending: text.endsWith('…') });
        if (text === 'Sincronización con Dropbox completada.') {
          lastAutoError = '';
          diagnosticFailure = false;
          recordDropboxSuccess(current);
          lastSuccess = 'Última sincronización: ' + new Date().toLocaleString('es-ES');
        }
      };
      const work = () => synchronize(current, {
        prepareReload: prepare, lockLocal: () => lockForApply(automatic),
        report: notify, resolution, restoreFromCloud, automatic
      });
      await withWorkspaceLock(async () => {
        const comparisonAttempts = 3;
        for (let attempt = 1; attempt <= comparisonAttempts; attempt++) {
          try { await work(); return; }
          catch (error) {
            // Recompare only before committing the journal. Keep the editor
            // paused so another autosave cannot restart the same race.
            if (!(error instanceof LocalSyncChanged) || resolution || restoreFromCloud || attempt === comparisonAttempts)
              throw error;
          }
        }
      });
    }, automatic).finally(() => { if (!automatic) scheduleAuto(autoInterval); });
  }
  syncButton.addEventListener('click', () => syncNow());
  restoreRemote.addEventListener('click', () => {
    if (busy || !read(localStorage, 'connection')) return;
    if (!confirm('¿Sustituir el banco, los cuadernos, las etiquetas, las plantillas y el registro compartido de exámenes de este dispositivo por los de Dropbox? Se guardará una copia de seguridad local. No se modificará Dropbox ni se borrarán los exámenes completos locales.')) return;
    syncNow(undefined, true);
  });
  keepRemote.addEventListener('click', () => syncNow('remote'));
  keepLocal.addEventListener('click', () => syncNow('local'));
  quickSync.addEventListener('click', () => {
    if (read(localStorage, 'connection')) syncNow();
    else openDialog();
  });
  addEventListener('storage', event => {
    if (event.key === key + ':connection' || event.key === key + ':auto' || event.key === null) {
      autoPaused = false;
      lastAutoError = '';
      diagnosticFailure = false;
      paint();
      scheduleAuto();
    }
  });
  const migration = read(sessionStorage, 'bankMigrated');
  if (migration) {
    remove(sessionStorage, 'bankMigrated');
    if (migration === 'restore') {
      autoPaused = true;
      report('Banco docente actualizado. Vuelve a pulsar «Sustituir este dispositivo por Dropbox».', { retain: true });
    } else report(autoEnabled()
      ? 'Banco docente actualizado. Dropbox volverá a comparar los datos automáticamente.'
      : 'Banco docente actualizado. Pulsa «Sincronizar ahora» de nuevo. No se ha modificado Dropbox.', { retain: true });
  }
  if (read(sessionStorage, 'completed')) {
    remove(sessionStorage, 'completed');
    lastSuccess = 'Última sincronización: ' + new Date().toLocaleString('es-ES');
    report('Sincronización con Dropbox completada.');
  }
  try {
    if (await authorizeCallback()) {
      report(autoEnabled() ? 'Dropbox vinculado. La sincronización automática comenzará al cerrar este menú.' : 'Dropbox vinculado. Pulsa «Sincronizar ahora» para comparar los datos.', { retain: true });
      dialog.showModal();
    }
  } catch (error) { report(error.message, { retain: true }); }
  observeFrames();
  new MutationObserver(observeFrames).observe(document.body, { childList: true, subtree: true });
  addEventListener('online', () => { paint(); scheduleAuto(0); });
  addEventListener('offline', paint);
  addEventListener('pageshow', () => scheduleAuto(0));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleAuto(0);
  });
  paint();
  scheduleAuto(0);
}
