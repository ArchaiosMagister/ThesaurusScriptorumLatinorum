import { orderBank, closeBankFilters, openBankAdd, openBankFilters, openBankManagement, openShellSettings } from './scrinium-ui.mjs';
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
  const reader = frame.locator('.atl-bank-reader');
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
  const reader = frame.locator('.atl-bank-reader');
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
  const reader = frame.locator('.atl-bank-reader');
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

test('agrupación gramatical compartida por el buscador y el creador trimestral', async ({ page }) => {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await openBankFilters(bank, 'grammar');
  const family = bank.locator('.atl-filter-family[data-family="participle"]');
  if (await family.getAttribute('open') === null) await family.locator('summary').click();
  const picker = family.locator('.atl-grammar-section-picker');
  await picker.selectOption('presente');
  const absolute = family.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true });
  await absolute.check();
  await picker.selectOption('perfecto');
  await expect(absolute).toBeVisible();
  await expect(absolute).toBeChecked();
  await expect(family.locator('.atl-tag-option:visible').filter({ hasText: /de perfecto/i })).toHaveCount(3);
  await expect(family.locator('.atl-tag-option:visible').filter({ hasText: /de presente/i })).toHaveCount(0);
  await bank.getByRole('button', { name: 'Quitar filtro Ablativo absoluto' }).click();
  await picker.selectOption('');
  await expect(absolute).not.toBeChecked();
  await closeBankFilters(bank);
  await bank.getByRole('button', { name: 'Crear cuaderno por trimestres' }).click();
  const dialog = frame.locator('.quarterly-dialog');
  await dialog.getByText('Configuración avanzada', { exact: true }).click();
  await dialog.getByText('Roles gramaticales', { exact: true }).click();
  await expect(dialog.locator('.quarterly-concept')).toHaveCount(89);
  await dialog.getByText('Participios y ablativo absoluto', { exact: true }).click();
  const group = dialog.locator('.quarterly-catalogue > details').filter({ hasText: 'Participios y ablativo absoluto' });
  await group.locator('.atl-grammar-section-picker').selectOption('perfecto');
  await expect(group.locator('.quarterly-concept:visible')).toHaveCount(5);
  expect(await group.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
});

test('la búsqueda por construcción distingue agens de copiis congregatis en la PAU de 2006', async ({ page }) => {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await bank.getByRole('searchbox').fill('asedio de Sagunto');
  const card = cards(bank).filter({ hasText: /comienzo de la segunda guerra/i });
  await expect(card).toHaveCount(1, { timeout: 15000 });
  await openBankFilters(bank, 'grammar');
  const family = bank.locator('.atl-filter-family[data-family="participle"]');
  if (await family.getAttribute('open') === null) await family.locator('summary').click();
  await family.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true }).check();
  const present = family.locator('input[value="gram.ratified.morph.part.presente.activa"]');
  await present.check();
  await expect(bank.getByText(/Los rasgos combinados/)).toBeVisible();
  await expect(card).toHaveCount(0);
  await bank.locator('#atl-grammar-match').selectOption('text');
  await expect(card).toHaveCount(1);
  await bank.locator('#atl-grammar-match').selectOption('all');
  await present.uncheck();
  await family.locator('input[value="gram.ratified.morph.part.perfecto.pasiva"]').check();
  await expect(card).toHaveCount(1);
});

test('Examinator distingue los participios de la PAU de 2006 en el banco compartido', async ({page}) => {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await expect(frame.locator('body')).toHaveAttribute('data-scrinium-bank','ready', { timeout: 20000 });
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  const picker = exam.locator('.atl-exam-bank-picker');
  await picker.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill('asedio de Sagunto');
  const result = picker.locator('[data-source-id="pau.cv.2006.junio.b"]');
  await expect(result).toHaveCount(1);
  await picker.locator('.atl-exam-bank-grammar > summary').click();
  const family = picker.locator('[data-family="participle"]');
  await family.locator('summary').click();
  await family.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true }).check();
  await family.locator('input[value="gram.ratified.morph.part.presente.activa"]').check();
  await expect(result).toHaveCount(0);
  await picker.locator('#atl-grammar-match').selectOption('text');
  await expect(result).toHaveCount(1);
});

test('el filtro de reflexivos encuentra y resalta se en el pasaje de Milón', async ({page}) => {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await bank.getByRole('searchbox').fill('Milón planificó');
  await openBankFilters(bank, 'grammar');
  const drawer = bank.getByRole('dialog', { name: 'Filtros' });
  await drawer.getByRole('searchbox', {name:'Buscar etiquetas gramaticales'}).fill('sibi');
  const reflexive = drawer.getByRole('checkbox', {name:'Pronombre reflexivo', exact:true});
  await reflexive.check();
  await drawer.getByRole('checkbox', { name: /Resaltar construcciones/ }).check();
  await closeBankFilters(bank);
  await bank.getByRole('button', {name:/Abrir ficha de .*Milón planificó/i}).click();
  await expect(frame.locator('.atl-reader-latin mark')).toHaveText('se');
  await expect(frame.locator('.atl-bank-reader')).toContainText('reglas de forma y contexto');
});

test('Examinator encuentra a Milón por reflexivo y distingue el posesivo suus', async ({page}) => {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await expect(frame.locator('body')).toHaveAttribute('data-scrinium-bank','ready', { timeout: 20000 });
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  const picker = exam.locator('.atl-exam-bank-picker');
  await picker.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill('Milón planificó');
  const result = picker.locator('[data-source-id="pau.cv.2012.septiembre.b"]');
  await expect(result).toHaveCount(1);
  await picker.locator('.atl-exam-bank-grammar > summary').click();
  const search = picker.getByRole('searchbox',{name:'Buscar etiquetas gramaticales'});
  await search.fill('reflexivo');
  await picker.getByRole('checkbox', {name:'Pronombre reflexivo', exact:true}).check();
  await expect(result).toHaveCount(1);
  await search.fill('suus');
  await picker.getByRole('checkbox',{name:/Posesivo de tercera persona/}).check();
  await expect(result).toHaveCount(0);
});

test('cuarta fase · filtros por forma, recuento conjunto, exclusión y creador', async ({page}) => {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await bank.getByRole('searchbox').fill('asedio de Sagunto');
  const result = cards(bank).filter({hasText:/comienzo de la segunda guerra/i});
  await expect(result).toHaveCount(1, {timeout: 15000});
  await openBankFilters(bank,'grammar');
  async function family(id) {
    const group = bank.locator('.atl-filter-family[data-family="' + id + '"]');
    if (await group.getAttribute('open') === null) await group.locator('summary').click();
    return group;
  }
  const part = await family('participle');
  const time = part.getByLabel('Tiempo · Participio');
  const voice = part.getByLabel('Voz · Participio');
  const absolute = part.getByRole('checkbox',{name:'Ablativo absoluto',exact:true});
  await time.selectOption('presente');
  await expect(voice.locator('option[value=pasiva]')).toHaveJSProperty('disabled', true);
  await voice.selectOption('activa');
  const tally = absolute.locator('..').locator('.atl-tag-text-count');
  await expect(tally).toHaveText('0');
  await time.selectOption('perfecto');
  await voice.selectOption('pasiva');
  await expect(tally).toHaveText('1');
  await time.selectOption('');
  await voice.selectOption('');
  await part.getByRole('checkbox', {name:'Participio concertado',exact:true}).check();
  await part.getByRole('button',{name:'Excluir Ablativo absoluto',exact:true}).click();
  await expect(result).toHaveCount(0);
  await closeBankFilters(bank);
  await page.reload();
  await openBankFilters(bank,'grammar');
  await expect(part.getByRole('button',{name:'Excluir Ablativo absoluto',exact:true})).toHaveAttribute('aria-pressed','true');
  await bank.getByRole('button',{name:'Limpiar etiquetas'}).click();
  const finite = await family('finite');
  await finite.getByLabel('Tiempo o tema · Forma personal').selectOption('perfectum');
  await finite.getByLabel('Modo · Forma personal').selectOption('indicativo');
  await finite.getByLabel('Voz · Forma personal').selectOption('activa');
  await expect(result).toHaveCount(1);
  const sub = await family('subordinate');
  await sub.getByLabel('Tipo · Subordinada').selectOption('completiva');
  const nexus = sub.getByLabel('Nexo · Subordinada');
  await expect(nexus.locator('option[value=cum]')).toHaveJSProperty('disabled', true);
  await nexus.selectOption('ne');
  await expect(result).toHaveCount(0);
  await nexus.selectOption('ut');
  await expect(result).toHaveCount(1);
  await closeBankFilters(bank);
  await bank.getByRole('button', {name:'Crear cuaderno por trimestres'}).click();
  const wizard = frame.locator('.quarterly-dialog');
  const apply = wizard.getByRole('checkbox',{name:/Aplicar los filtros gramaticales/});
  await apply.check();
  await expect(apply).toBeChecked();
  await wizard.getByText('Configuración avanzada',{exact:true}).click();
  await wizard.getByText('Roles gramaticales',{exact:true}).click();
  await wizard.getByLabel('Voz · Forma personal').selectOption('pasiva');
  await expect(wizard.locator('.quarterly-catalogue > details').first().locator('.quarterly-concept:visible')).toHaveCount(4);
});
