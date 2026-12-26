import { test, expect } from './isolated-bank.mjs';
import { useSinglePanel, openBankAdd } from './scrinium-ui.mjs';

const root = '/ThesaurusScriptorumLatinorum/';
const passage = 'Cæsar posterō diē castra movit. Ponte facto exercitus missus est, sociusque mansit.';

async function openContext(frame, field, word, action) {
  await field.evaluate((area, selection) => {
    const start = area.value.indexOf(selection);
    if (start < 0) throw new Error('Selección ausente.');
    area.focus();
    area.setSelectionRange(start, start + selection.length);
  }, word);
  await field.press('Shift+F10');
  await frame.getByRole('menuitem', { name: action, exact: true }).click();
}

test('Examinator reutiliza Collatinus y conserva la agrupación en el examen y sus exportaciones', async ({ page }) => {
  // A controlling service worker can make Playwright's page.route miss a
  // request. Intercept only the publisher URL at the frame's fetch boundary,
  // before the app loads; leave all real application/worker requests intact.
  await page.context().addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.scriniumGaffiotDownloadRequests = [];
    window.fetch = (resource, options) => {
      const url = new URL(typeof resource === 'string' ? resource : resource instanceof URL ? resource.href : resource.url, location.href);
      if (url.origin === 'https://raw.githubusercontent.com' &&
          url.pathname.startsWith('/Gaffiot/digital-gaffiot-json/') &&
          url.pathname.endsWith('/gaffiot.json')) {
        window.scriniumGaffiotDownloadRequests.push(url.href);
        return Promise.reject(new TypeError('Conexión interrumpida en la prueba de Gaffiot'));
      }
      return originalFetch(resource, options);
    };
  });
  const downloadRequests = () => body.evaluate(() => window.scriniumGaffiotDownloadRequests.slice());
  const started = [];
  page.on('request', request => { if (request.url().includes('gaffiot-worker.mjs')) started.push(request.url()); });
  await page.goto(root + '#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const field = frame.locator('textarea[data-k="texto"]');
  const body = frame.locator('body');
  await field.fill(passage);
  await expect.poll(() => body.evaluate(() => M.S.textAnalyzed)).toBe(passage);
  const grouping = await body.evaluate(() => {
    const { tokens } = M.S;
    const compound = tokens.find(token => token.w === 'missus');
    const auxiliary = tokens.find(token => token.w === 'est');
    window.scriniumAnalyze = 0;
    const call = M.call;
    M.call = function (action, ...args) {
      if (action === 'analyze') window.scriniumAnalyze++;
      return call.call(this, action, ...args);
    };
    return [compound.group, auxiliary.group, tokens.indexOf(compound), tokens.indexOf(auxiliary)];
  });
  const [compound, auxiliary, first, second] = grouping;
  expect(compound).toEqual([first, second]);
  expect(auxiliary).toEqual(compound);
  await openContext(frame, field, 'diē', 'Reconocer expresiones y nombres');
  const card = frame.locator('.ex-latin-card');
  await expect(card).toHaveCount(1);
  await expect(card.locator('.ex-latin-lemma')).not.toHaveCount(0);
  await expect(card.locator('.scrinium-collatinus-title')).toHaveText('Lexicon Classicum');
  await expect(card).toHaveCSS('font-family', /Gentium Book Plus/);
  await expect(card.getByText('postero die', { exact: true })).toBeVisible();
  expect(started).toHaveLength(0);
  expect(await downloadRequests()).toEqual([]);
  expect(await body.evaluate(() => window.scriniumAnalyze)).toBe(0);
  await card.getByRole('button', { name: 'Confirmar en vocabulario' }).click();
  await expect.poll(() => body.evaluate(() => M.S.scriniumLexical?.[0]?.state.accepted.length)).toBe(1);
  await body.evaluate(async () => { await M.analyzeNow(true); await M.refreshVocab(); });
  const exports = await body.evaluate(async () => {
    const print = M.Exam.printDoc(M.S);
    const encoded = await M.Exam.docx(M.S);
    const zip = await JSZip.loadAsync(encoded, { base64: true });
    const parsed = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
    const html = new DOMParser().parseFromString(print, 'text/html');
    return [html.querySelector('.voc').textContent, parsed.documentElement.textContent,
      html.querySelector('.scrinium-lexical-extension') === null, await M.persistNow()];
  });
  expect(exports[0]).toContain('"al día siguiente"');
  expect(exports[1]).toContain('"al día siguiente"');
  expect(exports.slice(2)).toEqual([true, true]);
  await page.reload();
  await openContext(frame, field, 'posterō', 'Abrir Lexicon Classicum');
  await card.getByText('Diccionario Gaffiot', {exact:true}).click();
  await expect(card.locator('.scrinium-lexical-status')).toHaveText('Importe primero el Gaffiot original.');
  // No network access before an explicit download, and manual import stays
  // available when the original publisher cannot be reached.
  const sourceUrl = 'https://raw.githubusercontent.com/Gaffiot/digital-gaffiot-json/f88dc7480d44e6f3713e46770ef2c473fee77694/gaffiot.json';
  const download = card.getByRole('button', { name: 'Descargar e instalar Gaffiot' });
  await expect(download).toBeVisible();
  await expect(card.getByText('No instalado en este dispositivo.')).toBeVisible();
  expect(await downloadRequests()).toEqual([]);
  await download.click();
  await expect(card.locator('.scrinium-lexical-status')).toContainText('No se pudo descargar Gaffiot');
  expect(await downloadRequests()).toEqual([sourceUrl]);
  await expect(download).toBeEnabled();
  await expect(card.getByRole('button', { name: 'Importar JSON' })).toBeEnabled();
  const source = [{ id: 1, latin_raw: '1 posterus', latin: '1 postĕrus,',
    french: String.raw`\gras{suivant} \lat{posterus} \aut{Cic.} \refch{1}` },
    { id: 2, latin_raw: '2 posterus', latin: '2 postĕrus,', french: 'qui vient après' }];
  await card.getByLabel('JSON original de Gaffiot').setInputFiles({
    name: 'dict.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(source)),
  });
  // The card grows when settings, error feedback and the selected filename
  // are shown. Its scrollable container must stay inside the iframe viewport.
  await expect.poll(() => card.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const view = element.ownerDocument.defaultView;
    return rect.top >= -1 && rect.left >= -1 &&
      rect.bottom <= view.innerHeight + 1 && rect.right <= view.innerWidth + 1;
  })).toBe(true);
  await card.getByRole('button', { name: 'Importar JSON' }).click();
  await expect(card.locator('.scrinium-gaffiot-definition').first()).toBeVisible();
  await expect(card.getByText('Instalado en este dispositivo. Disponible sin conexión.')).toBeVisible();
  const confirmation = page.waitForEvent('dialog').then(async dialog => {
    expect(dialog.message()).toContain('¿Borrar la copia local de Gaffiot?');
    await dialog.dismiss();
  });
  await Promise.all([confirmation, card.getByRole('button', { name: 'Borrar diccionario local' }).click()]);
  await expect(card.locator('.scrinium-dictionary')).toHaveJSProperty('open', true);
  await expect(card.locator('.scrinium-gaffiot-definition')).toHaveText(['suivant posterus Cic. 1', 'qui vient après']);
  await expect(card.locator('.scrinium-gaffiot-headword')).toHaveText(['1 postĕrus,', '2 postĕrus,']);
  await expect(card.locator('.scrinium-gaffiot-definition strong')).toHaveText('suivant');
  await expect(card.locator('.scrinium-gaffiot-definition i[lang="la"]')).toHaveText('posterus');
  await expect(card.locator('.scrinium-gaffiot-refch')).toHaveText('1');
  await expect(card.locator('.scrinium-gaffiot-definition').first()).toHaveCSS('font-family', /Gentium Book Plus/);
  const oled = await card.evaluate(element => {
    const html = element.ownerDocument.documentElement;
    const original = html.getAttribute('data-theme');
    try {
      html.setAttribute('data-theme', 'oled');
      const color = getComputedStyle(element).backgroundColor;
      const head = getComputedStyle(element.querySelector('.ex-latin-card-head')).backgroundColor;
      return { color, head };
    } finally {
      if (original === null) html.removeAttribute('data-theme');
      else html.setAttribute('data-theme', original);
    }
  });
  expect(oled.color).toBe('rgb(0, 0, 0)');
  expect(oled.head).toBe(oled.color);
  await expect(card.getByRole('button', { name: 'Separar del vocabulario' })).toBeVisible();
  // A failed replacement must not erase the existing local dictionary.
  await download.click();
  await expect(card.locator('.scrinium-lexical-status')).toContainText('No se pudo descargar Gaffiot');
  expect(await downloadRequests()).toEqual([sourceUrl, sourceUrl]);
  await expect(download).toBeEnabled();
  await expect(card.locator('.scrinium-dictionary')).toHaveJSProperty('open', true);
  await expect(card.locator('.scrinium-gaffiot-definition')).toHaveText(['suivant posterus Cic. 1', 'qui vient après']);
  const copy = await body.evaluate(async () => {
    const id = 'lexical-browser-test';
    const snapshot = { ...M.S, atlArchiveId: id, atlArchiveRevision: crypto.randomUUID() };
    await M.atlRecordExam(id, 'Examen léxico', snapshot, null);
    const { captureBackup, readSyncData, validateSyncData } = await import('/ThesaurusScriptorumLatinorum/backup-store.js');
    const sync = validateSyncData((await readSyncData()).data);
    const backup = await captureBackup({ track: false });
    return { sync: JSON.stringify(sync), backup: JSON.stringify(backup) };
  });
  expect(copy.backup).toContain('scriniumLexical');
  for (const payload of [copy.sync, copy.backup]) {
    expect(payload).not.toContain('qui vient après');
    expect(payload).not.toContain('scrinium-lexico-gaffiot-v1');
  }
  await page.context().setOffline(true);
  await expect(card.locator('.scrinium-dictionary')).toHaveJSProperty('open', true);
  await expect(card.locator('.scrinium-gaffiot-definition')).toHaveText(['suivant posterus Cic. 1', 'qui vient après']);
  await page.context().setOffline(false);
  await card.getByRole('button', { name: 'Separar del vocabulario' }).click();
  await expect.poll(() => body.evaluate(() => M.S.scriniumLexical[0].state.accepted.length)).toBe(0);
  await openContext(frame, field, 'posterō', 'Deshacer');
  await expect.poll(() => body.evaluate(() => M.S.scriniumLexical[0].state.accepted.length)).toBe(1);
});

test('Cuaderno conserva la expresión confirmada al recargar la vista del pasaje', async ({ page }) => {
  await page.goto(root);
  await useSinglePanel(page);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const dialog = frame.locator('.modal').last();
  await openBankAdd(bank);
  await bank.getByRole('button', { name: 'Pegar texto' }).click();
  await dialog.getByRole('textbox', { name: 'Título', exact: true }).fill('Pasaje léxico');
  await dialog.getByRole('textbox', { name: 'Texto latino', exact: true }).fill(passage);
  await dialog.getByRole('button', { name: 'Guardar en el banco' }).click();
  const card = bank.locator('.atl-bank-card').filter({ hasText: 'Pasaje léxico' });
  await card.click();
  await dialog.getByRole('button', { name: 'Usar para cuaderno', exact: true }).click();
  const picker = frame.locator('.atl-use-notebook-picker');
  page.once('dialog', prompt => prompt.accept('Cuaderno léxico'));
  await picker.getByRole('button', { name: 'Crear nuevo cuaderno', exact: true }).click();
  await expect(picker).toBeHidden();
  await frame.getByRole('button', { name: 'Editar texto', exact: true }).click();
  const field = frame.locator('.edition-menu-text textarea').last();
  await openContext(frame, field, 'diē', 'Reconocer expresiones y nombres');
  const lexical = frame.locator('.edition-lexical-card');
  await expect(lexical.locator('.edition-lexical-lemma')).not.toHaveCount(0);
  await expect(lexical.locator('.scrinium-collatinus-title')).toHaveText('Lexicon Classicum');
  await expect(lexical).toHaveCSS('font-family', /Gentium Book Plus/);
  await lexical.getByRole('button', { name: 'Confirmar en vocabulario' }).click();
  await expect(frame.locator('.edition-vocabulary')).toContainText('"al día siguiente"');
  await expect.poll(() => page.evaluate(async () => {
    const { readSyncData, validateSyncData } = await import('/ThesaurusScriptorumLatinorum/backup-store.js');
    return JSON.stringify(validateSyncData((await readSyncData()).data)).includes('scriniumLexical');
  })).toBe(true);
  await page.reload();
  await frame.getByRole('button', { name: 'Abrir cuaderno «Cuaderno léxico»' }).click();
  await expect(frame.locator('.edition-vocabulary')).toContainText('"al día siguiente"');
  const portable = await frame.locator('body').evaluate(async () => {
    const prefix = '/ThesaurusScriptorumLatinorum/modulos/cuaderno-integrado/';
    const { WorkspaceRepository } = await import(prefix + 'storage/workspace-repository.js');
    const { createNotebookDocx } = await import(prefix + 'export/notebook-documents.js');
    const { renderNotebookPrintPages } = await import(prefix + 'ui/atl-edition.js');
    const { edition } = (await new WorkspaceRepository().listEditions()).find(entry => entry.edition.title === 'Cuaderno léxico');
    return {
      print: renderNotebookPrintPages(edition).querySelector('.edition-vocabulary')?.textContent,
      word: new TextDecoder().decode(createNotebookDocx(edition)).includes('al día siguiente'),
    };
  });
  expect(portable.print).toContain('"al día siguiente"');
  expect(portable.word).toBe(true);
});

test('las correcciones antiguas de homónimos esperan asignación docente y respetan una revisión concurrente', async ({ page }) => {
  await page.goto(root + '#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const html = frame.locator('html');
  await expect(html).toHaveAttribute('data-atl-exam-ready', 'true');
  const readings = await html.evaluate(async () => {
    const matches = new Map(await M.call('vocabularyIdentities', {lemmas:['liber']}));
    const readings = matches.get('liber');
    localStorage.setItem('atl-v1:examinator.vocabulario', JSON.stringify([
      { lema:'liber', head:'liber', trad:'Corrección docente antigua', formas:[], note:'Nota conservada' }
    ]));
    M.openVocabulary();
    return readings.map(row => row.lid);
  });
  expect(readings.length).toBeGreaterThan(1);
  await frame.getByText('Revisar correcciones homónimas', {exact:true}).click();
  const choice = frame.getByRole('combobox', {name:'liber · Corrección docente antigua · Nota conservada'});
  const assign = frame.getByRole('button', {name:'Asignar lectura'});
  await expect(choice).toHaveValue('');
  await expect(assign).toBeDisabled();
  await choice.selectOption(String(readings[0]));
  await html.evaluate(() => {
    const key = 'atl-v1:examinator.vocabulario';
    const rows = JSON.parse(localStorage.getItem(key));
    rows[0].trad = 'Corrección de otra ventana';
    localStorage.setItem(key, JSON.stringify(rows));
  });
  await assign.click();
  await expect(frame.getByRole('status').filter({hasText:'La corrección cambió en otra ventana'})).toBeVisible();
  expect(await html.evaluate(() => M.Vocabulary.rows()[0].collatinusLid)).toBeUndefined();
  await frame.getByRole('button', {name:'Cancelar', exact:true}).click();
  await html.evaluate(() => M.openVocabulary());
  await frame.getByText('Revisar correcciones homónimas', {exact:true}).click();
  await frame.getByRole('combobox', {name:'liber · Corrección de otra ventana · Nota conservada'}).selectOption(String(readings[1]));
  await assign.click();
  await expect(frame.getByText('Lectura asignada.', {exact:true})).toBeVisible();
  expect(await html.evaluate(() => M.Vocabulary.rows()[0])).toMatchObject({
    collatinusLid: readings[1], trad:'Corrección de otra ventana', note:'Nota conservada'
  });
});
