import { readFile } from 'node:fs/promises';
import { expect, test } from './isolated-bank.mjs';
import { isolateAnalysis } from './isolated-analysis.mjs';

const path = '/ThesaurusScriptorumLatinorum/';

test('programación ratificada, rescate, guía por IDs y creación en el origen aislado', async ({ page, context }) => {
  test.skip(process.env.THESAURUS_RATIFIED_TEST !== '1' || !process.env.THESAURUS_STAGED_BANK, 'Necesita la entrega preparada y la compilación de pruebas');
  await isolateAnalysis(context);
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await bank.getByRole('button', { name: 'Programación ratificada · Pruebas' }).click();
  const panel = frame.locator('.atl-ratified-panel');
  const status = panel.getByRole('status').first();
  await panel.getByLabel('Entrega ratificada').setInputFiles(process.env.THESAURUS_STAGED_BANK);
  await expect(status).toContainText('401 fichas verificadas');
  await expect(panel.getByLabel('Permitir textos en verso')).not.toBeChecked();
  await panel.getByText('Consultar fichas').click();
  await panel.getByLabel('Forma literaria').selectOption('poetry');
  await expect(panel.getByText('27 fichas', { exact: true })).toBeVisible();
  await panel.getByLabel('Forma literaria').selectOption('prose');
  await expect(panel.getByText('374 fichas', { exact: true })).toBeVisible();
  await panel.getByLabel('Forma literaria').selectOption('');
  await panel.getByRole('combobox', { name: 'Comunidad', exact: true }).selectOption('Canarias');
  await panel.getByRole('combobox', { name: 'Año', exact: true }).selectOption('2027');
  await panel.getByRole('combobox', { name: 'Modelo', exact: true }).selectOption('Modelo orientativo');
  await panel.getByRole('combobox', { name: 'Opción', exact: true }).selectOption('A');
  await expect(panel.getByText('1 ficha', { exact: true })).toBeVisible();
  await panel.getByText('Consultar fichas').click();
  await panel.getByText('Programación ratificada y vetos').click();
  await expect(panel.getByText(/D26 bloquea 7 fichas/)).toBeVisible();
  await panel.getByRole('button', { name: 'Calcular cobertura' }).click();
  await expect(status).toContainText('48/57 objetivos · 22 fichas · 0 rescates PAU', { timeout: 30_000 });
  await panel.getByLabel('Permitir rescate PAU si faltan objetivos').check();
  await panel.getByRole('button', { name: 'Calcular cobertura' }).click();
  await expect(status).toContainText('56/57 objetivos · 28 fichas · 7 rescates PAU', { timeout: 30_000 });
  await expect(panel.locator('strong', { hasText: 'Rescate PAU' })).toHaveCount(7);
  await panel.getByLabel('Permitir textos en verso').check();
  await panel.getByRole('button', { name: 'Calcular cobertura' }).click();
  await expect(status).toContainText('56/57 objetivos · 27 fichas · 7 rescates PAU', { timeout: 30_000 });
  await panel.getByLabel('Permitir textos en verso').uncheck();
  await panel.getByRole('button', { name: 'Calcular cobertura' }).click();
  await expect(status).toContainText('56/57 objetivos · 28 fichas · 7 rescates PAU', { timeout: 30_000 });

  const downloadPromise = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Descargar guía del cuaderno' }).click();
  const download = await downloadPromise;
  const guide = await readFile(await download.path(), 'utf8');
  expect(guide).toContain('## Gramática de fondo');
  expect(guide).toContain('## Evaluación 3 · Bloque 4');

  const byIds = page.waitForEvent('download');
  await panel.getByLabel('Descargar guía desde una copia del cuaderno o sus IDs').setInputFiles({
    name: 'ids.json', mimeType: 'application/json', buffer: Buffer.from('["pau.national.seed.canarias-2027-modelo.a"]')
  });
  expect(await readFile(await (await byIds).path(), 'utf8')).toContain('pau.national.seed.canarias-2027-modelo.a');

  await panel.getByRole('button', { name: 'Crear cuaderno de prueba' }).click();
  await expect(frame.getByText('Cuaderno de prueba · Programación ratificada', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(frame.getByText(/· PAU ·/).first()).toBeVisible();
  const browserFrame = page.frames().find(candidate => candidate.url().includes('/modulos/cuaderno-integrado/'));
  const persisted = await browserFrame.evaluate(async () => {
    const moduleRoot = '/ThesaurusScriptorumLatinorum/modulos/cuaderno-integrado/';
    const repositoryURL = new URL(moduleRoot + 'storage/workspace-repository.js', location.origin);
    const backupURL = new URL(moduleRoot + 'storage/workspace-backup.js', location.origin);
    const { WorkspaceRepository } = await import(repositoryURL.href);
    const { createNotebookBackup, readNotebookBackup } = await import(backupURL.href);
    const { edition } = (await new WorkspaceRepository().listEditions())
      .find(item => item.edition.title === 'Cuaderno de prueba · Programación ratificada');
    const json = await createNotebookBackup(edition);
    const { edition: restored } = await readNotebookBackup(json);
    return { consent: restored.allowPoetry, forms: restored.placements.map(item => item.literaryForm),
      order: restored.placements.map(item => [item.period, item.curriculumBlock]) };
  });
  expect(persisted.consent).toBe(false);
  expect(persisted.forms).toEqual(Array(28).fill('prose'));
  expect(persisted.order).toEqual([...persisted.order].sort(([termA, a], [termB, b]) => termA.localeCompare(termB) || a - b));
});
