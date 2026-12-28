import { useSinglePanel, orderBank, closeBankFilters, openBankAdd, openBankFilters, openBankManagement, openShellSettings } from './scrinium-ui.mjs';
import { expect, test } from './isolated-bank.mjs';
import { isolateAnalysis } from './isolated-analysis.mjs';

const path = '/ThesaurusScriptorumLatinorum/';
const exam = (year, community, session, model) => ({ year, community, ...(session && { session }), ...(model && { model }) });

async function openBank(page, fixtures) {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await bank.getByRole('searchbox', { name: /Buscar en banco/ }).waitFor();
  await frame.locator('html').evaluate(async (_, rows) => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { upsertText } = await import('../core/editor-operations.js');
    const { attachGrammarTags } = await import('../core/grammar-tags.js');
    const { bankReviewKey } = await import('../ui/atl-bank-review.js');
    const { rulesVersion } = await import('../ui/atl-bank-context.js');
    const repo = new IndexedDbCorpusRepository();
    const current = await repo.load();
    let { corpus } = current;
    for (const [index, { tags, automatic, ...row }] of rows.entries()) {
      const id = 'fixture.selectividad.' + index;
      corpus = upsertText(corpus, { latin: 'Puella aquam portat. Annus ' + (index + 1) + '.',
        author: 'Autora común', work: 'Obra de prueba', reference: '', ...row },
        id, '2026-11-01T12:00:00.000Z');
      if (tags?.length) corpus = attachGrammarTags(corpus, id, tags);
      if (automatic) {
        const text = corpus.texts.find(item => item.id === id);
        localStorage.setItem(await bankReviewKey(text), JSON.stringify({ version: rulesVersion, pending: [
          { tagId: automatic, start: 0, end: 6, state: 'automatic', evidence: [], alternatives: [] }
        ] }));
      }
    }
    await repo.save(corpus, current.revision);
  }, fixtures);
  await page.reload();
  await useSinglePanel(page);
  return { bank, frame };
}

async function openSelectividad(bank) {
  await bank.getByRole('group', { name: 'Corpus' }).getByRole('button', { name: 'Selectividad', exact: true }).click();
}
const cards = bank => bank.locator('.atl-bank-card');

test.beforeEach(({ context }) => isolateAnalysis(context));

test('Selectividad combina facetas, muestra el censo completo y separa la administración', async ({ page }) => {
  const { bank, frame } = await openBank(page, [
    { title: 'General', author: 'Autor sin examen' },
    { title: 'Ordinaria reciente', author: 'Autora Z', selectividad: { ...exam(2026, 'Aragón', 'Ordinaria', 'Examen oficial'), sourceUrl: 'https://example.com/official.pdf' }, tags: ['gram.ablativo.absoluto'] },
    { title: 'Extraordinaria anterior', author: 'Autora A', selectividad: exam(2025, 'Aragón', 'Extraordinaria', 'Examen oficial') },
    { title: 'Modelo de práctica', author: 'Autora de modelo', latin: 'Nautae ad insulam navigant.', selectividad: { ...exam(2026, 'Galicia', null, 'Modelo orientativo'), option: 'B', series: '1', sourceUrl: 'https://example.com/latin.pdf' } },
    { title: 'Convocatoria valenciana', pauCv: '2006 SEPTIEMBRE / B' },
    { title: 'Archivo incompleto', selectividad: {} },
  ]);
  const general = bank.getByRole('searchbox', { name: /Buscar en banco/ });
  await general.fill('Autor sin examen');
  await expect(cards(bank)).toHaveCount(1);
  await general.clear();
  await openSelectividad(bank);
  const sort = bank.getByRole('combobox', { name: 'Ordenar textos del banco', includeHidden: true });
  await orderBank(bank, sort, 'exam-year-desc');
  await expect(cards(bank)).toHaveCount(4);
  await expect(cards(bank).filter({ hasText: 'Modelo de práctica' })).toHaveCount(0);
  await expect(cards(bank).first()).toContainText('Ordinaria reciente');
  await expect(cards(bank).last()).toContainText('Año sin indicar · Comunidad sin indicar');
  const historicalMetadata = cards(bank).filter({ hasText: 'Convocatoria valenciana' }).locator('.atl-card-exam');
  await expect(historicalMetadata).toContainText('2006 · Extraordinaria (septiembre) · Opción B · Comunidad Valenciana');
  await expect(historicalMetadata).toHaveCSS('white-space', 'normal');
  await openBankFilters(bank, 'pau');
  const archive = bank.locator('.atl-exam-archive');
  await archive.locator('summary').click();
  await expect(archive.getByRole('button')).toHaveCount(20);
  await expect(archive.getByRole('button', { name: 'Navarra (0)', exact: true })).toBeVisible();
  await archive.getByRole('button', { name: 'Aragón (2)', exact: true }).click();
  const community = bank.getByRole('combobox', { name: 'Filtrar por comunidad autónoma', includeHidden: true });
  await expect(community).toHaveValue('Aragón');
  await closeBankFilters(bank);
  await expect(cards(bank)).toHaveCount(2);
  await orderBank(bank, sort, 'exam-year-asc');
  await expect(cards(bank).first()).toContainText('Extraordinaria anterior');
  await orderBank(bank, sort, 'author-desc');
  await expect(cards(bank).first()).toContainText('Ordinaria reciente');
  const year = bank.getByRole('combobox', { name: 'Filtrar por año de Selectividad' });
  const call = bank.getByRole('combobox', { name: 'Filtrar por convocatoria de Selectividad' });
  const model = bank.getByRole('combobox', { name: 'Filtrar por modelo de Selectividad', includeHidden: true });
  const author = bank.getByRole('combobox', { name: 'Filtrar textos por autor' });
  await openBankFilters(bank, 'pau', 'bibliography', 'grammar');
  await year.selectOption('2026');
  await call.selectOption('Ordinaria');
  await model.selectOption('Examen oficial');
  await author.selectOption('Autora Z');
  await bank.getByRole('searchbox', { name: 'Buscar etiquetas gramaticales' }).fill('ablativo absoluto');
  await bank.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true }).check();
  await closeBankFilters(bank);
  const search = general;
  await search.fill('aquam portat');
  await expect(cards(bank)).toHaveCount(1);
  await expect(cards(bank).first()).toContainText('2026 · Ordinaria · Examen oficial · Aragón');
  await search.fill('Obra de prueba');
  await expect(cards(bank)).toHaveCount(1);
  await openBankFilters(bank, 'pau', 'bibliography');
  await bank.getByRole('button', { name: 'Limpiar filtros' }).click();
  await closeBankFilters(bank);
  await search.clear();
  await openSelectividad(bank);
  await orderBank(bank, sort, 'exam-community');
  await expect(cards(bank).first()).toContainText('Aragón');
  await expect(model.locator('option[value="Modelo orientativo"]')).toHaveCount(0);
  await openBankFilters(bank, 'pau', 'bibliography');
  await model.selectOption('Examen oficial');
  await author.selectOption('Autora Z');
  await closeBankFilters(bank);
  await expect(cards(bank)).toHaveCount(1);
  await cards(bank).first().click();
  const reader = frame.locator('.modal .atl-bank-reader');
  await expect(reader).toBeVisible();
  await expect(reader.getByRole('link', { name: 'Consultar el examen original' })).toHaveAttribute('href', 'https://example.com/official.pdf');
  await expect(reader.getByRole('button', { name: 'Editar ficha' })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: 'Etiquetar', exact: true })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: 'Quitar del banco' })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: 'Usar como examen' })).toBeVisible();
  await expect(reader.getByRole('button', { name: 'Usar para cuaderno' })).toBeVisible();
  await frame.getByRole('button', { name: 'Volver al listado' }).click();
  await openBankAdd(bank);
  await expect(bank.getByRole('button', { name: 'Importar PDF · Selectividad' })).toBeVisible();
  await openBankManagement(bank);
  await bank.getByRole('button', { name: 'Importar o exportar copias JSON' }).click();
  await expect(page.locator('#backup-dialog')).toBeVisible();
  await page.locator('#backup-dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await bank.getByRole('button', { name: 'Todos', exact: true }).click();
  await openSelectividad(bank);
  await expect(model).toHaveValue('Examen oficial');
  await expect(sort).toHaveValue('exam-community');
});

test('leer y navegar por fichas PAU inmutables mantiene la lista filtrada y su desplazamiento', async ({ page }) => {
  const { bank, frame } = await openBank(page, Array.from({ length: 40 }, (_, i) => ({
    title: 'Ficha ' + String(i + 1).padStart(2, '0'),
    automatic: 'gram.pron.posesivo',
    selectividad: exam(2026, i === 39 ? 'Galicia' : 'Aragón', 'Ordinaria', 'Examen oficial')
  })));
  await openSelectividad(bank);
  const community = bank.getByRole('combobox', { name: 'Filtrar por comunidad autónoma', includeHidden: true });
  await openBankFilters(bank, 'pau', 'grammar');
  await community.selectOption('Aragón');
  await bank.getByRole('button', { name: 'Desplegar todas' }).click();
  await bank.getByRole('checkbox', { name: 'Posesivos', exact: true }).check();
  await bank.getByRole('button', { name: 'Ver resultados' }).click();
  await bank.getByRole('button', { name: /Mostrar más textos/ }).click();
  await expect(cards(bank)).toHaveCount(39);
  const card = cards(bank).filter({ hasText: 'Ficha 38' });
  const read = bank.getByRole('button', { name: 'Abrir ficha de «Ficha 38»', exact: true });
  await read.scrollIntoViewIfNeeded();
  const scroll = () => frame.locator('html').evaluate(() => window.scrollY + document.getElementById('editor').scrollTop);
  const before = await scroll();
  expect(before).toBeGreaterThan(100);
  await read.click();
  const reader = frame.locator('.modal .atl-bank-reader');
  await expect(reader.getByRole('status')).toHaveText('38 de 39');
  await reader.getByRole('button', { name: 'Anterior', exact: true }).click();
  await expect(reader.getByRole('heading', { name: 'Ficha 37' })).toBeVisible();
  await reader.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(reader.getByRole('button', { name: 'Editar ficha' })).toHaveCount(0);
  await reader.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(reader.getByRole('heading', { name: 'Ficha 39' })).toBeVisible();
  await expect(reader.getByRole('button', { name: 'Siguiente', exact: true })).toBeDisabled();
  await reader.getByRole('button', { name: 'Anterior', exact: true }).click();
  await frame.getByRole('button', { name: 'Volver al listado' }).click();
  await expect(reader).toBeHidden();
  await expect(card).toContainText('Ficha 38');
  await expect(community).toHaveValue('Aragón');
  await expect(cards(bank)).toHaveCount(39);
  await expect.poll(async () => Math.abs((await scroll()) - before)).toBeLessThan(12);
  await page.getByRole('tab', {name:'Historial',exact:true}).click();
  await page.getByRole('tab', {name:'Banco de textos',exact:true}).click();
  await expect(community).toHaveValue('Aragón');
  await expect(cards(bank)).toHaveCount(39);
  await expect.poll(async () => Math.abs((await scroll()) - before)).toBeLessThan(12);
  await openShellSettings(page);
  for (const theme of ['light', 'dark', 'oled']) {
    await page.getByRole('combobox', { name: 'Tema' }).selectOption(theme);
    await expect(frame.locator('html')).toHaveAttribute('data-cuaderno-theme', theme);
    expect(await frame.locator('html').evaluate(root => root.scrollWidth - root.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test('una ficha legada es inmutable y su progreso se guarda por separado', async ({ page }) => {
  const { bank, frame } = await openBank(page, [{ title: 'Ficha legada', pauCv: '2006 JUNIO / A' }]);
  await openSelectividad(bank);
  const before = await frame.locator('html').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { corpus } = await new IndexedDbCorpusRepository().load();
    return corpus.texts.find(text => text.id === 'fixture.selectividad.0');
  });
  await cards(bank).first().click();
  const reader = frame.locator('.modal .atl-bank-reader');
  await expect(reader).toBeVisible();
  await expect(reader.getByRole('button', { name: 'Editar ficha' })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: 'Etiquetar', exact: true })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: 'Quitar del banco' })).toHaveCount(0);
  await frame.getByRole('button', { name: 'Volver al listado' }).click();
  const done = bank.getByRole('checkbox', { name: 'Hecho: Ficha legada' });
  await done.check();
  await expect(done).toBeChecked();
  const after = await frame.locator('html').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { corpus } = await new IndexedDbCorpusRepository().load();
    return { text: corpus.texts.find(text => text.id === 'fixture.selectividad.0'),
      progress: JSON.parse(localStorage.getItem('atl-v1:pau-progress-v1')) };
  });
  expect(after.text).toEqual(before);
  expect(after.progress).toContainEqual(['fixture.selectividad.0', { done: true }]);
  await page.reload();
  await openSelectividad(bank);
  await expect(cards(bank).first()).toContainText('Ficha legada');
  await expect(done).toBeChecked();
});
