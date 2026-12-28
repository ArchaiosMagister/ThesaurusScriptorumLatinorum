import { useSinglePanel } from './scrinium-ui.mjs';
import { expect, isolateBank, test } from './isolated-bank.mjs';
import { isolateAnalysis } from './isolated-analysis.mjs';
import { closeBankFilters, openActions, openBankFilters, openNotebookAdd, orderBank, openShellSettings } from './scrinium-ui.mjs';

const path = '/ThesaurusScriptorumLatinorum/';
const id = 'fixture.phase-two.pau';
const latin = 'Urbe capta omnes cives ad magnum forum festinaverunt et consulem salutaverunt.';
const partial = 'Omnes cives ad magnum forum festinaverunt et consulem ante noctem convenerunt.';
const other = 'Puella librum legit.';

test.beforeEach(({ context }) => isolateAnalysis(context));

function frames(page) {
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  return {
    notebook,
    bank: notebook.getByRole('region', { name: 'Banco de textos propios' }),
    exam: page.frameLocator('#panel-examinator iframe')
  };
}

async function seed(page, fixtureScope = '') {
  await page.goto(path);
  const { notebook, bank, exam } = frames(page);
  await bank.getByRole('searchbox').waitFor();
  await notebook.locator('html').evaluate(async (_, { id, latin, partial, other, fixtureScope }) => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { upsertText } = await import('../core/editor-operations.js');
    const { attachGrammarTags } = await import('../core/grammar-tags.js');
    const { fingerprintForMark } = await import('../core/edition-validation.js');
    const repo = new IndexedDbCorpusRepository();
    let { corpus, revision } = await repo.load();
    for (const [sourceId, title, passage, official] of [
      [id, 'Pasaje PAU', latin, true], ['fixture.variant', 'Pasaje paralelo', partial], ['fixture.other', 'Lectura breve', other]
    ]) {
      corpus = upsertText(corpus, {
        title, latin: passage, author: 'Auctor', work: 'Historiae', reference: fixtureScope ? fixtureScope + ' ' + title : title,
        ...(official && { selectividad: { year: 2026, community: 'Aragón', session: 'Ordinaria', model: 'Examen oficial' } })
      }, sourceId, '2026-10-01T10:00:00.000Z');
      if (official) corpus = attachGrammarTags(corpus, sourceId, ['gram.ablativo.absoluto']);
    }
    const exact = 'Urbe capta';
    corpus.texts.find(text => text.id === id).grammaticalSpans = [{
      id: 'span.fixture', startUtf16: 0, endUtf16: exact.length, exact, reviewRequired: false,
      textFingerprint: fingerprintForMark(latin, 0, exact.length), tagIds: ['gram.ablativo.absoluto']
    }];
    await repo.save(corpus, revision);
  }, { id, latin, partial, other, fixtureScope });
  await page.reload();
  await card(bank, 'Pasaje PAU').waitFor();
  return { notebook, bank, exam };
}

const card = (bank, title) => bank.getByRole('button', { name: 'Abrir ficha de «' + title + '»', exact: true });
const article = (bank, title) => card(bank, title).locator('xpath=ancestor::article[1]');

async function cardAction(bank, title, selector, label) {
  const row = article(bank, title);
  await openActions(row, selector);
  await row.getByRole('button', { name: label, exact: true }).click();
}

async function capture(page, testInfo, name) {
  if (!process.env.SCRINIUM_CAPTURE) return;
  await page.screenshot({ path: process.env.SCRINIUM_CAPTURE + '/' + name + '-' + testInfo.project.name + '.png', scale: 'css' });
}

test('favoritos, búsqueda habitual y evidencias verificadas conservan la ficha PAU', async ({ page, context }, testInfo) => {
  const { notebook, bank } = await seed(page);
  await useSinglePanel(page);
  const readSource = () => notebook.locator('html').evaluate(async (_, id) => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    return (await new IndexedDbCorpusRepository().load()).corpus.texts.find(text => text.id === id);
  }, id);
  const original = await readSource();
  const originalCard = await card(bank, 'Pasaje PAU').elementHandle();
  await article(bank, 'Pasaje PAU').locator('.atl-favorite-star').click();
  await card(bank, 'Pasaje PAU').click();
  await expect(notebook.locator('.modal .atl-bank-reader')).toBeVisible();
  expect(await card(bank, 'Pasaje PAU').evaluate((node, previous) => node === previous, originalCard)).toBe(true);
  await expect(article(bank, 'Pasaje PAU').getByRole('button', { name: 'Favorito · Ver historial' })).toBeAttached();
  await notebook.locator('.modal .atl-bank-reader').getByRole('button', { name: 'Ver usos anteriores' }).click();
  const history = notebook.locator('.atl-teacher-history');
  await history.getByRole('textbox', { name: 'Anotación privada' }).fill('Revisar el ablativo con el grupo.');
  await context.setOffline(true);
  await history.getByRole('button', { name: 'Guardar anotación' }).click();
  await expect(notebook.getByText('Anotación guardada.', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await notebook.locator('.modal:has(.atl-teacher-history) .xbtn').click();

  await bank.getByRole('searchbox').fill('Historiae');
  await orderBank(bank, bank.getByRole('combobox', { name: 'Ordenar textos del banco', includeHidden: true }), 'last-use');
  await openBankFilters(bank, 'characteristics', 'grammar');
  const drawer = bank.getByRole('dialog', { name: 'Filtros' });
  await drawer.getByRole('spinbutton', { name: 'Mínimo de palabras' }).fill('8');
  await drawer.getByRole('spinbutton', { name: 'Máximo de palabras' }).fill('15');
  await drawer.getByRole('checkbox', { name: 'Solo favoritos' }).check();
  await drawer.getByRole('searchbox').fill('ablativo absoluto');
  await drawer.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true }).check();
  await drawer.getByRole('checkbox', { name: /Resaltar construcciones/ }).check();
  await drawer.getByText('Búsquedas guardadas', { exact: true }).click();
  await drawer.getByRole('textbox', { name: 'Nombre de la búsqueda' }).fill('Ablativo para clase');
  await drawer.getByRole('button', { name: 'Guardar esta búsqueda' }).click();
  await closeBankFilters(bank);
  await expect(bank.locator('.atl-bank-card')).toHaveCount(1);

  await page.reload();
  await expect(bank.getByRole('searchbox')).toHaveValue('Historiae');
  await expect(bank.locator('.atl-bank-card')).toHaveCount(1);
  await card(bank, 'Pasaje PAU').click();
  await expect(notebook.locator('.atl-reader-latin mark')).toHaveText('Urbe capta');
  await expect(notebook.locator('.atl-private-note')).toContainText('Revisar el ablativo');
  await notebook.locator('.atl-reader-latin mark').evaluate(mark => mark.scrollIntoView({ block: 'center' }));
  await capture(page, testInfo, 'lectura');
  await notebook.locator('.modal:has(.atl-bank-reader) .xbtn').click();

  await openBankFilters(bank);
  await drawer.getByRole('button', { name: 'Limpiar filtros' }).click();
  await drawer.getByText('Búsquedas guardadas', { exact: true }).click();
  await drawer.getByRole('combobox', { name: 'Búsqueda guardada' }).selectOption({ label: 'Ablativo para clase' });
  await drawer.getByRole('button', { name: 'Recuperar' }).click();
  await expect(bank.locator('.atl-bank-card')).toHaveCount(1);
  await openBankFilters(bank);
  await drawer.getByText('Búsquedas guardadas', { exact: true }).click();
  await drawer.getByRole('combobox', { name: 'Búsqueda guardada' }).selectOption({ label: 'Ablativo para clase' });
  page.once('dialog', dialog => dialog.accept());
  await drawer.getByRole('button', { name: 'Eliminar búsqueda' }).click();
  await expect(drawer.getByRole('option', { name: 'Ablativo para clase' })).toHaveCount(0);
  expect(await readSource()).toEqual(original);
});

test('exámenes preparados y realizados permiten avisar por coincidencia exacta y parcial y corregir el registro', async ({ page }, testInfo) => {
  const { notebook, bank, exam } = await seed(page);
  await cardAction(bank, 'Pasaje PAU', 'atl-card-use', 'Usar como examen');
  await expect(exam.locator('[data-k="texto"]')).toHaveValue(latin, { timeout: 15000 });
  if (!await exam.locator('#btnAcademicHistory').isVisible()) await exam.locator('#btnMobileMenu').click();
  await exam.locator('#btnAcademicHistory').click();
  const form = exam.locator('.atl-teacher-usage-form');
  await expect(form.getByLabel('Tipo de uso')).toHaveValue('partial');
  await form.getByLabel('Estado', {exact:true}).selectOption('prepared');
  await expect(form.getByRole('textbox', { name: 'Curso académico' })).toHaveValue(/^\d{4}-\d{4}$/);
  await form.getByLabel('Nivel educativo').selectOption('latin-ii');
  await form.getByLabel('Evaluación').selectOption('1');
  await exam.getByRole('button', { name: 'Guardar registro' }).click();
  await expect(form).toBeHidden();
  if (!await exam.locator('#btnAcademicHistory').isVisible()) await exam.locator('#btnMobileMenu').click();
  await exam.locator('#btnAcademicHistory').click();
  await form.getByLabel('Estado',{exact:true}).selectOption('held');
  await expect(form.getByLabel('Nivel educativo')).toHaveValue('latin-ii');
  await form.getByLabel('Fecha del examen (opcional)').fill('2026-11-19');
  await exam.getByRole('button', { name: 'Guardar registro' }).click();
  await expect(form).toBeHidden();
  const keys=await page.evaluate(async()=>{
    const {teacherRecordsOf}=await import('./teacher-records.js');
    const records=teacherRecordsOf('exam');
    return {prepared:records.find(([,row])=>row.status==='prepared')[0],
      held:records.find(([,row])=>row.status==='held')[0]};
  });
  await page.getByRole('tab',{name:'Historial'}).click();
  const panel=page.locator('#panel-historial'),state=panel.getByRole('combobox',{name:'Estado',exact:true});
  const prepared=panel.locator('[data-record-key="'+keys.prepared+'"]');
  const held=panel.locator('[data-record-key="'+keys.held+'"]');
  await state.selectOption('used');
  await expect(held).toBeVisible();
  await state.selectOption('pending');
  await expect(panel.locator('.history-card,.history-document')).toHaveCount(0);
  await state.selectOption('');
  const grouped=panel.locator('.history-document');
  await grouped.locator(':scope > details > summary').click();
  await expect(prepared).toContainText('Preparación completada');
  await expect(held).toBeVisible();
  await page.getByRole('tab',{name:'Examinator'}).click();
  await exam.locator('html').evaluate(() => window.M.loadExam(window.M.newExam()));

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await cardAction(bank, 'Pasaje paralelo', 'atl-card-use', 'Usar como examen');
  await expect(exam.getByText(/Coincidencia parcial · examen «Pasaje PAU».*Realizado/)).toBeVisible();
  await capture(page, testInfo, 'aviso');
  await exam.getByRole('button', { name: 'Volver', exact: true }).click();
  await expect(exam.locator('[data-k="texto"]')).toHaveValue('');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  await exam.getByRole('button', { name: /^Pasaje PAU / }).click();
  await expect(exam.getByText(/Coincidencia exacta · examen «Pasaje PAU».*Preparado/)).toBeVisible();
  await exam.getByRole('button', { name: 'Usar de todos modos' }).click();
  await expect(exam.locator('[data-k="texto"]')).toHaveValue(latin, { timeout: 15000 });

  const textBox = exam.locator('[data-k="texto"]');
  await textBox.evaluate((field, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', value);
    field.setSelectionRange(0, field.value.length);
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, partial);
  await expect(exam.getByText(/Coincidencia parcial · examen «Pasaje PAU».*Realizado/)).toBeVisible();
  await exam.getByRole('button', { name: 'Volver', exact: true }).click();
  await expect(textBox).toHaveValue(latin);

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await cardAction(bank, 'Pasaje PAU', 'atl-card-more', 'Ver usos anteriores');
  const history = notebook.locator('.atl-teacher-history');
  await history.locator('li').filter({ hasText: 'Realizado' }).getByRole('button', { name: 'Gestionar registro' }).click();
  await notebook.getByLabel('Tipo de examen').selectOption('final');
  await notebook.getByRole('button', { name: 'Guardar registro' }).click();
  await expect(history).toContainText('Final');
  await history.locator('li').filter({ hasText: 'Preparado' }).getByRole('button', { name: 'Gestionar registro' }).click();
  page.once('dialog', dialog => dialog.accept());
  await notebook.getByRole('button', { name: 'Eliminar registro' }).click();
  await expect(history).not.toContainText('Preparado');
  await expect(history).toContainText('Realizado');
});

test('las reservas excluyen pasajes y el historial de un cuaderno entregado sobrevive a su eliminación', async ({ page }, testInfo) => {
  const { notebook, bank, exam } = await seed(page);
  await useSinglePanel(page);
  await cardAction(bank, 'Pasaje PAU', 'atl-card-more', 'Ver usos anteriores');
  const history = notebook.locator('.atl-teacher-history');
  await history.getByRole('button', { name: 'Reservar para examen' }).click();
  await expect(history).toContainText('Reserva activa');
  await notebook.locator('.modal:has(.atl-teacher-history) .xbtn').click();
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  page.once('dialog', dialog => dialog.accept('Cuaderno de otoño'));
  await notebook.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await openNotebookAdd(notebook);
  await notebook.getByRole('button', { name: 'Texto del banco' }).click();
  const picker = notebook.locator('.original-bank-picker');
  await expect(picker).toContainText('2 textos reservados para examen');
  await expect(picker).not.toContainText('Pasaje PAU');
  await notebook.locator('.modal:has(.original-bank-picker) .xbtn').click();

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await cardAction(bank, 'Pasaje PAU', 'atl-card-more', 'Ver usos anteriores');
  page.once('dialog', dialog => dialog.accept());
  await history.getByRole('button', { name: 'Finalizar reserva' }).click();
  await expect(history).toContainText('Reserva finalizada');
  await notebook.locator('.modal:has(.atl-teacher-history) .xbtn').click();
  await cardAction(bank, 'Pasaje PAU', 'atl-card-use', 'Usar para cuaderno');
  await notebook.getByRole('dialog', { name: 'Usar para cuaderno' }).getByRole('button', { name: 'Añadir', exact: true }).click();
  await notebook.locator('#btnOpen').click();
  const book = notebook.locator('article.cuaderno-home-card').filter({ hasText: 'Cuaderno de otoño' });
  await openActions(book, 'atl-notebook-actions');
  await book.getByRole('button', { name: 'Renombrar y editar datos' }).click();
  const form = notebook.locator('.atl-notebook-metadata-form');
  await form.getByLabel('Curso', { exact: true }).fill('Latín II');
  await form.getByRole('textbox', { name: 'Curso académico' }).fill('2026-2027');
  await form.getByLabel('Evaluación').selectOption('1');
  await form.getByLabel('Estado').selectOption('delivered');
  await notebook.getByRole('button', { name: 'Guardar datos' }).click();
  await expect(book).toContainText('Entregado');
  await capture(page, testInfo, 'cuadernos');

  // Change the live document before correcting the previous delivery.
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await cardAction(bank, 'Lectura breve', 'atl-card-use', 'Usar para cuaderno');
  await notebook.getByRole('dialog', { name: 'Usar para cuaderno' }).getByRole('button', { name: 'Añadir', exact: true }).click();
  await notebook.locator('#btnOpen').click();
  await openActions(book, 'atl-notebook-actions');
  await book.getByRole('button', { name: 'Renombrar y editar datos' }).click();
  await form.getByLabel('Evaluación').selectOption('2');
  await notebook.getByRole('button', { name: 'Guardar datos' }).click();
  await expect(book).toContainText('Segunda');
  const currentUses = await notebook.locator('html').evaluate(async (_, latin) => {
    const { loadUsageIndex } = await import('../../shared/text-usage.js');
    return (await loadUsageIndex()).filter(entry => entry.latin === latin && entry.document.title === 'Cuaderno de otoño')
      .map(entry => entry.document.status);
  }, other);
  expect(currentUses).toEqual(['draft']);

  await openActions(book, 'atl-notebook-actions');
  page.once('dialog', dialog => dialog.accept());
  await book.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(book).toHaveCount(0);

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await openBankFilters(bank, 'origin');
  const drawer = bank.getByRole('dialog', { name: 'Filtros' });
  await drawer.getByRole('checkbox', { name: 'Preparar examen' }).check();
  await drawer.getByRole('textbox', { name: 'Curso académico' }).fill('2026-2027');
  await drawer.getByRole('combobox', { name: 'Nivel educativo' }).selectOption('latin-ii');
  await closeBankFilters(bank);
  await expect(card(bank, 'Lectura breve')).toBeVisible();
  await expect(card(bank, 'Pasaje PAU')).toHaveCount(0);
  await expect(card(bank, 'Pasaje paralelo')).toHaveCount(0);
  await openBankFilters(bank, 'origin');
  await drawer.getByRole('checkbox', { name: 'Excluir textos de cuadernos' }).uncheck();
  await drawer.getByRole('checkbox', { name: 'Excluir textos de exámenes' }).scrollIntoViewIfNeeded();
  await capture(page, testInfo, 'filtros');
  await closeBankFilters(bank);
  await cardAction(bank, 'Pasaje paralelo', 'atl-card-use', 'Usar como examen');
  await expect(exam.getByRole('listitem').filter({ hasText: /Coincidencia parcial · cuaderno «Cuaderno de otoño».*Entregado.*Segunda evaluación.*Mismo curso académico y nivel/ }))
    .toBeVisible({ timeout: 15000 });
  await exam.getByRole('button', { name: 'Volver', exact: true }).click();
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await card(bank, 'Pasaje paralelo').click();
  await notebook.locator('.modal .atl-bank-reader').getByRole('button', { name: 'Ver usos anteriores' }).click();
  await history.getByRole('button', { name: 'Registrar uso en examen' }).click();
  const registration = notebook.locator('.atl-teacher-usage-form');
  await expect(registration).toContainText('Coincidencia parcial · Cuaderno de otoño');
  await registration.getByLabel('Curso académico').fill('2026-2027');
  await registration.getByLabel('Nivel educativo').selectOption('latin-ii');
  await registration.getByLabel('Evaluación').selectOption('2');
  await registration.getByLabel('Tipo de examen').selectOption('final');
  await notebook.getByRole('button', { name: 'Guardar registro' }).click();
  await expect(notebook.getByText('Registro docente guardado.', { exact: true })).toBeVisible();
});

test('el banco recupera el desplazamiento aunque el orden dependa del historial', async ({ context, page }) => {
  await context.addInitScript(() => { history.scrollRestoration = 'manual'; });
  const { notebook, bank } = await seed(page);
  await useSinglePanel(page);
  await notebook.locator('html').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { upsertText } = await import('../core/editor-operations.js');
    const repo = new IndexedDbCorpusRepository();
    let { corpus, revision } = await repo.load();
    for (let i = 0; i < 36; i++) {
      corpus = upsertText(corpus, { title: 'Fila ' + i, latin: 'Puella legit ' + i + '.',
        author: 'Auctor', work: 'Historiae', reference: 'Fila ' + i },
      'fixture.scroll.' + i, '2026-10-01T10:00:00.000Z');
    }
    await repo.save(corpus, revision);
  });
  await page.reload();
  await orderBank(bank, bank.getByRole('combobox', { name: 'Ordenar textos del banco', includeHidden: true }), 'last-use');
  await bank.locator('.atl-bank-card').nth(30).scrollIntoViewIfNeeded();
  const scroll = () => notebook.locator('html').evaluate(() => window.scrollY + document.getElementById('editor').scrollTop);
  // Aislar el desplazamiento restaurado por Scrinium del anclaje automático
  // de Chromium cuando cambia la altura de las filas durante la carga.
  await page.addInitScript(() => {
    if (window === window.top || !CSS.supports('overflow-anchor', 'none')) return;
    const timer = setInterval(() => {
      const editor = document.getElementById('editor');
      if (!editor) return;
      editor.style.overflowAnchor = 'none';
      clearInterval(timer);
    });
    setTimeout(() => clearInterval(timer), 15000);
  });
  const position = await scroll();
  expect(position).toBeGreaterThan(100);
  await page.reload();
  await expect(bank.locator('.atl-bank-card').nth(30)).toBeVisible();
  await expect.poll(scroll).toBeCloseTo(position, -1);
});

async function connectTestDropbox(context, files, revision) {
  await context.exposeBinding('teacherDropbox', (_source, route, path, body) => {
    const row = files.get(path);
    const json = (value, status = 200) => ({ status, body: JSON.stringify(value) });
    if (route === 'token') return json({ access_token: 'prueba', expires_in: 3600 });
    if (route === 'get_metadata') return row ? json({ '.tag': 'file', rev: row.rev }) : json({}, 409);
    if (route === 'download') return row ? { status: 200, body: row.body,
      headers: { 'Dropbox-API-Result': JSON.stringify({ rev: row.rev }) } } : json({ error: { path: { '.tag': 'not_found' } } }, 409);
    const rev = 'rev-' + ++revision.value;
    files.set(path, { rev, body });
    return json({ rev });
  });
  await context.addInitScript(() => {
    if (window.top !== window) return;
    if (!localStorage.getItem('atl-v1:dropbox:connection')) {
      localStorage.setItem('atl-v1:dropbox:connection', JSON.stringify({
        id: 'conexion-prueba', refresh: 'prueba', account: 'docente', appKey: 'scrinium'
      }));
      localStorage.setItem('atl-v1:dropbox:auto', 'false');
    }
    const original = window.fetch.bind(window);
    window.fetch = async (input, options) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (!['api.dropboxapi.com', 'content.dropboxapi.com'].includes(url.hostname)) return original(input, options);
      const route = url.pathname.split('/').at(-1);
      const arg = options.headers?.['Dropbox-API-Arg'] ?? (route === 'get_metadata' ? options.body : '{}');
      const body = options.body instanceof Blob ? await options.body.text() : '';
      const response = await window.teacherDropbox(route, JSON.parse(arg).path, body);
      return new Response(response.body, response);
    };
  });
}

test('el filtro de usos del banco se actualiza al confirmar una realización, no al archivar', { tag: '@banco-docente' }, async ({ page }) => {
  const { bank } = await seed(page);
  await openBankFilters(bank, 'origin');
  await bank.getByRole('combobox', { name: 'Filtrar textos por uso' }).selectOption('used');
  await closeBankFilters(bank);
  await expect(bank.locator('.cuaderno-bank-result-count')).toContainText('Mostrando 0');
  const archived = await page.evaluate(async ({ id, latin }) => {
    const { recordExam, loadUsageIndex, isRecordedUse } = await import('./modulos/shared/text-usage.js');
    await recordExam('fixture.exam.live', 'Examen archivado', {
      texto: latin, atlBankSource: { id }
    });
    return (await loadUsageIndex()).filter(row=>row.document.id==='fixture.exam.live').map(isRecordedUse);
  }, { id, latin });
  expect(archived).toEqual([false]);
  await expect(card(bank, 'Pasaje PAU')).toHaveCount(0);
  await page.evaluate(async ({id,latin})=>{
    const { putTeacherRecord, teacherKey } = await import('./teacher-records.js');
    const { notifyUsageChange } = await import('./modulos/shared/text-usage.js');
    putTeacherRecord(teacherKey('exam','fixture.exam.realization'),{
      title:'Examen realizado',documentId:'fixture.exam.live',type:'partial',status:'held',
      year:'2026-2027',level:'latin-ii',evaluation:'1',date:'2026-12-10',recordedAt:'2026-12-10T10:00:00.000Z',
      passages:[{latin,sourceId:id}]
    });
    notifyUsageChange();
  },{id,latin});
  await expect(card(bank, 'Pasaje PAU')).toBeVisible();
  const indicator = article(bank,'Pasaje PAU').getByRole('button',{name:'Usado · Examen realizado'});
  await expect(indicator).toHaveAttribute('title','Examen realizado — Examen parcial · Primer trimestre · Latín II · 2026-2027');
  await indicator.click();
  await expect(frames(page).notebook.locator('.atl-usage-summary li > div')).toHaveText(['Examen parcial · Primer trimestre · Latín II · 2026-2027']);
});

test('los registros viajan por Dropbox entre dos perfiles y se restauran desde una copia integral', async ({ context, page, browser }) => {
  const files = new Map(), revision = { value: 0 };
  await connectTestDropbox(context, files, revision);
  await seed(page);
  const claims = await page.evaluate(async ({ id, latin }) => {
    const t = await import('./teacher-records.js');
    t.putTeacherRecord(t.teacherKey('profile', id), { title: 'Pasaje PAU', favorite: true, note: 'Privada' });
    t.putTeacherRecord(t.teacherKey('reservation', 'device-1'), { title: 'Pasaje PAU', latin, sourceId: id,
      recordedAt: '2026-12-01T10:00:00.000Z' });
    const usage = { year: '2026-2027', level: 'latin-ii', evaluation: '1', recordedAt: '2026-12-01T10:00:00.000Z',
      passages: [{ latin, sourceId: id }] };
    t.putTeacherRecord(t.teacherKey('exam', 'exam-1'), { ...usage, title: 'Examen de otoño', documentId: 'exam-1',
      status: 'held', type: 'partial', date: '2026-11-19' });
    t.putTeacherRecord(t.teacherKey('notebook', 'notebook-1'), { ...usage, title: 'Cuaderno entregado',
      documentId: 'notebook-1', status: 'delivered' });
    return t.localTeacherRecords();
  }, { id, latin });
  const sync = async target => {
    const button = target.locator('#app-dropbox-sync');
    await expect(button).toBeEnabled({ timeout: 15000 });
    await button.evaluate(control => control.click());
  };
  const synced = target => expect(target.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.', {timeout:30000});
  const syncAndReload = (target, action) => Promise.all([
    target.waitForEvent('framenavigated', { predicate: frame => frame === target.mainFrame(), timeout: 45000 }),
    action()
  ]);
  await sync(page);
  await synced(page);
  await expect.poll(() => {
    const data = files.get('/thesaurus-sync-v1.json');
    return data && JSON.parse(data.body).data.teacher;
  }).toEqual(claims);

  const device2 = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await isolateBank(device2);
    await connectTestDropbox(device2, files, revision);
    const second = await device2.newPage();
    await second.goto(new URL(path, page.url()).href);
    await expect(frames(second).bank.getByRole('searchbox')).toBeVisible();
    // A brand-new profile and a profile with a lost checkpoint cannot be
    // distinguished solely from absence of records. Require a deliberate
    // choice for every one-sided teacher record before writing anything.
    const beforeRevision = revision.value;
    await sync(second);
    const conflict = second.locator('#dropbox-conflict');
    const remote = second.locator('#dropbox-keep-remote');
    for (let i=0; i<claims.length; i++) {
      await expect(conflict).toBeVisible();
      await expect(second.locator('#dropbox-conflict-detail')).toContainText('No se puede distinguir un alta de una reaparición');
      await expect(remote).toBeEnabled();
      expect(await second.evaluate(async () => (await import('./teacher-records.js')).localTeacherRecords())).toEqual([]);
      expect(revision.value).toBe(beforeRevision);
      if (i===claims.length-1) await syncAndReload(second, () => remote.click());
      else {
        await remote.click();
        await expect(remote).toBeEnabled();
      }
    }
    await synced(second);
    await expect(frames(second).bank.getByRole('searchbox')).toBeVisible();
    expect(await second.evaluate(async () => (await import('./teacher-records.js')).localTeacherRecords())).toEqual(claims);

    const editorUrl = second.url();
    const backupFixture = new URL('./acceptance-blank', editorUrl).href;
    await device2.route(backupFixture, route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>Comprobación de copia integral</title>'
    }));
    // This direct API call loads no editor while the backup is applied.
    await second.goto(backupFixture);
    const copied = await second.evaluate(async () => {
      const backup = await import('./backup-store.js');
      const teacher = await import('./teacher-records.js');
      const integral = await backup.captureBackup({ track: false });
      for (const [key] of teacher.localTeacherRecords()) localStorage.removeItem(key);
      const payload = await backup.readBackupFile(JSON.stringify(integral));
      await backup.restoreExact(payload, await backup.previewExactRestore(payload));
      return teacher.localTeacherRecords();
    });
    expect(copied).toEqual(claims);
    // The real recovery action reloads the editors after replacing their data.
    await second.goto(editorUrl);
    await expect(frames(second).bank.getByRole('searchbox')).toBeVisible();

    const profileKey = claims.find(([key]) => key.includes(':profile:'))[0];
    const annotate = (target, key, note) => target.evaluate(async ({ key, note }) => {
      const t = await import('./teacher-records.js');
      t.putTeacherRecord(key, { ...t.readTeacherRecord(key), note });
    }, { key, note });
    await annotate(page, profileKey, 'Modificación local');
    await annotate(second, profileKey, 'Modificación remota');
    await sync(second);
    await synced(second);
    await expect.poll(() => JSON.parse(files.get('/thesaurus-sync-v1.json').body).data.teacher
      .find(([key]) => key === profileKey)[1].note).toBe('Modificación remota');
    await sync(page);
    await expect(page.locator('#dropbox-conflict')).toBeVisible();
    await expect(page.locator('#dropbox-conflict-detail')).toHaveText(
      'El registro docente «Pasaje PAU» cambió o se eliminó en ambos dispositivos.');
    await syncAndReload(page, () => page.locator('#dropbox-keep-remote').click());
    await synced(page);
    await expect(frames(page).bank.getByRole('searchbox')).toBeVisible();
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).note, profileKey)).toBe('Modificación remota');

    await page.evaluate(async key => {
      const teacher = await import('./teacher-records.js');
      const { removeSyncState } = await import('./recovery-history.js');
      const connection = JSON.parse(localStorage.getItem('atl-v1:dropbox:connection'));
      await removeSyncState('checkpoint:' + connection.appKey + ':' + connection.account);
      teacher.withdrawTeacherRecord(key, teacher.readTeacherRecord(key));
    }, profileKey);
    await sync(page);
    await synced(page);
    await expect.poll(() => JSON.parse(files.get('/thesaurus-sync-v1.json').body).data.teacher
      .some(([key]) => key === profileKey)).toBe(false);
    expect(JSON.parse(files.get('/thesaurus-withdrawals-v1.json').body).rows.teacher).toContain(profileKey);

    const reservationKey = claims.find(([key]) => key.includes(':reservation:'))[0];
    const preparationReviewPrefix = 'atl-v1:cuaderno-banco-review-v1:revision-en-preparacion-';
    const reviewKey = 'atl-v1:cuaderno-banco-review-v1:revision-independiente:' + 'b'.repeat(64);
    const laterReviewKey = 'atl-v1:cuaderno-banco-review-v1:revision-tardia:' + 'c'.repeat(64);
    await second.evaluate(async ({ key, preparationReviewPrefix, reviewKey, laterReviewKey }) => {
      const { putTeacherRecord, readTeacherRecord } = await import('./teacher-records.js');
      const { readSyncState } = await import('./recovery-history.js');
      const status = document.getElementById('dropbox-status');
      let writes = 0;
      let preparing = false;
      let preparedReviews = 0;
      const readItem = Storage.prototype.getItem;
      Storage.prototype.getItem = function(name) {
        const value = readItem.call(this, name);
        if (preparing && this === localStorage && name === key && preparedReviews < 8) {
          const independent = preparationReviewPrefix + ++preparedReviews + ':' + 'e'.repeat(64);
          queueMicrotask(() => localStorage.setItem(independent,
            JSON.stringify({ rejected: ['revision-en-preparacion'], corrected: [], pending: [], version: 1 })));
        }
        return value;
      };
      new MutationObserver(() => {
        if (status.textContent !== 'Aplicando cambios de Dropbox…') return;
        // A different local writer can still finish as the active editor pauses.
        putTeacherRecord(key, { ...readTeacherRecord(key), title: 'Reserva corregida ' + ++writes });
        preparing = true;
      }).observe(status, { childList: true });
      const fetchBefore = window.fetch;
      window.fetch = async (input, options) => {
        const response = await fetchBefore(input, options);
        const url = new URL(input instanceof Request ? input.url : input, location.href);
        const arg = options?.headers?.['Dropbox-API-Arg'];
        if (url.hostname === 'content.dropboxapi.com' && url.pathname.endsWith('/download') &&
            arg && JSON.parse(arg).path === '/thesaurus-sync-v1.json' && localStorage.getItem(reviewKey) === null &&
            await readSyncState('checkpoint-pending:scrinium:docente')) {
          localStorage.setItem(reviewKey, JSON.stringify({ rejected: ['decision-local'], corrected: [], pending: [], version: 1 }));
          const getItem = Storage.prototype.getItem;
          Storage.prototype.getItem = function(name) {
            const value = getItem.call(this, name);
            if (this === localStorage && name === reviewKey) {
              Storage.prototype.getItem = getItem;
              // Finish another review after this synchronization has read its snapshot.
              queueMicrotask(() => localStorage.setItem(laterReviewKey,
                JSON.stringify({ rejected: ['decision-tardia'], corrected: [], pending: [], version: 1 })));
            }
            return value;
          };
        }
        return response;
      };
    }, { key: reservationKey, preparationReviewPrefix, reviewKey, laterReviewKey });
    await syncAndReload(second, () => sync(second));
    await synced(second);
    expect(await second.evaluate(key => localStorage.getItem(key), profileKey)).toBeNull();
    expect(await second.evaluate(key => JSON.parse(localStorage.getItem(key)).title, reservationKey)).toBe('Reserva corregida 1');
    expect(JSON.parse(files.get('/thesaurus-sync-v1.json').body).data.teacher
      .find(([key]) => key === reservationKey)[1].title).toBe('Reserva corregida 1');
    expect(await second.evaluate(key => JSON.parse(localStorage.getItem(key)).rejected, reviewKey)).toEqual(['decision-local']);
    expect(await second.evaluate(key => JSON.parse(localStorage.getItem(key)).rejected, laterReviewKey)).toEqual(['decision-tardia']);
    expect(await second.evaluate(prefix => Object.keys(localStorage).filter(key => key.startsWith(prefix)).length,
      preparationReviewPrefix)).toBeGreaterThan(0);
  } finally { await device2.close(); }
});

test('las posibles variantes conservan su categoría y los usos históricos sin curso se excluyen por defecto', async ({ page }) => {
  const { notebook, bank } = await seed(page);
  const hits = await notebook.locator('html').evaluate(async () => {
    const { findTextUses, indexTextUses } = await import('../../shared/text-usage.js');
    const original = 'Iam legati montes altos transierant subito deinde lucem primam procul viderunt omnes.';
    const variant = 'Iam legati montes altos transierant vesperi deinde lucem primam procul viderunt omnes.';
    const entry = { latin: original, document: { type: 'histórico', id: 'legacy', title: 'Histórico' } };
    return [findTextUses([entry], { latin: variant }), indexTextUses([entry])({ latin: variant })]
      .map(rows => rows.map(({ possible, kind }) => ({ possible, kind })));
  });
  expect(hits).toEqual([[{ possible: true, kind: 'Posible variante textual' }],
    [{ possible: true, kind: 'Posible variante textual' }]]);
  await notebook.locator('html').evaluate(async (_, id) => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const repo = new IndexedDbCorpusRepository();
    const { corpus, revision } = await repo.load();
    corpus.notebooks.push({ id: 'legacy.fixture', title: 'Cuaderno anterior', textIds: [id] });
    await repo.save(corpus, revision);
  }, id);
  await page.reload();
  await openBankFilters(bank, 'origin');
  const drawer = bank.getByRole('dialog', { name: 'Filtros' });
  await drawer.getByRole('checkbox', { name: 'Preparar examen' }).check();
  await drawer.getByRole('combobox', { name: 'Nivel educativo' }).selectOption('latin-ii');
  const unknown = drawer.getByRole('checkbox', { name: 'Excluir también usos con datos académicos desconocidos' });
  await expect(unknown).toBeChecked();
  await closeBankFilters(bank);
  await expect(card(bank, 'Lectura breve')).toBeVisible();
  await expect(card(bank, 'Pasaje PAU')).toHaveCount(0);
  await openBankFilters(bank, 'origin');
  await unknown.uncheck();
  await closeBankFilters(bank);
  await expect(card(bank, 'Pasaje PAU')).toBeVisible();
});

test('la revisión pendiente bloquea el archivo, Word, PDF y el registro académico', async ({ page }) => {
  const { exam } = await seed(page);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  await expect(exam.locator('[data-k="texto"]')).toBeVisible();
  const status = await exam.locator('html').evaluate(async (_, latin) => {
    const t = await import('../../teacher-records.js');
    const row = { year: '2026-2027', level: 'latin-ii', evaluation: '1', recordedAt: '2026-12-01T10:00:00.000Z',
      title: 'Examen anterior', documentId: 'earlier', status: 'held', type: 'final', date: '', passages: [{ latin }] };
    t.putTeacherRecord(t.teacherKey('exam', 'earlier'), row);
    let saves = 0, pdfs = 0, analyses = 0;
    window.api.saveFile = async () => { saves++; };
    window.api.makePdf = async () => { pdfs++; };
    window.M.ensureAnalyzed = async () => { analyses++; };
    const field = document.querySelector('[data-k="texto"]');
    field.focus();
    field.value = latin;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    for (const id of ['btnSave', 'btnPdf', 'btnDocx', 'btnAcademicHistory']) document.getElementById(id).click();
    await new Promise(resolve => setTimeout(resolve, 50));
    return { saves, pdfs, analyses, pending: window.M.atlReusePending(), records: t.teacherRecordsOf('exam').length };
  }, latin);
  expect(status).toEqual({ saves: 0, pdfs: 0, analyses: 0, pending: true, records: 1 });
  await expect(exam.getByText(/Coincidencia exacta · examen «Examen anterior»/)).toBeVisible();
  await exam.getByRole('button', { name: 'Volver', exact: true }).click();
  await expect(exam.locator('[data-k="texto"]')).toHaveValue('');
});

test('una corrección de entrega conserva la instantánea y una nueva entrega conserva ambas versiones', async ({ page }) => {
  const { notebook, bank } = await seed(page);
  const outcome = await notebook.locator('html').evaluate(async (_, { id, latin, partial, other }) => {
    const t = await import('../../../teacher-records.js');
    const at = '2026-12-01T10:00:00.000Z';
    const make = ({ level = 'Latín II', year = '2026-2027', evaluation = '1', values = [latin, other] } = {}) => ({
      id: 'fictional-book', title: 'Cuaderno de otoño', notebookCourse: level, academicYear: year,
      academicEvaluation: evaluation, academicStatus: 'delivered',
      placements: values.map(text => ({ source: { sourceId: id }, text: { latin: text } }))
    });
    t.putTeacherRecord(...t.planNotebookDelivery(make(), [], false, at));
    const updated = make({ level: 'Latín I', year: '2025-2026', evaluation: '2', values: [partial] });
    const correction = t.planNotebookDelivery(updated, t.teacherRecordsOf('notebook'), false, at);
    t.putTeacherRecord(...correction);
    const fresh = t.planNotebookDelivery(updated, t.teacherRecordsOf('notebook'), true, '2026-12-02T10:00:00.000Z');
    t.putTeacherRecord(...fresh);
    return { first: correction[1], latest: fresh[1], repeated: t.planNotebookDelivery(updated, t.teacherRecordsOf('notebook'), true, at) };
  }, { id, latin, partial, other });
  expect(outcome.first).toMatchObject({ year: '2025-2026', level: 'latin-i', evaluation: '2',
    passages: [{ latin }, { latin: other }] });
  expect(outcome.latest.passages).toMatchObject([{ latin: partial }]);
  expect(outcome.repeated).toBeNull();
  await page.reload();
  const indicator = article(bank, 'Pasaje PAU').getByRole('button', { name: 'Usado · Cuaderno de otoño' });
  await indicator.click();
  await expect(notebook.locator('.atl-usage-summary strong')).toHaveText(['Cuaderno de otoño']);
  await expect(notebook.locator('.atl-usage-summary li > div')).toHaveText(['Cuaderno · Segundo trimestre · Latín I · 2025-2026']);
  await notebook.locator('.modal').getByRole('button',{name:'Cerrar',exact:true}).last().click();
  await cardAction(bank, 'Pasaje PAU', 'atl-card-more', 'Ver usos anteriores');
  const history = notebook.locator('.atl-teacher-history');
  await expect(history).toContainText('2025-2026 · Latín I · Segunda evaluación');
  await expect(history).toContainText('Coincidencia exacta');
  await expect(history).toContainText('Coincidencia parcial');
});

test('la tarjeta permite reservar, filtrar y finalizar una reserva', async ({ page }) => {
  const { bank } = await seed(page);
  await cardAction(bank, 'Pasaje PAU', 'atl-card-more', 'Reservar para examen');
  await expect(article(bank, 'Pasaje PAU').getByRole('button', { name: 'Reserva activa · Ver historial' })).toBeVisible();
  await openBankFilters(bank, 'characteristics');
  await bank.getByRole('checkbox', { name: 'Solo reservas activas' }).check();
  await closeBankFilters(bank);
  await expect(card(bank, 'Lectura breve')).toHaveCount(0);
  await cardAction(bank, 'Pasaje PAU', 'atl-card-more', 'Finalizar reserva');
  await expect(card(bank, 'Pasaje PAU')).toHaveCount(0);
});

test('una copia anterior no borra registros que aún no podía contener y una cuota agotada conserva el original', async ({ page }) => {
  await seed(page);
  const result = await page.evaluate(async () => {
    const backup = await import('./backup-store.js');
    const t = await import('./teacher-records.js');
    const { format, exportedAt, ancestors, contentHash, payload } = await backup.captureBackup({ track: false });
    const signed = { exportedAt, ancestors, contentHash, payload };
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(signed)));
    const sha256 = Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
    const older = await backup.readBackupFile(JSON.stringify({ format, version: 2, ...signed, sha256 }));
    const key = t.teacherKey('profile', 'persistent');
    const initial = { title: 'Perfil', note: 'Anotación conservada', favorite: true };
    t.putTeacherRecord(key, initial);
    await backup.restoreExact(older, await backup.previewExactRestore(older));
    const nativeWrite = Storage.prototype.setItem;
    let message;
    try {
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException('Cuota', 'QuotaExceededError');
        return nativeWrite.call(this, name, value);
      };
      t.putTeacherRecord(key, { ...initial, note: 'Nueva anotación' });
    } catch (error) { message = error.message; }
    finally { Storage.prototype.setItem = nativeWrite; }
    return { row: t.readTeacherRecord(key), message };
  });
  expect(result).toEqual({
    row: { title: 'Perfil', note: 'Anotación conservada', favorite: true },
    message: 'No hay espacio para guardar el registro docente. Los registros anteriores se conservan.'
  });
});


test('Examinator previsualiza el pasaje completo y registra A y B por separado sin modificar el banco', { tag: '@banco-docente' }, async ({ page }) => {
  const { notebook, exam } = await seed(page);
  const sourceId = 'fixture.long-usage';
  const full = 'Caesar milites in castra reduxit atque pontem refici iussit. Prima luce legiones ex castris profectae sunt et ad flumen pervenerunt. Ibi dux copias constituit et equites ad explorandum iter misit.';
  const cropped = 'Caesar milites in castra reduxit';
  const title = 'Pasaje extenso de prueba';
  const original = await notebook.locator('html').evaluate(async (_, { sourceId, full, title }) => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { upsertText } = await import('../core/editor-operations.js');
    const repo = new IndexedDbCorpusRepository();
    const { corpus, revision } = await repo.load();
    const next = upsertText(corpus, { title, latin: full, author: 'Caesar', work: 'Historiae', reference: 'I' },
      sourceId, '2026-10-01T10:00:00.000Z');
    await repo.save(next, revision);
    return next.texts.find(text => text.id === sourceId);
  }, { sourceId, full, title });
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const field = exam.locator('[data-k="texto"]');
  const root = exam.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  const row = exam.locator('.atl-exam-bank-result[data-source-id="' + sourceId + '"]');
  await exam.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill(title);
  await expect(row.locator('.atl-exam-bank-text i')).toContainText('Cæsar milites');
  await expect(row.locator('.atl-exam-bank-text i')).not.toHaveText(full);
  await row.getByText('Previsualizar texto completo', { exact: true }).click();
  await expect(row.locator('.atl-exam-bank-preview i')).toBeVisible();
  expect(await row.locator('.atl-exam-bank-preview i').textContent()).toBe(full.replace('Caesar', 'Cæsar').replace('profectae', 'profectæ'));
  await expect(field).toHaveValue('');
  await row.locator('.atl-exam-bank-text').click();
  await expect(field).toHaveValue(full);
  await field.fill(cropped);
  await field.blur();
  await expect.poll(() => root.evaluate(() => M.atlReusePending())).toBe(false);
  expect(await root.evaluate(() => M.S.atlBankSource?.id)).toBe(sourceId);
  await exam.getByRole('button', { name: 'Añadir texto B' }).click();
  const mark = async () => {
    if (!await exam.locator('#btnAcademicHistory').isVisible()) await exam.locator('#btnMobileMenu').click();
    await exam.locator('#btnAcademicHistory').click();
  };
  await mark();
  await expect(exam.getByLabel('Pasajes del registro')).toHaveCount(0);
  const form = exam.locator('.atl-teacher-usage-form');
  await form.getByLabel('Estado',{exact:true}).selectOption('held');
  await form.getByLabel('Nivel educativo').selectOption('latin-ii');
  await form.getByLabel('Evaluación').selectOption('1');
  await form.getByLabel('Fecha del examen (opcional)').fill('2026-12-01');
  await exam.getByRole('button', { name: 'Guardar registro' }).click();
  await expect(form).toBeHidden();

  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  await exam.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill('Lectura breve');
  await exam.locator('.atl-exam-bank-result[data-source-id="fixture.other"] .atl-exam-bank-text').click();
  await expect(field).toHaveValue(other);
  await exam.locator('.documentMode').selectOption('final');
  await mark();
  await expect(exam.getByLabel('Tipo de uso')).toHaveValue('final');
  await exam.getByLabel('Pasajes del registro').selectOption('b');
  await form.getByLabel('Estado',{exact:true}).selectOption('held');
  await expect(form.getByLabel('Tipo de uso')).toHaveValue('final');
  await form.getByLabel('Nivel educativo').selectOption('latin-ii');
  await form.getByLabel('Evaluación').selectOption('1');
  await form.getByLabel('Fecha del examen (opcional)').fill('2026-12-11');
  await exam.getByRole('button', { name: 'Guardar registro' }).click();
  await expect(form).toBeHidden();
  const academicState=exam.locator('[data-atl-exam-use-state]');
  await expect(academicState).toContainText('Texto A: Utilizado');
  await expect(academicState).toContainText('Texto B: Utilizado');
  const records = await page.evaluate(async () => (await import('./teacher-records.js')).teacherRecordsOf('exam'));
  expect(records.map(([,row]) => row).sort((a,b) => a.date.localeCompare(b.date))).toMatchObject([
    { type: 'partial', status: 'held', date: '2026-12-01', passages: [{ latin: cropped, sourceId, position: 'Texto A' }] },
    { type: 'final', status: 'held', date: '2026-12-11', passages: [{ latin: other, sourceId: 'fixture.other', position: 'Texto B' }] }
  ]);
  // An unrelated subsequent editor change must not rewrite this historical snapshot.
  await root.evaluate(async () => { M.S.texto = 'Aliud exemplum.'; await M.persistNow(); });
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  await exam.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill(title);
  const priorUse = exam.getByRole('combobox', {name:'Uso anterior', exact:true});
  await priorUse.selectOption('used');
  await expect(row).toBeVisible();
  await priorUse.selectOption('unused');
  await expect(row).toHaveCount(0);
  await exam.getByRole('checkbox', {name:'Exámenes', exact:true}).uncheck();
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Historial', exact: true }).click();
  const exact = exam.locator('.atl-teacher-history .atl-usage-exact-text');
  await exact.getByText('Ver texto exacto', { exact: true }).click();
  await expect(exact.locator('i')).toBeVisible();
  expect(await exact.locator('i').textContent()).toBe(cropped);
  expect(await notebook.locator('html').evaluate(async (_, sourceId) => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    return (await new IndexedDbCorpusRepository().load()).corpus.texts.find(text => text.id === sourceId);
  }, sourceId)).toEqual(original);
});

test('la ficha de repaso registra sus dos versiones con fecha y no se confunde con un examen', { tag: '@banco-docente' }, async ({ page }) => {
  const { exam } = await seed(page);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const root = exam.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true');
  const field = exam.locator('[data-k="texto"]');
  await field.fill(latin);
  await field.blur();
  await expect.poll(() => root.evaluate(() => M.atlReusePending())).toBe(false);
  await exam.getByRole('button', { name: 'Añadir texto B' }).click();
  await field.fill(other);
  await field.blur();
  await expect.poll(() => root.evaluate(() => M.atlReusePending())).toBe(false);
  await exam.locator('.documentMode').selectOption('repaso');
  await root.evaluate(async () => {
    const { recordExam } = await import('../shared/text-usage.js');
    M.S.atlArchiveId = 'fixture.review.ab';
    await recordExam(M.S.atlArchiveId, 'Repaso A y B', structuredClone(M.S));
  });
  const archived = await page.evaluate(async () => {
    const { loadUsageIndex, isRecordedUse } = await import('./modulos/shared/text-usage.js');
    return (await loadUsageIndex()).filter(entry => entry.document.id === 'fixture.review.ab')
      .map(entry => [entry.document.type, entry.document.purpose, isRecordedUse(entry)]);
  });
  expect(archived).toEqual([['cuaderno', 'repaso', false], ['cuaderno', 'repaso', false]]);
  if (!await exam.locator('#btnAcademicHistory').isVisible()) await exam.locator('#btnMobileMenu').click();
  await exam.locator('#btnAcademicHistory').click();
  await expect(exam.getByLabel('Pasajes del registro')).toHaveValue('both');
  const form = exam.locator('.atl-teacher-usage-form');
  await expect(form.getByLabel('Tipo de uso')).toHaveValue('review');
  await expect(form.getByLabel('Estado',{exact:true})).toHaveValue('delivered');
  await expect(form.getByLabel('Estado',{exact:true}).locator('option')).toHaveCount(1);
  await form.getByLabel('Nivel educativo').selectOption('latin-ii');
  await form.getByLabel('Evaluación').selectOption('2');
  await form.getByLabel('Fecha del repaso (opcional)').fill('2026-12-10');
  await exam.getByRole('button', { name: 'Guardar registro' }).click();
  // The click does not await the asynchronous IndexedDB delivery capture.
  // Read the usage index only after the form confirms that saving completed.
  // Keep the exact assertions on both recorded passages and Dropbox data.
  await expect(form).toBeHidden();
  const result = await page.evaluate(async () => {
    const t = await import('./teacher-records.js');
    const { loadUsageIndex, isRecordedUse } = await import('./modulos/shared/text-usage.js');
    const { readSyncData } = await import('./backup-store.js');
    const index = (await loadUsageIndex()).filter(entry => entry.document.id === 'fixture.review.ab');
    const { data } = await readSyncData();
    return { exams: t.teacherRecordsOf('exam'), reviews: t.teacherRecordsOf('notebook').map(([,row]) => row),
      usage: index.map(entry => [entry.position, entry.latin, entry.document.purpose, isRecordedUse(entry)]),
      syncReview: data.teacher.find(([,row]) => row.documentId === 'fixture.review.ab')?.[1],
      archiveMode: data.usages.find(([id]) => id === 'fixture.review.ab')?.[1].snapshot.documento };
  });
  expect(result.exams).toEqual([]);
  expect(result.reviews).toHaveLength(1);
  expect(result.reviews[0]).toMatchObject({ purpose: 'repaso', editor: 'examinator', status: 'delivered', date: '2026-12-10',
    passages: [{ latin, position: 'Texto A' }, { latin: other, position: 'Texto B' }] });
  expect(result.usage).toEqual([['Texto A', latin, 'repaso', true], ['Texto B', other, 'repaso', true]]);
  expect(result.syncReview).toEqual(result.reviews[0]);
  expect(result.archiveMode).toBe('repaso');
  await page.getByRole('tab', {name:'Banco de textos'}).click();
  const {bank, notebook} = frames(page);
  await article(bank, 'Pasaje PAU').getByRole('button',{name:/^Usado ·/}).click();
  await expect(notebook.locator('.atl-usage-summary li > div')).toContainText(['Repaso · Segundo trimestre · Latín II']);
});


test('Historial carga su módulo al abrirse y conserva un único formulario al regresar', async ({ page }) => {
  const requests = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/usage-history.js')) requests.push(request.url());
  });
  await page.goto(path);
  const history = page.getByRole('tab', { name: 'Historial' });
  await expect(history).toBeEnabled();
  expect(requests).toEqual([]);
  await history.click();
  const panel = page.getByRole('tabpanel', { name: 'Historial' });
  await expect(panel.getByRole('searchbox')).toBeVisible();
  expect(requests).toHaveLength(1);
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await history.click();
  await expect(panel.getByRole('searchbox')).toHaveCount(1);
  expect(requests).toHaveLength(1);
});

test('Historial reúne usos A/B, permite corregir su estado y conserva el latín histórico', { tag: '@banco-docente' }, async ({ page }) => {
  await page.goto(path + '#historial');
  const panel = page.getByRole('tabpanel', { name: 'Historial' });
  await expect(panel.getByRole('heading', { name: 'Historial de usos' })).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  const passageA = 'Cæsar in Galliam venit.';
  const passageB = 'Romani pontem fecerunt et flumen transierunt.\n'.repeat(14) + 'Postremo cohortes proficiscuntur.';
  const stamp = '2026-12-01T10:00:00.000Z';
  await page.evaluate(async ({ passageA, passageB, stamp }) => {
    const t = await import('./teacher-records.js');
    const { recordExam, notifyUsageChange } = await import('./modulos/shared/text-usage.js');
    t.putTeacherRecord(t.teacherKey('exam', 'history-test'), {
      title: 'Examen de otoño', year: '2026-2027', level: 'latin-ii', evaluation: '1', status: 'held',
      type: 'final', date: '2026-12-01', recordedAt: stamp, documentId: 'history-ab',
      passages: [{ latin: passageA, position: 'Texto A' }, { latin: passageB, position: 'Texto B' }]
    });
    t.putTeacherRecord(t.teacherKey('notebook', 'history-review'), {
      title: 'Repaso de verano', purpose: 'repaso', year: '2026-2027', level: 'latin-i', evaluation: '1',
      status: 'delivered', date: '2026-07-14', recordedAt: stamp, documentId: 'history-review', passages: [{ latin: passageA }]
    });
    await recordExam('history-ab', 'Archivo coincidente', {
      titulo: 'Archivo coincidente', texto: passageA, textAnalyzed: passageA, refAutor: 'César', fuente: 'Georgia',
      vocabItems: [{ head: 'Gallia', trad: 'Galia', manual: true, on: true }], pref: ['praesidium'],
      textoB: { texto: passageB, textAnalyzed: passageB, refAutor: 'Livio', qty: 'modelo', vocMode: 'elegir',
        tokens: [], subr: [], vocabItems: [], prev: [] },
      documento: 'final'
    });
    await recordExam('history-old', 'Archivo anterior', { texto: 'Gallia est omnis divisa.', documento: 'parcial' });
    notifyUsageChange();
  }, { passageA, passageB, stamp });
  const cards = panel.locator('.history-card');
  await expect(cards).toHaveCount(3);
  const exam = cards.filter({ has: page.getByRole('heading', { name: 'Examen de otoño', exact: true }) });
  await expect(exam).toContainText('Examen final · Realizado');
  await expect(panel.locator('.history-month-title')).toHaveText(['Diciembre de 2026', 'Julio de 2026', 'Sin fecha']);
  await expect(exam.locator('.history-attribution')).toHaveText(['César', 'Livio']);
  await expect(exam.locator('.history-count')).toHaveText(['2 usos registrados', '1 uso registrado']);
  const columns = await exam.locator('.history-paired').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(page.viewportSize().width >= 672 ? 2 : 1);
  const excerpt = exam.locator('.history-excerpt').nth(1);
  await expect(excerpt).toBeVisible();
  expect((await excerpt.textContent()).length).toBeGreaterThan(400);
  expect(await excerpt.textContent()).not.toContain('proficiscuntur');
  expect(await excerpt.evaluate(el => getComputedStyle(el).fontFamily)).toContain('Georgia');
  await expect(exam.locator('details')).toHaveCount(2);
  await exam.locator('summary').nth(1).click();
  const fullB = exam.locator('.history-passage').nth(1).locator('.history-exact');
  await expect(fullB).toBeVisible();
  expect(await fullB.textContent()).toBe(passageB);
  const filters = panel.locator('#history-filters');
  const search = filters.getByRole('searchbox', { name: 'Buscar título o texto latino' });
  const view = filters.getByRole('combobox', { name: 'Vista', exact: true });
  await expect(view).toHaveValue('cards');
  await view.selectOption('list');
  await expect(exam).toHaveClass(/history-compact/);
  await expect(exam.locator('.history-excerpt')).toHaveCount(0);
  await view.selectOption('cards');
  await expect(exam.locator('.history-exact').nth(0)).toBeVisible();
  await search.fill('proficiscuntur');
  await expect(cards).toHaveCount(1);
  await expect(exam).toBeVisible();
  await search.fill('verano');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Repaso de verano');
  await search.fill('');
  await filters.getByLabel('Tipo de uso').selectOption('review');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Repaso de verano');
  await filters.getByLabel('Tipo de uso').selectOption('');
  await expect(cards).toHaveCount(3);

  await exam.getByRole('button', { name: 'Editar registro' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar registro docente' });
  await dialog.getByLabel('Estado').selectOption('prepared');
  await dialog.getByLabel('Fecha de uso').fill('2026-12-11');
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(exam).toContainText('Examen final · Preparado · 2026-12-11');
  await exam.getByRole('button', { name: 'Editar registro' }).click();
  await dialog.getByLabel('Tipo de uso').selectOption('review');
  await dialog.getByLabel('Estado').selectOption('delivered');
  await dialog.getByLabel('Título del registro').fill('Repaso corregido');
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  const corrected = cards.filter({ has: page.getByRole('heading', { name: 'Repaso corregido', exact: true }) });
  await expect(corrected).toContainText('Ficha de repaso · Entregado');
  await expect(cards).toHaveCount(3);
  const saved = await page.evaluate(async () => {
    const t = await import('./teacher-records.js');
    const { readSyncData } = await import('./backup-store.js');
    const { data } = await readSyncData();
    return { exams: t.teacherRecordsOf('exam'), review: t.teacherRecordsOf('notebook').find(([,row]) => row.documentId === 'history-ab')?.[1],
      sync: data.teacher.find(([,row]) => row.documentId === 'history-ab')?.[1],
      archiveMode: data.usages.find(([id]) => id === 'history-ab')?.[1].snapshot.documento };
  });
  expect(saved.exams).toEqual([]);
  expect(saved.review).toMatchObject({ purpose: 'repaso', editor: 'examinator', status: 'delivered', date: '2026-12-11',
    recordedAt: stamp, passages: [{ latin: passageA, position: 'Texto A' }, { latin: passageB, position: 'Texto B' }] });
  expect(saved.sync).toEqual(saved.review);
  expect(saved.archiveMode).toBe('final');
  const lightPanel = await corrected.evaluate(el => getComputedStyle(el).backgroundColor);
  await page.evaluate(() => localStorage.setItem('atl-v1:examinator.theme', JSON.stringify('dark')));
  await page.reload();
  await expect(corrected).toContainText('Ficha de repaso · Entregado');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await corrected.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(lightPanel);
  await corrected.locator('summary').nth(0).click();
  expect(await corrected.locator('.history-exact').nth(0).textContent()).toBe(passageA);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await corrected.getByRole('button', { name: 'Quitar registro' }).click({ trial: true });
  page.once('dialog', prompt => prompt.accept());
  await corrected.getByRole('button', { name: 'Quitar registro' }).click();
  await expect(corrected).toHaveCount(0);
  const preserved = cards.filter({ has: page.getByRole('heading', { name: 'Archivo coincidente', exact: true }) });
  await expect(preserved).toContainText('Sin registro docente');
  await expect(preserved.locator('details')).toHaveCount(2);
  const legacy = cards.filter({ has: page.getByRole('heading', { name: 'Archivo anterior', exact: true }) });
  await legacy.getByRole('button', { name: 'Registrar uso' }).click();
  const registration = page.getByRole('dialog', { name: 'Registrar uso' });
  await expect(registration.getByLabel('Estado')).toHaveValue('prepared');
  await registration.getByLabel('Nivel educativo').selectOption('latin-ii');
  await registration.getByLabel('Evaluación').selectOption('1');
  await registration.getByLabel('Estado').selectOption('held');
  await registration.getByRole('button', { name: 'Guardar registro' }).click();
  await expect(legacy).toContainText('Examen parcial · Realizado');
  await expect(legacy.getByRole('button', { name: 'Editar registro' })).toBeVisible();
  const captured=await page.evaluate(async()=>{
    const {teacherRecordsOf}=await import('./teacher-records.js');
    const {savedExam,savedExamDelivery}=await import('./modulos/shared/text-usage.js');
    const record=teacherRecordsOf('exam').find(([,row])=>row.documentId==='history-old')?.[1];
    return {revision:record?.deliveryRevision,delivery:await savedExamDelivery('history-old',record?.deliveryRevision),
      original:await savedExam('history-old')};
  });
  expect(captured.revision).toBeTruthy();
  expect(captured.delivery).toMatchObject({texto:'Gallia est omnis divisa.',atlArchiveId:'history-old',atlArchiveRevision:captured.revision});
  expect(captured.original).toEqual({texto:'Gallia est omnis divisa.',documento:'parcial'});
  await preserved.getByRole('button', { name: 'Abrir documento guardado' }).click();
  const restored = frames(page).exam.locator('html');
  await expect.poll(() => restored.evaluate(el => el.ownerDocument.defaultView.M?.S?.vocabItems?.[0]?.head)).toBe('Gallia');
  expect(await restored.evaluate(el => el.ownerDocument.defaultView.M.S.textoB.texto)).toBe(passageB);
  expect(await restored.evaluate(el => el.ownerDocument.defaultView.M.S.pref)).toEqual(['praesidium']);
});

test('Historial impide sobrescribir un registro editado mientras el formulario estaba abierto', { tag: '@banco-docente' }, async ({ page }) => {
  await page.goto(path + '#historial');
  const panel = page.getByRole('tabpanel', { name: 'Historial' });
  await page.evaluate(async () => {
    const t = await import('./teacher-records.js');
    const { notifyUsageChange } = await import('./modulos/shared/text-usage.js');
    t.putTeacherRecord(t.teacherKey('exam', 'history-conflict'), { title: 'Examen inicial', year: '2026-2027', level: 'latin-ii',
      evaluation: '1', status: 'held', type: 'partial', date: '', recordedAt: '2026-12-01T10:00:00.000Z', documentId: 'history-conflict',
      passages: [{ latin: 'Roma ardet.' }] });
    notifyUsageChange();
  });
  const card = panel.locator('.history-card');
  await expect(card).toHaveCount(1);
  await card.getByRole('button', { name: 'Editar registro' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar registro docente' });
  await dialog.getByLabel('Título del registro').fill('Mi cambio');
  await page.evaluate(async () => {
    const t = await import('./teacher-records.js');
    const key = t.teacherKey('exam', 'history-conflict');
    t.putTeacherRecord(key, { ...t.readTeacherRecord(key), title: 'Cambio concurrente' });
    const { notifyUsageChange } = await import('./modulos/shared/text-usage.js');
    notifyUsageChange();
  });
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(dialog.getByRole('alert')).toContainText('El registro cambió');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(card).toContainText('Cambio concurrente');
});

test('Historial del cuaderno recupera el vocabulario y las preguntas de su entrega', { tag: '@banco-docente' }, async ({ page }) => {
  await page.goto(path + '#historial');
  const panel = page.getByRole('tabpanel', { name: 'Historial' });
  await page.evaluate(async () => {
    const { WorkspaceRepository } = await import('./modulos/cuaderno-integrado/storage/workspace-repository.js');
    const { createEdition, createPlacement } = await import('./modulos/cuaderno-integrado/core/edition-factory.js');
    const { notebookPassages, putTeacherRecord, teacherKey } = await import('./teacher-records.js');
    const { notifyUsageChange } = await import('./modulos/shared/text-usage.js');
    const workspace = new WorkspaceRepository();
    const id = 'history-notebook', delivered = '2026-10-14T09:00:00.000Z', revised = '2026-11-02T09:00:00.000Z';
    const placement = createPlacement({
      id: 'history-notebook-passage', title: 'El puente', author: 'César', work: null, reference: null,
      source: { kind: 'manual', sourceId: null, urn: null, importedAt: delivered },
      latin: 'Milites pontem fecerunt.'
    }, () => crypto.randomUUID());
    placement.vocabulary.push({ id: 'history-notebook-vocab', lemma: 'pons', headword: 'pons, pontis',
      meaning: 'puente de madera', note: null, included: true, order: 0, provenance: null,
      reviewState: 'manual', origin: 'manual', locked: false });
    placement.questions[0].statement.value = 'Traduce el pasaje de la entrega.';
    const edition = createEdition({ id, legacyNotebookId: null, title: 'Cuaderno entregado', timestamp: delivered,
      placements: [placement] });
    const first = await workspace.commitEdition(id, 0,
      { command: 'ui.edit-notebook-metadata', targetId: id, timestamp: delivered }, () => edition);
    putTeacherRecord(teacherKey('notebook', id), { title: edition.title, status: 'delivered', year: '', level: '', evaluation: '',
      recordedAt: delivered, documentId: id, passages: notebookPassages(edition) });
    await workspace.commitEdition(id, first.revision, { command: 'ui.edit-vocabulary', targetId: id, timestamp: revised }, current => {
      current.updatedAt = revised;
      current.placements[0].vocabulary[0].meaning = 'glosa posterior';
      current.placements[0].questions[0].statement.value = 'Pregunta posterior.';
      return current;
    });
    notifyUsageChange();
  });
  const card = panel.locator('.history-card');
  await expect(panel.locator('.history-month-title')).toHaveText('Octubre de 2026');
  await expect(card).toContainText('Cuaderno · Entregado');
  await expect(card.locator('.history-attribution')).toContainText('César');
  await card.getByText('Vocabulario y preguntas', { exact: true }).click();
  await expect(card.locator('.history-materials')).toContainText('puente de madera');
  await expect(card.locator('.history-materials')).toContainText('Traduce el pasaje de la entrega.');
  await expect(card.locator('.history-materials')).not.toContainText('Pregunta posterior.');
  await card.getByRole('button', { name: 'Editar registro' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar registro docente' });
  await dialog.getByLabel('Título del registro').fill('Cuaderno de octubre');
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(card).toContainText('Cuaderno de octubre');
  await expect(card).toContainText('Milites pontem fecerunt.');
});


test('el filtro compartido de Examinator oculta las etiquetas no coincidentes y mantiene la selección', { tag: '@banco-docente' }, async ({ page }) => {
  // The teaching build also contains the ratified PAU corpus. Scope this
  // fixture independently, leaving the full-corpus regression in teaching-editorial.
  const fixtureScope = 'scrinium-regression-grammar-fixture';
  const { exam } = await seed(page, fixtureScope);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  await expect(exam.locator('html')).toHaveAttribute('data-atl-exam-ready', 'true');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  const picker = exam.locator('.atl-exam-bank-picker');
  await picker.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill(fixtureScope);
  await expect(picker.locator('.atl-exam-bank-result')).toHaveCount(3);
  expect((await picker.locator('.atl-exam-bank-result').evaluateAll(rows => rows.map(row => row.dataset.sourceId))).sort()).toEqual([id, 'fixture.variant', 'fixture.other'].sort());
  await picker.locator('.atl-exam-bank-grammar > summary').click();
  const search = picker.getByRole('searchbox', { name: 'Buscar etiquetas gramaticales' });
  await search.fill('ABLÁTIVO absoluto');
  const label = picker.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true });
  await expect(label).toBeVisible();
  await expect(picker.getByRole('checkbox', { name: 'Participio concertado', exact: true, includeHidden: true })).toBeHidden();
  await expect(picker.locator('.atl-filter-family[data-family="participle"]')).toHaveAttribute('open','');
  await expect(picker.getByRole('checkbox', { name: 'Pronombre relativo', exact: true, includeHidden: true })).toBeHidden();
  await label.check();
  await expect(picker.locator('.atl-exam-bank-result')).toHaveCount(1);
  await expect(picker.locator('.atl-exam-bank-result')).toContainText('Pasaje PAU');
  await expect(picker.locator('.atl-exam-bank-result')).toHaveAttribute('data-source-id', id);
  await search.fill('etiqueta que no existe zzzzz');
  await expect(picker.getByText('No hay etiquetas con esa búsqueda.', { exact: true })).toBeVisible();
  await expect(label).toBeHidden();
  await expect(picker.locator('.atl-exam-bank-result')).toHaveCount(1);
  await search.fill('ablativo absoluto');
  await expect(label).toBeChecked();
  await search.fill('');
  await expect(picker.locator('.atl-tag-subgroup')).toHaveCount(0);
  await picker.getByRole('button', { name: 'Limpiar etiquetas' }).click();
  await expect(picker.locator('.atl-exam-bank-result')).toHaveCount(3);
});


test('la recuperación limita las nuevas copias rutinarias sin borrar puntos críticos o históricos',async({page})=>{
  await page.goto(path+'#historial');
  const result=await page.evaluate(async()=>{
    const r=await import('./recovery-history.js');
    const copy=i=>({contentHash:'snapshot-'+i,sha256:'checksum-'+i,exportedAt:new Date(Date.UTC(2026,0,i+1)).toISOString(),payload:{i}});
    const db=await r.openLocalDatabase('atl-v1:recovery-history',db=>db.createObjectStore('copies',{keyPath:'id'}),'Bloqueado');
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('copies','readwrite');
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      tx.objectStore('copies').put({id:'legacy',date:'2025-01-01T00:00:00.000Z',reason:'Anterior',copy:{sha256:'old'}});
    });
    db.close();
    const critical=copy(0);
    await r.saveRecoveryCopy(critical,'Antes de sustituir el espacio local');
    await r.finalizeRecoveryCopy(critical);
    await r.saveRecoveryCopy(critical,'Antes de sincronizar con Dropbox');
    await r.finalizeRecoveryCopy(critical);
    for(let i=1;i<=14;i++){
      const c=copy(i);
      await r.saveRecoveryCopy(c,'Antes de sincronizar con Dropbox');
      await r.finalizeRecoveryCopy(c);
    }
    const before=await r.listRecoveryCopies();
    const routine=before.filter(row=>row.retention==='routine');
    const old=before.find(row=>row.id==='legacy');
    let latestProtected=false,staleProtected=false;
    try{await r.removeRecoveryCopy(before[0]);}catch{latestProtected=true;}
    try{await r.removeRecoveryCopy({...old,date:'2000-01-01'});}catch{staleProtected=true;}
    await r.removeRecoveryCopy(old);
    return {routine:routine.map(row=>row.id),critical:before.find(row=>row.id===critical.contentHash)?.retention,
      legacy:!!old,latestProtected,staleProtected,removed:!(await r.readRecoveryCopy('legacy')),
      newest:!!await r.readRecoveryCopy('snapshot-14')};
  });
  expect(result).toEqual({routine:Array.from({length:12},(_,i)=>'snapshot-'+(14-i)),critical:'protected',
    legacy:true,latestProtected:true,staleProtected:true,removed:true,newest:true});
});

test('Historial conserva búsqueda, vista, páginas y posición al volver y recargar', {tag:'@banco-docente'}, async({page})=>{
 await page.goto(path+'#historial');
 const panel=page.locator('#panel-historial');
 await expect(panel.locator('#history-status')).toContainText('registros');
 await page.evaluate(async()=>{
  const t=await import('./teacher-records.js');
  const {notifyUsageChange}=await import('./modulos/shared/text-usage.js');
  for(let i=1;i<=48;i++){
   const id=String(i).padStart(2,'0');
   t.putTeacherRecord(t.teacherKey('exam','view-'+id),{
    title:'Continuidad '+id,year:'2026-2027',level:'latin-ii',evaluation:'2',type:'final',status:'held',
    date:'2026-12-01',recordedAt:'2026-12-01T10:00:00.000Z',documentId:'view-'+id,
    passages:[{latin:'Gallia est omnis divisa in partes tres.',position:'Texto A'}]
   });
  }
  notifyUsageChange();
 });
 await expect(panel.locator('#history-status')).toContainText('48 registros');
 await panel.getByRole('searchbox').fill('Continuidad');
 await panel.getByRole('combobox',{name:'Vista',exact:true}).selectOption('list');
 await panel.getByText('Más filtros y opciones',{exact:true}).click();
 await panel.getByRole('combobox',{name:'Curso académico',exact:true}).selectOption('2026-2027');
 await panel.getByRole('combobox',{name:'Orden',exact:true}).selectOption('title');
 await expect(panel.locator('.history-card[data-record-key]')).toHaveCount(40);
 await panel.getByRole('button',{name:'Mostrar más registros'}).click();
 const cards=panel.locator('.history-card[data-record-key]');
 await expect(cards).toHaveCount(48);
 const card=panel.locator('[data-record-key="atl-v1:docente:exam:view-42"]');
 await card.locator('details[data-history-disclosure] summary').click();
 await expect(card.locator('details[data-history-disclosure]')).toHaveAttribute('open','');
 await card.evaluate(el=>{const panel=el.closest('#panel-historial');panel.scrollTop+=el.getBoundingClientRect().top-panel.getBoundingClientRect().top-20;});
 const offset=()=>card.evaluate(el=>el.getBoundingClientRect().top-el.closest('#panel-historial').getBoundingClientRect().top);
 const before=await offset();
 await page.getByRole('tab',{name:'Banco de textos',exact:true}).click();
 await page.getByRole('tab',{name:'Historial',exact:true}).click();
 await expect(panel.locator('#history-status')).toContainText('48 registros');
 await expect.poll(async()=>Math.abs(await offset()-before)).toBeLessThan(35);
 await page.reload();
 await expect(panel.locator('#history-status')).toContainText('48 registros');
 await expect(panel.getByRole('searchbox')).toHaveValue('Continuidad');
 await expect(panel.getByRole('combobox',{name:'Vista',exact:true})).toHaveValue('list');
 await expect(panel.getByRole('combobox',{name:'Curso académico',exact:true})).toHaveValue('2026-2027');
 await expect(panel.getByRole('combobox',{name:'Orden',exact:true})).toHaveValue('title');
 await expect(cards).toHaveCount(48);
 await expect(card.locator('details[data-history-disclosure]')).toHaveAttribute('open','');
 await expect.poll(async()=>Math.abs(await offset()-before)).toBeLessThan(35);
});

test('Mantenimiento muestra un diagnóstico local sin solicitar copias ni sincronizaciones',{tag:'@banco-docente'},async({page})=>{
 await page.goto(path+'#historial');
 await expect(page.locator('#history-status')).toContainText('registros');
 const date='2026-12-13T10:00:00.000Z';
 await page.evaluate(async date=>{
  const {recordFullExport}=await import('./maintenance.js');
  recordFullExport(date);
  localStorage.setItem('atl-v1:maintenance:fixture','conservar');
  Object.defineProperty(navigator,'storage',{configurable:true,value:{
   estimate:async()=>({usage:64*1048576,quota:256*1048576}),persisted:async()=>false
  }});
 },date);
 await openShellSettings(page);
 await page.locator('#app-backup').click();
 const dialog=page.locator('#backup-dialog');
 await dialog.getByText('Mantenimiento y estado',{exact:true}).click();
 await expect(dialog.locator('#maintenance-status')).toContainText('Consultado');
 await expect(dialog.locator('#maintenance-usage')).toContainText('64 MiB de 256 MiB');
 await expect(dialog.locator('#maintenance-usage')).toContainText('origen compartido');
 await expect(dialog.locator('#maintenance-persistence')).toContainText('No concedida');
 await expect(dialog.locator('#maintenance-export')).not.toContainText('Sin constancia');
 await expect(dialog.locator('#maintenance-dropbox')).toHaveText('Sin vincular');
 await expect(dialog.locator('#maintenance-sync')).toHaveText('No procede');
 await expect(dialog.locator('#maintenance-pending')).toHaveText('Ninguna detectada');
 const marker=await page.evaluate(()=>localStorage.getItem('atl-v1:maintenance:fixture'));
 expect(marker).toBe('conservar');
 await page.evaluate(()=>Object.defineProperty(navigator,'storage',{configurable:true,value:undefined}));
 await dialog.getByRole('button',{name:'Actualizar diagnóstico'}).click();
 await expect(dialog.locator('#maintenance-usage')).toHaveText('No disponible');
 await expect(dialog.locator('#maintenance-persistence')).toHaveText('No disponible');
 await expect(dialog.locator('#maintenance-status')).toContainText('Consultado');
 await dialog.getByRole('button',{name:'Cerrar',exact:true}).click();
 await expect(dialog).toBeHidden();
});

test('una copia histórica conserva perfiles de formato nuevos y las bajas impiden recuperarlos accidentalmente',{tag:'@banco-docente'},async({page})=>{
 await page.goto(path+'#historial');
 // The direct restore API is exercised without editors or competing autosave.
 const blank=new URL('./acceptance-format-profiles',page.url()).href;
 await page.route(blank,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Perfiles de formato</title>'}));
 await page.goto(blank);
 const result=await page.evaluate(async()=>{
  const backup=await import('./backup-store.js');
  const t=await import('./teacher-records.js');
  const old=await backup.captureBackup({track:false});
  const id=t.teacherKey('format','profile-test');
  const row={title:'Examen compacto',recordedAt:'2026-12-13T10:00:00.000Z',
    format:{fuente:'Palatino Linotype',tamano:10.5,interlineado:3,interlineadoPuntos:30,espacioVocabularioPuntos:null,espacioPreguntas:0.3,hueco:2.6}};
  t.putTeacherRecord(id,row);
  const collectionId=t.teacherKey('collection','collection-test');
  const collection={title:'Lecturas de prueba',members:['pau.test.missing'],recordedAt:row.recordedAt};
  t.putTeacherRecord(collectionId,collection);
  const copy=await backup.captureBackup({track:false});
  const checked=await backup.readBackupFile(JSON.stringify(copy));
  const syncRows=backup.validateSyncData((await backup.readSyncData()).data).teacher;
  const synced=syncRows.find(([key])=>key===id);
  const syncedCollection=syncRows.find(([key])=>key===collectionId);
  const earlier=await backup.readBackupFile(JSON.stringify(old));
  await backup.restoreExact(earlier,await backup.previewExactRestore(earlier));
  const kept=t.readTeacherRecord(id);
  const keptCollection=t.readTeacherRecord(collectionId);
  t.withdrawTeacherRecord(collectionId,keptCollection);
  t.withdrawTeacherRecord(id,kept);
  const withdrawal=(await backup.readSyncData()).withdrawals.teacher.find(([key])=>key===id);
  await backup.restoreExact(checked,await backup.previewExactRestore(checked));
  return {id,row,exported:JSON.parse(checked.preferences[id]),synced,kept,withdrawal,
    afterRestore:t.readTeacherRecord(id),marker:JSON.parse(localStorage.getItem('atl-v1:docente-retirado:'+id)),
    collectionId,collection,exportedCollection:JSON.parse(checked.preferences[collectionId]),syncedCollection,keptCollection,
    collectionAfterRestore:t.readTeacherRecord(collectionId),collectionMarker:JSON.parse(localStorage.getItem('atl-v1:docente-retirado:'+collectionId))};
 });
 expect(result.exported).toEqual(result.row);
 expect(result.synced).toEqual([result.id,result.row]);
 expect(result.kept).toEqual(result.row);
 expect(result.withdrawal).toEqual([result.id,result.row]);
 expect(result.afterRestore).toBeNull();
 expect(result.marker).toEqual(result.row);
 expect(result.exportedCollection).toEqual(result.collection);
 expect(result.syncedCollection).toEqual([result.collectionId,result.collection]);
 expect(result.keptCollection).toEqual(result.collection);
 expect(result.collectionAfterRestore).toBeNull();
 expect(result.collectionMarker).toEqual(result.collection);
});

test('las colecciones personales filtran el banco y no alteran las fichas PAU ni los favoritos',{tag:'@banco-docente'},async({page})=>{
 const {notebook,bank}=await seed(page);
 const original=await notebook.locator('html').evaluate(async(_,id)=>{
  const {IndexedDbCorpusRepository}=await import('../storage/indexeddb-corpus-repository.js');
  return (await new IndexedDbCorpusRepository().load()).corpus.texts.find(row=>row.id===id);
 },id);
 const manager=notebook.locator('.atl-collections-manager');
 await cardAction(bank,'Pasaje PAU','atl-card-more','Colecciones…');
 await manager.getByRole('textbox',{name:'Nombre de colección'}).fill('Para el examen de diciembre');
 await manager.getByRole('button',{name:'Crear y añadir texto',exact:true}).click();
 await expect(manager.getByRole('status')).toHaveText('Colección creada y texto añadido.');
 const key=await manager.getByRole('combobox',{name:'Colección guardada'}).inputValue();
 expect(key).toMatch(/^atl-v1:docente:collection:/u);
 await notebook.locator('.modal:has(.atl-collections-manager) .mf').getByRole('button',{name:'Cerrar',exact:true}).click();
 await openBankFilters(bank,'characteristics');
 const choice=bank.getByRole('combobox',{name:'Colección',exact:true});
 await choice.selectOption(key);
 await closeBankFilters(bank);
 await expect(card(bank,'Pasaje PAU')).toBeVisible();
 await expect(card(bank,'Lectura breve')).toHaveCount(0);
 await expect(bank.getByRole('button',{name:'Quitar filtro «Colección: Para el examen de diciembre»'})).toBeVisible();
 await page.reload();
 await expect(card(bank,'Pasaje PAU')).toBeVisible();
 await expect(card(bank,'Lectura breve')).toHaveCount(0);
 await bank.getByRole('button',{name:'Quitar filtro «Colección: Para el examen de diciembre»'}).click();
 await expect(card(bank,'Lectura breve')).toBeVisible();
 await cardAction(bank,'Lectura breve','atl-card-more','Colecciones…');
 await manager.getByRole('combobox',{name:'Colección guardada'}).selectOption(key);
 await manager.getByRole('button',{name:'Añadir a colección',exact:true}).click();
 await expect(manager.getByRole('status')).toHaveText('Texto añadido a la colección.');
 await notebook.locator('.modal:has(.atl-collections-manager) .mf').getByRole('button',{name:'Cerrar',exact:true}).click();
 await openBankFilters(bank,'characteristics');
 await choice.selectOption(key);
 await closeBankFilters(bank);
 await expect(card(bank,'Pasaje PAU')).toBeVisible();
 await expect(card(bank,'Lectura breve')).toBeVisible();
 await expect(card(bank,'Pasaje paralelo')).toHaveCount(0);
 await cardAction(bank,'Pasaje PAU','atl-card-more','Colecciones…');
 await expect(manager.getByRole('button',{name:'Quitar de colección',exact:true})).toBeEnabled();
 await manager.getByRole('button',{name:'Quitar de colección',exact:true}).click();
 await expect(manager.getByRole('status')).toHaveText('Texto retirado de la colección.');
 await notebook.locator('.modal:has(.atl-collections-manager) .mf').getByRole('button',{name:'Cerrar',exact:true}).click();
 await expect(card(bank,'Pasaje PAU')).toHaveCount(0);
 await expect(card(bank,'Lectura breve')).toBeVisible();
 await openBankFilters(bank,'characteristics');
 await bank.getByRole('button',{name:'Gestionar colecciones…',exact:true}).click();
 await manager.getByRole('textbox',{name:'Nombre de colección'}).fill('Lecturas de diciembre');
 await manager.getByRole('button',{name:'Renombrar colección',exact:true}).click();
 await expect(manager.getByRole('status')).toHaveText('Colección renombrada.');
 page.once('dialog',dialog=>dialog.accept());
 await manager.getByRole('button',{name:'Eliminar colección',exact:true}).click();
 await expect(manager.getByRole('status')).toHaveText('Colección eliminada.');
 await notebook.locator('.modal:has(.atl-collections-manager) .mf').getByRole('button',{name:'Cerrar',exact:true}).click();
 await expect(card(bank,'Lectura breve')).toHaveCount(0);
 await bank.getByRole('button',{name:'Quitar filtro «Colección: Colección no disponible»'}).click();
 await expect(card(bank,'Pasaje PAU')).toBeVisible();
 const result=await notebook.locator('html').evaluate(async(_,{id,key})=>{
  const {IndexedDbCorpusRepository}=await import('../storage/indexeddb-corpus-repository.js');
  const {teacherKey}=await import('../../../teacher-records.js');
  return {source:(await new IndexedDbCorpusRepository().load()).corpus.texts.find(row=>row.id===id),
   favorite:localStorage.getItem(teacherKey('profile',id)),active:localStorage.getItem(key),
   withdrawal:JSON.parse(localStorage.getItem('atl-v1:docente-retirado:'+key))};
 },{id,key});
 expect(result.source).toEqual(original);
 expect(result.favorite).toBeNull();
 expect(result.active).toBeNull();
 expect(result.withdrawal).toMatchObject({title:'Lecturas de diciembre',members:['fixture.other']});
});

test('el banco compara dos pasajes literalmente sin cambiar el corpus',{tag:'@banco-docente'},async({page})=>{
 const {notebook,bank}=await seed(page);
 const root=notebook.locator('html');
 const source=()=>root.evaluate(async()=>{
  const {IndexedDbCorpusRepository}=await import('../storage/indexeddb-corpus-repository.js');
  return (await new IndexedDbCorpusRepository().load()).corpus.texts.filter(row=>row.id.startsWith('fixture.'));
 });
 const before=await source();
 await cardAction(bank,'Pasaje PAU','atl-card-more','Comparar con otro texto…');
 const modal=notebook.locator('.modal:has(.atl-passage-comparison)');
 await modal.getByRole('searchbox',{name:'Buscar segundo pasaje'}).fill('Lectura breve');
 await modal.getByRole('combobox',{name:'Segundo pasaje'}).selectOption('fixture.other');
 await expect(modal.locator('.atl-comparison-latin')).toHaveText([latin,other]);
 await expect(modal.locator('mark').first()).toBeVisible();
 await modal.getByRole('button',{name:'Cerrar',exact:true}).click();
 expect(await source()).toEqual(before);
});

test('la búsqueda global reúne fichas, cuadernos y usos sin alterar filtros ni datos',{tag:'@banco-docente'},async({page})=>{
 const {notebook,bank}=await seed(page);
 await page.evaluate(async()=>{
  const {WorkspaceRepository}=await import('./modulos/cuaderno-integrado/storage/workspace-repository.js');
  const {createEdition,createPlacement}=await import('./modulos/cuaderno-integrado/core/edition-factory.js');
  const {putTeacherRecord,teacherKey}=await import('./teacher-records.js');
  const {notifyUsageChange}=await import('./modulos/shared/text-usage.js');
  const date='2026-12-13T10:00:00.000Z';
  const workspace=new WorkspaceRepository();
  const placement=createPlacement({id:'search-placement',title:'Lectura de búsqueda',author:'Auctor',work:null,reference:null,
    source:{kind:'manual',sourceId:null,urn:null,importedAt:date},latin:'Puella librum legit.'},()=>crypto.randomUUID());
  const edition=createEdition({id:'search-book',title:'Cuaderno buscable',legacyNotebookId:null,timestamp:date,placements:[placement]});
  await workspace.commitEdition(edition.id,0,{command:'ui.edit-notebook-metadata',targetId:edition.id,timestamp:date},()=>edition);
  putTeacherRecord(teacherKey('exam','search-history'),{title:'Examen buscable',year:'2026-2027',level:'latin-ii',evaluation:'1',
    type:'final',status:'held',date:'2026-12-13',recordedAt:date,documentId:'search-document',passages:[{latin:'Puella librum legit.',position:'Texto A'}]});
  notifyUsageChange();
 });
 await bank.getByRole('searchbox').fill('Pasaje PAU');
 await expect(card(bank,'Lectura breve')).toHaveCount(0);
 async function global(){
  await openShellSettings(page);
  await page.locator('#app-search').click();
  const dialog=page.locator('#global-search-dialog');
  await dialog.getByRole('searchbox').fill('puella librum');
  await expect(dialog.locator('#global-status')).toContainText('resultados');
  return dialog;
 }
 let dialog=await global();
 await expect(dialog.locator('[data-search-kind="bank"][data-search-id="fixture.other"]')).toBeVisible();
 await expect(dialog.locator('[data-search-kind="notebook"][data-search-id="search-book"]')).toBeVisible();
 await expect(dialog.locator('[data-search-kind="history"][data-search-id="atl-v1:docente:exam:search-history"]')).toBeVisible();
 await dialog.getByRole('button',{name:'Abrir ficha «Lectura breve»',exact:true}).click();
 await expect(notebook.locator('.modal .atl-bank-reader .atl-reader-latin')).toHaveText(other);
 const reader=notebook.locator('.modal .atl-bank-reader');
 for(const name of ['Usar para cuaderno','Usar como ficha de repaso','Usar como examen','Ver usos anteriores'])
  await expect(reader.getByRole('button',{name,exact:true})).toBeVisible();
 const favorite=reader.locator('[data-favorite-id]');
 await favorite.click();
 await expect(favorite).toHaveAttribute('aria-pressed','true');
 await favorite.click();
 await expect(favorite).toHaveAttribute('aria-pressed','false');
 const field=reader.locator('.atl-reader-latin');
 await field.evaluate(el=>{
  el.focus();
  const range=document.createRange();
  range.selectNodeContents(el);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
 });
 await field.press('Shift+F10');
 await expect(notebook.getByRole('menuitem',{name:'Abrir Lexicon Classicum'})).toBeVisible();
 await field.press('Escape');
 await notebook.locator('.modal .atl-bank-reader').locator('xpath=ancestor::div[contains(@class,"modal")][1]').getByRole('button',{name:'Volver al listado',exact:true}).click();
 await expect(bank.getByRole('searchbox')).toHaveValue('Pasaje PAU');
 await expect(card(bank,'Lectura breve')).toHaveCount(0);
 await page.getByRole('tab',{name:'Historial',exact:true}).click();
 const panel=page.locator('#panel-historial');
 await panel.getByRole('searchbox').fill('Filtro que no coincide');
 await expect(panel.locator('#history-status')).toContainText('0 registros');
 dialog=await global();
 await dialog.getByRole('button',{name:'Ver registro «Examen buscable»',exact:true}).click();
 await expect(panel.locator('.history-located')).toContainText('Examen buscable');
 await expect(panel.getByRole('searchbox')).toHaveValue('Filtro que no coincide');
 await panel.getByRole('button',{name:'Volver a mis filtros',exact:true}).click();
 await expect(panel.locator('.history-located')).toBeHidden();
 await expect(panel.locator('#history-status')).toContainText('0 registros');
 dialog=await global();
 const openBook=dialog.getByRole('button',{name:'Abrir cuaderno «Cuaderno buscable»',exact:true});
 await expect(openBook).toBeVisible();
 const stable=await dialog.evaluate(async el=>{
  const query=el.querySelector('#global-query');
  const result=el.querySelector('[data-search-id="search-book"] button');
  query.dispatchEvent(new Event('input',{bubbles:true}));
  // Wait past the former debounce window, specifically to detect a stale
  // redraw that could detach the button between pointerdown and click.
  await new Promise(resolve=>setTimeout(resolve,200));
  return result.isConnected&&result===el.querySelector('[data-search-id="search-book"] button');
 });
 expect(stable).toBe(true);
 await openBook.click();
 await expect(page.getByRole('tab',{name:'Cuadernos',exact:true})).toHaveAttribute('aria-selected','true');
 await expect(notebook.getByText('Cuaderno buscable',{exact:true}).first()).toBeVisible();
});

for (const [action,mode] of [['Usar como ficha de repaso','repaso'],['Usar como examen','parcial'],['Usar para cuaderno',null]]) {
 test('búsqueda global · '+action,{tag:'@banco-docente'},async({page})=>{
  const {notebook,exam}=await seed(page);
  await openShellSettings(page);
  await page.locator('#app-search').click();
  const dialog=page.locator('#global-search-dialog');
  await dialog.getByRole('searchbox').fill('puella librum');
  await dialog.getByRole('button',{name:'Abrir ficha «Lectura breve»',exact:true}).click();
  await notebook.locator('.modal .atl-bank-reader').getByRole('button',{name:action,exact:true}).click();
  if (mode) {
   await expect(exam.locator('[data-k="texto"]')).toHaveValue(other,{timeout:45000});
   await expect(exam.locator('.documentMode')).toHaveValue(mode);
  } else {
   await expect(notebook.getByRole('dialog',{name:action})).toBeVisible({timeout:45000});
  }
 });
}
