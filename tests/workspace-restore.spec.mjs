import { expect, test } from './isolated-bank.mjs';

const root = '/ThesaurusScriptorumLatinorum/';
const fixture = root + 'restore-interruption-fixture';
const draftKey = 'atl-v1:examinator.current';
const textKey = '/datos/textos/recuperacion-fixture';
const database = 'atl-v1:examinator';

async function openFixture(page) {
  await page.route('**/restore-interruption-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Restauración interrumpida</title>'
  }));
  await page.goto(fixture);
}

async function interruptRestore(page, context, mode = 'replace') {
  await openFixture(page);
  const snapshots = await page.evaluate(async ({ draftKey, textKey, database, mode }) => {
    const { captureBackup } = await import('./backup-store.js');
    const { openLocalDatabase } = await import('./recovery-history.js');
    await captureBackup({ track: false });
    const db = await openLocalDatabase(database, () => {}, 'Almacén de prueba bloqueado');
    async function setVersion(label) {
      if (label === null) localStorage.removeItem(draftKey);
      else localStorage.setItem(draftKey, JSON.stringify({ texto: label, titulo: label }));
      await new Promise((resolve, reject) => {
        const tx = db.transaction('fs', 'readwrite');
        const store = tx.objectStore('fs');
        if (label === null) store.delete(textKey);
        else store.put(label, textKey);
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    }
    try {
      const original = mode === 'replace' ? 'Borrador original' : null;
      await setVersion(original);
      const before = await captureBackup({ track: false });
      await setVersion('Borrador restaurado');
      const target = await captureBackup({ track: false });
      await setVersion(original);
      return { before: before.contentHash, target };
    } finally { db.close(); }
  }, { draftKey, textKey, database, mode });

  const reached = Promise.withResolvers();
  await page.exposeBinding('restoreReachedDraft', () => reached.resolve());
  const interrupted = page.evaluate(async ({ target, draftKey, mode }) => {
    const { readBackupFile, previewExactRestore, restoreExact, planRestore, restoreBackup } = await import('./backup-store.js');
    const payload = await readBackupFile(JSON.stringify(target));
    const preview = mode === 'replace' ? await previewExactRestore(payload) : await planRestore(payload);
    if (mode === 'merge' && preview.comparison !== 'unknown') throw Error('La copia de prueba no es aditiva.');
    const request = navigator.locks.request.bind(navigator.locks);
    navigator.locks.request = (name, ...args) => {
      if (name !== draftKey) return request(name, ...args);
      void window.restoreReachedDraft();
      return new Promise(() => {});
    };
    if (mode === 'replace') await restoreExact(payload, preview);
    else await restoreBackup(payload, preview);
  }, { target: snapshots.target, draftKey, mode }).then(() => null, error => error);

  await Promise.race([
    reached.promise,
    interrupted.then(error => { throw error ?? Error('La restauración terminó antes de la interrupción.'); })
  ]);
  const witness = await context.newPage();
  await openFixture(witness);
  const mixed = await witness.evaluate(async ({ draftKey, textKey, database }) => {
    const { captureBackup } = await import('./backup-store.js');
    const { readRestoreJournal } = await import('./workspace-restore-journal.js');
    const copy = await captureBackup({ track: false });
    return {
      database: copy.payload.databases[database].fs.find(([key]) => key === textKey)?.[1],
      draft: JSON.parse(copy.payload.preferences[draftKey] ?? 'null')?.texto ?? null,
      direction: (await readRestoreJournal())?.direction
    };
  }, { draftKey, textKey, database });
  expect(mixed).toEqual({
    database: 'Borrador restaurado',
    draft: mode === 'replace' ? 'Borrador original' : null,
    direction: 'apply'
  });
  await page.close();
  await interrupted;
  return { witness, ...snapshots };
}

for (const [mode, title] of [
  ['replace', 'una restauración integral interrumpida termina antes de montar los editores'],
  ['merge', 'una importación aditiva interrumpida completa las altas pendientes al reabrir']
]) {
  test(title, async ({ page, context }) => {
    const { witness, target } = await interruptRestore(page, context, mode);
    await witness.goto(root + '#historial');
    await expect(witness.locator('html')).toHaveAttribute('data-scrinium-startup', 'ready');
    const observed = await witness.evaluate(async () => {
      const { captureBackup } = await import('./backup-store.js');
      const { hasPendingRestore } = await import('./workspace-restore-journal.js');
      const copy = await captureBackup({ track: false });
      return { hash: copy.contentHash, pending: await hasPendingRestore() };
    });
    expect(observed).toEqual({ hash: target.contentHash, pending: false });
  });
}

test('la recuperación conserva un borrador ajeno y el punto anterior cuando hay conflicto', async ({ page, context }) => {
  const { witness, before } = await interruptRestore(page, context);
  const observed = await witness.evaluate(async ({ draftKey, before }) => {
    const { recoverPendingWorkspaceRestore } = await import('./backup-store.js');
    const { readRecoveryCopy } = await import('./recovery-history.js');
    const { readRestoreJournal } = await import('./workspace-restore-journal.js');
    const external = JSON.stringify({ texto: 'Edición de otra pestaña' });
    localStorage.setItem(draftKey, external);
    const conflict = await recoverPendingWorkspaceRestore().then(() => null, error => error.message);
    const recovery = await readRecoveryCopy(before);
    return {
      conflict,
      preserved: localStorage.getItem(draftKey) === external,
      pending: (await readRestoreJournal())?.baseline,
      saved: recovery?.verified === true && recovery.copy.contentHash === before
    };
  }, { draftKey, before });
  expect(observed.conflict).toMatch(/cambios locales ajenos/u);
  expect(observed).toMatchObject({ preserved: true, pending: before, saved: true });
});

test('una restauración interrumpida conserva escrituras ajenas en almacenes sin cambios', async ({ page, context }) => {
  const { witness } = await interruptRestore(page, context);
  const observed = await witness.evaluate(async ({ draftKey, database, textKey }) => {
    const { captureBackup, recoverPendingWorkspaceRestore } = await import('./backup-store.js');
    const { openLocalDatabase } = await import('./recovery-history.js');
    const { hasPendingRestore } = await import('./workspace-restore-journal.js');
    const archive = 'atl-v1:exam-archive';
    const unrelated = { id: 'edicion-ajena', title: 'Examen de otra pestaña', snapshot: { texto: 'Arbores crescunt.' } };
    const themeKey = 'atl-v1:examinator.theme';
    const db = await openLocalDatabase(archive, () => {}, 'Archivo bloqueado');
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('exams', 'readwrite');
        tx.objectStore('exams').add(unrelated);
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
    localStorage.setItem(themeKey, '"dark"');
    await recoverPendingWorkspaceRestore();
    const { payload } = await captureBackup({ track: false });
    return {
      database: payload.databases[database].fs.find(([key]) => key === textKey)?.[1],
      draft: JSON.parse(payload.preferences[draftKey]).texto,
      externalExam: payload.databases[archive].exams.find(([id]) => id === unrelated.id)?.[1],
      theme: JSON.parse(payload.preferences[themeKey]),
      pending: await hasPendingRestore()
    };
  }, { draftKey, database, textKey });
  expect(observed).toEqual({ database: 'Borrador restaurado', draft: 'Borrador restaurado',
    externalExam: { id: 'edicion-ajena', title: 'Examen de otra pestaña', snapshot: { texto: 'Arbores crescunt.' } },
    theme: 'dark', pending: false });
});

test('una aplicación local de Dropbox interrumpida termina sin consultar el servicio', async ({ page, context }) => {
  await openFixture(page);
  const reached = Promise.withResolvers();
  await page.exposeBinding('restoreReachedArchive', () => reached.resolve());
  const operation = page.evaluate(async () => {
    const bank = 'atl-v1:cuaderno-textos-latinos';
    const archive = 'atl-v1:exam-archive';
    const { applySyncData, captureBackup, readSyncData } = await import('./backup-store.js');
    const { emptyCorpus } = await import('./modulos/cuaderno-integrado/core/model.js');
    const { upsertText } = await import('./modulos/cuaderno-integrado/core/editor-operations.js');
    await captureBackup({ track: false });
    const before = await readSyncData();
    const incoming = structuredClone(before.data);
    const corpus = upsertText(emptyCorpus(), { title: 'Ficha de recuperación', latin: 'Flumina cedunt.',
      author: 'César', work: 'De bello Gallico', reference: '1, 1' },
      'doc.fixture-recuperacion', '2026-12-13T00:00:00.000Z');
    incoming.editor[bank].corpus = [['current', { key: 'current', revision: 1, corpus }]];
    incoming.usages = [['examen-fixture', { id: 'examen-fixture', title: 'Referencia de recuperación',
      snapshot: { texto: 'Flumina cedunt.' } }]];

    let bankCommitted = false;
    const transact = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function(stores, mode, options) {
      const tx = transact.call(this, stores, mode, options);
      if (this.name === bank && mode === 'readwrite')
        tx.addEventListener('complete', () => { bankCommitted = true; });
      return tx;
    };
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, ...args) => {
      if (!bankCommitted || name !== archive) return open(name, ...args);
      void window.restoreReachedArchive();
      return {};
    };
    await applySyncData(incoming, before.rows);
  }).then(() => null, error => error);

  await Promise.race([
    reached.promise,
    operation.then(error => { throw error ?? Error('La aplicación local no se interrumpió.'); })
  ]);
  const witness = await context.newPage();
  await openFixture(witness);
  const readState = page => page.evaluate(async () => {
    const { readSyncData } = await import('./backup-store.js');
    const { hasPendingRestore } = await import('./workspace-restore-journal.js');
    const { rows, data } = await readSyncData();
    return {
      texts: rows['atl-v1:cuaderno-textos-latinos'].corpus.flatMap(([, row]) => row.corpus.texts.map(text => text.id)),
      usages: data.usages.map(([id]) => id),
      pending: await hasPendingRestore()
    };
  });
  expect(await readState(witness)).toEqual({ texts: ['doc.fixture-recuperacion'], usages: [], pending: true });
  await page.close();
  await operation;
  await witness.goto(root + '#historial');
  await expect(witness.locator('html')).toHaveAttribute('data-scrinium-startup', 'ready');
  expect(await readState(witness)).toEqual({ texts: ['doc.fixture-recuperacion'], usages: ['examen-fixture'], pending: false });
});

test('una copia integral lleva las bajas y conserva diarios de Dropbox sin reactivarlos', async ({ page, browser }) => {
  await openFixture(page);
  const key = 'atl-v1:docente:profile:perfil-retirado';
  const checkpointOnly = 'atl-v1:docente:profile:perfil-retirado-en-el-punto';
  const id = 'examen-retirado';
  const scope = 'app-fixture:cuenta-fixture';
  const copies = await page.evaluate(async ({ key, checkpointOnly, id, scope }) => {
    const { captureBackup } = await import('./backup-store.js');
    const { openLocalDatabase, saveSyncState } = await import('./recovery-history.js');
    const { putTeacherRecord, withdrawTeacherRecord } = await import('./teacher-records.js');
    await captureBackup({ track: false });
    const record = { title: 'Perfil retirado', favorite: true, note: 'Original docente' };
    const exam = { id, title: 'Examen retirado', snapshot: { texto: 'Flumina cedunt.' } };
    const db = await openLocalDatabase('atl-v1:exam-archive', () => {}, 'Archivo bloqueado');
    async function putExam(row) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('exams', 'readwrite');
        tx.objectStore('exams').put(row);
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    }
    let historical;
    try {
      putTeacherRecord(key, record);
      putTeacherRecord(checkpointOnly, { ...record, title: 'Perfil del punto confirmado' });
      await putExam(exam);
      historical = await captureBackup({ track: false });
      withdrawTeacherRecord(key, record);
      localStorage.removeItem(checkpointOnly);
      await putExam({ ...exam, syncSuppressed: true });
    } finally { db.close(); }
    const hash = 'a'.repeat(64);
    await saveSyncState('withdrawn:' + scope, { teacher: [key], usages: [id] });
    await saveSyncState('checkpoint:' + scope, { revision: 'rev-fixture', hash, teacher: [[checkpointOnly, null]] });
    await saveSyncState('checkpoint-pending:' + scope, { hash, revision: null, previousHash: null,
      before: { teacher: hash }, after: { teacher: hash }, applyLocal: true });
    localStorage.setItem('atl-v1:dropbox:connection', '{"refresh":"credencial-fixture"}');
    return { historical, transported: await captureBackup({ track: false }) };
  }, { key, checkpointOnly, id, scope });
  expect(copies.transported.dropboxRecovery.map(([, row]) => row.kind).sort()).toEqual(['checkpoint', 'checkpoint-pending', 'withdrawn']);
  const contents = JSON.stringify(copies.transported);
  expect(contents).not.toContain('credencial-fixture');
  expect(contents).not.toContain(scope);
  expect(copies.transported.payload.preferences['atl-v1:docente-retirado:' + key]).toContain('Original docente');
  const damagedJournal = await page.evaluate(async copy => {
    const { readBackupFile } = await import('./backup-store.js');
    const { format, version, sha256, ...signed } = copy;
    signed.dropboxRecovery.find(([, row]) => row.kind === 'checkpoint')[1].value.revision = 'rev-distinta';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(signed)));
    const updatedChecksum = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    try { await readBackupFile(JSON.stringify({ format, version, ...signed, sha256: updatedChecksum })); }
    catch (error) { return error.message; }
  }, copies.transported);
  expect(damagedJournal).toBe('La huella del diario de Dropbox no coincide.');

  const recipient = await browser.newContext();
  try {
    const other = await recipient.newPage();
    await openFixture(other);
    const restored = await other.evaluate(async ({ key, checkpointOnly, id, scope, copies }) => {
      const { captureBackup, previewExactRestore, readArchivedDropboxWithdrawals, readBackupFile, restoreExact } = await import('./backup-store.js');
      const { readSyncState } = await import('./recovery-history.js');
      for (const copy of [copies.transported, copies.historical]) {
        const payload = await readBackupFile(JSON.stringify(copy));
        await restoreExact(payload, await previewExactRestore(payload));
      }
      const { payload } = await captureBackup({ track: false });
      return {
        teacher: payload.preferences[key] ?? null,
        checkpointOnly: payload.preferences[checkpointOnly] ?? null,
        marker: JSON.parse(payload.preferences['atl-v1:docente-retirado:' + key]).note,
        exam: payload.databases['atl-v1:exam-archive'].exams.find(([entry]) => entry === id)?.[1],
        confirmed: await readArchivedDropboxWithdrawals(scope),
        archive: payload.databases['atl-v1:dropbox-recovery'].entries.map(([, row]) => row.kind).sort(),
        checkpoint: await readSyncState('checkpoint:' + scope),
        pending: await readSyncState('checkpoint-pending:' + scope)
      };
    }, { key, checkpointOnly, id, scope, copies });
    expect(restored).toMatchObject({
      teacher: null, checkpointOnly: null, marker: 'Original docente',
      exam: { syncSuppressed: true, snapshot: { texto: 'Flumina cedunt.' } },
      confirmed: { teacher: [key, checkpointOnly], usages: [id] },
      archive: ['checkpoint', 'checkpoint-pending', 'withdrawn'],
      checkpoint: null, pending: null
    });
  } finally { await recipient.close(); }
});

test('una retirada histórica de Dropbox se respeta antes de migrar su diario', async ({ page }) => {
  await openFixture(page);
  expect(await page.evaluate(async () => {
    const { captureBackup, previewExactRestore, readBackupFile, restoreExact } = await import('./backup-store.js');
    const { putTeacherRecord } = await import('./teacher-records.js');
    const key = 'atl-v1:docente:profile:perfil-historico';
    const ledger = 'atl-v1:dropbox:withdrawn:app-legada:cuenta-legada';
    const withdrawal = JSON.stringify({ teacher: [key] });
    putTeacherRecord(key, { title: 'Perfil histórico', favorite: true, note: 'Retirado en la otra copia' });
    const historical = await captureBackup({ track: false });
    localStorage.removeItem(key);
    localStorage.setItem(ledger, withdrawal);
    const payload = await readBackupFile(JSON.stringify(historical));
    await restoreExact(payload, await previewExactRestore(payload));
    const backup = await captureBackup({ track: false });
    return { current: localStorage.getItem(key), legacy: localStorage.getItem(ledger),
      archived: backup.dropboxRecovery.map(([, row]) => row.value) };
  })).toEqual({ current: null, legacy: '{"teacher":["atl-v1:docente:profile:perfil-historico"]}',
    archived: [{ teacher: ['atl-v1:docente:profile:perfil-historico'] }] });
});

test('el borrador histórico se replica en IndexedDB y una pestaña atrasada conserva ambas opciones', async ({ page, context }) => {
  await openFixture(page);
  const original = '{ "texto": "Caesar venit.", "textoB": { "texto": "Roma manet." } }';
  const newest = JSON.stringify({ texto: 'Caesar discessit.', textoB: { texto: 'Roma manet.' } });
  const id = 'atl-v1:exam-draft-revision';
  const seeded = await page.evaluate(async ({ draftKey, original, id }) => {
    const { withExamDraftLock } = await import('./exam-draft-lock.js');
    const rescue = await import('./recovery-history.js');
    localStorage.setItem(draftKey, original);
    const draft = await withExamDraftLock(({ current }) => current);
    const result = await rescue.readEmergencyDatabase(id, { revision: key => key === draftKey });
    return { draft, replica: result.stores.revision[0]?.[1].raw, legacy: localStorage.getItem(draftKey) };
  }, { draftKey, original, id });
  expect(seeded).toEqual({ draft: original, replica: original, legacy: original });

  await page.evaluate(async next => {
    const { withExamDraftLock } = await import('./exam-draft-lock.js');
    await withExamDraftLock(({ write }) => write(next));
  }, newest);
  const second = await context.newPage();
  await openFixture(second);
  const result = await second.evaluate(async ({ draftKey, original }) => {
    const { withExamDraftLock } = await import('./exam-draft-lock.js');
    // Simulate the legacy mirror observed by WebKit until the storage update
    // reaches this process. The IndexedDB revision remains the latest one.
    localStorage.setItem(draftKey, original);
    return withExamDraftLock(async ({ current, stale, write }) => ({
      current, stale, blocked: await write('Borrador obsoleto').then(() => false, () => true),
      legacy: localStorage.getItem(draftKey)
    }));
  }, { draftKey, original });
  expect(result).toEqual({ current: newest, stale: true, blocked: true, legacy: original });
});
