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

test('banco por defecto, planificación, guía y exportación nativa con marcas del facsímil', async ({ page }) => {
  await page.goto(root);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await frame.getByRole('button', { name: 'Programación ratificada', exact: true }).click();
  const panel = frame.locator('.atl-ratified-panel');
  await expect(panel.getByText(/401 fichas ratificadas/)).toBeVisible();
  await expect(panel.getByLabel('Entrega ratificada')).toHaveCount(0);
  await expect(panel.getByLabel('Permitir textos en verso')).not.toBeChecked();
  const catalogue = await inner(page).evaluate(async modules => {
    const { WorkspaceRepository } = await import(modules + 'storage/workspace-repository.js');
    const repository = new WorkspaceRepository();
    const { corpus } = await repository.loadCorpus();
    return [corpus.texts.length, corpus.tags.length, (await repository.readRatifiedSeed()).active];
  }, modules);
  expect(catalogue).toEqual([401, 87, true]);
  await panel.getByRole('button', { name: 'Calcular cobertura' }).click();
  await expect(panel.getByRole('status').first()).toHaveText(/48\/57 objetivos · 22 fichas · 0 rescates PAU/);
  await panel.getByLabel('Permitir rescate PAU si faltan objetivos').check();
  await panel.getByRole('button', { name: 'Calcular cobertura' }).click();
  await expect(panel.getByRole('status').first()).toHaveText(/56\/57 objetivos · 28 fichas · 7 rescates PAU/);
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Descargar guía del cuaderno' }).click();
  const markdown = await readFile(await (await download).path(), 'utf8');
  expect(markdown).toContain('## Gramática de fondo');
  expect(markdown).toContain('## Evaluación 3 · Bloque 4');
  await panel.getByText('Consultar fichas').click();
  await panel.getByRole('searchbox', { name: 'Buscar en la V1' }).fill('César reúne al Senado');
  const card = panel.locator('summary').filter({ hasText: 'César reúne al Senado' }).first().locator('..');
  await card.locator('summary').click();
  await expect(card.locator('strong', { hasText: 'His rebus' })).toBeVisible();
  await expect(card.locator('strong', { hasText: 'Coacto' })).toBeVisible();
  const add = card.getByRole('button', { name: 'Añadir al cuaderno', exact: true });
  await add.click();
  const manual = await card.getByRole('status').textContent();
  expect(manual).toMatch(/Ficha añadida|ya contiene esta ficha/);
  await panel.getByRole('button', { name: 'Crear cuaderno', exact: true }).click();
  await expect(frame.getByText(title, { exact: true }).first()).toBeVisible();
  const downloadWord = page.waitForEvent('download');
  await frame.locator('#btnDocx').click();
  const confirmWord = frame.getByRole('button', { name: 'Exportar borrador Word', exact: true });
  await expect(confirmWord.or(frame.locator('.edition-save-state').filter({ hasText: /DOCX.*preparado/ }))).toBeVisible();
  if (await confirmWord.isVisible()) await confirmWord.click();
  const word = await downloadWord;
  expect(word.suggestedFilename()).toMatch(/\.docx$/);
  await frame.locator('html').evaluate(() => { window.print = () => { document.body.dataset.printOpened = 'true'; }; });
  await frame.locator('#btnPdf').click();
  const confirmPrint = frame.getByRole('button', { name: 'Imprimir borrador / Guardar PDF', exact: true });
  await expect(confirmPrint.or(frame.locator('body[data-print-opened]'))).toBeVisible();
  if (await confirmPrint.isVisible()) await confirmPrint.click();
  await expect(frame.locator('.edition-print-root')).toHaveCount(1);
  const exported = await inner(page).evaluate(async ({ modules, title, canarias }) => {
    const { WorkspaceRepository } = await import(modules + 'storage/workspace-repository.js');
    const { createNotebookDocx } = await import(modules + 'export/notebook-documents.js');
    const { createNotebookBackup, readNotebookBackup } = await import(modules + 'storage/workspace-backup.js');
    const { edition } = (await new WorkspaceRepository().listEditions()).find(record => record.edition.title === title);
    const backup = await createNotebookBackup(edition);
    const restored = (await readNotebookBackup(backup)).edition;
    const source = restored.placements.find(item => item.source.sourceId === canarias);
    const docx = new TextDecoder().decode(createNotebookDocx(restored));
    return { consent: restored.allowPoetry, marks: source.text.markup.map(item => [item.exact, item.kind]),
      docx: ['His rebus', 'Coacto'].every(word => docx.includes('<w:b/></w:rPr><w:t xml:space="preserve">' + word) ||
        new RegExp('<w:rPr>[^<]*(?:<[^>]+>)*?<w:b/>(?:<[^>]+>)*?</w:rPr><w:t[^>]*>' + word).test(docx)) };
  }, { modules, title, canarias });
  expect(exported.consent).toBe(false);
  expect(exported.marks).toEqual([['His rebus', 'facsimile-bold'], ['Coacto', 'facsimile-bold']]);
  expect(exported.docx).toBe(true);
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
  await expect(frame.getByRole('button', { name: 'Programación ratificada', exact: true })).toBeVisible();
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
  await expect(frame.getByRole('button', { name: 'Programación ratificada', exact: true })).toBeVisible();
  expect((await snapshot()).corpus.revision).toBe(installed.corpus.revision);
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
