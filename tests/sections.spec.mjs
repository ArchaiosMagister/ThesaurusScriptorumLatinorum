import { useSinglePanel, openShellSettings } from './scrinium-ui.mjs';
import { orderBank, closeBankFilters, editBankCard, openActions, openBankAdd, openBankFilters, openBankManagement, openNotebookAdd, selectBankFilter, tagBankCard } from './scrinium-ui.mjs';
import {isolateAnalysis} from './isolated-analysis.mjs';
import { expect, test, isolateBank } from './isolated-bank.mjs';
import { expectSavedExamRevision } from './exam-save-assertions.mjs';

const path = '/ThesaurusScriptorumLatinorum/';

test('la cabecera usa el margen seguro y reparte los controles sin desbordar', { tag: '@banco-docente' }, async ({ page }) => {
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-scrinium-startup','ready');
  for (const width of [320,340,360,390,760,820,1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layouts = await page.locator('header').evaluate(header => {
      const measure = selector => [...header.querySelectorAll(selector)].filter(control => control.getClientRects().length).map(control => {
        const { left, right, top, width, height } = control.getBoundingClientRect();
        return { id: control.id || control.className, left, right, top, width, height };
      });
      const version = header.querySelector('#app-version');
      const previous = { text: version.textContent, hidden: version.hidden };
      const measureLayout = () => ({
        top: header.getBoundingClientRect().top,
        safeTop: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-safe-top')),
        touch: matchMedia('(pointer: coarse)').matches,
        tabs: measure('nav button'),
        actions: measure('.app-actions > :is(button, label)'),
        syncIcon: measure('#app-dropbox-sync svg')[0],
        syncLabelOverflow: (() => {
          const label = header.querySelector('#app-dropbox-sync span');
          return label.scrollWidth - label.clientWidth;
        })(),
      });
      const before = measureLayout();
      // The service worker may announce its revision at any point in startup.
      // Measure the exact same layout with the revision present, deterministically.
      version.textContent = 'Versión ffffffff00';
      version.hidden = false;
      const withRevision = measureLayout();
      version.textContent = previous.text;
      version.hidden = previous.hidden;
      return [before, withRevision];
    });
    for (const [state, layout] of layouts.entries()) {
      expect(layout.top).toBe(layout.safeTop);
      const vertical = await page.locator('nav').getAttribute('aria-orientation') === 'vertical';
      expect(new Set(layout.tabs.map(tab => vertical ? tab.left : tab.top)).size).toBe(1);
      expect(layout.actions).toHaveLength(3);
      if (width > 680) {
        const sync = layout.actions.find(control => control.id === 'app-dropbox-sync');
        expect(layout.syncIcon.width).toBeGreaterThanOrEqual(12);
        expect(layout.syncIcon.height).toBeGreaterThanOrEqual(12);
        expect(layout.syncIcon.left).toBeGreaterThanOrEqual(sync.left);
        expect(layout.syncIcon.right).toBeLessThanOrEqual(sync.right);
      }
      expect(layout.syncLabelOverflow, 'Etiqueta Dropbox · ' + width + ' px · revisión ' + state).toBeLessThanOrEqual(1);
      for (const group of [layout.tabs, layout.actions]) {
        for (const [index, control] of group.entries()) {
          if (index) {
            const previous = group[index-1];
            if (vertical && group === layout.tabs) expect(control.top).toBeGreaterThanOrEqual(previous.top + previous.height);
            else expect(control.left).toBeGreaterThanOrEqual(previous.right);
          }
          expect(control.height).toBeGreaterThanOrEqual(layout.touch ? 44 : 34);
          expect(control.height, control.id + ' · ' + width + ' px · revisión ' + state).toBeLessThanOrEqual(52);
          expect(control.left).toBeGreaterThanOrEqual(0);
          expect(control.right).toBeLessThanOrEqual(width);
          if (group === layout.tabs) expect(Math.abs(control.width - group[0].width)).toBeLessThan(1);
        }
      }
    }
  }
  const tabs = page.getByRole('tablist').getByRole('tab');
  await page.setViewportSize({ width: 320, height: 900 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  for (const tab of (await tabs.all()).slice(1)) {
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(await tab.evaluate(button => {
      const range = document.createRange();
      range.selectNodeContents(button.querySelector('span'));
      const [text, ...nextLines] = range.getClientRects();
      const box = button.getBoundingClientRect();
      return text && !nextLines.length && text.left >= box.left && text.right <= box.right;
    }), await tab.textContent()).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const selectedColors = new Set();
  await tabs.last().click();
  for (const tab of await tabs.all()) {
    const restingColor = await tab.evaluate(button => getComputedStyle(button).backgroundColor);
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    const activeColor = await tab.evaluate(button => getComputedStyle(button).backgroundColor);
    expect(activeColor).not.toBe(restingColor);
    selectedColors.add(activeColor);
  }
  expect(selectedColors.size).toBe(4);
});


test('la botonera general conserva contraste y estado activo en los tres temas', {tag:'@banco-docente'}, async ({page})=>{
  await page.goto(path);
  const root=page.locator('html');
  const initial=await root.getAttribute('data-theme');
  try {
    for(const theme of ['light','dark','oled']){
      await page.mouse.move(1,1);
      await root.evaluate((el,value)=>{el.dataset.theme=value;},theme);
      const measured=await page.locator('header').evaluate(header=>{
        const nav=header.querySelector('nav');
        const active=nav.querySelector('[aria-selected="true"]');
        const resting=nav.querySelector('[aria-selected="false"]');
        const search=header.querySelector('#app-search');
        const sync=header.querySelector('#app-dropbox-sync');
        const style=el=>getComputedStyle(el);
        const luminance=color=>{
          const values=color.match(/[\d.]+/g).slice(0,3).map(n=>Number(n)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
          return values[0]*.2126+values[1]*.7152+values[2]*.0722;
        };
        const contrast=(a,b)=>{const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (values[0]+.05)/(values[1]+.05);};
        const background=style(header).backgroundColor;
        return {active:contrast(style(active).color,style(active).backgroundColor),
          resting:contrast(style(resting).color,background),action:contrast(style(search).color,background),
          sync:contrast(style(sync).color,background),sameOutline:(search.matches(':hover')&&!search.disabled)===(sync.matches(':hover')&&!sync.disabled)?style(search).borderTopColor===style(sync).borderTopColor:style(search).borderTopColor!==style(sync).borderTopColor,
          activeMarker:style(active).boxShadow!=='none',different:style(active).backgroundColor!==style(resting).backgroundColor};
      });
      for(const field of ['active','resting','action','sync'])expect(measured[field],theme+' '+field).toBeGreaterThanOrEqual(4.5);
      expect(measured.sameOutline).toBe(true);
      expect(measured.activeMarker).toBe(true);
      expect(measured.different).toBe(true);
    }
  }finally{await root.evaluate((el,value)=>{if(value===null)delete el.dataset.theme;else el.dataset.theme=value;},initial);}
});

test('arrancan los tres módulos reales y se conserva el editor al cambiar de pestaña', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(path);
  await expect(page.getByRole('tab', { name: 'Banco de textos' })).toHaveAttribute('aria-selected', 'true');
  const tabAlignment = await page.getByRole('tablist', { name: 'Secciones' }).getByRole('tab')
    .evaluateAll(tabs => {
      const axis = tabs[0].parentElement.getAttribute('aria-orientation') === 'vertical' ? 'left' : 'top';
      return tabs.map(tab => Math.round(tab.getBoundingClientRect()[axis]));
    });
  expect(new Set(tabAlignment).size).toBe(1);
  const notebookFrame = page.locator('#panel-cuaderno iframe');
  const notebook = notebookFrame.contentFrame();
  const bank = notebook.getByRole('region', { name: 'Banco de textos propios' });
  await openBankAdd(bank);
  await expect(bank.getByRole('button', { name: 'Importar Word o TXT' })).toBeVisible();
  await openBankManagement(bank);
  await expect(bank.getByRole('button', { name: 'Auditar textos repetidos' })).toBeVisible();
  await expect(notebook.getByRole('heading', { name: 'Mis cuadernos' })).toBeHidden();
  await expect(notebook.getByRole('button', { name: 'Nuevo cuaderno', exact: true, includeHidden: true })).toBeHidden();
  await expect(notebook.getByText('Copia integral del espacio de trabajo', { exact: true })).toBeHidden();
  await expect(notebook.locator('#editor > .cuaderno-home:not(.atl-bank)')).toHaveAttribute('hidden', '');
  await expect(page.locator('#panel-examinator iframe')).toHaveCount(0);

  const originalNotebookFrame = await notebookFrame.elementHandle();
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  await expect(notebook.getByRole('heading', { name: 'Mis cuadernos', exact: true })).toBeVisible();
  await expect(bank).toBeHidden();
  expect(await notebookFrame.evaluate((node, original) => node === original, originalNotebookFrame)).toBe(true);

  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await expect(exam.locator('#btnSave')).toBeAttached();
  await expect.poll(() => exam.locator('html').evaluate(() => Boolean(window.M?.S))).toBe(true);
  const originalFrame = await page.locator('#panel-examinator iframe').elementHandle();
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await page.getByRole('tab', { name: 'Examinator' }).click();
  expect(await page.locator('#panel-examinator iframe').evaluate((node, original) => node === original, originalFrame)).toBe(true);
  expect(errors).toEqual([]);
});

test('el banco conserva la búsqueda al cambiar de pestaña y permite guardar textos sin cuaderno', async ({ page }) => {
  await page.goto(path);
  await useSinglePanel(page);
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  const bank = notebook.getByRole('region', { name: 'Banco de textos propios' });
  const wordPicker = page.waitForEvent('filechooser');
  await openBankAdd(bank);
  await bank.getByRole('button', { name: 'Importar Word o TXT' }).click();
  expect(await (await wordPicker).element().getAttribute('accept')).toContain('.docx');
  await openBankAdd(bank);
  await bank.getByRole('button', { name: 'Pegar texto' }).click();
  const modal = notebook.locator('.modal').last();
  await modal.getByRole('textbox', { name: 'Título' }).fill('Comienzo de la guerra de las Galias');
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  await expect(modal).toBeHidden();
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await expect(modal.getByRole('textbox', { name: 'Título' })).toHaveValue('Comienzo de la guerra de las Galias');
  await modal.getByRole('textbox', { name: 'Texto latino' }).fill('Gallia est omnis divisa in partes tres.');
  await modal.getByRole('button', { name: 'Guardar en el banco' }).click();
  const search = bank.getByRole('searchbox');
  await expect(bank.getByRole('status').first()).toContainText('Mostrando 1 de 1');
  await search.fill('Gallia');
  await expect(bank.getByText('Comienzo de la guerra de las Galias', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  await expect(bank).toBeHidden();
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await expect(search).toHaveValue('Gallia');
});

test('las pestañas se pueden seleccionar mediante teclado y volver con el historial', async ({ page }) => {
  await page.goto(path);
  // The independent bootstrap intentionally delays interaction until the
  // runtime is ready. Test the actual keyboard behavior once it is enabled.
  const bankTab = page.getByRole('tab', { name: 'Banco de textos' });
  await expect(bankTab).toBeEnabled();
  await bankTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#cuadernos$/);
  await expect(page.getByRole('tab', { name: 'Cuadernos' })).toBeFocused();
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Banco de textos' })).toHaveAttribute('aria-selected', 'true');
});

test('un pasaje de la biblioteca se guarda en el banco y el cuaderno abierto se conserva', async ({ page }) => {
  await page.goto(path);
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  const bank = notebook.getByRole('region', { name: 'Banco de textos propios' });
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  page.once('dialog', dialog => dialog.accept('Lecturas de latín'));
  await notebook.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  const edition = notebook.getByRole('combobox', { name: 'Elegir cuaderno' });
  await expect(edition).toBeVisible();
  const editionId = await edition.inputValue();
  expect(editionId).not.toBe('');

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await expect(edition).toBeHidden();
  await expect(notebook.locator('#preview')).toBeHidden();
  await openBankAdd(bank);
  await bank.getByRole('button', { name: 'Biblioteca latina' }).click();
  const library = notebook.locator('#lib');
  await expect(library.getByRole('button', { name: 'Volver al banco' })).toBeVisible();
  await library.locator('.atl-library-author[data-author="César"] > summary').click();
  await library.locator('.lrow').filter({ hasText: 'De bello Gallico' }).click();
  const line = library.locator('.rtext .rx').first();
  await expect(line).toBeVisible();
  await line.evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await library.getByRole('button', { name: 'Guardar en el banco' }).click();
  await expect(bank.getByRole('status').first()).toHaveText(/Mostrando (?:1 de 1 texto|1158 de 1158 textos)$/);
  const count = bank.getByRole('status').first();
  await openBankFilters(bank, 'origin');
  const origin = bank.getByRole('combobox', { name: 'Filtrar textos por procedencia' });
  const usage = bank.getByRole('combobox', { name: 'Filtrar textos por uso' });
  await origin.selectOption({label:'Textos propios'});
  await expect(count).toContainText('Mostrando 0 de 1');
  await origin.selectOption('library');
  await usage.selectOption('unused');
  await expect(count).toContainText('Mostrando 1 de 1');
  await usage.selectOption('used');
  await expect(count).toContainText('Mostrando 0 de 1');

  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  await expect(edition).toHaveValue(editionId);
  await expect(bank).toBeHidden();
  await openNotebookAdd(notebook);
  await notebook.getByRole('button', { name: 'Texto del banco', exact: true }).click();
  const pickerUsage = notebook.locator('.original-bank-picker').getByLabel('Uso académico');
  await notebook.getByRole('searchbox',{name:'Buscar textos guardados'}).fill('De bello Gallico · I t');
  await pickerUsage.selectOption('used');
  await expect(notebook.locator('.original-bank-result-count')).toContainText('0 de 1');
  await pickerUsage.selectOption('unused');
  await notebook.locator('.original-bank-picker').getByRole('button', { name: /^Añadir «De bello Gallico · I t»/ }).click();
  await expect(notebook.locator('.original-bank-picker')).toBeHidden();
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await openBankFilters(bank, 'origin');
  await expect(origin).toHaveValue('library');
  await expect(usage).toHaveValue('used');
  const notebooks = bank.getByRole('checkbox', {name:'Cuadernos', exact:true});
  await notebooks.uncheck();
  await expect(count).toContainText('Mostrando 0 de 1');
  await notebooks.check();
  await closeBankFilters(bank);
  await expect(count).toContainText('Mostrando 1 de 1');
  const historyBadge = bank.getByRole('button', { name: 'Usado · Lecturas de latín' });
  await expect(historyBadge).toBeVisible();
  await historyBadge.click();
  await expect(notebook.locator('.atl-usage-summary strong')).toHaveText(['Lecturas de latín']);
});

async function seedBank(page, {personalOnly=false}={}) {
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await frame.getByRole('searchbox', { name: /Buscar en banco/ }).waitFor();
  await frame.locator('html').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { WorkspaceRepository } = await import('../storage/workspace-repository.js');
    const { upsertText } = await import('../core/editor-operations.js');
    const { attachGrammarTags } = await import('../core/grammar-tags.js');
    const repository = new IndexedDbCorpusRepository();
    const before = await repository.load();
    const workspace = new WorkspaceRepository();
    const workspaceBefore = await workspace.loadCorpus();
    const time = '2026-11-22T09:00:00.000Z';
    const absolute = 'gram.ablativo.absoluto';
    const participle = 'gram.participio';
    const examples = [
      ['Uno', 'Prima lux orta est.', '10', 'Bellum Gallicum', [absolute, participle]],
      ['Dos', 'Secunda lux orta est.', '2', 'Bellum Gallicum', [absolute, participle]],
      ['Tres', 'Tertia lux orta est.', '3', 'Bellum Gallicum', [absolute]],
      ['Cuatro', 'Quarta lux orta est.', '4', 'Bellum Civile', [absolute, participle]]
    ];
    let corpus = before.corpus;
    let editorial = workspaceBefore.corpus;
    for (const [title, latin, reference, work, tags] of examples) {
      const id = 'doc.' + title.toLowerCase();
      const draft = { title, latin, reference, work, author: 'César' };
      if (title === 'Cuatro') editorial = attachGrammarTags(upsertText(editorial, { ...draft, origin: undefined }, id, time), id, tags);
      else corpus = attachGrammarTags(upsertText(corpus, draft, id, time), id, tags);
    }
    await repository.save(corpus, before.revision);
    await workspace.saveCorpus(editorial, workspaceBefore.revision);
  });
  await page.reload();
  if (personalOnly) {
    await frame.getByRole('button', {name:'No PAU',exact:true}).click();
    await expect(frame.locator('.atl-bank-card')).toHaveCount(4);
    return frame;
  }
  await frame.getByText('Mostrando 4 de 4 textos', { exact: true }).waitFor();
  return frame;
}

test('el lector combina obra, búsqueda y etiquetas y recorre el orden de referencias', async ({ page }) => {
  await page.goto(path);
  const frame = await seedBank(page);
  await useSinglePanel(page);
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await openBankFilters(bank, 'origin', 'bibliography');
  await bank.getByRole('combobox', { name: 'Filtrar textos por procedencia' }).selectOption('unknown');
  await expect(bank.getByRole('status').first()).toContainText('Mostrando 1 de 4');
  await bank.getByRole('combobox', { name: 'Filtrar textos por procedencia' }).selectOption('');
  await bank.getByRole('combobox', { name: 'Filtrar textos por obra' }).selectOption('De bello Gallico');
  await closeBankFilters(bank);
  await bank.getByRole('searchbox', { name: 'Buscar en banco de textos propios' }).fill('lux');
  await openBankFilters(bank, 'grammar');
  for (const label of ['Ablativo absoluto', 'Participio concertado']) {
    const checkbox = bank.getByRole('checkbox', { name: label, exact: true, includeHidden: true });
    await checkbox.evaluate(node => {
      for (let group = node.closest('details'); group; group = group.parentElement.closest('details')) group.open = true;
    });
    await checkbox.check();
  }
  await expect(bank.getByRole('status').first()).toContainText('Mostrando 2 de 4');
  await expect(bank.locator('.atl-bank-card .atl-card-citation')).toHaveText([
    'César · De bello Gallico · 2', 'César · De bello Gallico · 10'
  ]);
  const reference = bank.getByRole('textbox', { name: 'Filtrar textos por referencia' });
  await reference.fill('2');
  await expect(bank.getByRole('status').first()).toContainText('Mostrando 1 de 4');
  await reference.clear();
  await closeBankFilters(bank);
  await bank.getByRole('button', { name: 'Abrir ficha de «Dos»' }).click();
  const reader = frame.locator('.modal .atl-bank-reader');
  await expect(reader.getByRole('status')).toHaveText('1 de 2');
  await expect(reader.getByRole('button', { name: 'Anterior', exact: true })).toBeDisabled();
  await reader.getByRole('button', { name: 'Siguiente' }).click();
  await expect(reader.getByRole('heading', { name: 'Uno' })).toBeVisible();
  await expect(reader.getByRole('status')).toHaveText('2 de 2');
  await frame.getByRole('button', { name: 'Volver al listado' }).click();
  await expect(bank.getByRole('searchbox', { name: 'Buscar en banco de textos propios' })).toHaveValue('lux');
  await openBankFilters(bank, 'grammar');
  await bank.getByRole('combobox', { name: 'Coincidencia gramatical' }).selectOption('any');
  await expect(bank.getByRole('status').first()).toContainText('Mostrando 3 de 4');
});

test('el Banco muestra, filtra y ordena la dificultad; la valoración docente se conserva y se puede retirar', async ({ page }) => {
  await page.goto(path);
  const frame = await seedBank(page);
  await useSinglePanel(page);
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const listing = bank.locator('.cuaderno-home-bank-list');
  await expect(listing.locator(':scope > article')).toHaveCount(4);
  await expect(listing.locator('details[open]')).toHaveCount(0);
  const columns = () => listing.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length);
  await expect.poll(columns).toBeGreaterThan(1);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(columns).toBe(1);
  expect(await bank.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize(viewport);
  await expect.poll(columns).toBeGreaterThan(1);

  const cards = listing.locator('.atl-bank-card');
  const card = bank.getByRole('button', { name: 'Abrir ficha de «Cuatro»' });
  await bank.getByRole('button', { name: 'Abrir ficha de «Cuatro»' }).click();
  const reader = frame.locator('.modal .atl-bank-reader');
  await expect(reader.locator('.atl-reader-difficulty')).toContainText('Estimada');
  await reader.getByRole('button', { name: 'Editar ficha', exact: true }).click();
  const editor = frame.locator('.modal').last();
  const teacher = editor.getByRole('combobox', { name: 'Dificultad docente' });
  await expect(teacher).toHaveValue('');
  await expect(editor.getByText(/^Estimación automática: /)).toBeVisible();
  await teacher.selectOption('5');
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(card.locator('.atl-card-difficulty')).toHaveAttribute('data-manual', 'true');
  const difficulty = bank.getByRole('combobox', { name: 'Filtrar textos por dificultad' });
  await selectBankFilter(bank, 'characteristics', difficulty, '5');
  await expect(cards).toHaveCount(1);
  await expect(card).toBeVisible();
  await selectBankFilter(bank, 'characteristics', difficulty, '');
  const order = bank.getByRole('combobox', { name: 'Ordenar textos del banco', includeHidden: true });
  await orderBank(bank, order, 'difficulty-desc');
  await expect(cards.first()).toHaveText(/Cuatro/);
  await page.reload();
  await expect(card.locator('.atl-card-difficulty')).toHaveText('5/5');
  const stored = await page.evaluate(async () => {
    const { captureBackup, readSyncData } = await import('./backup-store.js');
    const { payload } = await captureBackup();
    const { data } = await readSyncData();
    const workspace = 'atl-v1:cuaderno-textos-latinos-workspace';
    const difficultyIn = editor => editor[workspace].corpus[0][1].corpus.texts
      .find(item => item.id === 'doc.cuatro')?.difficulty;
    return [difficultyIn(payload.databases), difficultyIn(data.editor)];
  });
  expect(stored).toEqual([5, 5]);

  await bank.getByRole('button', { name: 'Abrir ficha de «Cuatro»' }).click();
  await expect(reader.locator('.atl-reader-difficulty')).toContainText('Docente');
  await reader.getByRole('button', { name: 'Editar ficha', exact: true }).click();
  await teacher.selectOption('');
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(card.locator('.atl-card-difficulty')).toHaveAttribute('data-manual', 'false');
  await selectBankFilter(bank, 'characteristics', difficulty, '5');
  await expect(cards).toHaveCount(0);
});

test('agrupa los infinitivos y aplica tiempo y voz sobre la misma forma', async ({ page }) => {
  await page.goto(path);
  const frame = await seedBank(page);
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const edit = title => tagBankCard(bank, title);
  const modal = frame.locator('.modal').last();
  async function assign(tense, voice) {
    await modal.getByRole('combobox', { name: 'Tiempo del infinitivo' }).selectOption(tense);
    await modal.getByRole('combobox', { name: 'Voz del infinitivo' }).selectOption(voice);
    await modal.getByRole('button', { name: 'Añadir infinitivo' }).click();
  }
  await edit('Uno');
  await expect(modal.locator('.cuaderno-bank-manual')).toHaveAttribute('open', '');
  await assign('presente', 'activo');
  await assign('perfecto', 'pasivo');
  await modal.getByRole('button', { name: 'Guardar etiquetas' }).click();
  await expect(modal).toBeHidden();
  await edit('Dos');
  await expect(modal.locator('.cuaderno-bank-manual')).toHaveAttribute('open', '');
  await assign('presente', 'pasivo');
  await modal.getByRole('button', { name: 'Guardar etiquetas' }).click();
  await openBankFilters(bank, 'grammar');
  await bank.getByRole('button', { name: 'Desplegar todas' }).click();
  await expect(bank.getByRole('checkbox', { name: 'Forma de infinitivo', exact: true })).toHaveCount(1);
  const forms = bank.locator('.atl-filter-family[data-family="infinitive"]');
  await expect(forms.getByRole('checkbox', { name: 'Forma de infinitivo', exact: true })).toBeVisible();
  await expect(bank.getByRole('checkbox', { name: 'Oración de infinitivo', exact: true })).toBeVisible();
  const tagSearch = bank.getByRole('searchbox', { name: 'Buscar etiquetas gramaticales' });
  await tagSearch.fill('infinitivo de presente');
  await expect(forms.getByRole('checkbox', { name: 'Forma de infinitivo', exact: true })).toBeVisible();
  await tagSearch.fill('');
  await expect(bank.getByRole('checkbox', { name: /Infinitivo de presente/ })).toHaveCount(0);
  for (const label of ['Gerundio', 'Gerundivo', 'Interrogativa indirecta']) {
    await expect(bank.getByRole('checkbox', { name: label, exact: true })).toHaveCount(0);
  }
  await bank.getByRole('checkbox', { name: 'Forma de infinitivo', exact: true }).check();
  await expect(bank.locator('.atl-bank-card')).toHaveCount(2);
  await bank.getByRole('combobox', { name: 'Tiempo del infinitivo' }).selectOption('presente');
  await bank.getByRole('combobox', { name: 'Voz del infinitivo' }).selectOption('pasivo');
  const results = bank.locator('.atl-bank-card');
  await expect(results).toHaveCount(1);
  await expect(results.first()).toHaveAccessibleName('Abrir ficha de «Dos»');
  await expect(results.first().locator('.atl-card-difficulty')).toHaveAttribute('data-level', /^[1-5]$/);
});

test('Selectividad combina año y comunidad, y el Banco ofrece etiquetas gramaticales específicas', async ({ page }) => {
  await page.goto(path);
  const frame = await seedBank(page);
  await useSinglePanel(page);
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const modal = frame.locator('.modal').last();
  async function mark(title, year, community) {
    await editBankCard(bank.getByRole('button', { name: 'Abrir ficha de «' + title + '»' }));

    await modal.getByRole('checkbox', { name: 'Selectividad', exact: true }).check();
    await modal.getByRole('spinbutton', { name: 'Año de Selectividad' }).fill(year);
    await modal.getByRole('combobox', { name: 'Comunidad autónoma' }).selectOption(community);
    await modal.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(modal).toBeHidden();
  }
  await mark('Uno', '2024', 'Andalucía');
  await mark('Dos', '2025', 'Galicia');
  await page.reload();
  await bank.getByRole('group', { name: 'Corpus' }).getByRole('button', { name: 'Selectividad' }).click();
  await openBankFilters(bank, 'pau');
  const listing = bank.getByRole('region', { name: 'Selectividad', exact: true });
  await expect(listing.locator('article')).toHaveCount(2);
  await bank.getByRole('combobox', { name: 'Filtrar por año de Selectividad' }).selectOption('2025');
  await bank.getByRole('combobox', { name: 'Filtrar por comunidad autónoma' }).selectOption('Andalucía');
  await expect(listing.locator('article')).toHaveCount(0);
  await bank.getByRole('combobox', { name: 'Filtrar por comunidad autónoma' }).selectOption('Galicia');
  await expect(listing.locator('article')).toHaveCount(1);
  await closeBankFilters(bank);
  await listing.getByRole('button', { name: 'Abrir ficha de «Dos»' }).click();
  await expect(frame.locator('.atl-reader-exam')).toHaveText('Selectividad · 2025 · Galicia');
  await modal.getByRole('button', { name: 'Volver al listado' }).click();
  await openBankFilters(bank, 'grammar');
  await expect(bank.getByRole('checkbox', { name: 'Demostrativo', exact: true })).toHaveCount(0);
  await expect(bank.getByRole('checkbox', { name: 'Cum preposición', exact: true })).toHaveCount(0);
  await expect(bank.getByRole('checkbox', { name: /^Demostrativo /, includeHidden: true })).toHaveCount(3);
});

test('planifica 50 lecturas con etiquetas trimestrales y refuerzo independiente', async ({ page }) => {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await bank.waitFor();
  await frame.locator('html').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { upsertText } = await import('../core/editor-operations.js');
    const { attachGrammarTags } = await import('../core/grammar-tags.js');
    const repository = new IndexedDbCorpusRepository();
    const before = await repository.load();
    let corpus = before.corpus;
    for (let i = 0; i < 50; i++) {
      const id = 'plan.' + i;
      corpus = upsertText(corpus, { title: 'Lectura ' + i, latin: 'Prima lux orta est ' + i + '.', author: 'César',
        reference: String(i), work: 'Bellum Gallicum', difficulty: 1 + Math.floor(i / 10) }, id, '2026-11-22T09:00:00.000Z');
      corpus = attachGrammarTags(corpus, id, [i % 2 ? 'gram.subjuntivo' : 'gram.ablativo.absoluto']);
    }
    await repository.save(corpus, before.revision);
  });
  await page.reload();
  await openBankManagement(bank);
  await bank.getByRole('button', { name: 'Crear cuaderno por trimestres' }).click();
  const dialog = frame.getByRole('dialog', { name: 'Crear cuaderno por trimestres' });
  const panel = frame.locator('.atl-bank-planner');
  const create = dialog.getByRole('button', { name: 'Crear cuaderno', exact: true });
  await expect(panel.getByText('Tercer trimestre · 15/15 · 50 candidatos')).toBeVisible();
  const firstPicker = panel.getByRole('group', { name: 'Selección de etiquetas para primer trimestre' });
  const personal = firstPicker.locator('details[data-group="Tiempos personales"]');
  await expect(personal).not.toHaveAttribute('open');
  await personal.locator(':scope > summary').click();
  const present = personal.getByRole('button', { name: 'Presente de indicativo activo', exact: true });
  await expect(present).toHaveText('Presente');
  const familyPositions = await personal.locator('.atl-picker-families > .atl-picker-family').evaluateAll(cards =>
    cards.slice(0, 2).map(card => ({ x: card.offsetLeft, y: card.offsetTop })));
  expect(familyPositions[0].y).toBe(familyPositions[1].y);
  expect(familyPositions[1].x).toBeGreaterThan(familyPositions[0].x);
  const activeForms = personal.locator('[data-tag-id^="gram.verbo."][data-tag-id$=".indicativo.activo"]').filter({ visible: true });
  const infectumForms = activeForms.filter({ hasText: /^(Presente|Imperfecto|Futuro)$/u });
  await expect(infectumForms).toHaveCount(3);
  const rows = await infectumForms.evaluateAll(buttons => buttons.map(button => Math.round(button.getBoundingClientRect().top)));
  expect(new Set(rows).size).toBe(1);
  await present.focus();
  await present.press('Space');
  await expect(present).toBeFocused();
  await expect(present).toHaveAttribute('aria-pressed', 'true');
  await present.press('Space');
  await expect(present).toHaveAttribute('aria-pressed', 'false');
  const perfectPassive = firstPicker.getByRole('checkbox', { name: 'Seleccionar Perfectum · subjuntivo pasivo en Tiempos personales para primer trimestre' });
  const perfectIndicativePassive = firstPicker.getByRole('checkbox', { name: 'Seleccionar Perfectum · indicativo pasivo en Tiempos personales para primer trimestre' });
  await perfectPassive.check();
  await expect(perfectPassive).toBeChecked();
  await expect(perfectIndicativePassive).not.toBeChecked();
  await expect(panel.locator('.atl-planner-selected > summary').first()).toHaveText('Orden de las etiquetas seleccionadas (2)');
  await perfectPassive.uncheck();

  const pronouns = firstPicker.getByRole('checkbox', { name: 'Seleccionar Pronombres para primer trimestre' });
  await pronouns.check();
  await firstPicker.locator('details[data-group="Pronombres"] > summary').click();
  const hic = firstPicker.getByRole('button', { name: 'Demostrativo hic', exact: true, pressed: true });
  await hic.click();
  await expect(pronouns).toHaveJSProperty('indeterminate', true);
  await expect(firstPicker.locator('details[data-group="Pronombres"] > summary')).toHaveText('Pronombres 17/18');
  await firstPicker.getByRole('button', { name: 'Limpiar etiquetas' }).click();
  await expect(pronouns).not.toBeChecked();

  const search = firstPicker.getByRole('searchbox');
  await search.fill('infinitivos');
  const infinitives = firstPicker.locator('details[data-group="Infinitivos"]');
  const formsAndConstruction = infinitives.locator('button[data-tag-id]:visible');
  const wholeFamily = firstPicker.getByRole('checkbox', { name: 'Seleccionar Infinitivos para primer trimestre' });
  await wholeFamily.check();
  await expect(formsAndConstruction.and(infinitives.locator('[aria-pressed="true"]'))).toHaveCount(10);
  await expect(infinitives.locator('[data-tag-id="gram.inf.forma"]')).toHaveAttribute('aria-pressed', 'false');
  await wholeFamily.uncheck();

  await search.fill('Ablativo absoluto');
  await firstPicker.getByRole('button', { name: 'Ablativo absoluto', exact: true, pressed: false }).click();
  await search.fill('gram.subjuntivo');
  await firstPicker.getByRole('button', { name: 'Subjuntivo', exact: true, pressed: false }).click();
  const ordered = panel.locator('.atl-planner-term').first().locator('.atl-planner-selected');
  await ordered.locator('summary').click();
  await ordered.getByRole('button', { name: 'Subir Subjuntivo' }).click();
  await expect(ordered.locator('li').first()).toContainText('Subjuntivo');
  await ordered.getByRole('button', { name: 'Quitar Subjuntivo' }).click();
  await panel.getByText('Segundo trimestre', { exact: true }).click();
  const secondPicker = panel.getByRole('group', { name: 'Selección de etiquetas para segundo trimestre' });
  await secondPicker.getByRole('searchbox').fill('gram.subjuntivo');
  await secondPicker.getByRole('button', { name: 'Subjuntivo', exact: true, pressed: false }).click();
  await expect(panel.getByText('Tercer trimestre · 15/15 · 50 candidatos')).toBeVisible();
  await expect(panel.getByText('Refuerzo del primer trimestre · 2/2 · 25 candidatos')).toBeVisible();
  await panel.getByText('Plantillas de programación', { exact: true }).click();
  await panel.getByRole('textbox', { name: 'Nombre de la plantilla' }).fill('Programa de prueba');
  await panel.getByRole('button', { name: 'Guardar nueva' }).click();
  await expect(panel.getByRole('combobox', { name: 'Plantilla', exact: true }).locator('option:checked'))
    .toHaveText('Programa de prueba');
  await expect.poll(() => page.evaluate(async () => {
    const { captureBackup } = await import('./backup-store.js');
    const backup = await captureBackup();
    return Object.values(backup.payload.preferences).some(value => value.includes('Programa de prueba'));
  })).toBe(true);
  const third = panel.locator('[data-period="trimestre-3"]');
  if (await third.getAttribute('open') === null) await third.locator('summary').click();
  await third.getByRole('button', { name: /^Bajar «/ }).first().click();
  await create.click();
  await expect(frame.locator('.atl-organize-main')).toContainText('Textos del cuaderno (50)');
  const { edition } = await notebookSnapshot(frame, 'Lecturas por trimestres');
  expect(new Set(edition.placements.map(item => item.source.sourceId)).size).toBe(50);
  expect(edition.placements.map(item => item.period)).toEqual([
    ...Array(15).fill('trimestre-1'), ...Array(15).fill('trimestre-2'),
    ...Array(15).fill('trimestre-3'), 'refuerzo-1', 'refuerzo-1', 'refuerzo-2', 'refuerzo-2', 'refuerzo-3'
  ]);
  expect(edition.placements.flatMap(item => item.grammaticalTagIds)).toEqual(
    expect.arrayContaining(['gram.subjuntivo', 'gram.ablativo.absoluto'])
  );
  const word = await frame.locator('html').evaluate(async (_, edition) => {
    const { createNotebookDocx } = await import('../export/notebook-documents.js');
    return new TextDecoder().decode(createNotebookDocx(edition));
  }, edition);
  expect(word).toContain('Primer trimestre');
  expect(word).toContain('Refuerzo del primer trimestre');
  const printHeadings = await frame.locator('html').evaluate(async (_, edition) => {
    const { renderNotebookPrintPages } = await import('../ui/atl-edition.js');
    return [...renderNotebookPrintPages(edition).querySelectorAll('.atl-curriculum-print-period')]
      .map(item => item.textContent);
  }, edition);
  expect(printHeadings).toEqual(['Primer trimestre', 'Segundo trimestre', 'Tercer trimestre',
    'Refuerzo del primer trimestre', 'Refuerzo del segundo trimestre', 'Refuerzo del tercer trimestre']);
});

test('el selector trimestral en móvil combina accesos rápidos y conserva una plantilla histórica', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await bank.waitFor();
  const history = ['gram.inf.forma', 'gram.inf.presente', 'gram.inf.activo', 'gram.part.forma',
    'gram.voz.pasiva', 'gram.deponente', 'gram.infinitivo', 'custom.docente', 'custom.ausente'];
  await frame.locator('html').evaluate(async (_, history) => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { upsertText } = await import('../core/editor-operations.js');
    const { attachGrammarTags } = await import('../core/grammar-tags.js');
    const repository = new IndexedDbCorpusRepository();
    const before = await repository.load();
    let corpus = before.corpus;
    const custom = { id: 'custom.docente', label: 'Etiqueta docente de móvil', kind: 'custom', parentId: null };
    const texts = [
      ['Morfología', 'Volo proficisci.', ['gram.inf.presente.activo', 'gram.part.forma', 'gram.voz.pasiva', 'gram.deponente', custom.id]],
      ['Sintaxis', 'Legatos venire dicit.', ['gram.infinitivo']]
    ];
    for (const [title, latin, tags] of texts) {
      const id = 'movil.' + title.toLowerCase().replace('í', 'i');
      corpus = upsertText(corpus, { title, latin, author: 'César', work: '', reference: '' }, id, '2026-11-22T09:00:00.000Z');
      corpus = attachGrammarTags(corpus, id, tags, [custom]);
    }
    await repository.save(corpus, before.revision);
    localStorage.setItem('atl-v1:curriculum-template:994637a3-ec84-412d-b35c-92fe772a0002', JSON.stringify({
      name: 'Programa histórico', settings: {
        progression: 'specific', exam: 'all', filtered: false, excludedCourses: [],
        terms: [{ count: 1, review: 0, tags: history }, { count: 1, review: 0, tags: ['gram.infinitivo'] },
          { count: 0, review: 0, tags: [] }]
      }
    }));
  }, history);
  await page.reload();
  await openBankManagement(bank);
  await bank.getByRole('button', { name: 'Crear cuaderno por trimestres' }).click();
  const panel = frame.locator('.atl-bank-planner');
  const picker = panel.getByRole('group', { name: 'Selección de etiquetas para primer trimestre' });
  await expect(picker.locator('.atl-planner-tag-groups > div')).toHaveCount(8);
  await expect(picker.locator('.atl-planner-tag-groups details[open]')).toHaveCount(0);
  await picker.getByRole('button', { name: 'Expandir todo' }).click();
  await expect(picker.getByRole('button', { name: 'Etiqueta docente de móvil' })).toBeVisible();
  const groups = picker.locator('.atl-planner-tag-groups');
  expect(await groups.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await panel.evaluate(el => {
    const { left, right } = el.getBoundingClientRect();
    return left >= 0 && right <= innerWidth && el.scrollWidth <= el.clientWidth + 1;
  })).toBe(true);
  await picker.getByRole('button', { name: 'Plegar todo' }).click();
  await expect(groups.locator('details[open]')).toHaveCount(0);

  await picker.getByText('Selección rápida de formas personales', { exact: true }).click();
  await picker.getByRole('combobox', { name: 'Tema', exact: true }).selectOption('Perfectum');
  await picker.getByRole('combobox', { name: 'Modo', exact: true }).selectOption('subjuntivo');
  await picker.getByRole('combobox', { name: 'Voz o deponentes', exact: true }).selectOption('deponente');
  const quick = picker.getByRole('checkbox', { name: /Seleccionar formas coincidentes/ });
  await quick.check();
  const deponents = picker.locator('details[data-group="Deponentes"]');
  await expect(deponents.locator('[data-tag-id][aria-pressed="true"]')).toHaveCount(2);
  await expect(picker.locator('[data-tag-id][aria-pressed="true"]')).toHaveCount(2);
  await picker.getByRole('searchbox').fill('gram.verbo.perfecto.subjuntivo.deponente');
  const chip = picker.getByRole('button', { name: 'Perfecto de subjuntivo deponente', exact: true });
  expect((await chip.boundingBox()).height).toBeGreaterThanOrEqual(44);
  if (test.info().project.use.hasTouch) await chip.tap();
  else await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(quick).toHaveJSProperty('indeterminate', true);
  await picker.getByRole('searchbox').fill('');
  await expect(groups.locator('details[open]')).toHaveCount(0);

  await panel.getByText('Plantillas de programación', { exact: true }).click();
  await panel.getByRole('combobox', { name: 'Plantilla', exact: true }).selectOption({ label: 'Programa histórico' });
  await panel.getByRole('button', { name: 'Cargar', exact: true }).click();
  await expect(panel.locator('[role="status"]')).toContainText('custom.ausente');
  const first = panel.locator('[data-period="trimestre-1"]');
  await expect(first).toContainText('Cubiertas: Cualquier infinitivo, Infinitivo de presente, Infinitivo activo, Cualquier participio, Voz pasiva, Verbo deponente');
  await expect(first).toContainText('Cobertura insuficiente: Oración de infinitivo, custom.ausente');
  const second = panel.locator('[data-period="trimestre-2"]');
  await expect(second.locator('summary')).toContainText('1/1 · 1 candidatos');
  await expect(picker.locator('[data-tag-id="gram.inf.forma"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(picker.locator('[data-tag-id="gram.inf.presente.activo"]')).toHaveAttribute('aria-pressed', 'false');
  const ordered = panel.locator('.atl-planner-term').first().locator('.atl-planner-selected');
  await ordered.locator('summary').click();
  await expect(ordered.locator('li > span:first-child')).toHaveText([
    'Cualquier infinitivo', 'Infinitivo de presente', 'Infinitivo activo', 'Cualquier participio', 'Voz pasiva',
    'Verbo deponente', 'Oración de infinitivo', 'Etiqueta docente de móvil', 'custom.ausente'
  ]);
  await panel.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('atl-v1:curriculum-template:994637a3-ec84-412d-b35c-92fe772a0002')));
  expect(stored.settings.terms[0].tags).toEqual(history);
  await picker.getByRole('button', { name: 'Limpiar etiquetas' }).click();
  await expect(picker.locator('[data-tag-id][aria-pressed="true"]')).toHaveCount(0);
  await expect(panel.locator('.atl-planner-term').nth(1).locator('[data-tag-id="gram.infinitivo"]')).toHaveAttribute('aria-pressed', 'true');
});

test('Examinator importa una copia del texto y mantiene el acceso a Perseus', async ({ page }) => {
  await page.goto(path);
  const bankFrame = await seedBank(page);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  await expect(exam.getByRole('button', { name: /^Cuatro / })).toBeVisible();
  await exam.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill('Secunda');
  await exam.getByRole('button', { name: /^Dos / }).click();
  await expect(exam.locator('[data-k="texto"]')).toHaveValue('Secunda lux orta est.');
  await expect(exam.locator('[data-k="titulo"]')).toHaveValue('Dos');
  await expect(exam.locator('[data-k="refCita"]')).toHaveValue('2');
  await expect.poll(() => exam.locator('html').evaluate(() => window.M.S.atlBankSource?.id)).toBe('doc.dos');
  await expect(exam.getByRole('button', { name: 'Biblioteca de autores' })).toBeVisible();

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await editBankCard(bankFrame.getByRole('button', { name: 'Abrir ficha de «Dos»' }));

  const dialog = bankFrame.locator('.modal').last();
  await dialog.getByRole('textbox', { name: 'Texto latino' }).fill('Roma clara est et antiqua.');
  await dialog.getByRole('button', { name: /guardar/i }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('tab', { name: 'Examinator' }).click();
  await expect(exam.locator('[data-k="texto"]')).toHaveValue('Secunda lux orta est.');
  await expect.poll(() => exam.locator('html').evaluate(() =>
    navigator.serviceWorker.controller?.scriptURL.endsWith('/ThesaurusScriptorumLatinorum/sw.js'))).toBe(true);
  await page.context().setOffline(true);
  try {
    await exam.getByRole('button', { name: 'Texto del banco' }).click();
    await exam.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill('Roma clara');
    await expect(exam.getByRole('button', { name: /^Dos / })).toBeVisible();
  } finally {
    await page.context().setOffline(false);
  }
});

test('el control de actualización de la cabecera comprueba la PWA unificada', async ({ page }) => {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await frame.getByRole('searchbox', { name: /Buscar en banco/ }).waitFor();
  await openShellSettings(page);
  const update = page.getByRole('button', { name: 'Actualizar', exact: true });
  await expect(update).toBeVisible();
  await update.click();
  await expect(page.locator('#app-status')).toContainText(/actualizada|actualización|versión/i);
  if (await page.locator('#app-status').textContent() === 'La aplicación está actualizada.') {
    await expect(page.locator('#app-status')).toBeHidden({ timeout: 10000 });
  }
});

async function notebookSnapshot(frame, title) {
  return frame.locator('html').evaluate(async (_, name) => {
    const { WorkspaceRepository } = await import('../storage/workspace-repository.js');
    return (await new WorkspaceRepository().listEditions()).find(item => item.edition.title === name);
  }, title);
}

test('Cuadernos incorpora varios pasajes y actualiza solo la copia elegida', async ({ page }) => {
  await page.goto(path);
  const frame = await seedBank(page);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  page.once('dialog', dialog => dialog.accept('Lecturas compartidas'));
  await frame.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await openNotebookAdd(frame);
  await frame.getByRole('button', { name: 'Texto del banco', exact: true }).click();
  const picker = frame.locator('.original-bank-picker');
  await picker.getByRole('checkbox', { name: 'Seleccionar «Uno»' }).check();
  await picker.getByRole('searchbox', { name: 'Buscar textos guardados' }).fill('Secunda');
  await picker.getByRole('checkbox', { name: 'Seleccionar «Dos»' }).check();
  await picker.getByRole('button', { name: 'Añadir seleccionados (2)' }).click();
  await expect(picker).toBeHidden();
  // The asynchronous Collatinus enrichment must finish before comparing
  // the complete snapshot; saving the bank source is not its trigger.
  await expect.poll(async () => (await notebookSnapshot(frame, 'Lecturas compartidas')).edition.placements.every(p => p.vocabulary.length > 0), {timeout:30000}).toBe(true);
  const before = await notebookSnapshot(frame, 'Lecturas compartidas');
  expect(before.edition.placements.map(item => item.source.sourceId)).toEqual(['doc.uno', 'doc.dos']);
  expect(before.edition.placements[1].grammaticalTagIds).toContain('gram.ablativo.absoluto');

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await editBankCard(frame.getByRole('button', { name: 'Abrir ficha de «Dos»' }));

  const dialog = frame.locator('.modal').last();
  await dialog.getByRole('textbox', { name: 'Texto latino' }).fill('Secunda lux iterum orta est.');
  await dialog.getByRole('button', { name: /guardar/i }).click();
  await expect(dialog).toBeHidden();
  expect(await notebookSnapshot(frame, 'Lecturas compartidas')).toEqual(before);

  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const refresh = frame.getByRole('button', { name: 'Actualizar desde el banco' });
  page.once('dialog', prompt => prompt.dismiss());
  await refresh.click();
  expect(await notebookSnapshot(frame, 'Lecturas compartidas')).toEqual(before);
  page.once('dialog', prompt => prompt.accept());
  await refresh.click();
  await expect.poll(async () =>
    (await notebookSnapshot(frame, 'Lecturas compartidas')).edition.placements[1].text.latin
  ).toBe('Secunda lux iterum orta est.');
  const after = await notebookSnapshot(frame, 'Lecturas compartidas');
  expect(after.revision).toBeGreaterThan(before.revision);
  expect(after.edition.placements[0]).toEqual(before.edition.placements[0]);
  expect(after.edition.placements[1].questions).toEqual(before.edition.placements[1].questions);
  expect(after.edition.placements[1].vocabulary).toEqual(before.edition.placements[1].vocabulary);
  expect(after.edition.placements[1].grammaticalTagIds).toEqual(before.edition.placements[1].grammaticalTagIds);

  await frame.locator('.edition-menu-nav').getByRole('button', { name: 'Organizar cuaderno', exact: true }).click();
  const position = frame.getByRole('combobox', { name: 'Posición de Dos', exact: true });
  await position.selectOption('0');
  await expect(position).toBeFocused();
  await expect.poll(async () =>
    (await notebookSnapshot(frame, 'Lecturas compartidas')).edition.placements.map(item => item.source.sourceId)
  ).toEqual(['doc.dos', 'doc.uno']);
  const firstRow = frame.locator('.edition-notebook-row').filter({ hasText: 'Dos' });
  await firstRow.getByRole('button', { name: 'Editar «Dos»' }).click();
  await expect(frame.locator('.edition-menu-text textarea')).toHaveValue('Secunda lux iterum orta est.');
  await frame.locator('.edition-menu-nav').getByRole('button', { name: 'Organizar cuaderno', exact: true }).click();
  page.once('dialog', prompt => prompt.dismiss());
  await firstRow.getByRole('button', { name: 'Quitar del cuaderno' }).click();
  await expect(firstRow).toBeVisible();
  page.once('dialog', prompt => prompt.accept());
  await firstRow.getByRole('button', { name: 'Quitar del cuaderno' }).click();
  await expect.poll(async () =>
    (await notebookSnapshot(frame, 'Lecturas compartidas')).edition.placements.map(item => item.source.sourceId)
  ).toEqual(['doc.uno']);
  await page.reload();
  const card = frame.locator('.cuaderno-home-card').filter({ hasText: 'Lecturas compartidas' });
  await card.getByRole('button', { name: 'Abrir cuaderno «Lecturas compartidas»', exact: true }).click();
  expect((await notebookSnapshot(frame, 'Lecturas compartidas')).edition.placements[0]).toEqual(before.edition.placements[0]);
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await expect(frame.getByText('Mostrando 4 de 4 textos', { exact: true })).toBeVisible();
});

test('un Word importado desde Cuadernos se guarda en el banco con sus marcas', async ({ page }) => {
  const { zipStore } = await import('../dist/modulos/cuaderno-integrado/export/zip-store.js');
  const paragraph = text => '<w:p><w:r><w:t>' + text + '</w:t></w:r></w:p>';
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    paragraph('Texto de repaso · Latín II') +
    paragraph('Los romanos envían legados a Ptolomeo') + paragraph('Eutropio, Breviarium III 1') +
    '<w:p><w:r><w:t xml:space="preserve">Finito igitur Punico bello, quod per XXIII annos </w:t></w:r>' +
    '<w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>tractum est</w:t></w:r>' +
    '<w:r><w:t xml:space="preserve">, Romani legatos </w:t></w:r>' +
    '<w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>miserunt</w:t></w:r>' +
    '<w:r><w:t xml:space="preserve"> auxilia promittentes in Aegyptum.</w:t></w:r></w:p>' +
    paragraph('Vocabulario') + paragraph('Ægyptus, −ī: Egipto') +
    paragraph('Traducción del texto. (4p.)') + '</w:body></w:document>';
  const buffer = Buffer.from(zipStore([{ path: 'word/document.xml', content: xml }]));
  await page.goto(path);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const frame = page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog', prompt => prompt.accept('Cuaderno Word'));
  await frame.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await frame.locator('html').evaluate(() => {
    const post = Worker.prototype.postMessage;
    window.wordReviewWarmRequests = 0;
    Worker.prototype.postMessage = function (message, ...transfer) {
      if (message?.method === 'warm') window.wordReviewWarmRequests++;
      return post.call(this, message, ...transfer);
    };
  });
  const pending = page.waitForEvent('filechooser');
  await openNotebookAdd(frame);
  await frame.getByRole('button', { name: 'Importar Word', exact: true }).click();
  await (await pending).setFiles({ name: 'eutropio.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer });
  await expect(frame.locator('.word-review-item')).toContainText('2 subrayados');
  expect(await frame.locator('html').evaluate(() => window.wordReviewWarmRequests)).toBe(1);
  await frame.getByRole('button', { name: 'Incorporar al cuaderno', exact: true }).click();
  await expect(frame.locator('.word-review')).toBeHidden();
  const { edition } = await notebookSnapshot(frame, 'Cuaderno Word');
  expect(edition.placements[0].source.sourceId).toMatch(/^doc\./);
  await expect.poll(() => frame.locator('html').evaluate((_, id) => {
    const prefix = 'atl-v1:cuaderno-banco-review-v1:' + id + ':';
    return Object.keys(localStorage).some(key => key.startsWith(prefix) &&
      Number.isInteger(JSON.parse(localStorage.getItem(key)).version));
  }, edition.placements[0].source.sourceId)).toBe(true);

  expect(edition.placements[0].text.markup.map(mark => mark.exact)).toContain('tractum est');
  expect(edition.placements[0].vocabulary).toEqual(expect.arrayContaining([
    expect.objectContaining({ headword: 'Ægyptus, −ī', meaning: 'Egipto', origin: 'manual', included: true, locked: true })
  ]));
  await expect.poll(async () => (await notebookSnapshot(frame, 'Cuaderno Word')).edition.placements[0].vocabulary
    .some(entry => entry.collatinusSource && !entry.included)).toBe(true);
  const morphology = edition.placements[0].questions.find(question => question.kind === 'morphology');
  expect(morphology.words.find(word => word.surface === 'miserunt')).toMatchObject({
    schoolCategory: 'verbo-personal', analysis: expect.stringMatching(/indicativo/i),
    provenance: { provider: 'Collatinus (propuesta contextual)' }
  });
  const download = page.waitForEvent('download');
  await openActions(frame, 'cuaderno-header-exports');
  await frame.locator('#btnDocx').click();
  const wordDraft = frame.getByRole('button', { name: 'Exportar borrador Word' });
  await expect(wordDraft.or(frame.locator('.edition-save-state').filter({ hasText: /DOCX.*preparado/ }))).toBeVisible();
  if (await wordDraft.isVisible()) await wordDraft.click();
  expect((await download).suggestedFilename()).toMatch(/\.docx$/);

  await frame.locator('html').evaluate(() => {
    window.print = () => { document.body.dataset.printOpened = 'true'; };
  });
  await openActions(frame, 'cuaderno-header-exports');
  await frame.locator('#btnPdf').click();
  const pdfDraft = frame.getByRole('button', { name: 'Imprimir borrador / Guardar PDF' });
  await expect(pdfDraft.or(frame.locator('body[data-print-opened]'))).toBeVisible();
  if (await pdfDraft.isVisible()) await pdfDraft.click();
  await expect(frame.locator('.edition-print-root')).toContainText('tractum est');
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await expect(frame.getByText('Mostrando 1 de 1 texto', { exact: true })).toBeVisible();
  const duplicate = page.waitForEvent('filechooser');
  await openBankAdd(frame);
  await frame.getByRole('button', { name: 'Importar Word o TXT' }).click();
  await (await duplicate).setFiles({ name: 'eutropio.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer });
  const review = frame.locator('.word-review');
  await expect(review).toContainText('texto idéntico');
  await review.getByRole('button', { name: /^Abrir ficha «/ }).click();
  await expect(frame.locator('.modal').last()).toContainText('tractum est');
  await frame.getByRole('button', { name: 'Volver a la importación' }).click();
  await expect(review).toBeVisible();

  // Editar el Word importado en la misma ficha, sin generar una copia.
  const originalId = edition.placements[0].source.sourceId;
  await page.reload();
  const card = frame.locator('.atl-bank-card').first();
  await expect(card).toBeVisible();
  await editBankCard(card);

  const editor = frame.locator('.modal').last();
  const revisedLatin = 'Finito bello, Romani legatos in Aegyptum miserunt.';
  await editor.getByRole('textbox', { name: 'Texto latino' }).fill(revisedLatin);
  let warning = '';
  page.once('dialog', prompt => { warning = prompt.message(); return prompt.accept(); });
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(editor).toBeHidden();
  expect(warning).toMatch(/misma ficha/i);
  const result = await frame.locator('html').evaluate(async (_, id) => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { WorkspaceRepository } = await import('../storage/workspace-repository.js');
    const corpus = (await new IndexedDbCorpusRepository().load()).corpus;
    const original = (await new WorkspaceRepository().listEditions())
      .find(item => item.edition.title === 'Cuaderno Word');
    return { texts: corpus.texts.map(t => ({ id: t.id, latin: t.latin, imported: Boolean(t.teacherDocx) })),
      notebookLatin: original.edition.placements[0].text.latin, id };
  }, originalId);
  expect(result.texts).toHaveLength(1);
  expect(result.texts[0]).toEqual({ id: originalId, latin: revisedLatin, imported: false });
  expect(result.notebookLatin).toContain('tractum est');
});

async function clickExamToolbar(frame, selector) {
  const action = frame.locator(selector);
  await expect.poll(() => frame.locator('html').evaluate(() => Boolean(window.M?.S))).toBe(true);
  if (!await action.isVisible()) await frame.locator('#btnMobileMenu').click();
  await action.click();
}

test('Examinator actualiza el pasaje solo al confirmar y el archivo conserva el vínculo', async ({ page }) => {
  const { readFile } = await import('node:fs/promises');
  await page.goto(path);
  const bank = await seedBank(page);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  await exam.getByRole('button', { name: /^Dos / }).click();
  await exam.locator('[data-k="titulo"]').fill('Título docente del examen');
  const snapshot = () => exam.locator('html').evaluate(() => ({
    link: window.M.S.atlBankSource, text: window.M.S.texto, title: window.M.S.titulo, phonetics: window.M.S.evol
  }));
  const before = await snapshot();

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await editBankCard(bank.getByRole('button', { name: 'Abrir ficha de «Dos»' }));

  const edit = bank.locator('.modal').last();
  await edit.getByRole('textbox', { name: 'Texto latino' }).fill('Secunda lux Romam illuminavit.');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(edit).toBeHidden();
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const refresh = exam.getByRole('button', { name: 'Actualizar desde el banco' });
  const cancel = page.waitForEvent('dialog').then(dialog => dialog.dismiss());
  await refresh.click();
  await cancel;
  expect(await snapshot()).toEqual(before);
  const accept = page.waitForEvent('dialog').then(dialog => dialog.accept());
  await refresh.click();
  await accept;
  await expect(exam.locator('[data-k="texto"]')).toHaveValue('Secunda lux Romam illuminavit.');
  const updated = await snapshot();
  expect(updated.title).toBe(before.title);
  expect(updated.phonetics).toEqual(before.phonetics);
  expect(updated.link.id).toBe(before.link.id);
  expect(updated.link.updatedAt).not.toBe(before.link.updatedAt);
  await expect.poll(() => exam.locator('html').evaluate(() => window.M.S.textAnalyzed === window.M.S.texto)).toBe(true);

  const pending = page.waitForEvent('download');
  await clickExamToolbar(exam, '#btnSave');
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/\.examen$/);
  const saved = await readFile(await file.path());
  expect(JSON.parse(saved).atlBankSource).toEqual(updated.link);
  await exam.locator('[data-k="titulo"]').fill('Edición posterior sin guardar en el archivo');
  const chooser = page.waitForEvent('filechooser');
  await clickExamToolbar(exam, '#btnOpen');
  await (await chooser).setFiles({ name: 'latín.examen', mimeType: 'application/json', buffer: saved });
  await expect(exam.locator('[data-k="titulo"]')).toHaveValue(updated.title);
  expect(await snapshot()).toEqual(updated);
});

test('Examinator recupera un archivo de formato anterior sin exigir vínculo al banco', async ({ page }) => {
  await page.goto(path + '#examinator');
  const exam = page.frameLocator('#panel-examinator iframe');
  const original = {
    v: 1, titulo: 'Examen anterior', texto: 'Gallia est omnis divisa in partes tres.',
    textAnalyzed: 'Gallia est omnis divisa in partes tres.', refAutor: 'César',
    refObra: 'Bellum Gallicum', refCita: 'I 1', interlineadoPuntos: 24, pref: ['confero']
  };
  const chooser = page.waitForEvent('filechooser');
  await clickExamToolbar(exam, '#btnOpen');
  await (await chooser).setFiles({
    name: 'examen-anterior.examen', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(original))
  });
  await expect(exam.locator('[data-k="titulo"]')).toHaveValue(original.titulo);
  await expect(exam.locator('[data-k="texto"]')).toHaveValue(original.texto);
  await expect(exam.getByRole('button', { name: 'Actualizar desde el banco' })).toBeHidden();
  expect(await exam.locator('html').evaluate(() => ({
    spacing: window.M.S.interlineadoPuntos, prefixes: window.M.S.pref
  }))).toEqual({ spacing: 24, prefixes: ['confero'] });
});

test('las listas académicas personales se usan en Cuadernos con procedencia local', async ({ page }) => {
  await page.goto(path);
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  await notebook.getByRole('searchbox', { name: /Buscar en banco/ }).waitFor();
  await openShellSettings(page);
  await page.getByRole('button', { name: 'Listas académicas', exact: true }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Prefijos', exact: true }).click();
  const before = await exam.locator('html').evaluate(() => window.M.S.pref);
  await exam.locator('.ltxt').fill('praedocens');
  await exam.getByRole('button', { name: 'Guardar esta lista' }).click();
  await expect(exam.getByText('Lista guardada.', { exact: true })).toBeVisible();
  expect(await exam.locator('html').evaluate(() => window.M.lists.prefijos)).toEqual(['praedocens']);
  expect(await exam.locator('html').evaluate(() => window.M.S.pref)).toEqual(before);
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  const profile = await notebook.locator('html').evaluate(async () => {
    const { createOfflineTeacherBankV1 } = await import('../core/academic-teacher-bank.js');
    const report = createOfflineTeacherBankV1();
    return {
      origins: Object.values(report.sourceReferences).map(item => item.sha),
      candidates: report.bank.verified('prefix').map(item => [item.value, item.evidence.provider])
    };
  });
  expect(profile.origins).toHaveLength(5);
  expect(profile.origins).toContain('805a0039dcc222ffb8ce50c4a4c5869a24c79559');
  expect(profile.candidates).toEqual([['praedocens', 'atl:lista-personal-docente']]);
});

test('el historial local distingue coincidencias anteriores y permite volver a abrir el examen', async ({ page }) => {
  await page.goto(path);
  const bank = await seedBank(page);
  await useSinglePanel(page);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  await exam.getByRole('button', { name: /^Dos / }).click();
  await expect(exam.locator('[data-k="texto"]')).toHaveValue('Secunda lux orta est.');
  await exam.locator('[data-k="titulo"]').fill('Examen registrado');
  const pending = page.waitForEvent('download');
  await clickExamToolbar(exam, '#btnSave');
  const download=await pending;
  expect(await download.failure()).toBeNull();
  const {readFile}=await import('node:fs/promises');
  const saved=JSON.parse(await readFile(await download.path(),'utf8'));
  expect(saved.titulo).toBe('Examen registrado');
  await expectSavedExamRevision(exam.locator('html'),saved);
  await exam.locator('html').evaluate(() => window.M.loadExam(window.M.newExam()));
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  await exam.getByRole('button', { name: /^Dos / }).click();
  await expect(exam.getByText(/Coincidencia exacta · examen «Examen registrado»/)).toBeVisible();
  await exam.getByRole('button', { name: 'Usar de todos modos' }).click();
  await expect(exam.locator('[data-k="texto"]')).toHaveValue('Secunda lux orta est.');

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await bank.locator('html').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const repository = new IndexedDbCorpusRepository();
    const saved = await repository.load();
    await repository.save({
      ...saved.corpus,
      notebooks: [...saved.corpus.notebooks, { id: 'hist.lecturas', title: 'Lecturas históricas', textIds: ['doc.uno', 'doc.dos'] }]
    }, saved.revision);
  });
  await bank.getByRole('button', { name: 'Abrir ficha de «Dos»' }).click();
  await bank.getByRole('button', { name: 'Ver usos anteriores' }).click();
  await expect(bank.getByText(/Coincidencia exacta · examen «Examen registrado»/)).toBeVisible();
  await expect(bank.getByText(/histórico «Lecturas históricas» · texto 2/)).toBeVisible();
  await bank.getByRole('button', { name: 'Leer cuaderno histórico' }).click();
  await expect(bank.locator('.modal details[open]').getByText('Secunda lux orta est.', { exact: true })).toBeVisible();
  await bank.locator('.modal').getByRole('button', { name: 'Cerrar', exact: true }).last().click();
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await bank.getByRole('button', { name: 'Abrir ficha de «Dos»' }).click();
  await bank.getByRole('button', { name: 'Ver usos anteriores' }).click();
  page.once('dialog', prompt => prompt.accept());
  await bank.getByRole('button', { name: 'Abrir examen' }).click();
  await expect(exam.locator('[data-k="titulo"]')).toHaveValue('Examen registrado');

  const outcomes = await exam.locator('html').evaluate(async () => {
    const { findTextUses } = await import('../shared/text-usage.js');
    const latin = 'Gallia est omnis divisa in partes tres quarum unam incolunt Belgae aliam Aquitani';
    const sample = (title, text, sourceId) => ({ document: { type: 'cuaderno', id: title, title }, latin: text, sourceId });
    return findTextUses([
      sample('Pasaje parcial', latin + ' tertiam Celtae'),
      sample('Con el mismo título', 'Roma antiqua clara est'),
      sample('Otra revisión', 'Galli Romam petunt', 'doc.test')
    ], { id: 'doc.test', title: 'Con el mismo título', latin }).map(match => [match.document.title, match.kind]);
  });
  expect(outcomes).toEqual([
    ['Otra revisión', 'Misma ficha · versión distinta'],
    ['Pasaje parcial', 'Coincidencia parcial']
  ]);
});

test('Examinator carga JSZip bajo demanda, exporta Word válido y evita descargas duplicadas', async ({ page }) => {
  const requests = [];
  page.on('request', request => {
    if (request.url().endsWith('/lib/jszip.min.js')) requests.push(request.url());
  });
  await page.goto(path + '#examinator');
  const exam = page.frameLocator('#panel-examinator iframe');
  await expect.poll(() => exam.locator('html').evaluate(() =>
    document.documentElement.dataset.atlExamReady === 'true' && Boolean(window.M?.S) &&
    typeof window.M?.Exam?.docx === 'function' && typeof window.atlLoadWordExporter === 'function')).toBe(true);
  await expect(exam.locator('#btnDocx')).toBeEnabled();
  expect(requests).toHaveLength(0);
  const valid = await exam.locator('html').evaluate(async () => {
    // Una sola descarga aunque dos exportaciones pidan la biblioteca a la vez.
    await Promise.all([window.atlLoadWordExporter(), window.atlLoadWordExporter()]);
    window.M.S.titulo = 'Documento Word comprobado';
    const encoded = await window.M.Exam.docx(window.M.S);
    const zip = await window.JSZip.loadAsync(encoded, { base64: true });
    const document = zip.file('word/document.xml');
    return {
      document: Boolean(document && (await document.async('string')).includes('Documento Word comprobado')),
      footer: Boolean(zip.file('word/footer1.xml')),
      scripts: document && window.document.querySelectorAll('script[src*="jszip.min.js"]').length
    };
  });
  expect(valid).toEqual({ document: true, footer: true, scripts: 1 });
  expect(requests).toHaveLength(1);
  const download = page.waitForEvent('download');
  await clickExamToolbar(exam, '#btnDocx');
  expect((await download).suggestedFilename()).toMatch(/\.docx$/);
  expect(requests).toHaveLength(1);
});

test('Examinator no descarga el motor PDF hasta su primera utilización', async ({ page }) => {
  const fetched = [];
  page.on('request', request => {
    if (request.url().includes('/lib/html2pdf.bundle.min.js')) fetched.push(request.url());
  });
  await page.goto(path);
  await expect(page.locator('#panel-examinator iframe')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await expect.poll(() => exam.locator('html').evaluate(() =>
    Boolean(window.M?.S) && typeof window.atlLoadPdfExporter === 'function')).toBe(true);
  expect(fetched).toHaveLength(0);
  const state = await exam.locator('html').evaluate(async () => {
    await Promise.all([window.atlLoadPdfExporter(), window.atlLoadPdfExporter()]);
    return { type: typeof window.html2pdf,
      scripts: document.querySelectorAll('script[src*="html2pdf.bundle.min.js"]').length };
  });
  expect(state).toEqual({ type: 'function', scripts: 1 });
  expect(fetched).toHaveLength(1);
  await exam.locator('html').evaluate(() => window.atlLoadPdfExporter());
  expect(fetched).toHaveLength(1);
});

test('la PWA prepara las cuatro pestañas y vuelve a abrir la portada sin red', { tag: '@banco-docente' }, async ({ page }) => {
  // Incluye la preparación inicial, el uso sin red y una segunda instalación.
  test.setTimeout(120_000);
  const { createServer } = await import('node:http');
  const { once } = await import('node:events');
  const source = test.info().project.use.baseURL;
  let offline = false;
  let updated = false;
  let expensiveRequests = 0;
  // Simulate a distinct deployed revision without changing any academic
  // resource bytes. Keep the online version endpoint and worker in agreement.
  const nextRevision = revision => (revision[0] === '0' ? '1' : '0') + revision.slice(1);
  const server = createServer(async (request, response) => {
    if (request.url?.endsWith('/modulos/examinator/js/datos.js')) {
      expensiveRequests++;
      // Durante una actualización la copia anterior debe aportar el banco idéntico.
      if (updated) { response.writeHead(503).end(); return; }
    }
    if (offline) {
      response.writeHead(503).end();
      return;
    }
    try {
      const result = await fetch(new URL(request.url, source));
      response.writeHead(result.status, { 'Content-Type': result.headers.get('Content-Type') || 'text/plain' });
      if (updated && request.url === path + 'sw.js') {
        const original = await result.text();
        const worker = original.replace(/(const revision = ")([a-f0-9]{20})(")/,
          (_, start, revision, end) => start + nextRevision(revision) + end);
        if (worker === original) throw Error('No se pudo simular una revisión nueva del Service Worker.');
        response.end(worker);
      } else if (updated && new URL(request.url, source).pathname === path + 'version.json') {
        const version = await result.json();
        response.end(JSON.stringify({ revision: nextRevision(version.revision) }));
      } else {
        response.end(Buffer.from(await result.arrayBuffer()));
      }
    } catch { response.writeHead(502).end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await page.goto('http://127.0.0.1:' + server.address().port + path);
    const notebook = page.frameLocator('#panel-cuaderno iframe');
    const search = notebook.getByRole('searchbox', { name: /Buscar en banco/ });
    await search.waitFor();
    await openShellSettings(page);
    await page.getByRole('button', { name: 'Preparar sin conexión' }).click();
    await expect(page.locator('#app-status')).toHaveText(/cuatro pestañas están preparadas/, { timeout: 60000 });
    expect(expensiveRequests).toBeGreaterThan(0);
    const firstDownload = expensiveRequests;
    await openShellSettings(page);
    await page.getByRole('button', { name: 'Preparar sin conexión' }).click();
    await expect(page.locator('#app-status')).toHaveText(/\(0 recursos descargados; .* reutilizados\)/);
    expect(expensiveRequests).toBe(firstDownload);
    const registrations = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(item => item.scope));
    expect(registrations).toEqual([new URL(path, page.url()).href]);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    offline = true;
    await page.reload();
    await search.waitFor();
    await useSinglePanel(page);
    await openBankAdd(notebook);
    await notebook.getByRole('button', { name: 'Pegar texto' }).click();
    const paste = notebook.locator('.modal').last();
    await paste.getByRole('textbox', { name: 'Título' }).fill('Análisis sin red');
    await paste.getByRole('textbox', { name: 'Texto latino' }).fill('Suas copias.');
    await paste.getByRole('button', { name: 'Guardar en el banco' }).click();
    const card = notebook.locator('article').filter({ hasText: 'Análisis sin red' });
    // The automatic grammar worker publishes tags after saving the text.
    // Require the real offline result, not an arbitrary five-second deadline.
    await expect(card.getByText('Posesivos · Automática', { exact: true })).toBeVisible({timeout:30000});

    await page.getByRole('tab', { name: 'Cuadernos' }).click();
    await expect(notebook.getByRole('heading', { name: 'Mis cuadernos', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Examinator' }).click();
    const exam = page.frameLocator('#panel-examinator iframe');
    await exam.locator('html[data-atl-exam-ready="true"]').waitFor();
    await expect(exam.getByRole('button', { name: 'Texto del banco' })).toBeVisible();
    const offlineLatin = exam.locator('textarea[data-k=texto]');
    await offlineLatin.fill('Suas copias.');
    await offlineLatin.evaluate(field => { field.focus(); field.setSelectionRange(5, 11); });
    await offlineLatin.press('Shift+F10');
    await exam.getByRole('menuitem', { name: 'Encerrar entre corchetes' }).click();
    await expect(offlineLatin).toHaveValue('Suas [copias].');
    expect(await exam.locator('html').evaluate(async () => {
      await window.atlLoadPdfExporter();
      const encoded = await window.M.Exam.docx({ ...window.M.S, titulo: 'Word sin conexión' });
      const zip = await window.JSZip.loadAsync(encoded, { base64: true });
      const word = await zip.file('word/document.xml').async('string');
      return { pdf: typeof window.html2pdf, word: word.includes('Word sin conexión') };
    })).toEqual({ pdf: 'function', word: true });
    await exam.getByRole('button', { name: 'Texto del banco' }).click();
    await expect(exam.getByRole('searchbox', { name: 'Buscar en el banco de textos' })).toBeVisible();
    await exam.locator('.modal').getByRole('button', { name: 'Cerrar', exact: true }).last().click();
    await exam.locator('[data-k="titulo"]').fill('Conservado al actualizar');
    offline = false;
    updated = true;
    // The new updater follows the install event and activates from this
    // single click. Accept its confirmation before the worker becomes ready.
    page.once('dialog', prompt => prompt.accept());
    const reload = page.waitForEvent('load', { timeout: 45000 });
    await openShellSettings(page);
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await reload;
    const restoredTitle = exam.locator('[data-k="titulo"]');
    await restoredTitle.waitFor();
    await expect(restoredTitle).toHaveValue('Conservado al actualizar');
    expect(expensiveRequests).toBe(firstDownload);
    const deployed = await page.evaluate(async () => (await (await fetch('./version.json', { cache: 'no-store' })).json()).revision);
    const release = await page.evaluate(async () => (await import('./pwa.js')).releaseVersion);
    expect(release).toMatch(/^\d+\.\d+(?:\.\d+)?$/);
    const confirmation = 'Scrinium actualizado · versión ' + release + '.';
    await expect(page.locator('#app-update')).toHaveAttribute('title',new RegExp(deployed+'$'));
    await expect(page.locator('#app-version')).toHaveText('Versión ' + release);
    await expect(page.locator('#app-status')).toHaveText(confirmation);
    await page.getByRole('tab', { name: 'Cuadernos' }).click();
    // The revision itself remains visible; its notice is deliberately transient.
    await expect(page.locator('#app-version')).toHaveText('Versión ' + release);
    await expect(page.locator('#app-status')).toBeHidden({ timeout: 15000 });
    await openShellSettings(page);
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(page.locator('#app-status')).toHaveText(confirmation);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test('la copia integral recupera banco, examen y listas y detecta diferencias antes de escribir', async ({ page, browser }) => {
  const { readFile } = await import('node:fs/promises');
  await page.goto(path);
  await seedBank(page);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  await exam.getByRole('button', { name: /^Dos / }).click();
  const examTitle = exam.locator('[data-k="titulo"]');
  await expect(examTitle).toHaveValue('Dos');
  await examTitle.fill('Examen de la copia');
  await page.evaluate(() => {
    localStorage.setItem('atl-v1:examinator.fs:/datos/listas/prefijos.json', JSON.stringify(['interponer']));
    localStorage.setItem('cuaderno-supabase-connection-v1', JSON.stringify({ unrelated: 'configuración privada de prueba' }));
  });
  const archive = page.waitForEvent('download');
  await clickExamToolbar(exam, '#btnSave');
  const examFile = await archive;
  expect(await examFile.failure()).toBeNull();
  const saved=JSON.parse(await readFile(await examFile.path(),'utf8'));
  expect(saved.titulo).toBe('Examen de la copia');
  await expectSavedExamRevision(exam.locator('html'),saved);
  await openShellSettings(page);
  await page.getByRole('button', { name: 'Copias de seguridad' }).click();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar copia integral' }).click();
  const file = await pending;
  const buffer = await readFile(await file.path());
  expect(buffer.toString()).not.toContain('configuración privada de prueba');

  const fresh = await browser.newContext({ serviceWorkers: 'block' });

  await isolateBank(fresh);
  try {
    const restored = await fresh.newPage();
    await restored.goto(new URL(path, page.url()).href);
    await openShellSettings(restored);
    await restored.getByRole('button', { name: 'Copias de seguridad' }).click();
    const input = restored.locator('#backup-file');
    await input.setInputFiles({ name: 'incompleta.json', mimeType: 'application/json', buffer: Buffer.from('{') });
    await expect(restored.locator('#backup-preview')).toContainText('JSON inválido');
    await expect(restored.getByRole('button', { name: 'Recuperar copia' })).toBeDisabled();
    const changed = JSON.parse(buffer);
    changed.exportedAt = '2000-01-01T00:00:00.000Z';
    await input.setInputFiles({ name: 'alterada.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(changed)) });
    await expect(restored.locator('#backup-preview')).toContainText('huella SHA-256');
    await expect(restored.getByRole('button', { name: 'Recuperar copia' })).toBeDisabled();
    await input.setInputFiles({ name: 'integral.json', mimeType: 'application/json', buffer });
    await expect(restored.locator('#backup-preview')).toContainText('Vista previa');
    restored.once('dialog', prompt => prompt.accept());
    await restored.getByRole('button', { name: 'Recuperar copia' }).click();
    await expect(restored.locator('#app-status')).toHaveText('Copia recuperada y verificada.');
    await expect(restored.frameLocator('#panel-cuaderno iframe').getByText('Mostrando 4 de 4 textos', { exact: true })).toBeVisible();
    await restored.getByRole('tab', { name: 'Examinator' }).click();
    const recoveredExam = restored.frameLocator('#panel-examinator iframe');
    await expect(recoveredExam.locator('[data-k="titulo"]')).toHaveValue('Examen de la copia');
    expect(await recoveredExam.locator('html').evaluate(() => window.M.lists.prefijos)).toEqual(['interponer']);
    await recoveredExam.locator('[data-k="titulo"]').fill('Cambios en el navegador de destino');
    await openShellSettings(restored);
    await restored.getByRole('button', { name: 'Copias de seguridad' }).click();
    await input.setInputFiles({ name: 'integral.json', mimeType: 'application/json', buffer });
    await expect(restored.locator('#backup-preview')).toContainText('más antigua');
    await expect(restored.getByRole('button', { name: 'Recuperar copia' })).toBeDisabled();
    await restored.getByLabel('Sustituir el espacio local por esta copia integral').check();
    restored.once('dialog', prompt => prompt.accept());
    const exactReload = restored.waitForEvent('load');
    await restored.getByRole('button', { name: 'Sustituir espacio local' }).click();
    await exactReload;
    await expect(restored.locator('#app-status')).toHaveText('Copia recuperada y verificada.');
    await expect(recoveredExam.locator('[data-k="titulo"]')).toHaveValue('Examen de la copia');
    const preservedDraft = await restored.evaluate(async () => {
      const { listRecoveryCopies, readRecoveryCopy } = await import('./recovery-history.js');
      const prior = (await listRecoveryCopies()).find(entry => entry.reason === 'Antes de sustituir el espacio local');
      const { copy } = await readRecoveryCopy(prior.id);
      return JSON.parse(copy.payload.preferences['atl-v1:examinator.current']).titulo;
    });
    expect(preservedDraft).toBe('Cambios en el navegador de destino');
  } finally {
    await fresh.close();
  }
});

test('el panel de copias migra los formatos anteriores v1 y v2 de Cuaderno', async ({ page, browser }) => {
  await page.goto(path);
  const frame = await seedBank(page);
  const backups = await frame.locator('html').evaluate(async () => {
    const { createBackup } = await import('../core/backup.js');
    const { createWorkspaceBackup } = await import('../storage/workspace-backup.js');
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { WorkspaceRepository } = await import('../storage/workspace-repository.js');
    const { corpus } = await new IndexedDbCorpusRepository().load();
    const classic = JSON.parse(await createBackup({
      ...corpus, texts: corpus.texts.map(({ origin, ...text }) => text)
    }));
    const editorial = JSON.parse(await createWorkspaceBackup(new WorkspaceRepository(), new Date(), corpus));
    classic.format = 'cuaderno-textos-latinos';
    editorial.format = 'cuaderno-textos-latinos-workspace';
    return [classic, editorial];
  });
  for (const [index, backup] of backups.entries()) {
    const fresh = await browser.newContext();
    await isolateBank(fresh);
    try {
      const copy = await fresh.newPage();
      await copy.goto(new URL(path, page.url()).href);
      await openShellSettings(copy);
      await copy.getByRole('button', { name: 'Copias de seguridad' }).click();
      await copy.locator('#backup-file').setInputFiles({
        name: 'version-' + (index + 1) + '.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup))
      });
      await expect(copy.locator('#backup-preview')).toContainText('Vista previa');
      copy.once('dialog', prompt => prompt.accept());
      await copy.getByRole('button', { name: 'Recuperar copia' }).click();
      const bank = copy.frameLocator('#panel-cuaderno iframe');
      await expect(bank.getByText(index === 0 ? 'Mostrando 3 de 3 textos' : 'Mostrando 4 de 4 textos', { exact: true })).toBeVisible();
    } finally {
      await fresh.close();
    }
  }
});

test('el banco filtra propuestas reales de Collatinus solo al incluirlas y conserva su revisión', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto(path);
  await useSinglePanel(page);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const paste = frame.locator('.modal').last();
  const card = bank.getByRole('button', { name: 'Abrir ficha de «Pasaje de revisión»' });
  await openBankAdd(bank);
  await bank.getByRole('button', { name: 'Pegar texto' }).click();
  await paste.getByRole('textbox', { name: 'Título' }).fill('Pasaje de revisión');
  await paste.getByRole('textbox', { name: 'Texto latino' }).fill('Amatus est. Loquitur. Liber legendus.');
  await paste.getByRole('button', { name: 'Guardar en el banco' }).click();
  await bank.getByRole('button', { name: 'Abrir ficha de «Pasaje de revisión»' }).click();
  await frame.getByRole('button', { name: 'Etiquetar', exact: true }).click();
  const review = frame.locator('.modal').last();
  const candidate = review.locator('.grammar-proposal-card').filter({ hasText: 'Amatus est · Perfecto de indicativo pasivo · Pendiente' }).first();
  await expect(candidate).toBeVisible({ timeout: 45000 });
  await review.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.reload();

  await bank.getByRole('button', { name: /^Filtros \(/ }).click();
  const passive = bank.getByRole('checkbox', { name: 'Voz pasiva', exact: true, includeHidden: true });
  await passive.evaluate(node => {
    for (let group = node.closest('details'); group; group = group.parentElement.closest('details')) group.open = true;
  });
  await passive.check();
  await expect(bank.getByRole('status').first()).toContainText('Mostrando 0 de 1');
  const include = bank.getByRole('checkbox', { name: 'Incluir propuestas pendientes de Collatinus' });
  await include.check();
  await expect(bank.getByRole('status').first()).toContainText('Mostrando 1 de 1');
  await expect(bank.getByText('Pendiente: Perfecto de indicativo pasivo', { exact: true })).toBeVisible();
  await closeBankFilters(bank);
  await bank.getByRole('button', { name: 'Abrir ficha de «Pasaje de revisión»' }).click();
  await expect(frame.locator('.modal .atl-bank-reader')).toContainText('Propuestas pendientes:');
  await frame.getByRole('button', { name: 'Etiquetar', exact: true }).click();
  await expect(candidate).toBeVisible();
  await candidate.locator(':scope > summary').click();
  await expect(review.locator('.cuaderno-review-passage mark')).toHaveText('Amatus est');
  await candidate.getByRole('button', { name: 'Aceptar', exact: true }).click();
  await review.getByRole('button', { name: 'Guardar etiquetas', exact: true }).click();
  await expect(review).toBeHidden();
  await openBankFilters(bank, 'grammar');
  await include.uncheck();
  await closeBankFilters(bank);
  await expect(bank.getByRole('status').first()).toContainText('Mostrando 1 de 1');
  await expect(bank.getByText('Perfecto de indicativo pasivo', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(bank.getByText('Pendiente: Perfecto de indicativo pasivo', { exact: true })).toBeHidden();

  await editBankCard(card);

  await review.getByRole('textbox', { name: 'Texto latino' }).fill('Postea. Amatus est. Loquitur. Liber legendus.');
  await review.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(review).toBeHidden();
  await bank.getByRole('button', { name: 'Abrir ficha de «Pasaje de revisión»' }).click();
  await frame.getByRole('button', { name: 'Etiquetar', exact: true }).click();
  const confirmed = review.locator('.grammar-proposal-card').filter({ hasText: 'Amatus est · Perfecto de indicativo pasivo · Confirmada' }).first();
  await confirmed.locator(':scope > summary').click();
  await expect(review.locator('.cuaderno-review-passage mark')).toHaveText('Amatus est');
});

test('el Banco etiqueta la concordancia sin intervención y respeta su descarte al editar', async ({ page }) => {
  await page.goto(path);
  await useSinglePanel(page);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const modal = frame.locator('.modal').last();
  const card = bank.getByRole('button', { name: 'Abrir ficha de «Concordancia de prueba»' });
  await openBankAdd(bank);
  await bank.getByRole('button', { name: 'Pegar texto' }).click();
  await modal.getByRole('textbox', { name: 'Título' }).fill('Concordancia de prueba');
  await modal.getByRole('textbox', { name: 'Texto latino' }).fill('Suas copias.');
  await modal.getByRole('button', { name: 'Guardar en el banco' }).click();
  const automatic = bank.getByText('Posesivos · Automática', { exact: true });
  await expect(automatic).toBeVisible();
  await bank.getByRole('button', { name: /^Filtros \(/ }).click();
  const pronouns = bank.getByRole('checkbox', { name: 'Posesivos', exact: true, includeHidden: true });
  await pronouns.evaluate(node => {
    for (let group = node.closest('details'); group; group = group.parentElement.closest('details')) group.open = true;
  });
  await pronouns.check();
  await expect(card).toBeVisible();
  await pronouns.uncheck();
  await closeBankFilters(bank);
  await editBankCard(card);
  const editorTag = modal.locator('.atl-reader-automatic .grammar-chip');
  await expect(editorTag).toHaveText('Posesivos');
  await expect(editorTag).toHaveAttribute('data-group', 'gram.pronombres');
  await expect(editorTag).toHaveCSS('border-top-style', 'none');
  await modal.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await bank.getByRole('button', { name: 'Abrir ficha de «Concordancia de prueba»' }).click();
  const readerTag = modal.locator('.atl-reader-automatic .grammar-chip');
  await expect(readerTag).toHaveText('Posesivos');
  await expect(readerTag).toHaveAttribute('data-group', 'gram.pronombres');
  await expect(readerTag).toHaveCSS('border-top-style', 'none');
  await frame.getByRole('button', { name: 'Etiquetar', exact: true }).click();
  const agreement = modal.locator('.grammar-proposal-card').filter({ hasText: 'Suas copias · Posesivos · Automática' });
  await modal.getByText('Etiquetas automáticas', { exact: true }).click();
  await expect(agreement).toBeVisible();
  await expect(modal.locator('.grammar-proposal-card').filter({ hasText: /Subjuntivo · (Pendiente|Automática)/ })).toHaveCount(0);
  await agreement.locator(':scope > summary').click();
  await agreement.getByRole('button', { name: 'Descartar', exact: true }).click();
  await modal.getByRole('button', { name: 'Guardar etiquetas', exact: true }).click();
  await expect(automatic).toHaveCount(0);
  await editBankCard(card);

  await modal.getByRole('textbox', { name: 'Texto latino' }).fill('Postea. Suas copias.');
  await modal.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(card).toBeVisible();
  await bank.getByRole('button', { name: 'Abrir ficha de «Concordancia de prueba»' }).click();
  await frame.getByRole('button', { name: 'Etiquetar', exact: true }).click();
  await expect(modal.getByText('Suas copias · Posesivos · Descartada', { exact: true })).toBeVisible();
});

test('una ficha editorial recuperada admite notas y vocabulario reutilizables', async ({ page }) => {
  await page.goto(path);
  const frame = await seedBank(page);
  await useSinglePanel(page);
  const card = frame.getByRole('button', { name: 'Abrir ficha de «Cuatro»' });
  await editBankCard(card);

  const form = frame.locator('.modal').last();
  if (!await form.getByRole('textbox', { name: 'Notas de la ficha' }).isVisible()) await form.getByText('Notas y contexto', { exact: true }).click();
  await form.getByRole('textbox', { name: 'Notas de la ficha' }).fill('Nota de la ficha editorial');
  await form.getByText('Vocabulario de la ficha', { exact: true }).click();
  await form.getByRole('button', { name: 'Añadir entrada de vocabulario' }).click();
  await form.getByRole('textbox', { name: 'Enunciado latino de vocabulario' }).fill('lux, lucis');
  await form.getByRole('textbox', { name: 'Traducción de vocabulario' }).fill('luz');
  await form.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(form).toBeHidden();
  await frame.getByRole('button', { name: 'Abrir ficha de «Cuatro»' }).click();
  const reader = frame.locator('.modal .atl-bank-reader');
  await expect(reader.getByText('Nota de la ficha editorial')).toBeVisible();
  await reader.getByText('Vocabulario de la ficha', { exact: true }).click();
  await expect(reader.getByText('lux, lucis', { exact: true })).toBeVisible();
  await frame.getByRole('button', { name: 'Volver al listado' }).click();
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  page.once('dialog', prompt => prompt.accept('Vocabulario recuperado'));
  await frame.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await openNotebookAdd(frame);
  await frame.getByRole('button', { name: 'Texto del banco', exact: true }).click();
  await frame.getByRole('button', { name: 'Añadir «Cuatro» al cuaderno' }).click();
  await expect.poll(async () => (await notebookSnapshot(frame, 'Vocabulario recuperado')).edition.placements[0]?.vocabulary)
    .toEqual(expect.arrayContaining([expect.objectContaining({ headword: 'lux, lucis', meaning: 'luz', reviewState: 'manual' })]));
});

test('Examinator usa el banco fonético multietiqueta de Cuadernos', async ({ page }) => {
  await page.goto(path);
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  await notebook.getByRole('searchbox', { name: /Buscar en banco/ }).waitFor();
  const banks = await notebook.locator('html').evaluate(async () => {
    const { createOfflineTeacherBankV1 } = await import('../core/academic-teacher-bank.js');
    const { bank } = createOfflineTeacherBankV1();
    const all = bank.verified('phonetics');
    const multiple = all.find(row => row.phoneticRules.length > 1);
    const selected = [multiple.phoneticRules[0]];
    return { all: all.map(row => row.value), selected, multiple: multiple.value,
      restricted: bank.verified('phonetics', null, selected).map(row => row.value) };
  });
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await expect(exam.getByRole('button', { name: 'Texto del banco' })).toBeVisible();
  const normalize = words => [...new Set(words.map(word => word.normalize('NFC').trim().toLowerCase()))].sort();
  const pools = await exam.locator('html').evaluate((_, selected) => {
    const filters = window.M.LexicalFilters;
    const exam = window.M.S;
    const full = { ...exam, evolNormas: null, evolSoloPatrimoniales: false };
    const candidates = filters.evolCandidates(full);
    const generated = { ...full, evol: [] };
    window.M.Propose.evol(generated);
    const before = structuredClone(generated.evol);
    const changed = window.M.Propose.evolOne(generated, 0);
    return {
      all: candidates.map(candidate => candidate.w),
      multipleLabels: candidates.some(candidate => candidate.labels.length > 1),
      restricted: filters.evolCandidates({ ...full, evolNormas: selected }).map(candidate => candidate.w),
      before, after: generated.evol, changed
    };
  }, banks.selected);
  expect(normalize(pools.all)).toEqual(normalize(banks.all));
  expect(normalize(pools.restricted)).toEqual(normalize(banks.restricted));
  expect(normalize(pools.restricted)).not.toContain(banks.multiple.toLowerCase());
  expect(pools.all).toHaveLength(normalize(pools.all).length);
  expect(pools.multipleLabels).toBe(true);
  expect(pools.changed).toBe(true);
  expect(pools.after.slice(1)).toEqual(pools.before.slice(1));
});

test('el selector común de tema está visible en Examinator y sincroniza las tres pestañas', { tag: '@banco-docente' }, async ({ page }) => {
  await page.goto(path + '#examinator');
  await openShellSettings(page);
  const theme = page.getByRole('combobox', { name: 'Tema' });
  await expect(theme).toBeVisible();
  const exam = page.frameLocator('#panel-examinator iframe');
  await expect(exam.getByRole('button', { name: 'Texto del banco' })).toBeVisible();
  await theme.selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(exam.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  await notebook.getByRole('searchbox', { name: /Buscar en banco/ }).waitFor();
  await expect(notebook.locator('html')).toHaveAttribute('data-cuaderno-theme', 'dark');
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  await openShellSettings(page);
  await theme.selectOption('oled');
  await expect(notebook.locator('html')).toHaveAttribute('data-cuaderno-theme', 'oled');
  await expect(exam.locator('html')).toHaveAttribute('data-theme', 'oled');
  await page.reload();
  await openShellSettings(page);
  await expect(theme).toHaveValue('oled');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'oled');
  await expect(notebook.locator('html')).toHaveAttribute('data-cuaderno-theme', 'oled');
});

test('la auditoría agrupa fichas por coincidencia y permite eliminar desde el editor', async ({ page }) => {
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Scrinium', exact: true })).toBeVisible();
  const frame = await seedBank(page);
  await frame.locator('html').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { upsertText } = await import('../core/editor-operations.js');
    const repository = new IndexedDbCorpusRepository();
    const saved = await repository.load();
    let corpus = saved.corpus;
    for (const draft of [
      { id: 'doc.copia-a', title: 'Copia A', latin: 'Secunda lux orta est.', reference: '22' },
      { id: 'doc.copia-b', title: 'Copia B', latin: 'Secunda lux orta est.', reference: '23', selectividad: { year: 2026, community: 'Galicia' } },
      { id: 'doc.referencia-2', title: 'Otra versión', latin: 'Roma clara erat.', reference: '2' }
    ]) {
      corpus = upsertText(corpus, { ...draft, author: 'César', work: 'Bellum Gallicum' }, draft.id, new Date().toISOString());
    }
    await repository.save({ ...corpus, notebooks: [...corpus.notebooks, { id: 'hist.protegido', title: 'Cuaderno protegido', textIds: ['doc.dos'] }] }, saved.revision);
  });
  await page.reload();
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const chosen = bank.getByRole('region', { name: 'Textos elegidos', exact: true });
  const exams = bank.getByRole('region', { name: 'Selectividad', exact: true });
  await expect(chosen.locator('.atl-bank-card')).toHaveCount(6);
  await expect(exams.locator('.atl-bank-card')).toHaveCount(1);
  await expect(exams.locator('.atl-bank-card')).toContainText('Copia B');
  await bank.getByRole('button', { name: 'No PAU', exact: true }).click();
  await expect(exams).toHaveCount(0);
  await openBankManagement(bank);
  await bank.getByRole('button', { name: 'Auditar textos repetidos' }).click();
  const audit = frame.locator('.cuaderno-duplicate-audit');
  await expect(audit.getByText(/7 textos revisados/)).toBeVisible();
  const identical = audit.locator('.atl-duplicate-group').filter({ hasText: 'Textos idénticos' });
  await expect(identical.locator('.atl-duplicate-card')).toHaveCount(3);
  await expect(audit.getByRole('heading', { name: 'Misma referencia bibliográfica' })).toBeVisible();
  await audit.getByRole('combobox', { name: 'Tipo de coincidencia' }).selectOption('identical');
  const category = identical.locator(':scope > summary');
  const first = identical.locator('.atl-duplicate-card').filter({ has: frame.locator('summary').filter({ hasText: /^Copia A/ }) });
  const second = identical.locator('.atl-duplicate-card').filter({ has: frame.locator('summary').filter({ hasText: /^Copia B/ }) });
  await category.click();
  await expect(first).toBeHidden();
  await category.click();
  const nextMatch = first.getByRole('button', { name: 'Siguiente · Copia B' });
  await expect(nextMatch).toBeHidden();
  await expect(first.locator('.atl-duplicate-opened')).toBeHidden();
  await first.locator('summary').first().click();
  await expect(first.locator('.atl-duplicate-opened')).toContainText('Secunda lux orta est.');
  await expect(nextMatch).toBeVisible();
  await nextMatch.click();
  await expect(nextMatch).toBeHidden();
  await expect(first.locator(':scope > details')).not.toHaveAttribute('open', '');
  await expect(second.locator(':scope > details')).toHaveAttribute('open', '');
  await expect(second.locator('summary').first()).toBeFocused();
  await expect(second.getByRole('button', { name: 'Editar «Copia B»' })).toHaveCount(0);
  await second.getByRole('button', { name: 'Consultar «Copia B»' }).click();
  const pauReader = frame.locator('.modal').last();
  await expect(pauReader.locator('.atl-reader-latin')).toHaveText('Secunda lux orta est.');
  await expect(pauReader.getByRole('button', { name: 'Editar ficha', exact: true })).toBeHidden();
  await expect(pauReader.getByRole('button', { name: 'Usar como examen', exact: true })).toBeVisible();
  await pauReader.getByRole('button', { name: 'Volver al listado' }).click();
  await expect(audit.getByRole('combobox', { name: 'Tipo de coincidencia' })).toHaveValue('identical');
  await identical.getByRole('button', { name: 'Editar «Dos»' }).click();
  const editor = frame.locator('.modal').last();
  const remove = editor.getByRole('button', { name: 'Eliminar del banco' });
  await expect(remove).toBeDisabled();
  await editor.getByRole('button', { name: 'Cancelar' }).click();

  await identical.getByRole('button', { name: 'Editar «Copia A»' }).click();
  page.once('dialog', prompt => prompt.dismiss());
  await remove.click();
  await expect(remove).toBeEnabled();
  page.once('dialog', prompt => prompt.accept());
  await remove.click();
  await expect(audit.getByRole('combobox', { name: 'Tipo de coincidencia' })).toHaveValue('identical');
  await expect(identical.locator('.atl-duplicate-card')).toHaveCount(2);
  await expect(audit.getByRole('button', { name: 'Editar «Copia A»' })).toHaveCount(0);
});

test('Cuadernos y Examinator muestran las mismas obras en desplegables de autor', async ({ page }) => {
  await page.goto(path);
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  await openBankAdd(notebook);
  await notebook.getByRole('button', { name: 'Biblioteca latina' }).click();
  const notebookLibrary = notebook.locator('#lib');
  const entries = library => library.locator('.atl-library-author').evaluateAll(groups =>
    groups.map(group => [group.dataset.author, [...group.querySelectorAll('.lrow')].map(work => work.textContent.trim())]));
  await expect(notebookLibrary.locator('.atl-library-author').first()).toBeVisible();
  const catalogue = await entries(notebookLibrary);
  const authors = catalogue.map(([author]) => author);
  expect(authors).toContain('Cornelio Nepote');
  expect(authors).toEqual([...authors].sort(new Intl.Collator('es', { sensitivity: 'base' }).compare));
  await notebookLibrary.getByRole('button', { name: 'Volver al banco' }).click();

  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Biblioteca de autores' }).click();
  const examLibrary = exam.locator('#lib');
  await expect(examLibrary.locator('.atl-library-author').first()).toBeVisible();
  expect(await entries(examLibrary)).toEqual(catalogue);
  const nepote = examLibrary.locator('.atl-library-author[data-author="Cornelio Nepote"]');
  await expect(nepote.locator('.lrow.have').first()).toBeHidden();
  await nepote.locator('summary').click();
  await nepote.locator('.lrow.have').first().click();
  await expect(examLibrary.locator('.rtext .rx').first()).toBeVisible();
});

const lexicalPassage = 'Caesar Galliam petiit et ex oppido exiit. Hostes pontem fecerunt et ad flumen venerunt. ' +
  'Romani consilium ceperunt, signa tulerunt, multas copias duxerunt et castra moverunt. ' +
  'Caesar legatos misit; qui verba audiverunt, cuncta rettulerunt, dona dederunt et pacem fecerunt.';

async function checkLexicalVariation(button, values, minimum) {
  const initial = await values();
  expect(initial[0]).toBeTruthy();
  const seen = new Set([initial[0]]);
  let last = initial[0];
  for (let round = 0; round < 6; round++) {
    const scrollTop = locator => locator.evaluate(control => document.getElementById('editor').scrollTop);
    await button.evaluate(control => control.scrollIntoView({ block: 'center' }));
    const before = await scrollTop(button);
    expect(before).toBeGreaterThan(0);
    await button.click();
    await expect.poll(async () => (await values())[0]).not.toBe(last);
    expect(Math.abs(await scrollTop(button) - before)).toBeLessThanOrEqual(2);
    const [value, ...siblings] = await values();
    expect(siblings).toEqual(initial.slice(1));
    expect(siblings).not.toContain(value);
    seen.add(value);
    last = value;
  }
  expect(seen.size).toBeGreaterThanOrEqual(minimum);
}

test('Cuadernos regenera términos de léxico conservando los demás', async ({ page }) => {
  await page.goto(path);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog', prompt => prompt.accept('Cuaderno de léxico'));
  await notebook.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await openNotebookAdd(notebook);
  await notebook.getByRole('button', { name: 'Pegar texto', exact: true }).click();
  const paste = notebook.locator('.original-paste');
  await paste.getByRole('textbox', { name: 'Texto latino' }).fill(lexicalPassage);
  await paste.getByRole('button', { name: 'Añadir al cuaderno' }).click();
  // The committed passage may take longer to render on a loaded WebKit runner.
  await expect(paste).toBeHidden({ timeout: 20000 });
  const bases = notebook.locator('.edition-option').filter({ hasText: 'Modificación preverbial' });
  const generated = bases.locator('.edition-option-statement').first();
  let previous = await generated.innerText();
  const pairs = new Set([previous]);
  const otherTerms = notebook.locator('.edition-option-rows input');
  const readTerms = () => otherTerms.evaluateAll(rows => rows.map(input => input.value));
  const untouched = await readTerms();
  const editor = notebook.locator('#editor');
  await expect(editor.locator('.edition-words-status')).toBeHidden();
  await editor.evaluate(container => {
    container.dataset.wordAnalysisRestarted = 'false';
    new MutationObserver(() => {
      if (container.querySelector('.edition-words-status')?.textContent?.startsWith('Analizando')) {
        container.dataset.wordAnalysisRestarted = 'true';
      }
    }).observe(container, { childList: true, subtree: true });
  });
  for (let round = 0; round < 6; round++) {
    await bases.getByRole('button', { name: 'Generar Modificación preverbial' }).click();
    await expect.poll(() => generated.innerText()).not.toBe(previous);
    await expect(editor).toHaveAttribute('data-word-analysis-restarted', 'false');
    previous = await generated.innerText();
    expect(previous).toMatch(/\(3\).*\(2\)/s);
    expect(await readTerms()).toEqual(untouched);
    pairs.add(previous);
  }
  expect(pairs.size).toBeGreaterThanOrEqual(3);
  const alphabetical = new Intl.Collator('es', { sensitivity: 'base' });
  const docRows = notebook.locator('.edition-paper .edition-choice-options li');
  for (const index of [1, 2, 3]) {
    const terms = await docRows.nth(index).locator('em').allTextContents();
    expect(terms).toHaveLength(4);
    expect(terms).toEqual([...terms].sort(alphabetical.compare));
  }

  for (const [name, minimum, previewIndex] of [[/Evolución fonética/i, 4, 1], [/Prefijos/i, 4, 2], [/Latinismos/i, 4, 3]]) {
    const option = notebook.locator('.edition-option').filter({ has: notebook.locator('.edition-option-head strong').filter({ hasText: name }) });
    const inputs = option.locator('.edition-option-rows input');
    await expect(inputs).toHaveCount(4);
    await checkLexicalVariation(option.locator('.edition-slot-regenerate').first(),
      () => inputs.evaluateAll(rows => rows.map(input => input.value)), minimum);
    const sortedTerms = await docRows.nth(previewIndex).locator('em').allTextContents();
    expect(sortedTerms).toEqual([...sortedTerms].sort(alphabetical.compare));
  }
});

test('Examinator regenera términos de las cuatro opciones de léxico conservando los demás', async ({ page }) => {
  await page.goto(path);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.locator('[data-k="texto"]').fill(lexicalPassage);
  await expect.poll(() => exam.locator('html').evaluate(() => window.M?.S?.tokens?.length ?? 0)).toBeGreaterThan(20);
  await exam.locator('[data-act="q4all"]').click();
  for (const [kind, action, minimum] of [['prev', 'prevOne', 3], ['evol', 'evolOne', 4], ['pref', 'prefOne', 4], ['latin', 'latOne', 4]]) {
    await checkLexicalVariation(exam.locator(`[data-act="${action}"][data-k="0"]`),
      () => exam.locator(`[data-q="${kind}"]`).evaluateAll(rows => rows.map(input => input.value)), minimum);
    const alphabetic = await exam.locator('html').evaluate(() => window.M.Exam.q4(window.M.S)
      .slice(1).map(row => row.filter(part => part.i).map(part => part.t)));
    const collator = new Intl.Collator('es', { sensitivity: 'base' });
    for (const words of alphabetic) expect(words).toEqual([...words].sort(collator.compare));
  }
});

test('las descargas de biblioteca se comparten y las antiguas siguen disponibles', async ({ page }) => {
  const oldUrn = 'stoa0023.stoa001.perseus-lat2';
  await page.addInitScript(() => {
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = (url, ...args) => String(url).endsWith('/phi2003.phi001.perseus-lat1.xml')
      ? Promise.resolve(new Response('<!DOCTYPE TEI.2 PUBLIC "-//TEI P4//DTD Main DTD Driver File//EN" "http://www.tei-c.org/Guidelines/DTD/tei2.dtd">' +
        '<TEI.2><text><body><p>Fabula &mdash; nova.</p></body></text></TEI.2>'))
      : fetchOriginal(url, ...args);
  });
  await page.goto(path);
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  await notebook.getByRole('searchbox', { name: /Buscar en banco/ }).waitFor();
  const works = await notebook.locator('html').evaluate(async (_, urn) => {
    const { latinLibrary } = await import('../../shared/latin-library.js');
    const entries = await latinLibrary.call('catalog');
    const old = entries.find(work => work.urn === urn);
    const downloaded = entries.find(work => work.urn === 'phi2003.phi001.perseus-lat1');
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('atl-v1:examinator');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('fs', 'readwrite');
        tx.objectStore('fs').put(JSON.stringify({ urn, levels: ['pasaje'], lines: [{ c: '1', k: 'p', t: 'Textus prior.' }] }),
          '/datos/textos/' + urn + '.json');
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
    return { old: old.i, downloaded: downloaded.i, author: downloaded.author };
  }, oldUrn);
  await openBankAdd(notebook);
  await notebook.getByRole('button', { name: 'Biblioteca latina' }).click();
  const notebookLibrary = notebook.locator('#lib');
  await notebookLibrary.locator('.lf').fill('Amiano Marcelino');
  await notebookLibrary.locator(`.lrow.have[data-i="${works.old}"]`).click();
  await expect(notebookLibrary.locator('.rtext')).toContainText('Textus prior.');
  await notebookLibrary.getByRole('button', { name: 'Volver al banco' }).click();

  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Biblioteca de autores' }).click();
  const examLibrary = exam.locator('#lib');
  await examLibrary.locator('.lf').fill(works.author);
  const newWork = examLibrary.locator(`.lrow[data-i="${works.downloaded}"]`);
  await newWork.getByRole('checkbox').check();
  await examLibrary.getByRole('button', { name: 'Descargar las marcadas' }).click();
  await expect(newWork).toHaveClass(/\bhave\b/);
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await openBankAdd(notebook);
  await notebook.getByRole('button', { name: 'Biblioteca latina' }).click();
  await notebookLibrary.locator('.lf').fill(works.author);
  await notebookLibrary.locator(`.lrow.have[data-i="${works.downloaded}"]`).click();
  await expect(notebookLibrary.locator('.rtext')).toContainText('Fabula — nova.');
});

test('Cuadernos reúne preguntas y vocabulario en la misma columna', async ({ page }) => {
  await page.goto(path);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog', prompt => prompt.accept('Editor de preguntas'));
  await notebook.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await openNotebookAdd(notebook);
  await notebook.getByRole('button', { name: 'Pegar texto', exact: true }).click();
  const paste = notebook.locator('.original-paste');
  await paste.getByRole('textbox', { name: 'Texto latino' }).fill(lexicalPassage);
  await paste.getByRole('button', { name: 'Añadir al cuaderno' }).click();
  // The committed passage may take longer to render on a loaded WebKit runner.
  await expect(paste).toBeHidden({ timeout: 20000 });
  const left = notebook.locator('.edition-settings');
  await expect(left.locator('.edition-question-panel > .edition-question-top :is(h3, h4)')).toHaveText([
    'Traducción', 'Sintaxis', 'Análisis morfológico', 'Preguntas y ejercicios'
  ]);
  await expect(left.locator('.edition-menu-questions > .card h3').filter({
    hasText: /^(Texto|Palabras del texto|Traducción y sintaxis|Análisis morfológico|Vocabulario|Preguntas y ejercicios)$/
  })).toHaveText(['Texto', 'Palabras del texto', 'Traducción y sintaxis', 'Análisis morfológico',
    'Vocabulario', 'Preguntas y ejercicios']);
  await expect(left.locator('.edition-question-index, .edition-question-fold, .edition-option-advanced')).toHaveCount(0);
  await expect(left.getByRole('button', { name: 'Generar pregunta 4', exact: true })).toBeVisible();
  const toolbar = notebook.locator('.atl-edition-toolbar');
  await expect.poll(() => toolbar.evaluate(el => {
    // paint() reemplaza el elemento completo: el nodo puede estar desligado durante evaluate().
    const container = el.closest('.edition-workbar')?.parentElement;
    const layout = container?.querySelector(':scope > .edition-layout');
    return Boolean(container && layout && !el.closest('.edition-layout') &&
      el.getBoundingClientRect().top < layout.getBoundingClientRect().top);
  })).toBe(true);
  for (const label of ['Editar texto', 'Organizar cuaderno']) {
    await expect(toolbar.getByRole('button', { name: label, exact: true })).toBeVisible();
  }
  await toolbar.getByRole('button', { name: 'Organizar cuaderno', exact: true }).click();
  await expect(left.locator('.edition-question-panel')).toHaveCount(0);
  await expect(notebook.getByRole('button', { name: 'Editar etiquetas', exact: true })).toHaveCount(0);
  await expect(left.getByText('Formato y portada', { exact: true })).toBeVisible();
  await expect(left.getByText('Revisar repeticiones', { exact: true })).toBeVisible();
  await left.getByText('Formato y portada', { exact: true }).click();
  await expect(left.getByText('Tipografía', { exact: true })).toBeVisible();
  await expect(left.locator('.edition-question-panel')).toHaveCount(0);
  await expect(toolbar.getByRole('button', { name: 'Vocabulario', exact: true })).toHaveCount(0);
  await expect(toolbar.getByRole('button', { name: 'Texto', exact: true })).toHaveCount(0);
  await toolbar.getByRole('button', { name: 'Editar texto', exact: true }).click();
  await expect(left.locator('.edition-menu-text')).toContainText('Texto latino');
  await left.locator('.edition-tags-summary > summary').click();
  await expect(left.getByRole('button', { name: 'Editar etiquetas', exact: true })).toBeVisible();
  await expect(left.getByRole('heading', { name: 'Vocabulario', exact: true })).toBeAttached();
  await expect(left.locator('.edition-question-panel')).toHaveCount(4);
});

test('Cuadernos ofrece el vocabulario completo y conserva las entradas y selecciones del usuario', async ({ page }) => {
  await page.goto(path);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog', prompt => prompt.accept('Cuaderno de vocabulario'));
  await notebook.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await openNotebookAdd(notebook);
  await notebook.getByRole('button', { name: 'Pegar texto', exact: true }).click();
  const paste = notebook.locator('.original-paste');
  await paste.getByRole('textbox', { name: 'Texto latino' })
    .fill('Caesar Romam venit. Romani pontem faciunt et pacem petunt. Zorvalix.');
  await paste.getByRole('button', { name: 'Añadir al cuaderno' }).click();
  await expect(paste).toBeHidden();
  const vocabulary = notebook.locator('.edition-vocab-entries');
  const visibleRows = vocabulary.locator('.edition-vocab-row');
  await expect.poll(() => visibleRows.count()).toBeGreaterThan(6);
  const snapshot = async () => (await notebookSnapshot(notebook, 'Cuaderno de vocabulario')).edition.placements[0];
  const automatic = (await snapshot()).vocabulary;
  expect(automatic.some(entry => entry.lemma.toLowerCase().startsWith('caesar') && entry.included)).toBe(true);
  expect(automatic.some(entry => /romanus/i.test(entry.lemma) && entry.included)).toBe(true);
  expect(automatic.some(entry => !entry.included)).toBe(true);
  expect(automatic.every(entry => entry.included === entry.collatinusProper)).toBe(true);
  await vocabulary.getByRole('button', { name: 'Todo el texto' }).click();
  await expect(vocabulary.locator('.edition-vocab-include:not(:checked)')).toHaveCount(0);
  await vocabulary.getByRole('button', { name: 'Elegir las palabras' }).click();
  await expect(vocabulary.locator('.edition-vocab-include:not(:checked)').first()).toBeAttached();

  await vocabulary.getByRole('button', { name: 'Añadir una entrada a mano' }).click();
  await vocabulary.getByRole('textbox', { name: 'Enunciado nuevo' }).fill('Zorvalix');
  await vocabulary.getByRole('textbox', { name: 'Traducción nueva' }).fill('nombre de una persona');
  await vocabulary.getByRole('textbox', { name: 'Aclaración nueva' }).fill('glosa docente');
  await vocabulary.getByRole('button', { name: 'Añadir entrada' }).click();
  await vocabulary.getByRole('button', { name: 'Guardar corrección de Zorvalix' }).click();
  await expect(vocabulary.getByRole('button', { name: 'Corrección guardada de Zorvalix' })).toBeVisible();
  await expect.poll(async () => (await snapshot()).vocabulary.find(entry => entry.headword === 'Zorvalix')).toMatchObject({
    origin: 'manual', included: true, meaning: 'nombre de una persona', note: 'glosa docente'
  });
  const remembered = await notebook.locator('html').evaluate(async () => {
    const { PREFERRED_VOCABULARY_KEY, parsePreferredVocabulary } = await import('../core/vocabulary-preferences.js');
    return parsePreferredVocabulary(localStorage.getItem(PREFERRED_VOCABULARY_KEY)).find(entry => entry.headword === 'Zorvalix');
  });
  expect(remembered).toMatchObject({ note: 'glosa docente', meaning: 'nombre de una persona' });
});

test('ambos editores permiten elegir una aparición de una palabra repetida para subrayarla', async ({ page }) => {
  const latin = 'Caesar pontem fecit ut milites flumen transirent. Ille vidit tres milites fortes laborantes et iussit eos venire. Zorvalix Zorvalix.';
  await page.goto(path);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog', prompt => prompt.accept('Subrayados elegidos'));
  await notebook.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await openNotebookAdd(notebook);
  await notebook.getByRole('button', { name: 'Pegar texto', exact: true }).click();
  const paste = notebook.locator('.original-paste');
  await paste.getByRole('textbox', { name: 'Texto latino' }).fill(latin);
  await paste.getByRole('button', { name: 'Añadir al cuaderno' }).click();
  await expect(paste).toBeHidden();
  const { edition } = await notebookSnapshot(notebook, 'Subrayados elegidos');
  const order = await notebook.locator('html').evaluate(async (_, edition) => {
    const { applyMorphologyChoices, selectMorphologyForPlacement } = await import('../core/morph-selection-collatinus.js');
    const { MORPH_TYPES } = await import('../core/morph-categories.js');
    const placement = edition.placements[0];
    const original = placement.questions.find(question => question.kind === 'morphology').words;
    const first = original[0];
    const start = placement.text.latin.lastIndexOf('Zorvalix');
    const candidate = {
      start, end: start + 8, surface: 'Zorvalix', key: 'zorvalix', category: first.schoolCategory,
      lemmaId: first.lemmaId, analysis: first.analysis, source: 'collatinus'
    };
    const updated = applyMorphologyChoices(edition, placement.id, [candidate], new Date().toISOString(), first.id);
    const different = { ...candidate, category: MORPH_TYPES.find(type => original.every(word => word.schoolCategory !== type)) };
    const sameType = selectMorphologyForPlacement(edition, placement.id, [], first.id, [different]);
    const otherType = selectMorphologyForPlacement(edition, placement.id, [], first.id, [different], true);
    return { before: original.slice(1).map(word => word.surface), after: updated.placements[0].questions
      .find(question => question.kind === 'morphology').words.map(word => word.surface),
      sameType: sameType.length, fallback: otherType[0]?.surface };
  }, edition);
  expect(order.after).toEqual(['Zorvalix', ...order.before]);
  expect(order.sameType).toBe(0);
  expect(order.fallback).toBe('Zorvalix');
  await notebook.getByRole('button', { name: 'Elegir palabra en el texto' }).click();
  const editor = notebook.locator('.edition-menu-text textarea');
  const start = latin.lastIndexOf('Zorvalix');
  await editor.evaluate((area, start) => area.setSelectionRange(start, start + 'Zorvalix'.length), start);
  const replace = notebook.getByRole('combobox', { name: 'Subrayado que se sustituirá' });
  if (await replace.count()) await replace.selectOption({ index: 1 });
  await notebook.getByRole('button', { name: 'Subrayar palabra seleccionada' }).click();
  await expect.poll(async () => (await notebookSnapshot(notebook, 'Subrayados elegidos')).edition.placements[0].text.markup)
    .toEqual(expect.arrayContaining([expect.objectContaining({ exact: 'Zorvalix', startUtf16: start })]));

  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.locator('[data-k="texto"]').fill(latin);
  await exam.locator('[data-k="titulo"]').focus();
  await expect(exam.getByText(/Coincidencia exacta · cuaderno «Subrayados elegidos»/)).toBeVisible();
  await exam.getByRole('button', { name: 'Usar de todos modos' }).click();
  await expect(exam.locator('.subr .srow')).toHaveCount(4);
  const compareStyle = (frame, selector) => frame.locator(selector).first().evaluate(field => {
    const style = getComputedStyle(field);
    const card = getComputedStyle(field.closest('.card'));
    return [style.fontFamily, style.fontSize, style.fontStyle, card.padding, card.borderRadius, card.backgroundColor];
  });
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  await notebook.locator('.atl-edition-toolbar').getByRole('button', { name: 'Editar texto', exact: true }).click();
  const notebookStyles = await Promise.all(['.vrow .vh', '.qrow .it'].map(selector => compareStyle(notebook, selector)));
  const assertAlignedBadges = async frame => {
    const badges = frame.locator('.edition-academic-morph-row > .edition-morph-category:first-child');
    expect(await badges.count()).toBeGreaterThan(1);
    const metrics = await badges.evaluateAll(items => items.map(item => {
      const box = item.getBoundingClientRect(), style = getComputedStyle(item);
      return [box.width, box.height, style.justifyContent, style.textAlign];
    }));
    expect(new Set(metrics.map(metric => JSON.stringify(metric))).size).toBe(1);
    expect(metrics[0].slice(2)).toEqual(['center', 'center']);
  };
  await assertAlignedBadges(notebook);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const examStyles = await Promise.all(['.vrow .vh', '[data-q="pref"].it'].map(selector => compareStyle(exam, selector)));
  expect(examStyles).toEqual(notebookStyles);
  if (await exam.locator('html').evaluate(() => matchMedia('(any-pointer: coarse)').matches)) {
    for (const style of [...notebookStyles, ...examStyles]) expect(parseFloat(style[1])).toBeGreaterThanOrEqual(16);
  }
  const outcome = await exam.locator('html').evaluate(async () => {
    const M = window.M;
    const { replaceMark } = await import('./atl-exam-morphology.js');
    const tokens = ['Roma', 'venit', 'urbs'].map((w, i) => ({
      w, i, s: [0, 5, 11][i], e: [4, 10, 15][i], sel: { lid: i, morpho: i === 1 ? 'indicativo' : 'nominativo singular' },
      cands: [{ lid: i, lemma: w, pos: i === 1 ? 'v' : 'n', morphos: [i === 1 ? 'indicativo' : 'nominativo singular'] }]
    }));
    const first = { cat: 'sustantivo', toks: [0] }, second = { cat: 'verbo-personal', toks: [1] };
    const state = { texto: 'Roma venit urbs', tokens, subr: [first, second] };
    const changed = replaceMark(state, first);
    const fallback = { ...state, subr: [first], tokens: tokens.slice(0, 2) };
    const declined = replaceMark(fallback, first, () => false);
    const unchanged = fallback.subr[0] === first;
    const accepted = replaceMark(fallback, first, reading => reading.category === 'verbo-personal');
    const repeated = { texto: 'Roma Roma', subr: [first], tokens: [tokens[0], { ...tokens[0], i: 1, s: 5, e: 9 }] };
    const sameSpelling = replaceMark(repeated, first, () => true);
    const rows = M.Exam.q4({ ...M.S, prev: [{ txt: 'venio', n: 3 }, { txt: 'capio', n: 2 }],
      evol: [{ w: 'rosa' }, { w: 'aqua' }], pref: ['superponer', 'anteponer'], latin: ['vice versa', 'ad hoc'] });
    return { changed, declined, unchanged, accepted, sameSpelling, order: state.subr.map(mark => mark.toks[0]), lexical: rows.map(row => row.filter(item => item.i).map(item => item.t)) };
  });
  expect(outcome).toEqual({ changed: true, declined: false, unchanged: true, accepted: true, sameSpelling: false, order: [2, 1],
    lexical: [['venio', 'capio'], ['aqua', 'rosa'], ['anteponer', 'superponer'], ['ad hoc', 'vice versa']] });
  const initialTypes = await exam.locator('.subr .srow .lg').allTextContents();
  expect(new Set(initialTypes).size).toBe(4);
  await expect(exam.locator('.subr .legend')).toContainText('Infinitivo');
  await expect(exam.locator('.subr .legend')).toContainText('Participio');
  await assertAlignedBadges(exam);
  const badges = exam.locator('.subr .legend [data-category]');
  expect(new Set(await badges.evaluateAll(items => items.map(item =>
    getComputedStyle(item).getPropertyValue('--cat').trim()))).size).toBe(7);
  await exam.locator('html').evaluate(() => {
    const exam = window.M.S;
    exam.subr[0].analysis = 'análisis morfológico contextual muy largo '.repeat(12) + 'forma'.repeat(30);
    window.M.renderEditor();
  });
  expect(await exam.locator('.subr .srow').first().evaluate(row => row.scrollWidth <= row.clientWidth + 1)).toBe(true);
  await exam.locator('.subr .srow').first().getByRole('button', { name: 'Revisar análisis' }).click();
  await expect(exam.locator('.morph-reading option').first()).toBeAttached();
  await exam.getByRole('button', { name: 'Confirmar lectura' }).click();
  const word = exam.locator('.words .wd').filter({ hasText: /^Zorvalix$/ }).last();
  await word.click();
  await exam.locator('.pop [data-u]').click();
  await exam.locator('.morph-replacement').selectOption({ index: 1 });
  await exam.getByRole('button', { name: 'Subrayar', exact: true }).click();
  await expect(word).toHaveClass(/\bu\b/);
  await expect(exam.locator('.words .wd').filter({ hasText: /^Zorvalix$/ }).first()).not.toHaveClass(/\bu\b/);
  await expect(exam.locator('.subr .srow').filter({ hasText: 'Zorvalix' })).toContainText('Sin clasificar');
});

test('el banco permite crear, reutilizar y filtrar etiquetas propias desde las tarjetas', async ({ page }) => {
  await page.goto(path);
  const notebook = await seedBank(page);
  await useSinglePanel(page);
  const bank = notebook.getByRole('region', { name: 'Banco de textos propios' });
  const modal = notebook.locator('.modal').last();
  const open = title => tagBankCard(bank, title);
  const name = modal.getByRole('textbox', { name: 'Nombre de etiqueta propia' });
  await open('Uno');
  await name.fill('Repaso de invierno');
  await modal.getByRole('button', { name: 'Añadir etiqueta propia' }).click();
  await expect(modal.locator('.cuaderno-bank-current')).toContainText('Repaso de invierno');
  await modal.getByRole('button', { name: 'Guardar etiquetas', exact: true }).click();
  const chip = bank.getByRole('button', { name: 'Filtrar por etiqueta «Repaso de invierno»' });
  await expect(chip).toHaveAttribute('data-group', 'custom');
  await chip.click();
  await expect(bank.getByRole('status').last()).toContainText('Mostrando 1 de');
  await bank.getByRole('button', { name: 'Quitar filtro «Repaso de invierno»' }).click();
  await open('Dos');
  await name.fill('repaso de invierno');
  await name.press('Enter');
  await modal.getByRole('button', { name: 'Guardar etiquetas', exact: true }).click();
  await expect(chip).toHaveCount(2);
  await page.reload();
  await expect(chip).toHaveCount(2);
  await bank.getByRole('button', { name: /^Filtros \(/ }).click();
  await openBankFilters(bank, 'grammar');
  await bank.getByRole('searchbox', { name: 'Buscar etiquetas gramaticales' }).fill('Repaso de invierno');
  const label = bank.getByRole('checkbox', { name: 'Repaso de invierno', exact: true });
  await expect(label).toHaveAccessibleDescription('2 textos disponibles');
  await label.check();
  await closeBankFilters(bank);
  await expect(bank.getByRole('button', { name: 'Quitar filtro «Repaso de invierno»' })).toBeVisible();
  await expect(bank.getByRole('status').last()).toContainText('Mostrando 2 de');
});

test('las copias manuales distinguen una versión idéntica, nueva, antigua y divergente', async ({ page, browser }) => {
  await page.goto(path);
  const bank = await seedBank(page);
  const capture = page => page.evaluate(async () => (await import('./backup-store.js')).captureBackup());
  const compare = (page, backup, apply = false) => page.evaluate(async ({ backup, apply }) => {
    const { readBackupFile, planRestore, restoreBackup } = await import('./backup-store.js');
    const payload = await readBackupFile(JSON.stringify(backup));
    const plan = await planRestore(payload);
    if (apply) await restoreBackup(payload, plan);
    return { comparison: plan.comparison, conflicts: plan.conflicts };
  }, { backup, apply });
  await page.evaluate(() => localStorage.setItem('atl-v1:examinator.asig', 'Versión inicial'));
  const initial = await capture(page);
  const context = await browser.newContext();
  await isolateBank(context);
  try {
    const other = await context.newPage();
    // Esta prueba llama al almacén de copias directamente. Una página sin
    // editores evita las escrituras de arranque que coordina la interfaz.
    const target = new URL('./acceptance-manual-backup', page.url()).href;
    await other.route(target, route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Copias manuales</title>'
    }));
    await other.goto(target);
    await compare(other, initial, true);
    expect((await compare(other, initial)).comparison).toBe('same');
    await page.evaluate(() => localStorage.setItem('atl-v1:examinator.asig', 'Versión actualizada'));
    const newer = await capture(page);
    expect((await compare(other, newer, true)).comparison).toBe('newer');
    expect(await other.evaluate(() => localStorage.getItem('atl-v1:examinator.asig'))).toBe('Versión actualizada');
    expect((await compare(other, initial)).comparison).toBe('older');
    await page.evaluate(() => localStorage.removeItem('atl-v1:examinator.asig'));
    await bank.locator('html').evaluate(async () => {
      const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
      const repo = new IndexedDbCorpusRepository();
      const { corpus, revision } = await repo.load();
      await repo.save({ ...corpus, texts: corpus.texts.filter(text => text.id !== 'doc.uno') }, revision);
    });
    const removed = await capture(page);
    expect((await compare(other, removed, true)).comparison).toBe('newer');
    expect(await other.evaluate(() => localStorage.getItem('atl-v1:examinator.asig'))).toBeNull();
    expect((await capture(other)).contentHash).toBe(removed.contentHash);
    await page.evaluate(() => localStorage.setItem('atl-v1:examinator.asig', 'Cambio A'));
    await other.evaluate(() => localStorage.setItem('atl-v1:examinator.asig', 'Cambio B'));
    expect(await compare(other, await capture(page))).toMatchObject({ comparison: 'unknown',
      conflicts: expect.arrayContaining(['atl-v1:examinator.asig']) });
  } finally { await context.close(); }
});

test('Cuadernos y Examinator reservan el mismo ancho al menú y a la hoja', async ({ page }) => {
  await page.setViewportSize({ width: 1680, height: 950 });
  await page.goto(path);
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  const width = (frame, selector) => frame.locator(selector).evaluate(node => node.getBoundingClientRect().width);
  const expected = await Promise.all([width(exam, '#editor'), width(exam, '#preview')]);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const book = page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog', prompt => prompt.accept('Proporción de pantalla'));
  await book.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await expect(book.locator('.edition-preview-stack')).toBeVisible();
  expect(await Promise.all([width(book, '#editor'), width(book, '.edition-preview-stack')])).toEqual(expected);
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(book.locator('.edition-preview-stack > .edition-preview')).toBeHidden();
  await expect(book.getByRole('combobox', { name: 'Ir a texto del cuaderno' })).toBeVisible();
  expect(await width(book, '#editor')).toBe(await width(book, '#main'));
  await book.locator('.edition-mobile-switch').getByRole('button', { name: 'Vista previa' }).click();
  await expect(book.locator('.edition-preview-stack')).toBeVisible();
  await expect(book.locator('.edition-settings')).toBeHidden();
});

test('las copias de Cuadernos abren un diálogo sin mover el botón', async ({ page }) => {
  await page.goto(path);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog', prompt => prompt.accept('Copia de aula'));
  await notebook.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  const trigger = notebook.locator('.cuaderno-editor-overview').getByRole('button', { name: 'Copias de seguridad' });
  await trigger.scrollIntoViewIfNeeded();
  const before = await trigger.boundingBox();
  await trigger.click();
  const modal = notebook.locator('.modal').filter({ hasText: 'Copias de Cuadernos' });
  await expect(modal).toBeVisible();
  expect(await trigger.boundingBox()).toEqual(before);
  const download = page.waitForEvent('download');
  await modal.getByRole('button', { name: 'Copia del cuaderno', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/^copia-cuaderno/);
  await modal.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(trigger).toBeFocused();
});


test('la ficha Collatinus subraya la aparición elegida, ofrece sustitución y actualiza morfología sin cambiar otras preguntas', async ({ page }) => {
  const latin = lexicalPassage + ' Zorvalix Zorvalix.';
  await page.goto(path);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog', dialog => dialog.accept('Subrayado desde Collatinus'));
  await notebook.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await openNotebookAdd(notebook);
  await notebook.getByRole('button', { name: 'Pegar texto', exact: true }).click();
  const paste = notebook.locator('.original-paste');
  await paste.getByRole('textbox', { name: 'Texto latino' }).fill(latin);
  await paste.getByRole('button', { name: 'Añadir al cuaderno' }).click();
  // Initial source insertion includes Collatinus morphology generation and a
  // workspace write. Use the same bounded wait as the other long-passage tests,
  // then independently verify the committed placement rather than just the modal.
  await expect(paste).toBeHidden({ timeout: 20000 });
  const snapshot = () => notebookSnapshot(notebook, 'Subrayado desde Collatinus');
  await expect.poll(async () => Boolean((await snapshot())?.edition?.placements?.length), { timeout: 20000 }).toBe(true);
  const before = (await snapshot()).edition.placements[0];
  const priorMorph = before.questions.find(question => question.kind === 'morphology').words;
  const otherQuestions = before.questions.filter(question => question.kind !== 'morphology');
  const targetStart = latin.lastIndexOf('Zorvalix');
  const previewTab = notebook.locator('.edition-mobile-switch').getByRole('button', { name: 'Vista previa' });
  if (await previewTab.isVisible()) await previewTab.click();
  const paragraph = notebook.locator('.edition-paper .edition-latin').first();
  await expect(async () => {
    await expect(paragraph).toBeVisible();
    await paragraph.scrollIntoViewIfNeeded({ timeout: 2000 });
  }).toPass({ timeout: 10000 });
  // A escala real las coordenadas del rango coinciden con el punto de clic en WebKit.
  const zoom = notebook.getByRole('spinbutton', { name: 'Zoom (%)' });
  await zoom.fill('100');
  await zoom.blur();
  await expect(zoom).toHaveValue('100');
  await paragraph.evaluate(async element => {
    await document.fonts.ready;
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  const point = await paragraph.evaluate((element, start) => {
    const end = start + 'Zorvalix'.length;
    const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let text, offset = 0, first = null, last = null, left = 0, right = 0;
    while ((text = walk.nextNode())) {
      const limit = offset + text.textContent.length;
      if (first === null && start >= offset && start < limit) { first = text; left = start - offset; }
      if (end > offset && end <= limit) { last = text; right = end - offset; break; }
      offset = limit;
    }
    if (!first || !last) throw Error('No se encontró la aparición exacta');
    const range = document.createRange();
    range.setStart(first, left); range.setEnd(last, right);
    // El rectángulo envolvente puede quedar entre líneas si el texto se parte.
    const word = Array.from(range.getClientRects()).sort((a, b) => b.width - a.width)[0];
    if (!word?.width) throw Error('La aparición no tiene un rectángulo visible');
    const x = word.left + word.width / 2, y = word.top + word.height / 2;
    return { x, y, hit: element.contains(document.elementFromPoint(x, y)) };
  }, targetStart);
  expect(point.hit).toBe(true);
  const frameBox = await page.locator('#panel-cuaderno iframe').boundingBox();
  expect(frameBox).not.toBeNull();
  await page.mouse.click(frameBox.x + point.x, frameBox.y + point.y);
  const card = notebook.locator('.edition-lexical-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Zorvalix');
  const add = card.getByRole('button', { name: 'Subrayar para análisis morfológico' });
  await expect(add).toBeVisible();
  expect(priorMorph).toHaveLength(4);
  const select = card.getByRole('combobox', { name: 'Palabra subrayada que se sustituirá' });
  await expect(select).toBeVisible();
  await expect(add).toBeDisabled();
  const [removedId] = await select.selectOption({ index: 1 });
  await expect(add).toBeEnabled();
  await add.click();
  await expect.poll(async () => (await snapshot()).edition.placements[0].text.markup
    .some(mark => mark.kind === 'morph-underline' && mark.startUtf16 === targetStart && mark.exact === 'Zorvalix')).toBe(true);
  const after = (await snapshot()).edition.placements[0];
  expect(after.questions.filter(question => question.kind !== 'morphology')).toEqual(otherQuestions);
  const updatedMorph = after.questions.find(question => question.kind === 'morphology').words;
  expect(updatedMorph).toHaveLength(4);
  const newWord = updatedMorph[priorMorph.findIndex(word => word.id === removedId)];
  expect(newWord.surface).toBe('Zorvalix');
  expect(updatedMorph.filter(word => word.id !== newWord.id)).toEqual(priorMorph.filter(word => word.id !== removedId));
  const configTab = notebook.locator('.edition-mobile-switch').getByRole('button', { name: 'Configurar' });
  if (await configTab.isVisible()) {
    await configTab.scrollIntoViewIfNeeded();
    const header = await notebook.locator('header.atl-notebook-header').boundingBox();
    const config = await configTab.boundingBox();
    expect(config.y).toBeGreaterThanOrEqual(header.y + header.height);
    await configTab.click();
  }
  await expect(notebook.locator('.edition-academic-morph-row').filter({ hasText: 'Zorvalix' })).toBeVisible();
});

test('Dropbox sincroniza el banco, los cuadernos y el uso de exámenes sin compartir el examen completo', async ({ page, browser }) => {
  let remote, withdrawals, withdrawalRevision = 0;
  const recovery = new Map();
  let loseUploadResponse = false;
  let rejectUpload = false;
  let uploads = 0;
  let renewals = 0;
  const destination = await browser.newContext({ serviceWorkers: 'block' });
  await isolateBank(destination);
  try {
    for (const context of [page.context(), destination]) {
      await context.route('https://www.dropbox.com/oauth2/authorize?*', async route => {
        const request = new URL(route.request().url());
        expect(request.searchParams.get('code_challenge_method')).toBe('S256');
        expect(request.searchParams.get('token_access_type')).toBe('offline');
        const back = new URL(request.searchParams.get('redirect_uri'));
        back.searchParams.set('code', 'codigo-de-prueba');
        back.searchParams.set('state', request.searchParams.get('state'));
        await route.fulfill({
          contentType: 'text/html',
          body: '<script>location.replace(' + JSON.stringify(back.href) + ')</script>'
        });
      });
      await context.exposeBinding('testDropbox', (_, { url, headers, body }) => {
        if (url.endsWith('/oauth2/token')) {
          const params = new URLSearchParams(body);
          if (params.get('grant_type') === 'refresh_token') {
            expect(params.get('refresh_token')).toBe('renovacion-prueba');
            expect(params.get('client_id')).toBe('claveprueba');
            renewals++;
            return { status: 200, json: { access_token: 'renovado', expires_in: 3600 } };
          }
          expect(params.get('code_verifier')).toMatch(/^[\w-]{43}$/);
          return {
            status: 200,
            json: { access_token: 'prueba', refresh_token: 'renovacion-prueba', account_id: 'cuenta-prueba', expires_in: 3600 }
          };
        }
        if (url.endsWith('/get_metadata')) return { status: 200, json: { '.tag': 'file', rev: 'rev-' + uploads } };
        const args = JSON.parse(headers['dropbox-api-arg']);
        if (args.path === '/thesaurus-withdrawals-v1.json') {
          const revision = 'withdrawn-' + withdrawalRevision;
          if (url.endsWith('/download')) return withdrawals
            ? { status: 200, headers: { 'Dropbox-API-Result': JSON.stringify({ rev: revision }) }, json: withdrawals }
            : { status: 409, json: { error: { path: { '.tag': 'not_found' } } } };
          expect(args.mode).toEqual(withdrawals ? { '.tag': 'update', update: revision } : 'add');
          withdrawals = JSON.parse(body);
          withdrawalRevision++;
          return { status: 200, json: { rev: 'withdrawn-' + withdrawalRevision } };
        }
        if (args.path.startsWith('/thesaurus-recovery-')) {
          expect(args.path).toBe('/thesaurus-recovery-previous-v1.json');
          if (url.endsWith('/upload')) {
            expect(args.mode).toEqual(recovery.has(args.path) ? { '.tag': 'update', update: 'recovery' } : 'add');
            recovery.set(args.path, JSON.parse(body));
          }
          else if (!recovery.has(args.path)) return { status: 409, json: { error: { '.tag': 'path', path: { '.tag': 'not_found' } } } };
          return { status: 200, headers: { 'Dropbox-API-Result': JSON.stringify({ rev: 'recovery' }) },
            json: recovery.get(args.path) };
        }
        if (url.endsWith('/download')) {
          return remote
            ? { status: 200, headers: { 'Dropbox-API-Result': JSON.stringify({ rev: 'rev-' + uploads }) }, json: remote }
            : { status: 409, json: { error: { '.tag': 'path', path: { '.tag': 'not_found' } } } };
        }
        expect(args.mode).toEqual(remote ? { '.tag': 'update', update: 'rev-' + uploads } : 'add');
        if (rejectUpload) {
          rejectUpload = false;
          return { status: 409, json: { error: { '.tag': 'path', path: { reason: { '.tag': 'conflict' } } } } };
        }
        uploads++;
        remote = JSON.parse(body);
        if (loseUploadResponse) {
          loseUploadResponse = false;
          return { disconnected: true };
        }
        return { status: 200, json: { rev: 'rev-' + uploads } };
      });
      await context.addInitScript(() => {
        const original = window.fetch.bind(window);
        window.fetch = async (url, options) => {
          if (typeof url !== 'string' ||
              !/^https:\/\/(?:api|content)\.dropboxapi\.com\//.test(url)) return original(url, options);
          const result = await window.testDropbox({
            url, headers: Object.fromEntries(new Headers(options.headers)),
            body: options.body instanceof Blob ? await options.body.text() : options.body?.toString()
          });
          if (result.disconnected) throw new TypeError('Conexión interrumpida');
          return new Response(JSON.stringify(result.json), { status: result.status, headers: result.headers });
        };
      });
    }
    async function link(view) {
      const shortcut = view.locator('header').getByRole('button', { name: 'Sincronizar ahora' });
      await expect(shortcut.locator('svg')).toBeVisible();
      await shortcut.click();
      await expect(view.locator('#dropbox-connection')).toHaveText('Sin vincular');
      await expect(view.locator('#dropbox-dialog').getByRole('button', { name: 'Sincronizar ahora' })).toBeHidden();
      await view.getByLabel('Clave pública de la aplicación de Dropbox').fill('claveprueba');
      await view.getByRole('button', { name: 'Vincular Dropbox' }).click();
      await expect(view.locator('#dropbox-status')).toContainText('Dropbox vinculado');
      await expect(view.locator('#dropbox-connection')).toHaveText('Vinculado');
      // This scenario exercises the manual protocol deterministically.
      await view.locator('#dropbox-auto').uncheck();
      await expect(view.getByLabel('Clave pública de la aplicación de Dropbox')).toBeHidden();
      await expect(view.locator('#dropbox-dialog').getByRole('button', { name: 'Sincronizar ahora' })).toHaveCSS('background-color', 'rgb(0, 97, 255)');
    }
    const templateId = 'atl-v1:curriculum-template:994637a3-ec84-412d-b35c-92fe772a0001';
    await page.goto(path);
    const editable = await seedBank(page);
    await page.getByRole('tab', { name: 'Cuadernos' }).click();
    page.once('dialog', prompt => prompt.accept('Cuaderno para sincronizar'));
    await editable.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
    await expect(editable.getByText('Cuaderno para sincronizar', { exact: true }).first()).toBeVisible();
    await page.evaluate(async templateId => {
      localStorage.setItem(templateId, JSON.stringify({ name: 'Programa sincronizado', settings: {
        terms: [{ tags: ['gram.ablativo.absoluto'], count: 1, review: 1 }, { tags: [], count: 0, review: 0 }, { tags: [], count: 0, review: 0 }],
        progression: 'specific', exam: 'exclude', excludedCourses: ['2bach'], filtered: false
      } }));
      const { recordExam } = await import('./modulos/shared/text-usage.js');
      await recordExam('exam-id', 'Examen del banco', { texto: 'Gallia est omnis divisa.', tokens: [], titulo: 'dato excluido' });
      localStorage.setItem('atl-v1:examinator.current', JSON.stringify({ texto: 'Borrador excluido' }));
      const key = 'atl-v1:cuaderno-banco-review-v1:prueba:' + 'a'.repeat(64);
      const rejected = ['0:4:gram.subjuntivo'];
      const pending = [{ start: 0, end: 4, tagId: 'gram.subjuntivo', evidence: ['Análisis local'], alternatives: [] }];
      localStorage.setItem(key, JSON.stringify({ rejected, pending, corrected: [], version: 1 }));

    }, templateId);
    await link(page);
    await page.locator('#dropbox-dialog').getByRole('button', { name: 'Sincronizar ahora' }).click();
    await expect(page.locator('#dropbox-status')).toHaveText('Sincronización con Dropbox completada.');
    expect(remote.data.usages).toEqual([['exam-id', { id: 'exam-id', title: 'Examen del banco', snapshot: { texto: 'Gallia est omnis divisa.' } }]]);
    expect(JSON.stringify(remote)).not.toContain('Borrador excluido');
    expect(JSON.stringify(remote)).not.toContain('dato excluido');
    expect(JSON.stringify(remote)).not.toContain('Análisis local');
    expect(remote.data.bankReviews.find(([id]) => id === 'atl-v1:cuaderno-banco-review-v1:prueba:' + 'a'.repeat(64))[1].rejected).toEqual(['0:4:gram.subjuntivo']);

    expect(remote.data.templates[0][1].name).toBe('Programa sincronizado');

    const tablet = await destination.newPage();
    await tablet.goto(new URL(path, page.url()).href);
    await link(tablet);
    await tablet.locator('#dropbox-dialog').getByRole('button', { name: 'Sincronizar ahora' }).click();
    const adopt = tablet.getByRole('button', { name: 'Conservar versión de Dropbox' });
    await expect(adopt).toBeVisible();
    const reloaded = tablet.waitForEvent('load');
    await adopt.click();
    await reloaded;
    await expect(tablet.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.');
    await expect(tablet.frameLocator('#panel-cuaderno iframe').getByText('Mostrando 4 de 4 textos', { exact: true })).toBeVisible();
    expect(await tablet.evaluate(async () => {
      const { loadUsageIndex, savedExam } = await import('./modulos/shared/text-usage.js');
      const index = await loadUsageIndex();
      const { readSyncData } = await import('./backup-store.js');
      const { data } = await readSyncData();
      const editor = data.editor['atl-v1:cuaderno-textos-latinos-workspace'];
      const review = JSON.parse(localStorage.getItem('atl-v1:cuaderno-banco-review-v1:prueba:' + 'a'.repeat(64)));
      return {
        rejected: review.rejected,
        template: data.templates[0][1].name,
        canOpenExam: Boolean(await savedExam('exam-id')),
        hasExamUse: index.some(entry => entry.document.id === 'exam-id' && entry.document.usageOnly),
        hasNotebook: editor.editions.some(([, row]) => row.edition.title === 'Cuaderno para sincronizar'),
        hasTags: editor.corpus[0][1].corpus.texts.some(text => text.tagIds.includes('gram.ablativo.absoluto'))
      };
    })).toEqual({ canOpenExam: false, hasExamUse: true, hasNotebook: true, hasTags: true, rejected: ['0:4:gram.subjuntivo'], template: 'Programa sincronizado' });
    expect(uploads).toBe(1);
    const oldUsage = structuredClone(remote.data.usages);
    // Una baja en un dispositivo ya sincronizado debe propagarse sin reaparecer
    // ni eliminar un examen completo guardado únicamente en el otro dispositivo.
    await tablet.evaluate(async templateId => {
      localStorage.removeItem(templateId);
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('atl-v1:exam-archive', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const tx = db.transaction('exams', 'readwrite');
      tx.objectStore('exams').delete('exam-id');
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    }, templateId);
    await tablet.locator('header').getByRole('button', { name: 'Sincronizar ahora' }).click();
    await expect(tablet.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.');
    expect(remote.data.usages).toEqual([]);
    expect(remote.data.templates).toBeUndefined();
    expect(uploads).toBe(2);
    expect(withdrawals.rows).toEqual({ usages: ['exam-id'] });
    const fullExamReload = page.waitForEvent('load');
    await page.locator('#dropbox-dialog').getByRole('button', { name: 'Sincronizar ahora' }).click();
    await fullExamReload;
    await expect(page.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.');
    expect(remote.data.usages).toEqual([]);
    expect(await page.evaluate(async templateId => {
      const { readSyncData } = await import('./backup-store.js');
      const { savedExam } = await import('./modulos/shared/text-usage.js');
      return {
        sharedUses: (await readSyncData()).data.usages.length,
        deletedTemplate: localStorage.getItem(templateId) === null,
        originalExam: (await savedExam('exam-id'))?.texto
      };
    }, templateId)).toEqual({ sharedUses: 0, originalExam: 'Gallia est omnis divisa.', deletedTemplate: true });
    await tablet.close();

    const reopened = await destination.newPage();
    await reopened.goto(new URL(path, page.url()).href);
    const shortcut = reopened.locator('header').getByRole('button', { name: 'Sincronizar ahora' });
    await shortcut.click();
    await expect(reopened.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.');
    await expect(reopened.locator('#dropbox-dialog')).toBeHidden();
    expect(renewals).toBe(1);
    // Dropbox rolled back the main file to a schema with no withdrawal field.
    const rolledBack = { ...remote.data, usages: oldUsage };
    delete rolledBack.withdrawn;
    const hash = await reopened.evaluate(async data => {
      const { syncFingerprint, readSyncData } = await import('./backup-store.js');
      const { removeSyncState } = await import('./recovery-history.js');
      await removeSyncState('checkpoint:claveprueba:cuenta-prueba');
      localStorage.setItem('atl-v1:dropbox:checkpoint:claveprueba:cuenta-prueba', '{incompleto');
      await removeSyncState('withdrawn:claveprueba:cuenta-prueba');
      if ((await readSyncData()).data.usages.length) throw Error('La baja local no se aplicó');
      return syncFingerprint(data);
    }, rolledBack);
    remote = { ...remote, hash, data: rolledBack };
    uploads++;
    const rollbackRevision = uploads;
    await shortcut.click();
    await expect.poll(() => uploads).toBe(rollbackRevision + 1);
    await expect(reopened.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.');
    expect(remote.data.usages).toEqual([]);
    expect(remote.data.withdrawn).toEqual({ usages: ['exam-id'] });

    const conflictKey = 'atl-v1:cuaderno-banco-review-v1:prueba:' + 'a'.repeat(64);
    async function changeReview(view, tag) {
      await view.evaluate(({ key, tag }) => {
        const row = JSON.parse(localStorage.getItem(key));
        row.rejected = ['0:4:' + tag];
        localStorage.setItem(key, JSON.stringify(row));
      }, { key: conflictKey, tag });
    }
    const sourceSync = page.locator('header').getByRole('button', { name: 'Sincronizar ahora' });
    const keepDropbox = reopened.getByRole('button', { name: 'Conservar versión de Dropbox' });
    const uploadsBeforeConflict = uploads;
    await changeReview(page, 'gram.ablativo.absoluto');
    await sourceSync.click();
    await expect.poll(() => uploads).toBe(uploadsBeforeConflict + 1);
    expect(remote.data.bankReviews.find(([id]) => id === conflictKey)[1].rejected).toEqual(['0:4:gram.ablativo.absoluto']);
    await changeReview(reopened, 'gram.gerundio');
    await shortcut.click();
    await expect(keepDropbox).toBeVisible();
    await expect(keepDropbox).toBeEnabled();
    expect(uploads).toBe(uploadsBeforeConflict + 1);

    // Una elección solo se aplica a las copias comparadas.
    await changeReview(page, 'gram.infinitivo');
    await sourceSync.click();
    await expect.poll(() => uploads).toBe(uploadsBeforeConflict + 2);
    await keepDropbox.click();
    await expect(keepDropbox).toBeVisible();
    await expect(keepDropbox).toBeEnabled();
    expect(uploads).toBe(uploadsBeforeConflict + 2);
    const conflictReload = reopened.waitForEvent('load');
    await keepDropbox.click();
    await conflictReload;
    await expect(reopened.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.');
    expect(await reopened.evaluate(key => JSON.parse(localStorage.getItem(key)).rejected, conflictKey))
      .toEqual(['0:4:gram.infinitivo']);
    expect(uploads).toBe(uploadsBeforeConflict + 2);

    const previousRemote = remote;
    const beforeInterruptedUpload = uploads;
    await changeReview(page, 'gram.participio');
    const [[recoveryPath, savedRecovery]] = recovery;
    const damaged = { ...savedRecovery, hash: 'incorrecta' };
    recovery.set(recoveryPath, damaged);
    await sourceSync.click();
    await expect(page.locator('#app-status')).toContainText('La huella del archivo de Dropbox es incorrecta');
    expect(uploads).toBe(beforeInterruptedUpload);
    expect(recovery.get(recoveryPath)).toBe(damaged);
    recovery.set(recoveryPath, savedRecovery);
    rejectUpload = true;
    await sourceSync.click();
    await expect(page.locator('#app-status')).toContainText('Otro dispositivo actualizó Dropbox');
    expect(uploads).toBe(beforeInterruptedUpload);
    expect(await page.evaluate(async () => {
      const {readSyncState} = await import(new URL('./recovery-history.js', location.href));
      return readSyncState('checkpoint-pending:claveprueba:cuenta-prueba');
    })).toBeNull();
    const archivedBeforeRetry = recovery.size;
    expect(archivedBeforeRetry).toBe(1);
    loseUploadResponse = true;
    await sourceSync.click();
    await expect(page.locator('#app-status')).toContainText('No se pudo conectar con Dropbox');
    expect(uploads).toBe(beforeInterruptedUpload + 1);
    expect([...recovery.values()]).toContainEqual(previousRemote);
    expect(recovery.size).toBe(archivedBeforeRetry);
    await sourceSync.click();
    await expect(page.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.');
    expect(uploads).toBe(beforeInterruptedUpload + 1);
    await openShellSettings(reopened);
    await reopened.getByRole('button', { name: 'Copias de seguridad' }).click();
    await reopened.getByRole('button', { name: 'Sincronizar con Dropbox' }).click();
    await expect(reopened.locator('#dropbox-connection')).toHaveText('Vinculado');
    // Una restauración explícita descarta incluso cambios locales sin conflicto
    // y permite recuperar un diario pendiente obsoleto, sin ninguna subida.
    const cloudRestore = reopened.getByRole('button', { name: 'Sustituir este dispositivo por Dropbox' });
    await changeReview(reopened, 'gram.gerundio');
    await reopened.evaluate(templateId => {
      localStorage.setItem(templateId, JSON.stringify({ name: 'Solo local', settings: {
        terms: [{ tags: [], count: 0, review: 0 }, { tags: [], count: 0, review: 0 }, { tags: [], count: 0, review: 0 }],
        progression: 'specific', exam: 'exclude', excludedCourses: [], filtered: false
      } }));
      localStorage.setItem('atl-v1:dropbox:checkpoint-pending:claveprueba:cuenta-prueba',
        JSON.stringify({ hash: 'obsoleto', before: {}, after: {} }));
    }, templateId);
    const remoteBeforeRestore = JSON.stringify(remote);
    const uploadsBeforeRestore = uploads;
    const archivesBeforeRestore = recovery.size;
    reopened.once('dialog', prompt => prompt.dismiss());
    await cloudRestore.click();
    expect(await reopened.evaluate(key => JSON.parse(localStorage.getItem(key)).rejected, conflictKey))
      .toEqual(['0:4:gram.gerundio']);
    reopened.once('dialog', prompt => prompt.accept());
    const cloudReload = reopened.waitForEvent('load');
    await cloudRestore.click();
    await cloudReload;
    await expect(reopened.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.');
    expect(await reopened.evaluate(({ key, templateId }) => ({
      rejected: JSON.parse(localStorage.getItem(key)).rejected,
      template: localStorage.getItem(templateId),
      pending: localStorage.getItem('atl-v1:dropbox:checkpoint-pending:claveprueba:cuenta-prueba')
    }), { key: conflictKey, templateId })).toEqual({ rejected: ['0:4:gram.participio'], template: null, pending: null });
    expect(JSON.stringify(remote)).toBe(remoteBeforeRestore);
    expect(uploads).toBe(uploadsBeforeRestore);
    expect(recovery.size).toBe(archivesBeforeRestore);
    await openShellSettings(reopened);
    await reopened.getByRole('button', { name: 'Copias de seguridad' }).click();
    await reopened.getByRole('button', { name: 'Sincronizar con Dropbox' }).click();
    await reopened.getByRole('button', { name: 'Cerrar sesión de Dropbox' }).click();
    await reopened.reload();
    await openShellSettings(reopened);
    await reopened.getByRole('button', { name: 'Copias de seguridad' }).click();
    await reopened.getByRole('button', { name: 'Sincronizar con Dropbox' }).click();
    await expect(reopened.locator('#dropbox-connection')).toHaveText('Sin vincular');
    await reopened.locator('#dropbox-back').click();
    // La restauración directa ya dejó ambas copias iguales. Introduce una diferencia
    // para comprobar también la restauración independiente desde un archivo descargado.
    await changeReview(reopened, 'gram.gerundio');
    await reopened.locator('#backup-file').setInputFiles({
      name: 'thesaurus-recovery.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(remote))
    });
    await expect(reopened.locator('#backup-preview')).toContainText('Copia de Dropbox verificada');
    reopened.once('dialog', prompt => prompt.accept());
    const imported = reopened.waitForEvent('load');
    await reopened.getByRole('button', { name: 'Recuperar copia de Dropbox' }).click();
    await imported;
    await expect(reopened.locator('#app-status')).toHaveText('Copia de Dropbox recuperada en este dispositivo.');
    expect(await reopened.evaluate(key => JSON.parse(localStorage.getItem(key)).rejected, conflictKey))
      .toEqual(['0:4:gram.participio']);
  } finally {
    await destination.close();
  }
});

test('etiquetas por curso: filtrar el Banco y excluir un curso en un cuaderno persistente', async ({ page }) => {
  await page.goto(path);
  const frame = await seedBank(page);
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  async function tagCourse(title, course) {
    await editBankCard(bank.getByRole('button', { name: 'Abrir ficha de «' + title + '»' }));

    const editor = frame.locator('.modal').last();
    await editor.getByRole('checkbox', { name: course === '1bach' ? '1.º Bachillerato' : '2.º Bachillerato' }).check();
    await editor.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(editor).toBeHidden();
  }
  await tagCourse('Uno', '1bach');
  await tagCourse('Dos', '2bach');
  const filter = bank.getByRole('combobox', { name: 'Filtrar textos por curso' });
  await expect(filter).toBeHidden();
  await expect(bank.getByRole('button', { name: /^Filtros \(/ })).toHaveAttribute('aria-expanded', 'false');
  await selectBankFilter(bank, 'characteristics', filter, 'unassigned');
  await expect(bank.locator('.atl-bank-card')).toHaveCount(2);
  await bank.getByRole('button', { name: 'Quitar filtro «Curso: Sin curso asignado»' }).click();
  await expect(bank.locator('.atl-bank-card')).toHaveCount(4);
  await selectBankFilter(bank, 'characteristics', filter, '1bach');
  await expect(bank.locator('.atl-bank-card')).toHaveCount(1);
  await expect(bank.locator('.atl-bank-card').first()).toContainText('Uno');
  await selectBankFilter(bank, 'characteristics', filter, '2bach');
  await expect(bank.locator('.atl-bank-card')).toHaveCount(1);
  await expect(bank.locator('.atl-bank-card').first()).toContainText('Dos');

  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  page.once('dialog', dialog => dialog.accept('Cuaderno de segundo'));
  await frame.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  const exclude = frame.getByRole('combobox', { name: 'Curso excluido del cuaderno' });
  await exclude.selectOption('1bach');
  await openNotebookAdd(frame);
  await frame.getByRole('button', { name: 'Texto del banco', exact: true }).click();
  const chooser = frame.locator('.original-bank-picker');
  await expect(chooser.getByRole('checkbox', { name: 'Seleccionar «Uno»' })).toHaveCount(0);
  await expect(chooser.getByRole('checkbox', { name: 'Seleccionar «Dos»' })).toBeVisible();
  await chooser.getByRole('checkbox', { name: 'Seleccionar «Dos»' }).check();
  await chooser.getByRole('button', { name: 'Añadir seleccionados (1)' }).click();
  await expect(chooser).toBeHidden();
  const notebook = await notebookSnapshot(frame, 'Cuaderno de segundo');
  expect(notebook.edition.excludedCourse).toBe('1bach');
  expect(notebook.edition.placements.map(p => p.source.sourceId)).toEqual(['doc.dos']);
  await page.reload();
  const row = frame.locator('.cuaderno-home-card').filter({ hasText: 'Cuaderno de segundo' });
  await row.getByRole('button', { name: 'Abrir cuaderno «Cuaderno de segundo»', exact: true }).click();
  await expect.poll(async () => (await notebookSnapshot(frame, 'Cuaderno de segundo')).edition.excludedCourse).toBe('1bach');
  await frame.locator('.edition-menu-nav').getByRole('button', { name: 'Organizar cuaderno', exact: true }).click();
  await expect(frame.getByRole('combobox', { name: 'Curso excluido del cuaderno' })).toHaveValue('1bach');
});

test('la copia de Dropbox incluye las etiquetas automáticas además de las confirmadas', async ({ page }) => {
  await page.goto(path);
  const frame = await seedBank(page);
  await useSinglePanel(page);
  await openBankAdd(frame);
  await openBankAdd(frame);
  await frame.getByRole('button', { name: 'Pegar texto' }).click();
  const editor = frame.locator('.modal').last();
  await editor.getByRole('textbox', { name: 'Título' }).fill('Posesivos para Dropbox');
  await editor.getByRole('textbox', { name: 'Texto latino' }).fill('Suas copias duxit.');
  await editor.getByRole('button', { name: 'Guardar en el banco' }).click();
  await expect(frame.getByText('Posesivos · Automática', { exact: true })).toBeVisible();
  const result = await page.evaluate(async () => {
    const { readSyncData, validateSyncData } = await import('./backup-store.js');
    const { data } = await readSyncData();
    const clean = validateSyncData(data);
    const texts = Object.values(clean.editor).flatMap(stores =>
      stores.corpus.flatMap(([, value]) => value.corpus.texts));
    const reviews = clean.bankReviews ?? [];
    const automatic = reviews.flatMap(([, review]) => review.pending)
      .filter(row => row.state === 'automatic');
    return {
      retainedManual: texts.some(text => text.id === 'doc.uno' && text.tagIds.includes('gram.ablativo.absoluto')),
      courseFieldStable: texts.every(text => text.courseIds === undefined || Array.isArray(text.courseIds)),
      automatic: automatic.map(row => row.tagId),
      versions: reviews.map(([, review]) => review.version),
      compact: automatic.every(row => row.evidence.length === 0 && row.alternatives.length === 0)
    };
  });
  expect(result.retainedManual).toBe(true);
  expect(result.courseFieldStable).toBe(true);
  expect(result.automatic).toContain('gram.pron.posesivo');
  expect(result.versions).toContain(4);
  expect(result.compact).toBe(true);
});

test('el mensaje de Dropbox completado se oculta sin borrar otras notificaciones', async ({ page }) => {
  await page.addInitScript(() => {
    if (window === window.top) sessionStorage.setItem('atl-v1:dropbox:completed', 'true');
  });
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.');
  await expect(page.locator('#app-status')).toBeHidden({ timeout: 10000 });
});

test('el buscador conserva los filtros en el panel y permite limpiar la búsqueda en móvil', async ({ page }) => {
  await page.goto(path);
  const frame = await seedBank(page, {personalOnly:true});
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(bank.getByRole('combobox', { name: 'Filtrar textos por curso' })).toBeHidden();
    await expect(bank.getByRole('combobox', { name: 'Filtrar textos por autor' })).toBeHidden();
    await expect(bank.getByRole('combobox', { name: 'Filtrar textos por obra' })).toBeHidden();
    expect(await bank.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  }
  const search = bank.getByRole('searchbox', { name: 'Buscar en banco de textos propios' });
  await search.fill('Secunda');
  await expect(bank.locator('.atl-bank-card')).toHaveCount(1);
  await bank.getByRole('button', { name: 'Borrar búsqueda' }).click();
  await expect(search).toHaveValue('');
  await expect(bank.locator('.atl-bank-card')).toHaveCount(4);
  await openBankFilters(bank, 'bibliography');
  await expect(bank.getByRole('combobox', { name: 'Filtrar textos por obra' })).toBeVisible();
  await closeBankFilters(bank);
  await expect(bank.getByRole('combobox', { name: 'Filtrar textos por obra' })).toBeHidden();
});

test('una restauración más nueva fallida revierte los almacenes ya escritos', async({page})=>{
  await isolateAnalysis(page.context());
  await page.goto(path);
  const bank=await seedBank(page);
  const result=await page.evaluate(async()=>{
    const {captureBackup,readBackupFile,planRestore,restoreBackup}=await import('./backup-store.js');
    const {IndexedDbCorpusRepository}=await import('./modulos/cuaderno-integrado/storage/indexeddb-corpus-repository.js');
    const repo=new IndexedDbCorpusRepository();
    localStorage.setItem('atl-v1:examinator.asig','Inicial');
    const initial=await captureBackup();
    const initialAncestry=localStorage.getItem('atl-v1:backup-ancestry');
    const {corpus,revision}=await repo.load();
    await repo.save({...corpus,texts:corpus.texts.map(t=>({...t,title:t.title+' nuevo'}))},revision);
    localStorage.setItem('atl-v1:examinator.asig','Actualizada');
    const newer=await captureBackup();
    const {PAU_DATABASE_VERSION,pauTransaction,pauObjectStore}=await import('./pau-storage.js');
    const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('atl-v1:cuaderno-textos-latinos',PAU_DATABASE_VERSION);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    await new Promise((resolve,reject)=>{const tx=pauTransaction(db,'corpus','readwrite');pauObjectStore(tx,'corpus').put(initial.payload.databases['atl-v1:cuaderno-textos-latinos'].corpus[0][1]);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
    db.close();
    localStorage.setItem('atl-v1:examinator.asig','Inicial');
    localStorage.setItem('atl-v1:backup-ancestry',initialAncestry);
    const payload=await readBackupFile(JSON.stringify(newer));
    const plan=await planRestore(payload);
    const original=Storage.prototype.setItem;
    let failed=false,message='';
    Storage.prototype.setItem=function(key,value){
      if(key==='atl-v1:examinator.asig'&&value==='Actualizada')throw Error('fallo de escritura simulado');
      return original.call(this,key,value);
    };
    try {await restoreBackup(payload,plan);}catch(error){failed=true;message=error.message;}
    finally{Storage.prototype.setItem=original;}
    return {comparison:plan.comparison,failed,message,restored:(await captureBackup()).contentHash===initial.contentHash};
  });
  expect(result).toMatchObject({comparison:'newer',failed:true,message:'fallo de escritura simulado',restored:true});
});

test('exporta una selección y reimporta las etiquetas filológicas sin tocar el cuaderno', async ({ page }) => {
  const { readFile } = await import('node:fs/promises');
  await page.goto(path);
  const frame = await seedBank(page);
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await frame.locator('html').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { attachGrammarTags } = await import('../core/grammar-tags.js');
    const repo = new IndexedDbCorpusRepository();
    const state = await repo.load();
    const custom = { id: 'custom.docente', label: 'Etiqueta docente de prueba', kind: 'custom', parentId: null };
    const text = state.corpus.texts.find(text => text.id === 'doc.uno');
    await repo.save(attachGrammarTags(state.corpus, text.id, [...text.tagIds, custom.id], [custom]), state.revision);
  });
  await page.reload();
  await openBankManagement(bank);
  await bank.getByRole('button', { name: 'Crear cuaderno por trimestres' }).click();
  const planner = frame.locator('.atl-bank-planner');
  await planner.getByRole('checkbox', { name: 'Aceptar advertencias y crear el cuaderno con esta selección' }).check();
  await frame.getByRole('dialog', { name: 'Crear cuaderno por trimestres' })
    .getByRole('button', { name: 'Crear cuaderno', exact: true }).click();
  await frame.locator('.atl-organize-main').waitFor();
  const beforeNotebook = await notebookSnapshot(frame, 'Lecturas por trimestres');

  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  const manage = bank.locator('.cuaderno-bank-bulk');
  await manage.getByRole('button', { name: 'Seleccionar', exact: true }).click();
  const exportSelection = manage.getByRole('button', { name: /^Exportar textos seleccionados/ });
  await expect(exportSelection).toBeDisabled();
  await bank.getByRole('checkbox', { name: 'Seleccionar texto: Uno' }).check();
  await bank.getByRole('checkbox', { name: 'Seleccionar texto: Dos' }).check();
  await expect(exportSelection).toHaveText('Exportar textos seleccionados (2)');
  await exportSelection.click();

  const download = async () => {
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar JSON' }).click();
    return JSON.parse(await readFile(await (await pending).path(), 'utf8'));
  };
  const partial = await download();
  expect(partial.type).toBe('bank');
  expect(partial.scope).toBe('selected');
  expect(partial.payload.corpus.texts.map(text => text.id).sort()).toEqual(['doc.dos', 'doc.uno']);
  const backup = page.locator('#backup-dialog');
  await backup.getByRole('button', { name: 'Cerrar' }).click();
  await expect(exportSelection).toHaveText('Exportar textos seleccionados (2)');
  await bank.getByRole('searchbox', { name: 'Buscar en banco de textos propios' }).fill('Secunda');
  await openShellSettings(page);
  await page.getByRole('button', { name: 'Copias de seguridad' }).click();
  await backup.getByLabel('Contenido').selectOption('bank');
  await backup.getByLabel('Alcance').selectOption('filtered');
  expect((await download()).payload.corpus.texts.map(text => text.id)).toEqual(['doc.dos']);

  await backup.getByLabel('Contenido').selectOption('tag-exchange');
  await backup.getByLabel('Alcance').selectOption('selected');
  const exchange = await download();
  expect(exchange.sha256).toMatch(/^[a-f\d]{64}$/);
  for (const row of exchange.proposals) row.tagIds = ['gram.cum.historico'];

  const before = await page.evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('./modulos/cuaderno-integrado/storage/indexeddb-corpus-repository.js');
    const { upsertText } = await import('./modulos/cuaderno-integrado/core/editor-operations.js');
    const repo = new IndexedDbCorpusRepository();
    const state = await repo.load();
    const original = state.corpus.texts.find(text => text.id === 'doc.dos');
    const changed = upsertText(state.corpus, { id: original.id, title: original.title, ...original.source,
      latin: 'Secunda lux iterum orta est.' }, original.id, new Date().toISOString());
    await repo.save(changed, state.revision);
    return changed.texts;
  });
  const input = backup.locator('#backup-file');
  const damaged = structuredClone(exchange);
  damaged.payload.corpus.texts[0].title = 'Alterado';
  await input.setInputFiles({ name: 'alterado.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(damaged)) });
  await expect(backup.locator('#backup-preview')).toContainText('huella SHA-256');
  await input.setInputFiles({ name: 'revisado.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exchange)) });
  await expect(backup.locator('#backup-preview')).toContainText('1 fichas seleccionadas');
  await expect(backup.getByText(/El texto latino ha cambiado/)).toBeVisible();
  await expect(backup.getByText(/Conservadas: custom.docente/)).toBeVisible();
  page.once('dialog', prompt => prompt.accept());
  await backup.getByRole('button', { name: 'Actualizar etiquetas de textos existentes', exact: true }).click();

  await expect(page.locator('#app-status')).toHaveText('Importación parcial aplicada y verificada.');
  const after = await page.evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('./modulos/cuaderno-integrado/storage/indexeddb-corpus-repository.js');
    return (await new IndexedDbCorpusRepository().load()).corpus.texts;
  });
  expect(after).toEqual(before.map(text => text.id === 'doc.uno'
    ? { ...text, tagIds: ['gram.cum.historico', 'custom.docente'] } : text));
  expect(await notebookSnapshot(frame, 'Lecturas por trimestres')).toEqual(beforeNotebook);
});

test('las copias parciales conservan referencias y revierten el banco si falla la escritura de decisiones', async ({ page, browser }) => {
  await page.goto(path);
  await seedBank(page);
  const exports = await page.evaluate(async () => {
    const base = './modulos/cuaderno-integrado/';
    const { WorkspaceRepository } = await import(base + 'storage/workspace-repository.js');
    const { IndexedDbCorpusRepository } = await import(base + 'storage/indexeddb-corpus-repository.js');
    const { createEdition, placementFromCorpus } = await import(base + 'core/edition-factory.js');
    const { bankReviewKey } = await import(base + 'ui/atl-bank-review.js');
    const { capturePartial } = await import('./backup-store.js');
    const text = (await new IndexedDbCorpusRepository().load()).corpus.texts.find(text => text.id === 'doc.uno');
    const timestamp = new Date().toISOString();
    const workspace = new WorkspaceRepository();
    const create = async (id, placements) => {
      const edition = createEdition({ id, legacyNotebookId: null, title: id, timestamp, placements });
      await workspace.commitEdition(id, 0, { command: 'create', targetId: id, timestamp }, () => edition);
    };
    await create('ed.parcial', [placementFromCorpus(text, 'place.1', timestamp, () => 'item.' + crypto.randomUUID())]);
    await create('ed.excluida', []);
    const key = await bankReviewKey(text);
    localStorage.setItem(key, JSON.stringify({ rejected: ['0:5:gram.subjuntivo'], corrected: [], pending: [] }));
    const templateId = 'atl-v1:curriculum-template:994637a3-ec84-412d-b35c-92fe772a0001';
    localStorage.setItem(templateId, JSON.stringify({ name: 'Curso parcial', settings: {
      terms: [{ tags: ['gram.ablativo.absoluto'], count: 1, review: 1 }, { tags: [], count: 0, review: 0 }, { tags: [], count: 0, review: 0 }],
      progression: 'specific', exam: 'exclude', excludedCourses: ['2bach'], filtered: false
    } }));
    return {
      bank: await capturePartial('bank', 'selected', ['doc.uno']),
      notebooks: await capturePartial('notebooks', 'selected', ['ed.parcial']),
      templates: await capturePartial('templates', 'selected', [templateId]), key
    };
  });
  expect(exports.notebooks.payload.workspace.corpus[0][1].corpus.texts.map(text => text.id)).toEqual(['doc.uno']);
  expect(exports.notebooks.payload.workspace.editions.map(([id]) => id)).toEqual(['ed.parcial']);
  expect(exports.notebooks.payload.workspace.history).toHaveLength(1);

  const fresh = await browser.newContext();
  await isolateBank(fresh);
  try {
    const destination = await fresh.newPage();
    await destination.goto(new URL(path, page.url()).href);
    await destination.frameLocator('#panel-cuaderno iframe').getByRole('region', { name: 'Banco de textos propios' }).waitFor();
    const result = await destination.evaluate(async ({ bank, notebooks, templates, key }) => {
      const { planPartial, readPartial, restorePartial, readSyncData } = await import('./backup-store.js');
      const { WorkspaceRepository } = await import('./modulos/cuaderno-integrado/storage/workspace-repository.js');
      const { IndexedDbCorpusRepository } = await import('./modulos/cuaderno-integrado/storage/indexeddb-corpus-repository.js');
      const repo = new IndexedDbCorpusRepository();
      const bankImport = await readPartial(JSON.stringify(bank));
      const plan = await planPartial(bankImport);
      const before = await repo.load();
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw Error('Fallo simulado de almacenamiento');
        return set.call(this, name, value);
      };
      let failed = false;
      try { await restorePartial(bankImport, plan); }
      catch (error) { failed = error.message.includes('Fallo simulado'); }
      finally { Storage.prototype.setItem = set; }
      const afterFailure = await repo.load();
      await restorePartial(bankImport, await planPartial(bankImport));
      for (const file of [notebooks, templates]) {
        const incoming = await readPartial(JSON.stringify(file));
        await restorePartial(incoming, await planPartial(incoming));
      }
      const synced = (await readSyncData()).data;
      const edition = (await new WorkspaceRepository().listEditions()).find(row => row.edition.id === 'ed.parcial');
      return { failed, unchanged: JSON.stringify(before) === JSON.stringify(afterFailure),
        sources: edition.edition.placements.map(row => row.source.sourceId), templates: synced.templates,
        repeats: (await planPartial(bankImport)).changes, review: localStorage.getItem(key) };
    }, exports);
    expect(result).toMatchObject({ failed: true, unchanged: true, sources: ['doc.uno'], repeats: 0 });
    expect(result.templates[0][1].name).toBe('Curso parcial');
    expect(JSON.parse(result.review).rejected).toEqual(['0:5:gram.subjuntivo']);
  } finally {
    await fresh.close();
  }
});

test('la tarjeta y la lectura muestran todas las etiquetas confirmadas, incluidos los tiempos pasivos',async({page})=>{
 await page.goto(path);
 const frame=await seedBank(page);
 await useSinglePanel(page);
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await editBankCard(bank.getByRole('button',{name:'Abrir ficha de «Dos»'}));
 const editor=frame.locator('.atl-bank-editor-modal');
 const confirmed=editor.getByRole('region',{name:'Etiquetas gramaticales confirmadas'});
 await expect(confirmed.getByText('Ablativo absoluto',{exact:true})).toBeVisible();
 await expect(confirmed.getByText('Participio concertado',{exact:true})).toBeVisible();
 await editor.getByRole('button',{name:'Cancelar',exact:true}).click();
 await bank.getByRole('button',{name: 'Abrir ficha de «Dos»'}).click();
 const reader=frame.locator('.modal .atl-bank-reader');
 await expect(reader.getByRole('region',{name:'Etiquetas gramaticales confirmadas'}).getByText('Ablativo absoluto',{exact:true})).toBeVisible();
 await frame.getByRole('button',{name:'Volver al listado'}).click();
 await bank.getByRole('button',{name:/^Filtros \(/}).click();
 for(const label of ['Participio de perfecto pasivo','Perfecto de indicativo pasivo','Pluscuamperfecto de indicativo pasivo','Perfecto de subjuntivo pasivo','Pluscuamperfecto de subjuntivo pasivo'])
   await expect(bank.getByRole('checkbox',{name:label,exact:true,includeHidden:true})).toHaveCount(1);
});


test('la cabecera compacta mantiene accesibles las acciones y los avisos no cubren la pantalla', { tag: '@banco-docente' }, async ({ page }) => {
  await page.goto(path);
  const toggle = page.locator('#app-settings-toggle');
  const actions = page.locator('.app-actions');
  const status = page.locator('#app-status');
  const frame = page.locator('#panel-cuaderno iframe');
  await expect(page.locator('html')).toHaveAttribute('data-scrinium-startup', 'ready');
  // iPhone vertical/horizontal, multitarea iPad, iPad vertical/horizontal y escritorio.
  for (const [width, height] of [[320,568],[390,844],[844,390],[507,800],[768,1024],[820,1180],[1180,820],[1440,900]]) {
    await page.setViewportSize({ width, height });
    await expect(toggle).toBeVisible();
    if (await toggle.getAttribute('aria-expanded') === 'true') await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#app-backup')).toBeHidden();
    await openShellSettings(page);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const id of ['app-update','app-dropbox-sync','app-theme','app-academic','app-backup','app-offline','app-install']) {
      const control = page.locator('#' + id);
      await expect(control).toBeVisible();
      await control.scrollIntoViewIfNeeded();
      const bounds = await control.boundingBox();
      expect(bounds.x, id + ' x').toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width, id + ' derecha').toBeLessThanOrEqual(width + 1);
      expect(bounds.y + bounds.height, id + ' abajo').toBeLessThanOrEqual(height + 1);
      // A trial click checks pointer hit-testing without invoking the action.
      if (id !== 'app-theme') await control.click({ trial: true });
    }
    await page.locator('#app-theme').selectOption('oled');
    await expect(page.locator('html')).toHaveAttribute('data-theme','oled');
    await page.locator('#app-theme').selectOption('light');
    await toggle.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#app-backup')).toBeHidden();
    // Test the production status controller with a controlled reading interval.
    await page.evaluate(async () => {
      const { createTransientStatus } = await import('./shell-ui.js');
      createTransientStatus(document.getElementById('app-status'))('Aviso de comprobación de interfaz. '.repeat(5), { duration: 1500 });
    });
    await expect(status).toBeVisible();
    const geometry = await page.locator('header').evaluate(el => {
      const notice = document.getElementById('app-status').getBoundingClientRect();
      const panel = document.querySelector('#panel-cuaderno iframe').getBoundingClientRect();
      return { bottom: notice.bottom, frameTop: panel.top, frameHeight: panel.height, headerBottom: el.getBoundingClientRect().bottom };
    });
    expect(geometry.headerBottom).toBeLessThanOrEqual(geometry.frameTop + 1);
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.frameTop + 1);
    expect(geometry.frameHeight).toBeGreaterThan(0);
    await expect(status).toBeHidden({ timeout: 4000 });
  }
  await page.setViewportSize({width:390,height:600});
  await openShellSettings(page);
  await page.locator('#app-backup').click();
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  const backup = page.locator('#backup-dialog');
  await expect(backup).toBeVisible();
  await backup.getByRole('button',{name:'Cerrar',exact:true}).click({trial:true});
  await expect(backup.locator('.shell-dialog-body')).toBeVisible();
  await backup.locator('#app-dropbox').click();
  const dropbox = page.locator('#dropbox-dialog');
  await expect(dropbox).toBeVisible();
  await dropbox.getByRole('button',{name:'Cerrar',exact:true}).click({trial:true});
  await dropbox.getByRole('button',{name:'Copias de seguridad',exact:true}).click();
  await expect(backup).toBeVisible();
  await backup.getByRole('button',{name:'Cerrar',exact:true}).click();
  await expect(backup).toBeHidden();
  await expect(dropbox).toBeHidden();
  await expect(toggle).toBeFocused();
  // This is a CSS-only contract. Set, measure and restore in one browser
  // task: the production focus/resize animation frame must not race a
  // synthetic attribute written from another Playwright command. Real
  // focus and visualViewport events are tested in notebook-editor.spec.
  const keyboard = await frame.evaluate(iframe => {
    const root = document.documentElement;
    const previous = root.hasAttribute('data-app-keyboard');
    const height = root.style.getPropertyValue('--app-viewport-height');
    root.setAttribute('data-app-keyboard','');
    root.style.setProperty('--app-viewport-height','300px');
    try {
      const rect = iframe.getBoundingClientRect();
      return { top:rect.top, height:rect.height, bottom:rect.bottom,
        headerHidden:getComputedStyle(document.querySelector('body > header')).display === 'none' };
    } finally {
      root.toggleAttribute('data-app-keyboard', previous);
      if (height) root.style.setProperty('--app-viewport-height',height);
      else root.style.removeProperty('--app-viewport-height');
    }
  });
  expect(keyboard.height).toBeGreaterThan(0);
  expect(keyboard.top).toBeLessThanOrEqual(1);
  expect(keyboard.bottom).toBeLessThanOrEqual(301);
  expect(keyboard.headerHidden).toBe(true);
  await expect(actions).toBeVisible();
});

test('los menús del banco caben en la ventana y se cierran sin dejar capas bloqueantes', async ({page}) => {
  await page.goto(path);
  const frame = await seedBank(page);
  const bank = frame.getByRole('region',{name:'Banco de textos propios'});
  for (const [width,height] of [[320,568],[390,844],[820,1180],[1180,820]]) {
    await page.setViewportSize({width,height});
    // The card itself is a button; its action menus are siblings in the
    // article footer, not descendants of the reading button.
    const card = bank.getByRole('button', { name: 'Abrir ficha de «Uno»', exact: true });
    const row = card.locator('xpath=ancestor::article[1]');
    const menu = row.locator('details.atl-card-more');
    await expect(menu).toHaveCount(1);
    await menu.locator('summary').click();
    const panel = menu.locator('.atl-actions-panel');
    await expect(panel).toBeVisible();
    await expect.poll(() => panel.evaluate(el => {
      const r=el.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= innerWidth+1 && r.bottom <= innerHeight+1;
    })).toBe(true);
    await expect(panel.getByRole('button', { name: 'Editar ficha', exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Etiquetar «Uno»', exact: true })).toBeVisible();
    for (const button of await panel.locator('button').all()) {
      if (await button.isEnabled()) await button.click({trial:true});
    }
    await menu.locator('summary').press('Escape');
    await expect(panel).toBeHidden();
  }
});

test('los avisos del editor se sustituyen, reservan espacio y sobreviven al cierre de un diálogo', { tag: '@banco-docente' }, async ({page}) => {
  await page.goto(path + '#examinator');
  const exam = page.frameLocator('#panel-examinator iframe');
  const doc = exam.locator('html');
  await expect(doc).toHaveAttribute('data-atl-exam-ready','true');
  await doc.evaluate(() => {
    M.toast('Aviso anterior', 6000);
    M.toast('Aviso vigente', 6000);
  });
  const toast = exam.locator('.toast');
  await expect(toast).toHaveCount(1);
  await expect(toast).toHaveText('Aviso vigente');
  await expect.poll(() => doc.evaluate(() => {
    const notice = document.querySelector('.atl-toast-rail').getBoundingClientRect();
    const main = document.querySelector('main').getBoundingClientRect();
    return main.bottom <= notice.top + 1;
  })).toBe(true);
  await doc.evaluate(() => {
    const dialog = M.modal('Comprobación de avisos', 'Contenido', [{label:'Cerrar'}]);
    M.toast('Aviso dentro del diálogo', 4000);
    window.testCloseNoticeDialog = dialog.close;
  });
  await expect(exam.locator('.modal .atl-toast-inline')).toHaveText('Aviso dentro del diálogo');
  await exam.locator('.modal .mf button').click({trial:true});
  await doc.evaluate(() => window.testCloseNoticeDialog());
  await expect(exam.locator('body > .atl-toast-rail')).toHaveText('Aviso dentro del diálogo');
  await expect(toast).toHaveCount(0, {timeout:7000});
  await expect.poll(() => doc.evaluate(() => document.body.style.getPropertyValue('--atl-toast-reserve'))).toBe('');
});


test('Escape cierra solo la ventana superior y los avisos siguen la ventana activa', { tag: '@banco-docente' }, async ({page}) => {
  await page.goto(path+'#examinator');
  for (const section of ['Examinator','Cuadernos']) {
    await page.getByRole('tab',{name:section,exact:true}).click();
    const frame=page.frameLocator(section==='Examinator'?'#panel-examinator iframe':'#panel-cuaderno iframe');
    const doc=frame.locator('html');
    await expect.poll(()=>doc.evaluate(()=>typeof window.M?.modal)).toBe('function');
    if(section==='Examinator') await expect(doc).toHaveAttribute('data-atl-exam-ready','true');
    else await expect(frame.locator('#editor')).toHaveAttribute('data-atl-ready','true');
    await doc.evaluate(()=>{
      window.testParentDialog=M.modal('Revisión de prueba','<input aria-label="Borrador de prueba">',[{label:'Cancelar'}],{noFocus:true});
      const field=window.testParentDialog.body.querySelector('input');
      field.value='No se pierde';
      M.toast('Aviso de prueba',12000);
      window.testChildDialog=M.modal('Ficha secundaria','Contenido',[{label:'Volver'}],{noFocus:true});
    });
    const child=frame.locator('.modal').filter({hasText:'Ficha secundaria'});
    const parent=frame.locator('.modal').filter({hasText:'Revisión de prueba'});
    await expect(child.locator('.atl-toast-inline')).toHaveText('Aviso de prueba');
    await child.locator('.mh .xbtn').press('Escape');
    await expect(child).toBeHidden();
    await expect(parent).toBeVisible();
    await expect(parent.getByRole('textbox',{name:'Borrador de prueba'})).toHaveValue('No se pierde');
    await expect(parent.locator('.atl-toast-inline')).toHaveText('Aviso de prueba');
    await parent.locator('.mh .xbtn').press('Escape');
    await expect(parent).toBeHidden();
    await expect(frame.locator('body > .atl-toast-rail')).toHaveText('Aviso de prueba');
    // A genuinely new operation must never acquire the previous success
    // notice, which otherwise competes with the new progress status.
    await doc.evaluate(()=>M.modal('Nueva importación de prueba','<p role="status">Leyendo documento nuevo…</p>',[{label:'Cancelar'}],{noFocus:true}));
    const independent=frame.locator('.modal').filter({hasText:'Nueva importación de prueba'});
    await expect(frame.locator('.toast')).toHaveCount(0);
    await expect(independent.getByRole('status')).toHaveText('Leyendo documento nuevo…');
    await independent.locator('.mh .xbtn').press('Escape');
    await expect(independent).toBeHidden();

    // Also cover replacement of the entire dialog stack in the same task.
    await doc.evaluate(()=>{
      const previous=M.modal('Operación previa','Contenido',[{label:'Cancelar'}],{noFocus:true});
      M.toast('Resultado anterior',12000);
      previous.close();
      M.modal('Otra operación','<p role="status">Nuevo progreso</p>',[{label:'Cancelar'}],{noFocus:true});
    });
    const replaced=frame.locator('.modal').filter({hasText:'Otra operación'});
    await expect(frame.locator('.toast')).toHaveCount(0);
    await expect(replaced.getByRole('status')).toHaveText('Nuevo progreso');
    await replaced.locator('.mh .xbtn').press('Escape');
    await expect(replaced).toBeHidden();
  }
});

test('la interacción dentro del iframe cierra Ajustes sin interceptar el control', { tag: '@banco-docente' }, async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto(path);
  const frame=page.frameLocator('#panel-cuaderno iframe');
  const search=frame.getByRole('searchbox',{name:'Buscar en banco de textos propios',exact:true});
  // The full PAU corpus may still be installing/rendering on a cold WebKit
  // start. Wait for the actual editor, not the five-second expect deadline.
  await expect(frame.locator('#editor')).toHaveAttribute('data-atl-ready','true',{timeout:45000});
  await search.waitFor({state:'visible',timeout:45000});
  await expect(search).toBeVisible();
  const toggle=page.locator('#app-settings-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  // Click the visible end of the field beside the open settings popover.
  await search.click({position:{x:12,y:18}});
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await expect(search).toBeFocused();
});


test('una ficha léxica de Cuadernos permanece accesible al girar y estrechar la pantalla', { tag: '@banco-docente' }, async ({page}) => {
  await page.setViewportSize({width:820,height:700});
  await page.goto(path+'#cuadernos');
  const frame=page.frameLocator('#panel-cuaderno iframe');
  const doc=frame.locator('html');
  await expect.poll(()=>doc.evaluate(()=>typeof window.M?.modal)).toBe('function');
  await doc.evaluate(async()=>{
    const {attachLatinReadingCards}=await import('../ui/latin-reading-card.js');
    const reader=M.modal('Ficha de comprobación','<p class="edition-latin">Caesar venit.</p>',[{label:'Volver'}],{noFocus:true});
    const paragraph=reader.body.querySelector('p');
    window.disposeTestReader=attachLatinReadingCards(paragraph,async()=>[]);
    await window.disposeTestReader.consult({paragraph,start:0,end:6,word:'Caesar',rect:new DOMRect(750,480,30,25)});
  });
  const card=frame.locator('.edition-lexical-card');
  const close=card.getByRole('button',{name:'Cerrar ficha',exact:true});
  await expect(card).toBeVisible();
  for (const [width,height] of [[390,700],[320,240],[1180,820],[560,375],[561,375],[820,1180]]) {
    await page.setViewportSize({width,height});
    await expect.poll(()=>card.evaluate(el=>{
      const r=el.getBoundingClientRect();
      const c=el.querySelector('.edition-lexical-close').getBoundingClientRect();
      return r.left>=-1&&r.right<=innerWidth+1&&c.top>=-1&&c.bottom<=innerHeight+1;
    })).toBe(true);
    await expect.poll(()=>card.evaluate(el=>el.classList.contains('edition-lexical-sheet') === (innerWidth<=560))).toBe(true);
    await close.click({trial:true});
  }
  await close.press('Escape');
  await expect(card).toBeHidden();
  await expect(frame.getByRole('heading',{name:'Ficha de comprobación',exact:true})).toBeVisible();
  await frame.locator('.modal .mh .xbtn').press('Escape');
  await expect(frame.getByRole('heading',{name:'Ficha de comprobación',exact:true})).toBeHidden();
  await doc.evaluate(()=>window.disposeTestReader?.());
});


test('un borrador oculto conserva su contenido y la copia devuelve a su sección', {tag:'@banco-docente'}, async ({page})=>{
  await page.goto(path);
  const frame=page.frameLocator('#panel-cuaderno iframe');
  const bank=frame.getByRole('region',{name:'Banco de textos propios'});
  await openBankAdd(bank);
  await bank.getByRole('button',{name:'Pegar texto',exact:true}).click();
  const paste=frame.locator('.original-paste');
  const title=paste.getByRole('textbox',{name:'Título',exact:true});
  await title.fill('Borrador protegido');
  await paste.getByRole('textbox',{name:'Texto latino',exact:true}).fill('Caesar venit.');
  const book=page.getByRole('tab',{name:'Cuadernos',exact:true});
  const bankTab=page.getByRole('tab',{name:'Banco de textos',exact:true});
  const modal=frame.locator('.modal:has(.original-paste)');
  await modal.evaluate(el=>el.setAttribute('aria-busy','true'));
  await book.click();
  await expect(bankTab).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#app-status')).toContainText('Espera a que termine el guardado');
  await modal.evaluate(el=>el.setAttribute('aria-busy','false'));
  await book.click();
  await expect(book).toHaveAttribute('aria-selected','true');
  await expect(paste).toBeHidden();

  await openShellSettings(page);
  await page.locator('#app-backup').click();
  const backup=page.locator('#backup-dialog');
  await expect(backup.locator('#backup-export')).toBeEnabled();
  await backup.locator('#backup-export').click();
  await expect(backup.locator('#backup-preview')).toContainText('Cierra el formulario abierto en Banco de textos');
  await expect(bankTab).toHaveAttribute('aria-selected','true');
  await backup.getByRole('button',{name:'Cerrar',exact:true}).click();
  await expect(title).toHaveValue('Borrador protegido');
  await expect(paste.getByRole('textbox',{name:'Texto latino',exact:true})).toHaveValue('Caesar venit.');
  await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
  await expect(modal).toBeHidden();
});

test('en ambos editores los diálogos cortos conservan sus acciones accesibles y su foco', {tag:'@banco-docente'}, async ({page})=>{
  test.setTimeout(120000);
  await page.goto(path+'#examinator');
  for(const section of ['Examinator','Cuadernos']){
    await page.setViewportSize({width:820,height:1180});
    await page.getByRole('tab',{name:section,exact:true}).click();
    const frame=page.frameLocator(section==='Examinator'?'#panel-examinator iframe':'#panel-cuaderno iframe');
    const doc=frame.locator('html');
    await expect.poll(()=>doc.evaluate(()=>typeof window.M?.modal)).toBe('function');
    if(section==='Examinator') await expect(doc).toHaveAttribute('data-atl-exam-ready','true');
    else await expect(frame.locator('#editor')).toHaveAttribute('data-atl-ready','true');
    for(const [width,height] of [[320,240],[390,300],[667,375],[820,481],[820,1180]]){
      await page.setViewportSize({width,height});
      await doc.evaluate(()=>{
        const opener=document.createElement('button');
        opener.textContent='Abrir comprobación';
        opener.id='audit-opener';
        document.body.append(opener);
        opener.focus({preventScroll:true});
        // A word menu left open below the modal must not trap focus.
        const lower=document.createElement('div');
        lower.className='pop';
        lower.id='audit-lower-pop';
        lower.innerHTML='<button>Acción oculta</button>';
        document.body.append(lower);
        window.auditModal=M.modal('Revisión de prueba con teclado',
          '<button id="audit-child">Abrir ficha</button>'+('<label>Campo de prueba<input type="text"></label><p>Texto latino y observaciones</p>').repeat(10),
          [{label:'Cancelar'},{label:'Guardar los documentos seleccionados en el banco'}],{noFocus:true});
        M.toast('Aviso de prueba',12000);
      });
      const modal=frame.locator('.modal').filter({hasText:'Revisión de prueba con teclado'});
      const close=modal.locator('.mh .xbtn');
      const first=modal.locator('input').first(),last=modal.locator('input').last();
      const save=modal.locator('.mf button').last();
      for(const control of [close,last,save,first])await control.click({trial:true});
      await save.focus();
      await save.press('Tab');
      await expect(close).toBeFocused();
      await close.press('Shift+Tab');
      await expect(save).toBeFocused();
      await modal.locator('#audit-child').focus();
      await doc.evaluate(()=>M.modal('Ficha secundaria','Contenido',[{label:'Volver'}],{noFocus:true}));
      await frame.locator('.modal').filter({hasText:'Ficha secundaria'}).locator('.mh .xbtn').press('Escape');
      await expect(modal.locator('#audit-child')).toBeFocused();
      await close.press('Escape');
      await expect(modal).toBeHidden();
      await expect(frame.locator('#audit-opener')).toBeFocused();
      await doc.evaluate(()=>{document.querySelector('#audit-opener')?.remove();document.querySelector('#audit-lower-pop')?.remove();atlClearNotice();});
    }
  }
});

test('las copias y Dropbox siguen siendo desplazables con el teclado y en horizontal', {tag:'@banco-docente'}, async ({page})=>{
  test.setTimeout(120000);
  await page.goto(path);
  for(const [width,height] of [[320,240],[390,300],[667,375],[820,521],[820,1180]]){
    await page.setViewportSize({width,height});
    await openShellSettings(page);
    await page.locator('#app-backup').click();
    const backup=page.locator('#backup-dialog');
    await backup.locator('#backup-file').click({trial:true});
    await backup.getByRole('button',{name:'Cerrar',exact:true}).click({trial:true});
    await backup.locator('#app-dropbox').click();
    const dropbox=page.locator('#dropbox-dialog');
    await dropbox.locator('#dropbox-app-key').click({trial:true});
    await dropbox.locator('#dropbox-connect').click({trial:true});
    await dropbox.locator('#dropbox-back').click({trial:true});
    await dropbox.getByRole('button',{name:'Cerrar',exact:true}).click();
    await expect(dropbox).toBeHidden();
  }
});


test('una retirada mixta fallida conserva los dos almacenes y una copia de recuperación', async ({page,context})=>{
  await isolateAnalysis(context);
  await page.goto(path);
  const frame=await seedBank(page);
  const doc=frame.locator('html');
  const bank=frame.getByRole('region',{name:'Banco de textos propios'});
  const contents=()=>doc.evaluate(async()=>{
    const {IndexedDbCorpusRepository}=await import('../storage/indexeddb-corpus-repository.js');
    const {WorkspaceRepository}=await import('../storage/workspace-repository.js');
    const historical=await new IndexedDbCorpusRepository().load();
    const working=await new WorkspaceRepository().loadCorpus();
    return {historical:historical.corpus,working:working.corpus};
  });
  const before=await contents();
  expect(before.historical.texts.some(t=>t.id==='doc.uno')).toBe(true);
  expect(before.working.texts.some(t=>t.id==='doc.cuatro')).toBe(true);

  await doc.evaluate(async()=>{
    const {WorkspaceRepository}=await import('../storage/workspace-repository.js');
    const original=WorkspaceRepository.prototype.saveCorpus;
    window.auditRestoreSaveCorpus=()=>{WorkspaceRepository.prototype.saveCorpus=original;};
    WorkspaceRepository.prototype.saveCorpus=async function(corpus,...args){
      if(!corpus.texts.some(t=>t.id==='doc.cuatro'))throw Error('Conflicto de escritura simulado');
      return original.call(this,corpus,...args);
    };
  });
  try {
    await bank.getByRole('button',{name:'Seleccionar',exact:true}).click();
    await bank.getByRole('checkbox',{name:'Seleccionar texto: Uno',exact:true}).check();
    await bank.getByRole('checkbox',{name:'Seleccionar texto: Cuatro',exact:true}).check();
    const remove=bank.getByRole('button',{name:'Quitar seleccionados',exact:true});
    await expect(remove).toBeEnabled();
    page.once('dialog',dialog=>dialog.accept());
    await remove.click();
    await expect(frame.locator('.toast')).toContainText('se ha revertido la primera escritura');
    expect(await contents()).toEqual(before);
    const copies=await doc.evaluate(async()=>{
      const {listRecoveryCopies}=await import('../../../recovery-history.js');
      return listRecoveryCopies();
    });
    expect(copies.some(copy=>copy.reason==='Antes de retirar textos de ambos almacenes del banco')).toBe(true);
    await expect(bank.locator('.atl-bank-card')).toHaveCount(4);
  } finally {await doc.evaluate(()=>window.auditRestoreSaveCorpus?.());}
  // The same selection can succeed after resolving the conflict.
  page.once('dialog',dialog=>dialog.accept());
  await bank.getByRole('button',{name:'Quitar seleccionados',exact:true}).click();
  await expect(bank.locator('.atl-bank-card')).toHaveCount(2);
  const after=await contents();
  expect(after.historical.texts).toEqual(before.historical.texts.filter(t=>t.id!=='doc.uno'));
  expect(after.working.texts).toEqual(before.working.texts.filter(t=>t.id!=='doc.cuatro'));
});
