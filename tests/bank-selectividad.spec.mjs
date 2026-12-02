import { expect, test } from './isolated-bank.mjs';
import { isolateAnalysis } from './isolated-analysis.mjs';

const path = '/ThesaurusScriptorumLatinorum/';
const exam = (year, community, session, model) => ({ year, community, ...(session && { session }), ...(model && { model }) });

async function openBank(page, fixtures) {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await bank.getByRole('button', { name: 'Banco general', exact: true }).waitFor();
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
      corpus = upsertText(corpus, { latin: 'Puella aquam portat.', author: 'Autora común', work: 'Obra de prueba', reference: '', ...row },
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
  return { bank, frame };
}

const selectividad = bank => bank.getByRole('button', { name: 'Selectividad', exact: true });
const cards = bank => bank.locator('.atl-bank-card');

test.beforeEach(({ context }) => isolateAnalysis(context));

test('Selectividad combina facetas, muestra el censo completo y separa la administración', async ({ page }) => {
  const { bank, frame } = await openBank(page, [
    { title: 'General', author: 'Autor sin examen' },
    { title: 'Ordinaria reciente', author: 'Autora Z', selectividad: exam(2026, 'Aragón', 'Ordinaria', 'Examen oficial'), tags: ['gram.ablativo.absoluto'] },
    { title: 'Extraordinaria anterior', author: 'Autora A', selectividad: exam(2025, 'Aragón', 'Extraordinaria', 'Examen oficial') },
    { title: 'Modelo de práctica', author: 'Autora de modelo', latin: 'Nautae ad insulam navigant.', selectividad: { ...exam(2026, 'Galicia', null, 'Modelo orientativo'), option: 'B', series: '1', sourceUrl: 'https://example.com/latin.pdf' } },
    { title: 'Convocatoria valenciana', pauCv: '2006 SEPTIEMBRE / B' },
    { title: 'Archivo incompleto', selectividad: {} },
  ]);
  const general = bank.getByRole('searchbox', { name: /Buscar en banco/ });
  await general.fill('Autor sin examen');
  await expect(cards(bank)).toHaveCount(1);
  await selectividad(bank).click();
  await expect(selectividad(bank)).toHaveAttribute('aria-current', 'page');
  await expect(cards(bank)).toHaveCount(5);
  await expect(cards(bank).first()).toContainText('Ordinaria reciente');
  await expect(cards(bank).last()).toContainText('Año sin indicar · Comunidad sin indicar');
  const historicalMetadata = cards(bank).filter({ hasText: 'Convocatoria valenciana' }).locator('.atl-card-exam');
  await expect(historicalMetadata).toContainText('2006 · Extraordinaria (septiembre) · Opción B · Comunidad Valenciana');
  await expect(historicalMetadata).toHaveCSS('white-space', 'normal');
  const archive = bank.locator('.atl-exam-archive');
  await archive.locator('summary').click();
  await expect(archive.getByRole('button')).toHaveCount(20);
  await expect(archive.getByRole('button', { name: 'Navarra (0)', exact: true })).toBeVisible();
  await archive.getByRole('button', { name: 'Aragón (2)', exact: true }).click();
  const community = bank.getByRole('combobox', { name: 'Filtrar por comunidad autónoma' });
  await expect(community).toHaveValue('Aragón');
  await expect(cards(bank)).toHaveCount(2);
  const sort = bank.getByRole('combobox', { name: 'Ordenar textos del banco' });
  await sort.selectOption('exam-year-asc');
  await expect(cards(bank).first()).toContainText('Extraordinaria anterior');
  await sort.selectOption('author-desc');
  await expect(cards(bank).first()).toContainText('Ordinaria reciente');
  const year = bank.getByRole('combobox', { name: 'Filtrar por año de Selectividad' });
  const call = bank.getByRole('combobox', { name: 'Filtrar por convocatoria de Selectividad' });
  const model = bank.getByRole('combobox', { name: 'Filtrar por modelo de Selectividad' });
  const author = bank.getByRole('combobox', { name: 'Filtrar textos por autor' });
  await year.selectOption('2026');
  await call.selectOption('Ordinaria');
  await model.selectOption('Examen oficial');
  await author.selectOption('Autora Z');
  await bank.getByRole('button', { name: 'Ver textos con «Ablativo absoluto»' }).click();
  const search = bank.getByRole('searchbox', { name: 'Buscar en Selectividad' });
  await search.fill('aquam portat');
  await expect(cards(bank)).toHaveCount(1);
  await expect(cards(bank).first()).toContainText('2026 · Ordinaria · Examen oficial · Aragón');
  await search.fill('Obra de prueba');
  await expect(cards(bank)).toHaveCount(1);
  await bank.getByRole('button', { name: 'Restablecer vista' }).click();
  await sort.selectOption('exam-community');
  await expect(cards(bank).first()).toContainText('Aragón');
  await model.selectOption('Modelo orientativo');
  await expect(cards(bank)).toHaveCount(1);
  await cards(bank).first().click();
  const editor = frame.locator('.atl-bank-editor-modal');
  await editor.getByRole('textbox', { name: 'Título didáctico' }).fill('Modelo revisado');
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(editor).toBeHidden();
  await expect(model).toHaveValue('Modelo orientativo');
  await expect(cards(bank).first()).toContainText('2026 · Modelo orientativo · Serie 1 · Opción B · Galicia');
  await cards(bank).first().click();
  await expect(editor.getByRole('link', { name: 'Consultar el examen original' })).toHaveAttribute('href', 'https://example.com/latin.pdf');
  await editor.getByRole('button', { name: 'Cancelar' }).click();
  await author.selectOption('Autora de modelo');
  await cards(bank).first().click();
  await editor.getByRole('textbox', { name: 'Autor', exact: true }).fill('Autora revisada');
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(editor).toBeHidden();
  await expect(author).toHaveValue('Autora de modelo');
  await expect(cards(bank)).toHaveCount(0);
  await bank.getByRole('button', { name: 'Importación y administración' }).click();
  await expect(bank.getByRole('button', { name: 'Importar PDF · Selectividad' })).toBeVisible();
  await expect(search).toBeHidden();
  await bank.getByRole('button', { name: 'Importar o exportar copias JSON' }).click();
  await expect(page.locator('#backup-dialog')).toBeVisible();
  await page.locator('#backup-dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await bank.getByRole('button', { name: 'Banco general', exact: true }).click();
  await expect(general).toHaveValue('Autor sin examen');
  await selectividad(bank).click();
  await expect(model).toHaveValue('Modelo orientativo');
  await expect(sort).toHaveValue('exam-community');
});

test('leer, editar, guardar y navegar mantienen la lista filtrada y su desplazamiento', async ({ page }) => {
  const { bank, frame } = await openBank(page, Array.from({ length: 40 }, (_, i) => ({
    title: 'Ficha ' + String(i + 1).padStart(2, '0'),
    automatic: 'gram.pron.posesivo',
    selectividad: exam(2026, i === 39 ? 'Galicia' : 'Aragón', 'Ordinaria', 'Examen oficial')
  })));
  await selectividad(bank).click();
  const community = bank.getByRole('combobox', { name: 'Filtrar por comunidad autónoma' });
  await community.selectOption('Aragón');
  await bank.getByRole('button', { name: 'Más filtros' }).click();
  await bank.getByRole('button', { name: 'Desplegar todas' }).click();
  await bank.getByRole('checkbox', { name: 'Posesivos', exact: true }).check();
  await bank.getByRole('button', { name: 'Ver resultados' }).click();
  await bank.getByRole('button', { name: /Mostrar más textos/ }).click();
  await expect(cards(bank)).toHaveCount(39);
  const card = cards(bank).filter({ hasText: 'Ficha 38' });
  const read = bank.getByRole('button', { name: 'Leer «Ficha 38»', exact: true });
  await read.scrollIntoViewIfNeeded();
  const scroll = () => frame.locator('html').evaluate(() => window.scrollY + document.getElementById('editor').scrollTop);
  const before = await scroll();
  expect(before).toBeGreaterThan(100);
  await read.click();
  const reader = frame.locator('.atl-bank-reader');
  await expect(reader.getByRole('status')).toHaveText('38 de 39');
  await reader.getByRole('button', { name: 'Anterior', exact: true }).click();
  await expect(reader.getByRole('heading', { name: 'Ficha 37' })).toBeVisible();
  await reader.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await reader.getByRole('button', { name: 'Editar ficha' }).click();
  const editor = frame.locator('.atl-bank-editor-modal');
  await editor.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(editor.getByRole('textbox', { name: 'Título didáctico' })).toHaveValue('Ficha 39');
  await expect(editor.getByRole('button', { name: 'Siguiente', exact: true })).toBeDisabled();
  await editor.getByRole('button', { name: 'Anterior', exact: true }).click();
  await editor.getByRole('textbox', { name: 'Título didáctico' }).fill('Ficha 38 revisada');
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(editor).toBeHidden();
  await expect(card).toContainText('Ficha 38 revisada');
  await expect(community).toHaveValue('Aragón');
  await expect(cards(bank)).toHaveCount(39);
  await expect.poll(async () => Math.abs((await scroll()) - before)).toBeLessThan(12);
  for (const theme of ['light', 'dark', 'oled']) {
    await page.getByRole('combobox', { name: 'Tema' }).selectOption(theme);
    await expect(frame.locator('html')).toHaveAttribute('data-cuaderno-theme', theme);
    expect(await frame.locator('html').evaluate(root => root.scrollWidth - root.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test('una ficha legada protege el latín y evita sobrescribir el progreso de otra sesión', async ({ page }) => {
  const { bank, frame } = await openBank(page, [{ title: 'Ficha legada', pauCv: '2006 JUNIO / A' }]);
  await selectividad(bank).click();
  await cards(bank).first().click();
  const editor = frame.locator('.atl-bank-editor-modal');
  const classification = editor.getByRole('checkbox', { name: 'Selectividad', exact: true });
  await expect(classification).toBeChecked();
  await expect(classification).toBeDisabled();
  const latin = editor.getByRole('textbox', { name: 'Texto latino', exact: true });
  const save = editor.getByRole('button', { name: 'Guardar cambios' });
  await latin.fill('Puella rosam portat.');
  const warning = page.waitForEvent('dialog');
  await Promise.all([save.click(), warning.then(async dialog => {
    expect(dialog.message()).toContain('Este es un texto de Selectividad');
    await dialog.dismiss();
  })]);
  await expect(editor).toBeVisible();
  await latin.fill('Puella aquam portat.');
  await editor.getByRole('textbox', { name: 'Título didáctico' }).fill('Ficha editada');
  await frame.locator('html').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const repo = new IndexedDbCorpusRepository();
    const { corpus, revision } = await repo.load();
    const texts = corpus.texts.map(text => ({ ...text, selectividad: { hecho: true } }));
    await repo.save({ ...corpus, texts }, revision);
  });
  await save.click();
  await expect(frame.getByText(/La fuente se modificó en otra pestaña/)).toBeVisible();
  await expect(editor).toBeVisible();
  await page.reload();
  await selectividad(bank).click();
  await expect(cards(bank).first()).toContainText('Ficha legada');
  await expect(bank.getByRole('checkbox', { name: 'Hecho: Ficha legada' })).toBeChecked();
});
