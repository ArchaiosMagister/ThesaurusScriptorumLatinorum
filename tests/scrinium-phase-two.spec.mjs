import { expect, isolateBank, test } from './isolated-bank.mjs';
import { isolateAnalysis } from './isolated-analysis.mjs';
import { closeBankFilters, openActions, openBankFilters, openNotebookAdd, orderBank } from './scrinium-ui.mjs';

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

async function seed(page) {
  await page.goto(path);
  const { notebook, bank, exam } = frames(page);
  await expect(bank.getByRole('searchbox')).toBeVisible();
  await notebook.locator('html').evaluate(async (_, { id, latin, partial, other }) => {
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
        title, latin: passage, author: 'Auctor', work: 'Historiae', reference: title,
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
  }, { id, latin, partial, other });
  await page.reload();
  await expect(card(bank, 'Pasaje PAU')).toBeVisible();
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
  const readSource = () => notebook.locator('html').evaluate(async (_, id) => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    return (await new IndexedDbCorpusRepository().load()).corpus.texts.find(text => text.id === id);
  }, id);
  const original = await readSource();
  await cardAction(bank, 'Pasaje PAU', 'atl-card-more', 'Marcar como favorito');
  await card(bank, 'Pasaje PAU').click();
  await notebook.locator('.atl-bank-reader').getByRole('button', { name: 'Ver usos anteriores' }).click();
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
  await exam.getByRole('button', { name: 'Guardar preparación' }).click();
  const form = exam.locator('.atl-notebook-metadata-form');
  await expect(form.getByRole('textbox', { name: 'Curso académico' })).toHaveValue(/^\d{4}-\d{4}$/);
  await form.getByLabel('Nivel educativo').selectOption('latin-ii');
  await form.getByLabel('Evaluación').selectOption('1');
  await exam.getByRole('button', { name: 'Guardar registro' }).click();
  if (!await exam.locator('#btnAcademicHistory').isVisible()) await exam.locator('#btnMobileMenu').click();
  await exam.locator('#btnAcademicHistory').click();
  await exam.getByRole('button', { name: 'Registrar realización' }).click();
  await expect(form.getByLabel('Nivel educativo')).toHaveValue('latin-ii');
  await form.getByLabel('Fecha del examen (opcional)').fill('2026-11-19');
  await exam.getByRole('button', { name: 'Guardar registro' }).click();
  await exam.locator('html').evaluate(() => window.M.loadExam(window.M.newExam()));

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await cardAction(bank, 'Pasaje paralelo', 'atl-card-use', 'Usar como examen');
  await expect(exam.getByText(/Coincidencia parcial · examen «Pasaje PAU».*Realizado/)).toBeVisible();
  await capture(page, testInfo, 'aviso');
  await exam.getByRole('button', { name: 'Volver', exact: true }).click();
  await expect(exam.locator('[data-k="texto"]')).toHaveValue('');
  await exam.getByRole('button', { name: 'Banco de textos…' }).click();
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
  await cardAction(bank, 'Pasaje PAU', 'atl-card-more', 'Ver usos anteriores');
  const history = notebook.locator('.atl-teacher-history');
  await history.getByRole('button', { name: 'Reservar para examen' }).click();
  await expect(history).toContainText('Reserva activa');
  await notebook.locator('.modal:has(.atl-teacher-history) .xbtn').click();
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  page.once('dialog', dialog => dialog.accept('Cuaderno de otoño'));
  await notebook.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await openNotebookAdd(notebook);
  await notebook.getByRole('button', { name: 'Banco propio' }).click();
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
  await expect(exam.getByRole('listitem').filter({ hasText: /Coincidencia parcial · cuaderno «Cuaderno de otoño».*Entregado.*Mismo curso académico y nivel/ }))
    .toBeVisible({ timeout: 15000 });
});

test('el banco recupera el desplazamiento aunque el orden dependa del historial', async ({ context, page }) => {
  await context.addInitScript(() => { history.scrollRestoration = 'manual'; });
  const { notebook, bank } = await seed(page);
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
  const sync = target => target.locator('#app-dropbox-sync').evaluate(button => button.click());
  await sync(page);
  await expect.poll(() => {
    const data = files.get('/thesaurus-sync-v1.json');
    return data && JSON.parse(data.body).data.teacher;
  }).toEqual(claims);

  const device2 = await browser.newContext();
  try {
    await isolateBank(device2);
    await connectTestDropbox(device2, files, revision);
    const second = await device2.newPage();
    await second.goto(new URL(path, page.url()).href);
    await expect(frames(second).bank.getByRole('searchbox')).toBeVisible();
    await Promise.all([
      second.waitForEvent('framenavigated', frame => frame === second.mainFrame()),
      sync(second)
    ]);
    await expect(second.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.');
    await expect(frames(second).bank.getByRole('searchbox')).toBeVisible();
    expect(await second.evaluate(async () => (await import('./teacher-records.js')).localTeacherRecords())).toEqual(claims);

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
  } finally { await device2.close(); }
});
