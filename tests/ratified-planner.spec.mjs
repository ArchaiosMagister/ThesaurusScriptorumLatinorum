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
  const status = panel.getByRole('status');
  await panel.getByLabel('Entrega ratificada').setInputFiles(process.env.THESAURUS_STAGED_BANK);
  await expect(status).toContainText('Producción bloqueada');
  await panel.getByText('Programación ratificada y vetos').click();
  await expect(panel.getByText(/D26 bloquea 6 fichas/)).toBeVisible();
  await panel.getByRole('button', { name: 'Calcular cobertura' }).click();
  await expect(status).toContainText('48/57 objetivos · 22 fichas · 0 rescates PAU', { timeout: 30_000 });
  await panel.getByLabel('Permitir rescate PAU si faltan objetivos').check();
  await panel.getByRole('button', { name: 'Calcular cobertura' }).click();
  await expect(status).toContainText('56/57 objetivos · 27 fichas · 7 rescates PAU', { timeout: 30_000 });
  await expect(panel.locator('strong', { hasText: 'Rescate PAU' })).toHaveCount(7);

  const downloadPromise = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Descargar guía del cuaderno' }).click();
  const download = await downloadPromise;
  const guide = await readFile(await download.path(), 'utf8');
  expect(guide).toContain('## Gramática de fondo');
  expect(guide).toContain('## Evaluación 3 · Bloque 4');

  const byIds = page.waitForEvent('download');
  await panel.getByLabel('Descargar guía a partir de un JSON con IDs').setInputFiles({
    name: 'ids.json', mimeType: 'application/json', buffer: Buffer.from('["pau.national.seed.murcia-2025-ordinaria.b"]')
  });
  expect(await readFile(await (await byIds).path(), 'utf8')).toContain('pau.national.seed.murcia-2025-ordinaria.b');

  await panel.getByRole('button', { name: 'Crear cuaderno de prueba' }).click();
  await expect(frame.getByText('Cuaderno de prueba · Programación ratificada', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(frame.getByText(/· PAU ·/).first()).toBeVisible();
});
