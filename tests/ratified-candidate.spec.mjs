import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { isolateAnalysis } from './isolated-analysis.mjs';

const root = '/ThesaurusScriptorumLatinorum/';
const modules = root + 'modulos/cuaderno-integrado/';
const canarias = 'pau.national.seed.canarias-2027-modelo.a';
const title = 'Cuaderno · Programación ratificada';

function inner(page) {
  return page.frames().find(frame => frame.url().includes('/modulos/cuaderno-integrado/'));
}

test.beforeEach(async ({ context }) => {
  test.skip(process.env.THESAURUS_CANDIDATE !== '1', 'Requiere la compilación privada de aceptación');
  await isolateAnalysis(context);
});

test('banco automático, introducciones, edición, exportaciones y recuperación', async ({ page, browserName, context }, info) => {
  await page.goto(root);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true }).click();
  const panel = frame.locator('.quarterly-dialog');
  await expect(panel.getByRole('heading', { name: 'Elige las lecturas del curso' })).toBeVisible();
  expect(await inner(page).evaluate(async modules => {
    const { WorkspaceRepository } = await import(modules + 'storage/workspace-repository.js');
    const repo = new WorkspaceRepository();
    const { corpus } = await repo.loadCorpus();
    const counts = Object.groupBy(corpus.texts, text => text.bankProvenance);
    return [corpus.texts.length, corpus.tags.length, (await repo.readRatifiedSeed()).active,
      counts.personal.length, counts.selectividad.length, counts.supplement.length];
  }, modules)).toEqual([401, 87, true, 138, 259, 4]);
  await panel.getByRole('button', { name: 'Siguiente' }).click();
  await expect(panel.getByText('25 textos en la selección', { exact: true })).toBeVisible();
  const first = panel.locator('.quarterly-selected').first();
  await expect(first).toContainText('César deja a Atio');
  await first.locator('summary').click();
  await expect(first.getByText(/^Introduce /)).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Antes de crear' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Atrás', exact: true }).click();
  await panel.getByLabel('Textos PAU').selectOption('rescue');
  await panel.getByRole('button', { name: 'Siguiente' }).click();
  await expect(panel.getByText('32 textos en la selección', { exact: true })).toBeVisible();
  const secondTerm = panel.locator('.quarterly-text-term').filter({ hasText: 'Evaluación 2' });
  await secondTerm.locator('summary').first().click();
  await expect(secondTerm.getByText('Sin textos', { exact: true })).toHaveCount(2);
  const later = panel.getByRole('heading', { name: 'Ablativo absoluto', exact: true }).locator('..');
  await later.locator('.quarterly-selected summary').first().click();
  await later.getByRole('button', { name: 'Mover', exact: true }).first().click();
  await expect(panel.getByRole('heading', { name: 'Mover ficha' })).toBeVisible();
  expect(await panel.locator('.quarterly-text select option').evaluateAll(options => options.map(option => option.value))).not.toContainEqual(expect.stringMatching(/^1,[1-4]$/));
  await panel.getByRole('button', { name: 'Cancelar cambio' }).click();
  await panel.getByRole('button', { name: 'Siguiente' }).click();
  const create = panel.getByRole('button', { name: 'Crear cuaderno', exact: true });
  await expect(create).toBeDisabled();
  const notices = panel.locator('.quarterly-review-note');
  await expect(notices.getByText('Sin texto introductorio con estos criterios', { exact: true })).toBeVisible();
  await expect(notices.getByText(/^2\.1 Infectum de subjuntivo/)).toBeVisible();
  await expect(notices.getByText('2.7 Relativa sustantivada', { exact: true })).toBeVisible();
  await panel.getByText('Ver detalle de cobertura', { exact: true }).click();
  await expect(panel.getByText(/17\/19 introducciones.*56\/57 cuotas.*8 rescates/)).toBeVisible();
  await panel.getByLabel('Acepto guardar el cuaderno como propuesta parcial').check();
  await panel.getByLabel('Título del cuaderno').fill(title);
  const guideEvent = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Descargar guía del cuaderno' }).click();
  const markdown = await readFile(await (await guideEvent).path(), 'utf8');
  expect(markdown).toContain('Gramática de fondo');
  expect(markdown).toContain('Introducciones pendientes en 2.1');
  expect(markdown).toContain('2.7 Relativa sustantivada');
  await create.click();
  await expect(frame.locator('#btnDocx')).toBeVisible();
  await expect(frame.getByText(/Propuesta parcial\. Introducciones pendientes en/).first()).toBeVisible();
  const wordEvent = page.waitForEvent('download');
  await frame.locator('#btnDocx').click();
  const confirmation = frame.getByRole('button', { name: 'Exportar borrador Word', exact: true });
  if (await confirmation.isVisible()) await confirmation.click();
  const word = await wordEvent;
  expect(word.suggestedFilename()).toMatch(/\.docx$/);
  const xml = new TextDecoder().decode(await readFile(await word.path()));
  for (const fragment of ['>Evaluación 1</w:t>', 'Propuesta parcial.', '2.7 Relativa sustantivada', 'His rebus', 'Coacto']) expect(xml).toContain(fragment);
  if (info.project.name === 'escritorio') await word.saveAs(info.outputPath('cuaderno.docx'));
  await frame.locator('html').evaluate(() => { window.print = () => { document.body.dataset.printOpened = 'true'; }; });
  await frame.locator('#btnPdf').click();
  const print = frame.getByRole('button', { name: 'Imprimir borrador / Guardar PDF', exact: true });
  if (await print.isVisible()) await print.click();
  await expect(frame.locator('.edition-print-root')).toHaveCount(1);
  await expect(frame.locator('.atl-curriculum-print-notice')).toContainText('2.7 Relativa sustantivada');
  if (browserName === 'chromium' && info.project.name === 'escritorio') {
    const markup = await inner(page).evaluate(() => {
      const head = document.head.cloneNode(true);
      for (const script of head.querySelectorAll('script')) script.remove();
      const base = document.createElement('base');
      base.href = location.href;
      head.prepend(base);
      return '<!doctype html><html lang="es">' + head.outerHTML + '<body>' +
        document.querySelector('.edition-print-root').outerHTML + '</body></html>';
    });
    const printPage = await context.newPage();
    const printURL = new URL(root + 'prueba-de-impresion', page.url()).href;
    await printPage.route(printURL, route => route.fulfill({ contentType: 'text/html;charset=utf-8', body: markup }));
    await printPage.goto(printURL, { waitUntil: 'networkidle' });
    await printPage.emulateMedia({ media: 'print' });
    await expect(printPage.locator('.edition-print-root')).toBeVisible();
    expect(await printPage.locator('head > link[rel=stylesheet]').evaluateAll(links => links.every(link => !!link.sheet))).toBe(true);
    await printPage.pdf({ path: info.outputPath('cuaderno.pdf'), preferCSSPageSize: true, printBackground: true });
    await printPage.close();
  }
  const exports = await inner(page).evaluate(async ({ modules, title }) => {
    const { WorkspaceRepository } = await import(modules + 'storage/workspace-repository.js');
    const { createNotebookBackup, readNotebookBackup } = await import(modules + 'storage/workspace-backup.js');
    const { assertPortableQuarterlyEditions } = await import(modules + 'ui/quarterly-portability.js');
    const repo = new WorkspaceRepository();
    const saved = (await repo.listEditions()).find(row => row.edition.title === title);
    const edition = saved.edition;
    const { edition: restored } = await readNotebookBackup(await createNotebookBackup(edition));
    await assertPortableQuarterlyEditions([restored]);
    const invalid = structuredClone(restored);
    invalid.placements.reverse();
    const rejection = {};
    try { await assertPortableQuarterlyEditions([invalid]); } catch (error) { rejection.order = error.message; }
    try { await repo.commitEdition(edition.id, saved.revision, { command: 'test.reorder', targetId: edition.id, timestamp: new Date().toISOString() }, () => invalid); }
    catch (error) { rejection.edit = error.message; }
    return { consent: restored.allowPoetry, acceptance: JSON.parse(restored.curriculumProgram).acceptance,
      id: edition.id, stable: JSON.stringify(restored) === JSON.stringify(edition), rejection };
  }, { modules, title });
  expect(exports.stable).toBe(true);
  expect(exports.consent).toBe(false);
  expect(exports.acceptance).toMatchObject({ partial: true, missingBlocks: 2, missingQuotas: 1 });
  expect(exports.rejection.order).toMatch(/orden/);
  expect(exports.rejection.edit).toMatch(/protegida/);
  await page.reload();
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true }).click();
  await panel.getByText('Recuperar un cuaderno guardado', { exact: true }).click();
  await panel.getByRole('button', { name: 'Recuperar programación y selección' }).click();
  await expect(panel.getByText('32 textos en la selección', { exact: true })).toBeVisible();
  const backups = await page.evaluate(async () => {
    const api = await import('./backup-store.js');
    const full = await api.captureBackup({ track: false });
    const payload = await api.readBackupFile(JSON.stringify(full));
    const partial = await api.capturePartial('notebooks', 'all');
    const imported = await api.readPartial(JSON.stringify(partial));
    const planned = await api.planPartial(imported);
    return [Object.keys(payload.databases).length, planned.changes];
  });
  expect(backups).toEqual([7, 0]);
});

test('migración repetida y rollback conservan modificaciones locales y cuadernos', async ({ page }) => {
  await page.route('**/arranque-en-blanco', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(root + 'arranque-en-blanco');
  const personal = await page.evaluate(async ({ modules, canarias }) => {
    const { WorkspaceRepository } = await import(modules + 'storage/workspace-repository.js');
    const { emptyCorpus } = await import(modules + 'core/model.js');
    const { createEdition, placementFromCorpus } = await import(modules + 'core/edition-factory.js');
    const timestamp = '2026-11-28T00:00:00.000Z';
    const edited = { id: canarias, title: 'Canarias · edición personal', latin: 'Gallia est omnis divisa.',
      source: { author: null, work: null, reference: null }, tagIds: [], createdAt: timestamp, updatedAt: timestamp };
    const text = { ...edited, id: 'doc.personal', title: 'Ficha personal', latin: 'Roma urbs est.' };
    const repository = new WorkspaceRepository();
    await repository.saveCorpus({ ...emptyCorpus(), texts: [edited, text] }, 0);
    let number = 0;
    const edition = createEdition({ id: 'ed.personal', legacyNotebookId: null, title: 'Cuaderno personal', timestamp,
      placements: [placementFromCorpus(text, 'place.personal', timestamp, () => 'item.' + ++number)] });
    await repository.commitEdition(edition.id, 0, { command: 'test.preexistente', targetId: edition.id, timestamp }, () => edition);
    return { edited, text, edition };
  }, { modules, canarias });
  await page.goto(root);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await expect(frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true })).toBeVisible();
  async function snapshot() {
    return inner(page).evaluate(async modules => {
      const { WorkspaceRepository } = await import(modules + 'storage/workspace-repository.js');
      const repo = new WorkspaceRepository();
      const data = await repo.snapshot();
      return { corpus: data.corpus, editions: data.editions, journal: await repo.readRatifiedSeed() };
    }, modules);
  }
  const installed = await snapshot();
  expect(installed.corpus.corpus.texts).toHaveLength(402);
  expect(installed.journal.conflicts).toEqual([canarias]);
  expect(installed.editions[0].edition).toEqual(personal.edition);
  await page.reload();
  await expect(frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true })).toBeVisible();
  expect((await snapshot()).corpus.revision).toBe(installed.corpus.revision);
  const removed = await inner(page).evaluate(async modules => {
    const { WorkspaceRepository } = await import(modules + 'storage/workspace-repository.js');
    const repo = new WorkspaceRepository();
    const current = await repo.loadCorpus();
    const previous = await repo.readRatifiedSeed();
    const { provenanceSchema, classified, ...oldJournal } = previous;
    const strip = ({ bankProvenance, ...text }) => text;
    const deleted = 'supplement.sall.cat.50.5';
    await repo.saveCorpus({ ...current.corpus,
      texts: current.corpus.texts.filter(text => text.id !== deleted).map(strip)
    }, current.revision, { previous, journal: { ...oldJournal, additions: previous.additions.map(strip) } });
    return deleted;
  }, modules);
  await page.reload();
  await expect(frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true })).toBeVisible();
  const upgraded = await snapshot();
  expect(upgraded.journal.provenanceSchema).toBe(1);
  expect(upgraded.corpus.corpus.texts.some(text => text.id === removed)).toBe(false);
  expect(upgraded.corpus.corpus.texts.filter(text => text.bankProvenance === 'supplement')).toHaveLength(3);
  const modified = await inner(page).evaluate(async modules => {
    const { WorkspaceRepository } = await import(modules + 'storage/workspace-repository.js');
    const repo = new WorkspaceRepository();
    const current = await repo.loadCorpus();
    const entry = current.corpus.texts.find(text => text.id.startsWith('doc.') && text.id !== 'doc.personal');
    const changed = { ...entry, title: 'Título editado después de la migración' };
    await repo.saveCorpus({ ...current.corpus, texts: current.corpus.texts.map(text => text.id === entry.id ? changed : text) }, current.revision);
    return changed;
  }, modules);
  await frame.getByRole('button', { name: 'Importación y administración', exact: true }).click();
  page.once('dialog', dialog => dialog.accept());
  await frame.getByRole('button', { name: 'Revertir incorporación del banco ratificado', exact: true }).click();
  await expect(frame.getByRole('button', { name: 'Incorporar banco ratificado', exact: true })).toBeVisible();
  const rolledBack = await snapshot();
  expect(rolledBack.corpus.corpus.texts).toEqual([personal.edited, personal.text, modified]);
  expect(rolledBack.editions[0].edition).toEqual(personal.edition);
  expect(rolledBack.journal.active).toBe(false);
});


test('programación editable, cantidades exactas, refuerzo y JSON entre pestañas', async ({ page, context }) => {
  await page.goto(root);
  async function open(view) {
    const frame = view.frameLocator('#panel-cuaderno iframe');
    await frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true }).click();
    return frame.locator('.quarterly-dialog');
  }
  const panel = await open(page);
  await panel.getByLabel('Alcance').selectOption('1');
  await panel.getByText('Bloques y cantidades', { exact: true }).click();
  await panel.getByLabel('Total ordinario exacto de la evaluación').fill('2');
  await panel.getByLabel('Refuerzo al cierre').fill('1');
  await panel.getByText('Gestionar programaciones', { exact: true }).click();
  await panel.getByLabel('Nombre de la programación').fill('Secuencia compartida');
  await panel.getByRole('button', { name: 'Guardar programación', exact: true }).click();
  await expect(panel.getByRole('status')).toHaveText('Programación guardada en este dispositivo.');
  await panel.getByText('Intercambiar archivos JSON', { exact: true }).click();
  const file = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Exportar programación JSON' }).click();
  const json = JSON.parse(await readFile(await (await file).path(), 'utf8'));
  expect([json.scope, json.terms[0].count, json.terms[0].reinforcement]).toEqual([1, 2, 1]);

  const other = await context.newPage();
  await other.goto(root);
  const otherPanel = await open(other);
  await otherPanel.getByText('Gestionar programaciones', { exact: true }).click();
  await otherPanel.getByLabel('Programaciones guardadas').selectOption({ label: 'Secuencia compartida' });
  await otherPanel.getByRole('button', { name: 'Recuperar programación', exact: true }).click();
  await otherPanel.getByLabel('Nombre de la programación').fill('Cambios de segunda pestaña');
  await panel.getByLabel('Nombre de la programación').fill('Versión guardada primero');
  await panel.getByRole('button', { name: 'Guardar programación', exact: true }).click();
  await otherPanel.getByRole('button', { name: 'Guardar programación', exact: true }).click();
  await expect(otherPanel.getByRole('status')).toContainText('Otra pestaña');
  await other.close();

  const first = json.terms[0].blocks[0];
  first.joint = { quota: 1, mode: 'all' };
  const exchange = panel.getByText('Intercambiar archivos JSON', { exact: true });
  if (!await panel.getByLabel('Importar programación JSON').isVisible()) await exchange.click();
  await panel.getByLabel('Importar programación JSON').setInputFiles({ name: 'programa.json',
    mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) });
  await expect(panel.getByLabel('Nombre de la programación')).toHaveValue('Secuencia compartida');
  await panel.getByRole('button', { name: 'Siguiente' }).click();
  await expect(panel.getByText('3 textos en la selección', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Siguiente' }).click();
  await expect(panel.getByText('Evaluación 1 · 2 textos y 1 de refuerzo', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Atrás' }).click();
  const row = panel.locator('.quarterly-selected').first();
  await row.locator('summary').click();
  await row.getByRole('button', { name: 'Quitar', exact: true }).click();
  await expect(panel.getByText('2 textos en la selección', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Añadir ficha' }).click();
  const candidate = panel.locator('.quarterly-text').first();
  await candidate.locator('summary').click();
  await candidate.getByRole('button', { name: 'Aplicar a la selección' }).click();
  await expect(panel.getByText('3 textos en la selección', { exact: true })).toBeVisible();
  await panel.locator('.quarterly-selected').first().locator('summary').click();
  await panel.locator('.quarterly-selected').first().getByRole('button', { name: 'Sustituir', exact: true }).click();
  const replacement = panel.locator('.quarterly-text').first();
  await replacement.locator('summary').click();
  await replacement.getByRole('button', { name: 'Aplicar a la selección' }).click();
  await expect(panel.getByRole('heading', { name: 'Sustituir ficha' })).toHaveCount(0);
});

test('temas, teclado, anchura de las tres pantallas y copia integral', async ({ page }, info) => {
  await page.goto(root);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  for (const theme of ['light', 'dark', 'oled']) {
    await page.locator('#app-theme').selectOption(theme);
    const entry = frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true });
    await entry.click();
    const panel = frame.locator('.quarterly-dialog');
    const dialog = frame.getByRole('dialog', { name: 'Creador trimestral · Latín II' });
    await expect(dialog).toBeVisible();
    await expect(frame.locator('html')).toHaveAttribute('data-cuaderno-theme', theme);
    const close = dialog.locator('.xbtn');
    const finalClose = dialog.locator('.mf button').last();
    await close.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(finalClose).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    for (const name of ['Programación', 'Textos', 'Cuaderno']) {
      if (name === 'Textos') {
        await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
        await expect(panel.getByText('25 textos en la selección', { exact: true })).toBeVisible();
      }
      if (name === 'Cuaderno') await panel.getByRole('button', { name: 'Siguiente' }).click();
      expect(await panel.evaluate(el => el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2);
      const current = panel.locator('.quarterly-steps [aria-current=step]');
      await expect(current).toHaveText(name);
      expect(await current.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      if (info.project.name !== 'iPad') await dialog.screenshot({ path: info.outputPath(theme + '-' + name.toLowerCase() + '.png') });
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(entry).toBeFocused();
  }
  await page.locator('#app-backup').click();
  const dialog = page.locator('#backup-dialog');
  const control = dialog.getByRole('button', { name: 'Descargar copia integral', exact: true });
  await expect(control).toBeEnabled();
  const event = page.waitForEvent('download');
  await control.click();
  const backup = JSON.parse(await readFile(await (await event).path(), 'utf8'));
  expect(backup.payload.databases['atl-v1:cuaderno-textos-latinos-workspace'].meta.find(([key]) => key === 'migration-ratified-v1')[1].value.active).toBe(true);
});

test('los dos tipos de cuaderno se ofrecen directamente desde Cuadernos', async ({ page }) => {
  await page.goto(root + '#cuadernos');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const catalogue = frame.locator('.atl-notebook-catalog');
  await expect(catalogue.getByRole('button', {name:'Crear cuaderno manual', exact:true})).toBeVisible();
  await catalogue.getByRole('button', {name:'Crear cuaderno por trimestres', exact:true}).click();
  await expect(frame.getByRole('dialog', {name:'Creador trimestral · Latín II'})).toBeVisible();
});

test('Examinator usa el banco congelado y conserva el vínculo del texto al recargar', async ({ page }) => {
  await page.goto(root);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await expect(frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true })).toBeVisible();
  const { sourceId, latin } = await inner(page).evaluate(async modules => {
    const { loadRatifiedRelease } = await import(modules + 'ui/ratified-install.js');
    const { data } = await loadRatifiedRelease();
    const text = [...data.texts.values()].find(text => text.title.startsWith('César deja a Atio'));
    return { sourceId: text.id, latin: text.latin };
  }, modules);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Banco de textos…' }).click();
  await exam.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill('César deja a Atio');
  await exam.getByRole('button', { name: /^César deja a Atio/ }).click();
  await expect(exam.locator('[data-k="texto"]')).toHaveValue(latin);
  const linked = () => exam.locator('html').evaluate(() => window.M?.S.atlBankSource?.id);
  await expect.poll(linked).toBe(sourceId);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  await page.getByRole('tab', { name: 'Examinator' }).click();
  await expect(exam.locator('[data-k="texto"]')).toHaveValue(latin);
  await expect.poll(linked).toBe(sourceId);
});

test('R18 guarda la dificultad y permite incluir o excluir autores de cada evaluación', async ({ page }) => {
  await page.goto(root);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const entry = frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true });
  await entry.click();
  const wizard = frame.locator('.quarterly-dialog');
  await wizard.getByLabel('Favorecer dificultad ascendente').check();
  const picker = wizard.locator('.quarterly-authors');
  const configure = async (mode, labels) => {
    if (!await picker.getByLabel('Filtro de autores').isVisible()) await picker.locator('summary').click();
    await picker.getByLabel('Filtro de autores').selectOption(mode);
    for (const label of labels) await picker.getByRole('checkbox', { name: label, exact: true }).check();
  };
  await configure('only', ['Eutropio', 'Julio César']);
  await wizard.getByRole('button', { name: 'Evaluación 2', exact: true }).click();
  await configure('exclude', ['Cicerón', 'Sin autor indicado']);
  await wizard.getByRole('button', { name: 'Evaluación 1', exact: true }).click();
  await expect(picker.locator('summary')).toContainText('Solo Eutropio, Julio César');
  await wizard.getByText('Gestionar programaciones', { exact: true }).click();
  await wizard.getByLabel('Nombre de la programación').fill('Lecturas por dificultad');
  await wizard.getByRole('button', { name: 'Guardar programación', exact: true }).click();
  await expect(wizard.getByRole('status')).toContainText('Programación guardada');
  await wizard.getByText('Intercambiar archivos JSON', { exact: true }).click();
  const event = page.waitForEvent('download');
  await wizard.getByRole('button', { name: 'Exportar programación JSON' }).click();
  const { difficultyProgression, terms } = JSON.parse(await readFile(await (await event).path(), 'utf8'));
  expect(difficultyProgression).toBe(true);
  expect(terms.map(term => term.authors)).toEqual([
    { mode: 'only', ids: ['eutropio', 'julio cesar'] }, { mode: 'exclude', ids: ['ciceron', 'sin-autor'] }, undefined]);
  await wizard.getByRole('button', { name: 'Siguiente' }).click();
  await expect(wizard.getByText(/textos en la selección/)).toBeVisible();
  const firstTerm = wizard.locator('.quarterly-text-term').filter({ hasText: /^Evaluación 1/ });
  await expect(firstTerm.getByText('Solo autores: Eutropio, Julio César')).toBeVisible();
  await expect(firstTerm.locator('.quarterly-selected').first()).toContainText(/Dificultad \d\/5/);
  const secondTerm = wizard.locator('.quarterly-text-term').filter({ hasText: /^Evaluación 2/ });
  await secondTerm.locator('summary').first().click();
  await expect(secondTerm.getByText('Autores excluidos: Cicerón, Sin autor indicado')).toBeVisible();
  await wizard.getByRole('button', { name: 'Siguiente' }).click();
  await expect(wizard.getByText(/Dificultad · \d\/5 al empezar/)).toBeVisible();
  await wizard.getByLabel('Acepto guardar el cuaderno como propuesta parcial').check();
  await wizard.getByLabel('Título del cuaderno').fill('Comprobación de autores');
  await wizard.getByRole('button', { name: 'Crear cuaderno', exact: true }).click();
  await expect(frame.locator('#btnDocx')).toBeVisible();
  const selected = await inner(page).evaluate(async modules => {
    const { WorkspaceRepository } = await import(modules + 'storage/workspace-repository.js');
    const { quarterlyAuthor } = await import(modules + 'ui/quarterly-readings.js');
    const { loadRatifiedRelease } = await import(modules + 'ui/ratified-install.js');
    const { data } = await loadRatifiedRelease();
    const { edition } = (await new WorkspaceRepository().listEditions()).find(x => x.edition.title === 'Comprobación de autores');
    return edition.placements.map(p => [p.period, quarterlyAuthor(data.texts.get(p.source.sourceId)).id]);
  }, modules);
  expect(selected.filter(([period]) => period === 'trimestre-1').length).toBeGreaterThan(0);
  expect(selected.every(([period, id]) => period === 'trimestre-1' ? ['eutropio', 'julio cesar'].includes(id) :
    period !== 'trimestre-2' || !['ciceron', 'sin-autor'].includes(id))).toBe(true);
  const copied = await page.evaluate(async () => {
    const api = await import('./backup-store.js');
    const snapshot = await api.captureBackup({ track: false });
    const restored = await api.readBackupFile(JSON.stringify(snapshot));
    const templates = Object.entries(restored.preferences).filter(([key]) => key.startsWith('atl-v1:programacion:'));
    return JSON.parse(templates[0][1]).program;
  });
  expect(copied.difficultyProgression).toBe(true);
  expect(copied.terms.map(term => term.authors)).toEqual(terms.map(term => term.authors));
});

test('R22 muestra un solo Julio César y mantiene las casillas dentro de las columnas', async ({ page }) => {
  await page.goto(root);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true }).click();
  const picker = frame.locator('.quarterly-authors');
  await picker.locator('summary').first().click();
  await picker.getByLabel('Filtro de autores').selectOption('only');
  const caesar = picker.getByRole('checkbox', { name: 'Julio César', exact: true });
  await expect(caesar).toHaveCount(1);
  await expect(picker.getByRole('checkbox', { name: /Caes\.|\[Julio César\]/i })).toHaveCount(0);
  await caesar.check();
  await expect(picker.locator('summary').first()).toContainText('Solo Julio César');
  const layout = await picker.locator('fieldset').evaluate(el => ({
    overflow: el.scrollWidth - el.clientWidth,
    clipped: [...el.querySelectorAll('label')].flatMap(label => {
      const row = label.getBoundingClientRect();
      const input = label.querySelector('input').getBoundingClientRect();
      const text = label.querySelector('span').getBoundingClientRect();
      return input.left >= row.left && input.right < text.left && text.right <= row.right + 1 && row.height >= 44
        ? [] : [{ label: label.textContent, row: row.toJSON(), input: input.toJSON(), text: text.toJSON() }];
    })
  }));
  expect(layout.clipped).toEqual([]);
  expect(layout.overflow).toBeLessThanOrEqual(1);
});
