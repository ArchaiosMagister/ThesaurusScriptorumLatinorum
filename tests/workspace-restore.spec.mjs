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
