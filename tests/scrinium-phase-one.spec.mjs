import { useSinglePanel } from './scrinium-ui.mjs';
import { orderBank } from './scrinium-ui.mjs';
import { expect, test } from './isolated-bank.mjs';
import { isolateAnalysis } from './isolated-analysis.mjs';

const path = '/ThesaurusScriptorumLatinorum/';

test.beforeEach(({ context }) => isolateAnalysis(context));

async function openBank(page) {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await expect(bank.getByRole('searchbox')).toBeVisible();
  await frame.locator('html').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { upsertText } = await import('../core/editor-operations.js');
    const { attachGrammarTags } = await import('../core/grammar-tags.js');
    const repo = new IndexedDbCorpusRepository();
    let { corpus, revision } = await repo.load();
    for (const [id, author, selectividad] of [
      ['propio', 'Auctor proprius', undefined],
      ['pau', 'Auctor publicus', { year: 2026, community: 'Aragón', session: 'Ordinaria', model: 'Examen oficial' }]
    ]) {
      corpus = upsertText(corpus, {
        title: 'Pasaje ' + id, author, work: 'Historiae', reference: 'I.1',
        latin: 'Urbe capta, cives in forum venerunt.', ...(selectividad && { selectividad })
      }, 'fixture.phase-one.' + id, '2026-11-01T12:00:00.000Z');
      corpus = attachGrammarTags(corpus, 'fixture.phase-one.' + id, ['gram.ablativo.absoluto']);
    }
    await repo.save(corpus, revision);
  });
  await page.reload();
  return { frame, bank };
}

test('el filtro modal conserva criterios, orden, foco y lectura al regresar', async ({ page }) => {
  const { frame, bank } = await openBank(page);
  await useSinglePanel(page);
  const all = bank.getByRole('button', { name: 'Todos', exact: true });
  const search = bank.getByRole('searchbox');
  const toggle = bank.getByRole('button', { name: /^Filtros \(/ });
  const sort = bank.getByRole('combobox', { name: 'Ordenar textos del banco', includeHidden: true });
  const drawer = frame.getByRole('dialog', { name: 'Filtros' });
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await search.fill('Historiae');
  await orderBank(bank, sort, 'author-desc');
  await toggle.press('Enter');
  await expect(drawer).toBeVisible();
  await drawer.locator('summary').getByText('Gramática', { exact: true }).click();
  const grammar = drawer.getByRole('checkbox', { name: /Ablativo absoluto/i }).first();
  const tagQuery = drawer.getByRole('searchbox').or(drawer.locator('.atl-bank-tag-controls input[type="text"]'));
  await tagQuery.first().fill('ablativo absoluto');
  await grammar.check();
  await drawer.locator('summary').getByText('Autor, obra y referencia', { exact: true }).click();
  await drawer.getByRole('combobox', { name: 'Filtrar textos por autor' }).selectOption('Auctor proprius');
  await drawer.getByRole('button', { name: 'Ver resultados' }).click();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAccessibleName('Filtros (2 activos)');
  await toggle.click();
  const tally = drawer.locator('#atl-tag-count-gram\\.ablativo\\.absoluto');
  await expect(tally).toHaveText('1');
  await tagQuery.first().fill('pasivo perfecto');
  await expect(drawer.getByRole('checkbox', { name: 'Perfecto de indicativo pasivo', exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: 'Ver resultados' }).click();
  const card = bank.locator('.atl-bank-card');
  await expect(card).toHaveCount(1);
  await card.press('Enter');
  const reader = frame.locator('.modal .atl-bank-reader');
  await expect(reader).toContainText('Urbe capta');
  await frame.locator('.modal:has(.atl-bank-reader) .xbtn').click();
  await expect(card).toBeFocused();
  await expect(search).toHaveValue('Historiae');
  await expect(sort).toHaveValue('author-desc');
  await bank.getByRole('button', { name: /Quitar filtro «Autor/ }).click();
  await expect(card).toHaveCount(2);
  await toggle.click();
  await drawer.getByRole('button', { name: 'Limpiar filtros' }).click();
  await drawer.getByRole('button', { name: 'Cerrar', exact: true }).press('Escape');
  await expect(drawer).toBeHidden();
  await expect(search).toHaveValue('Historiae');
  await expect(sort).toHaveValue('author-desc');
});

test('la selección protege PAU y conserva Hecho tras recargar', async ({ page }) => {
  const { bank } = await openBank(page);
  const official = bank.locator('article').filter({ hasText: 'Auctor publicus' });
  await expect(bank.getByRole('checkbox', { name: /Seleccionar texto/ })).toHaveCount(0);
  await official.locator('.atl-card-more summary').click();
  await expect(official.getByRole('button', { name: 'Ver usos anteriores' })).toBeVisible();
  await expect(official.getByRole('button', { name: /Editar ficha|Etiquetar|Eliminar/ })).toHaveCount(0);
  await official.locator('.atl-card-more summary').press('Escape');
  await official.getByRole('checkbox', { name: /^Hecho/ }).check();
  await expect(official).toHaveAttribute('data-pau-done', 'true');
  await bank.getByRole('button', { name: 'Seleccionar', exact: true }).click();
  await bank.getByRole('button', { name: /^Seleccionar resultados/ }).click();
  await expect(bank.getByText('2 textos seleccionados')).toBeVisible();
  await expect(bank.getByRole('button', { name: 'Quitar seleccionados' })).toBeDisabled();
  await expect(bank.getByRole('button', { name: 'Exportar textos seleccionados (2)' })).toBeEnabled();
  await bank.getByRole('button', { name: 'Desmarcar todos' }).click();
  await expect(bank.getByText('0 textos seleccionados')).toBeVisible();
  await bank.getByRole('button', { name: 'Salir de la selección' }).click();
  await expect(bank.getByRole('checkbox', { name: /Seleccionar texto/ })).toHaveCount(0);
  await page.reload();
  await expect(official.getByRole('checkbox', { name: /^Hecho/ })).toBeChecked();
  const pau = bank.getByRole('group', { name: 'Corpus' }).getByRole('button', { name: 'Selectividad' });
  await pau.click();
  await expect(bank.locator('.atl-bank-card')).toHaveCount(1);
});

test('cuadernos ofrece creación, tarjetas y acciones de editor sin afectar Examinator', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(path);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await expect(frame.getByRole('button', { name: 'Crear cuaderno por trimestres' })).toBeVisible();
  page.once('dialog', dialog => dialog.accept('Cuaderno de revisión'));
  await frame.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await expect(frame.getByRole('heading', { name: 'Cuaderno de revisión' })).toBeVisible();
  await frame.locator('.atl-notebook-add summary').click();
  await frame.getByRole('button', { name: 'Texto del banco' }).click();
  const picker = frame.locator('.original-bank-picker');
  await expect(picker).toBeVisible();
  await frame.locator('.modal:has(.original-bank-picker) .xbtn').click();
  await expect(picker).toBeHidden();
  await frame.locator('#btnOpen').click();
  const card = frame.locator('article.cuaderno-home-card');
  await expect(card).toContainText('Cuaderno de revisión');
  await card.locator('.atl-notebook-actions summary').click();
  await card.getByRole('button', { name: 'Renombrar y editar datos' }).click();
  const metadata = frame.locator('.atl-notebook-metadata-form');
  await metadata.getByRole('textbox', { name: 'Título', exact: true }).fill('Cuaderno renombrado');
  await frame.getByRole('button', { name: 'Guardar datos' }).click();
  await card.getByRole('button', { name: 'Abrir cuaderno «Cuaderno renombrado»' }).press('Enter');
  await expect(frame.getByRole('heading', { name: 'Cuaderno renombrado' })).toBeVisible();
  await frame.locator('.cuaderno-header-exports summary').click();
  await expect(frame.locator('#btnDocx')).toBeVisible();
  await frame.locator('.cuaderno-header-exports summary').press('Escape');
  await frame.locator('#btnOpen').click();
  await card.locator('.atl-notebook-actions summary').click();
  await card.getByRole('button', { name: 'Duplicar cuaderno' }).click();
  await expect(frame.getByRole('heading', { name: 'Cuaderno renombrado (copia)', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await expect(exam.locator('#btnSave')).toBeAttached();
  await expect.poll(() => exam.locator('html').evaluate(() => Boolean(window.M?.S))).toBe(true);
  expect(errors).toEqual([]);
});

test('Formato y ajustes abre el interlineado del cuaderno y lo conserva al recargar', async ({ page }) => {
  const { frame, bank } = await openBank(page);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  page.once('dialog', dialog => dialog.accept('Cuaderno de interlineado'));
  await frame.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  const format = frame.getByRole('button', { name: 'Formato y ajustes', exact: true });
  const spacing = frame.locator('.atl-organize-format');
  await format.click();
  await expect(spacing).toHaveAttribute('open', '');
  await expect(frame.locator('.cuaderno-header-more-trigger')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  const card = bank.locator('article').filter({ hasText: 'Auctor proprius' });
  await card.locator('.atl-card-use summary').click();
  await card.getByRole('button', { name: 'Usar para cuaderno' }).click();
  const picker = frame.getByRole('dialog', { name: 'Usar para cuaderno' });
  await picker.locator('.original-open-row').filter({ hasText: 'Cuaderno de interlineado' })
    .getByRole('button', { name: 'Añadir', exact: true }).click();
  await expect(picker).toBeHidden();
  await format.click();
  const group = spacing.locator('.edition-format-spacing');
  if (await group.getAttribute('open') === null) await group.locator('summary').click();
  const extra = group.getByRole('spinbutton', { name: 'Espacio adicional entre líneas (pt)' });
  await extra.fill('8');
  await spacing.getByRole('button', { name: 'Aplicar a todos los textos' }).click();
  await expect(spacing.getByRole('status')).toHaveText('Formato guardado para todos los textos del cuaderno.');
  await page.reload();
  const open = frame.getByRole('button', { name: 'Abrir cuaderno «Cuaderno de interlineado»' });
  await open.click();
  await format.click();
  if (await group.getAttribute('open') === null) await group.locator('summary').click();
  await expect(extra).toHaveValue('8');

  const geometry = await frame.locator('html').evaluate(async () => {
    const { WorkspaceRepository } = await import('../storage/workspace-repository.js');
    const { renderNotebookPrintPages } = await import('../ui/atl-edition.js');
    const { edition } = (await new WorkspaceRepository().listEditions())
      .find(record => record.edition.title === 'Cuaderno de interlineado');
    const measure = added => {
      const copy = structuredClone(edition);
      copy.format.lineSpacingPt = copy.format.fontSizePt * 1.2 + added;
      copy.placements[0].text.latin = 'Prima linea.\nSecunda linea.';
      const print = renderNotebookPrintPages(copy);
      print.style.cssText = 'display:block;position:absolute;inset:0 auto auto 0;visibility:hidden';
      document.body.append(print);
      const latin = print.querySelector('.edition-latin');
      const heading = print.querySelector('.edition-paper-head');
      const range = document.createRange();
      range.selectNodeContents(latin);
      const rects = [...range.getClientRects()].filter(rect => rect.width);
      const gap = rects[0].top - heading.getBoundingClientRect().bottom;
      const leading = rects.at(-1).top - rects[0].top;
      print.remove();
      return { gap, leading };
    };
    return [measure(0), measure(10)];
  });
  expect(Math.abs(geometry[0].gap - geometry[1].gap)).toBeLessThan(1);
  expect(geometry[1].leading - geometry[0].leading).toBeGreaterThan(12);
});
