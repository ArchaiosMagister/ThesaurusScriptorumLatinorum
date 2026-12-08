import { openShellSettings } from './scrinium-ui.mjs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { openActions } from './scrinium-ui.mjs';

test.describe('Copias durante el arranque de Examinator', () => {
  test.use({ serviceWorkers: 'block' });

  test('la copia integral espera a que Examinator termine de arrancar', async ({ page }) => {
    const request = Promise.withResolvers();
    const start = Promise.withResolvers();
    await page.route('**/atl-exam-start.js', async route => {
      request.resolve();
      await start.promise;
      await route.continue();
    });
    try {
      await page.goto('/ThesaurusScriptorumLatinorum/#examinator', { waitUntil: 'domcontentloaded' });
      await request.promise;
      await openShellSettings(page);
      await page.locator('#app-backup').click();
      const exportButton = page.getByRole('button', { name: 'Descargar copia integral', exact: true });
      const exported = page.waitForEvent('download');
      await exportButton.click();
      await expect(exportButton).toBeDisabled();
      start.resolve();
      const copy = JSON.parse(await readFile(await (await exported).path(), 'utf8'));
      expect(JSON.parse(copy.payload.preferences['atl-v1:examinator.current'])).toMatchObject({ texto: '', v: 1 });
    } finally { start.resolve(); }
  });
});

test('la ficha PAU docente se copia a ambos editores y conserva su texto al exportar', async ({ page }) => {
  const sourceTitle = 'CÉSAR LLEGA CON SU ESCOLTA';
  const editionTitle = 'Cuaderno de comprobación docente';
  const sourceId = 'pau.cv.2023.junio.a';
  const image = fileURLToPath(new URL('../vendor/examinator/icon-192.png', import.meta.url));
  const coverUrl = 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b9/SPQR_Rome.jpg/1280px-SPQR_Rome.jpg';
  await page.route('https://upload.wikimedia.org/**', route => route.request().url() === coverUrl
    ? route.fulfill({ path: image, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } })
    : route.abort());
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await bank.getByRole('searchbox').fill(sourceTitle);
  const card = bank.getByRole('button', { name: 'Abrir ficha de «' + sourceTitle + '»', exact: true });
  await card.click();
  const reader = frame.locator('.atl-bank-reader');
  const latin = await reader.locator('.atl-reader-latin').innerText();
  expect(latin.length).toBeGreaterThan(200);
  await expect(reader.getByRole('button', { name: 'Editar ficha', exact: true })).toHaveCount(0);

  await reader.getByRole('button', { name: 'Usar para cuaderno', exact: true }).click();
  page.once('dialog', prompt => prompt.accept(editionTitle));
  await frame.locator('.atl-use-notebook-picker').getByRole('button', { name: 'Crear nuevo cuaderno', exact: true }).click();
  await expect(frame.getByRole('heading', { name: editionTitle, exact: true })).toBeVisible();
  const preview = frame.getByRole('button', { name: 'Vista previa', exact: true });
  if (await preview.isVisible()) await preview.click();
  await expect(frame.locator('.edition-latin').first()).toHaveText(latin);

  await frame.getByRole('button', { name: 'Formato y ajustes', exact: true }).click();
  const cover = frame.locator('.edition-cover-editor');
  if (await cover.getAttribute('open') === null) await cover.locator('summary').click();
  await cover.getByRole('button', { name: 'Elegir foto SPQR', exact: true }).click();
  await cover.getByRole('textbox', { name: 'Título de portada', exact: true }).fill('Portada de prueba');

  await openActions(frame, 'cuaderno-header-exports');
  const downloaded = page.waitForEvent('download');
  await frame.locator('#btnDocx').click();
  const confirm = frame.getByRole('button', { name: 'Exportar borrador Word', exact: true });
  const needsConfirmation = await Promise.race([
    downloaded.then(() => false),
    confirm.waitFor().then(() => true),
  ]);
  if (needsConfirmation) await confirm.click();
  const word = await readFile(await (await downloaded).path(), 'utf8');
  expect(word).toContain(sourceTitle);
  expect(word).toContain('Palatino Linotype');
  expect(word).toContain('Portada de prueba');

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  if (!await reader.isVisible()) await card.click();
  await reader.getByRole('button', { name: 'Usar como examen', exact: true }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('heading', { name: 'Usos anteriores del pasaje' }).waitFor();
  await expect(exam.getByText('Coincidencia exacta · cuaderno «' + editionTitle + '» · texto 1 · En preparación')).toBeVisible();
  await exam.getByRole('button', { name: 'Usar de todos modos', exact: true }).click();
  const field = exam.locator('[data-k="texto"]');
  await expect(field).toHaveValue(latin);
  const html = exam.locator('html');
  await expect.poll(() => html.evaluate(() => M.S.atlBankSource?.id)).toBe(sourceId);
  await expect.poll(() => html.evaluate(() => M.S.textAnalyzed)).toBe(latin);
  await expect(exam.locator('#sheet .txt')).toContainText('Cæsar');
  const outputs = await html.evaluate(async () => {
    const exam = M.S;
    await M.Exam.prepareLiterature(exam);
    const word = await M.Exam.docx(exam);
    const archive = await JSZip.loadAsync(word, { base64: true });
    const document = new DOMParser().parseFromString(await archive.file('word/document.xml').async('string'), 'application/xml');
    const styles = await archive.file('word/styles.xml').async('string');
    const printed = new DOMParser().parseFromString(M.Exam.printDoc(exam), 'text/html');
    return {
      previewLatin: window.document.querySelector('#sheet .txt').textContent.trim(),
      printLatin: printed.querySelector('.txt').textContent.trim(),
      wordLatin: document.documentElement.textContent,
      printFont: printed.querySelector('style').textContent.includes('Palatino Linotype'),
      wordFont: styles.includes('w:ascii="Palatino Linotype"'),
    };
  });
  expect(outputs.previewLatin).toContain('Cæsar');
  expect(outputs.printLatin).toBe(outputs.previewLatin);
  expect(outputs.wordLatin).toContain(outputs.previewLatin);
  expect([outputs.printFont, outputs.wordFont]).toEqual([true, true]);
});
