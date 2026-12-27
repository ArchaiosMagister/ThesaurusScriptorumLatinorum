import { useSinglePanel, openShellSettings } from './scrinium-ui.mjs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { openActions, openBankFilters, closeBankFilters } from './scrinium-ui.mjs';

test.describe('Apertura de editores y origen del texto', () => {
  test.use({ serviceWorkers: 'block' });

  test('un módulo interrumpido se reintenta una vez sin recargar el examen abierto', async ({page}) => {
    let attempts = 0;
    await page.route('**/ui/atl-repertorios.js', route => ++attempts === 1
      ? route.fulfill({ status: 503, body: '' }) : route.continue());
    await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
    const exam = page.frameLocator('#panel-examinator iframe');
    const title = exam.locator('[data-k=titulo]');
    await title.fill('Borrador conservado');
    await page.locator('#tab-banco').click();
    const bank = page.frameLocator('#panel-cuaderno iframe');
    await expect(bank.locator('#editor')).toHaveAttribute('data-atl-ready', 'true', { timeout: 30000 });
    expect(attempts).toBe(2);
    await page.locator('#tab-examinator').click();
    await expect(title).toHaveValue('Borrador conservado');
    await expect(page.locator('.editor-start')).toHaveCount(0);
  });

  test('los dos editores ofrecen las tres entradas una sola vez y reutilizan el banco validado', async ({page}) => {
    let releases = 0;
    page.on('request', request => { if (/ratified-release-[a-f0-9]+\.json$/.test(request.url())) releases++; });
    await page.goto('/ThesaurusScriptorumLatinorum/#cuadernos');
    const book = page.frameLocator('#panel-cuaderno iframe');
    page.once('dialog', dialog => dialog.accept('Lecturas'));
    await book.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
    await openActions(book, 'atl-notebook-add');
    const labels = ['Texto del banco', 'Biblioteca de autores', 'Pegar texto'];
    const source = frame => frame.getByRole('group', {name:'Origen del texto'});
    await expect(source(book).getByRole('button')).toHaveText(labels);
    await expect(book.getByRole('button', { name: 'Importar Word', exact: true })).toBeVisible();
    await source(book).getByText(labels[0]).click();
    const picker = book.locator('.original-bank-picker');
    await expect(picker).toBeVisible();
    await expect(picker.getByRole('button', { name: /Pegar/ })).toHaveCount(0);
    await picker.locator('.original-bank-filters > summary').click();
    const group = picker.locator('.original-bank-filter-group').first();
    await group.locator('summary').click();
    const option = group.locator('.original-bank-filter-option').first();
    const total = await option.locator('small').innerText();
    await option.locator('input').check();
    await expect(picker.locator('.original-bank-result-count')).toHaveText(new RegExp('^' + total + ' de '));
    await book.locator('.modal').getByRole('button', { name: 'Cerrar', exact: true }).click();
    await page.locator('#tab-examinator').click();
    const exam = page.frameLocator('#panel-examinator iframe');
    await expect(source(exam).getByRole('button')).toHaveText(labels);
    await expect(exam.locator('#btnLib, #btnMobileLibrary, .srcSeg')).toHaveCount(0);
    await source(exam).getByText(labels[0]).click();
    await exam.locator('.atl-exam-bank-text').first().click();
    const field = exam.locator('textarea[data-k=texto]');
    await expect(field).not.toHaveValue('');
    expect(releases).toBe(1);
    const latin = await field.inputValue();
    await page.route('**/library/catalog.json', route => route.fulfill({ status: 503, body: '' }), { times: 1 });
    await source(exam).getByText(labels[1]).click();
    await expect(exam.getByText(/No se pudo abrir la biblioteca de autores/)).toBeVisible();
    await expect(exam.locator('#lib')).toBeHidden();
    await expect(field).toHaveValue(latin);
    await source(exam).getByText(labels[1]).click();
    await expect(exam.locator('.atl-library-author').first()).toBeVisible();
    await exam.locator('#lib [data-act=close]').click();
    await source(exam).getByText(labels[2]).click();
    await expect(field).toBeFocused();
    expect(await field.evaluate(node => node.value.slice(node.selectionStart, node.selectionEnd))).toBe(latin);
    await expect(exam.locator('[data-act=atlBankRefresh]')).toBeVisible();
    await field.fill('Puella cum amicis in foro ambulat.');
    await field.blur();
    await expect(exam.locator('[data-act=atlBankRefresh]')).toBeHidden();
    await expect.poll(() => field.evaluate(() => M.editPassage().source)).toBe('own');
  });
});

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
  await useSinglePanel(page);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await bank.getByRole('searchbox').fill(sourceTitle);
  const card = bank.getByRole('button', { name: 'Abrir ficha de «' + sourceTitle + '»', exact: true });
  await card.click();
  const reader = frame.locator('.modal .atl-bank-reader');
  const latin = await reader.locator('.atl-reader-latin').innerText();
  expect(latin.length).toBeGreaterThan(200);
  await expect(reader.getByRole('button', { name: 'Editar ficha', exact: true })).toHaveCount(0);

  await reader.getByRole('button', { name: 'Usar para cuaderno', exact: true }).click();
  page.once('dialog', prompt => prompt.accept(editionTitle));
  await frame.locator('.atl-use-notebook-picker').getByRole('button', { name: 'Crear nuevo cuaderno', exact: true }).click();
  await expect(frame.getByRole('heading', { name: editionTitle, exact: true })).toBeVisible({timeout:20000});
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


// The real PAU bank has TWO extra long actions, absent from the legacy
// fixture. Measure the painted title text, not just its grid item's box:
// a minmax(0,1fr) track can collapse while the text paints over its sibling.
test('la cabecera del banco docente no solapa el título, sus acciones ni el buscador en iPhone e iPad', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  const heading = bank.getByRole('heading', { name: 'Banco general', exact: true });
  const actions = bank.locator(':scope > .cuaderno-bank-main-actions');
  const visibleControls = actions.locator(':scope > button, :scope > .atl-bank-action-group > button, :scope > .atl-bank-action-group > details > summary');
  // Initial migration and rendering of the full PAU catalogue is
  // asynchronous on WebKit; measure geometry only after the actual heading exists.
  await expect(heading).toBeVisible({timeout:30000});
  await page.setViewportSize({width:1440,height:900});
  await openActions(bank, 'atl-management');
  await expect(actions.getByRole('button', { name: 'Suplementos didácticos', exact: true })).toBeVisible();
  await expect(actions.getByRole('button', { name: 'Auditar textos repetidos' })).toBeVisible();
  await actions.locator('.atl-management summary').click();
  const hideUsed = bank.locator('.atl-filter-tools .atl-hide-used');
  await hideUsed.click();
  await expect(hideUsed).toHaveAttribute('aria-pressed', 'true');
  await expect(bank.locator('select[aria-label="Filtrar textos por uso"]')).toHaveValue('unused');
  await hideUsed.click();
  await expect(hideUsed).toHaveAttribute('aria-pressed', 'false');
  await expect(actions.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true })).toBeVisible();
  await expect(visibleControls).toHaveCount(3);
  await frame.locator('html').evaluate(() => document.fonts.ready.then(() => undefined));
  const sizes = [[320,568],[375,667],[390,844],[430,932],[507,800],[600,700],
    [768,1024],[820,1180],[844,390],[960,600],[1180,820],[1440,900],[1920,1080]];
  for (const theme of ['light','dark','oled']) {
    await openShellSettings(page);
    await page.locator('#app-theme').selectOption(theme);
    await expect(frame.locator('html')).toHaveAttribute('data-cuaderno-theme', theme);
    const toggle = page.locator('#app-settings-toggle');
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'true') await toggle.press('Escape');
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      // Rotating back to a compact window may preserve the focused setting.
      if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'true') await toggle.press('Escape');
      const failures = () => bank.evaluate(el => {
        const heading = el.querySelector(':scope > .cuaderno-home-bank-heading h4');
        const actions = el.querySelector(':scope > .cuaderno-bank-main-actions');
        const search = el.querySelector(':scope > .atl-search-toolbar');
        const controls = [...actions.querySelectorAll(':scope > button, :scope > .atl-bank-action-group > button, :scope > .atl-bank-action-group > details > summary')];
        const range = document.createRange();
        range.selectNodeContents(heading);
        const title = heading.getBoundingClientRect();
        const text = [...range.getClientRects()];
        const bankBox = el.getBoundingClientRect();
        const actionBox = actions.getBoundingClientRect();
        const searchBox = search.getBoundingClientRect();
        const boxes = controls.map(control => control.getBoundingClientRect());
        const intersect = (a,b) => Math.min(a.right,b.right)-Math.max(a.left,b.left) > 1
          && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top) > 1;
        const within = (a,b) => a.left >= b.left-1 && a.right <= b.right+1 && a.top >= b.top-1 && a.bottom <= b.bottom+1;
        const errors = [];
        if (!text.length || title.width <= 0) errors.push('Título sin espacio');
        const field = search.querySelector('.cuaderno-bank-search input').getBoundingClientRect();
        const view = search.querySelector('.atl-bank-display > summary').getBoundingClientRect();
        if (Math.abs(view.top-field.top)>1 || Math.abs(view.height-field.height)>1)
          errors.push('Vista y buscador desalineados ' + [view.top, view.height,field.top,field.height]);
        if (el.classList.contains('study-split')) {
          const corpus = el.querySelector('.atl-corpus-options button')?.getBoundingClientRect();
          if (corpus?.width && (Math.abs(corpus.top-field.top)>1 || Math.abs(corpus.height-field.height)>1))
            errors.push('Corpus y buscador desalineados ' + [corpus.top,corpus.height,field.top,field.height]);
        }
        for (const line of text) {
          if (line.left < title.left-1 || line.right > title.right+1) errors.push('Texto desbordado');
          if (intersect(line,searchBox)) errors.push('Título y buscador');
        }
        boxes.forEach((box,i) => {
          const label = controls[i].textContent.trim();
          if (!box.width || !box.height || !within(box,actionBox) || !within(box,bankBox)) errors.push('Control fuera de su caja: '+label);
          if (text.some(line => intersect(line,box)) || intersect(title,box)) errors.push('Título y '+label);
          if (intersect(box,searchBox)) errors.push('Buscador y '+label);
          if (boxes.slice(i+1).some(other => intersect(box,other))) errors.push('Controles superpuestos: '+label);
          if (matchMedia('(any-pointer: coarse)').matches && box.height < 43.9) errors.push('Área táctil insuficiente: '+label);
        });
        return errors;
      });
      await expect.poll(failures, { message: theme+' · '+width+'×'+height }).toEqual([]);
      // Verify hit-testing of each actual action without opening an editor,
      // running the planner, or changing the corpus.
      if (theme === 'oled') {
        for (const control of await visibleControls.all()) await control.click({trial:true});
        for (const name of ['atl-add-menu','atl-management']) {
          const menu = actions.locator('details.'+name);
          await menu.locator('summary').click();
          const panel = menu.locator('.atl-actions-panel');
          await expect(panel).toBeVisible();
          await expect.poll(() => panel.evaluate(node => {
            const rect = node.getBoundingClientRect();
            const view = window.visualViewport;
            const left = view?.offsetLeft ?? 0, top = view?.offsetTop ?? 0;
            return rect.left >= left-1 && rect.top >= top-1
              && rect.right <= left+(view?.width ?? innerWidth)+1
              && rect.bottom <= top+(view?.height ?? innerHeight)+1;
          })).toBe(true);
          await menu.locator('summary').press('Escape');
          await expect(panel).toBeHidden();
        }
      }
    }
  }
});


test('el banco PAU real encuentra las etiquetas ratificadas, sus equivalencias y las combinaciones', async ({ page }) => {
  test.setTimeout(180000);
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await expect(bank.getByRole('heading', { name: 'Banco general', exact: true })).toBeVisible({timeout:30000});
  const inventory = await frame.locator('html').evaluate(async () => {
    const { loadRatifiedRelease } = await import('/ThesaurusScriptorumLatinorum/modulos/cuaderno-integrado/ui/ratified-install.js');
    const root = '/ThesaurusScriptorumLatinorum/modulos/cuaderno-integrado/ui/';
    const { groupPauPassages } = await import(root+'pau-national-storage.js');
    const { prepareCommonOptions } = await import(root+'r30-common-options.js');
    const { pauCvIdentity } = await import(root+'atl-pau-cv-seed.js');
    const { data, seed, commonOptions } = await loadRatifiedRelease();
    const project = await prepareCommonOptions(seed.texts,commonOptions);
    const { active, membersById } = groupPauPassages(seed.texts,pauCvIdentity,project);
    const visible = active.map(text => ({id:text.id, candidateTagIds:(membersById.get(text.id)??[text])
      .flatMap(item=>data.annotations.get(item.id).candidateTagIds)}));
    return {
      total: visible.length,
      concepts: [...data.concepts.values()].map(({id,label}) => ({id:'gram.ratified.'+id,label,
        ids:visible.filter(row=>row.candidateTagIds.includes(id)).map(row=>row.id).sort()}))
    };
  });
  expect(inventory.concepts).toHaveLength(89);
  const status = bank.locator('.cuaderno-bank-result-count');
  await expect(status).toHaveText('Mostrando '+inventory.total+' de '+inventory.total+' textos',{timeout:30000});
  await bank.getByRole('group',{name:'Corpus'}).getByRole('button',{name:'Selectividad',exact:true}).click();
  await openBankFilters(bank,'grammar');
  const drawer=bank.getByRole('dialog',{name:'Filtros'});
  const tagSearch=drawer.getByRole('searchbox',{name:'Buscar etiquetas gramaticales'});
  // Check all facet counts against the actual audited source, not a toy bank.
  await expect.poll(async()=>await drawer.locator('input[value^="gram.ratified."]').evaluateAll(controls=>Object.fromEntries(controls.map(control=>[control.value,document.getElementById(control.getAttribute('aria-describedby'))?.textContent]))),{timeout:30000}).toEqual(
    Object.fromEntries(inventory.concepts.map(({id,ids})=>[id,String(ids.length)])));
  const concept = suffix => inventory.concepts.find(row=>row.id==='gram.ratified.'+suffix);
  const resultIds = () => frame.locator('html').evaluate(()=>window.atlBankExportScope().filtered.slice().sort());
  async function toggle(suffix, checked) {
    const row=concept(suffix);
    await tagSearch.fill(row.label);
    const box=drawer.locator('input[value="'+row.id+'"]');
    await expect(box).toBeVisible();
    await box.setChecked(checked);
  }
  const aa=concept('aa'), participle=concept('part.concertado');
  await tagSearch.fill(aa.label);
  await expect(drawer.getByRole('checkbox',{name:aa.label,exact:true})).toHaveCount(1);
  await toggle('aa',true);
  await expect.poll(resultIds).toEqual(aa.ids);
  await toggle('part.concertado',true);
  await expect.poll(resultIds).toEqual(aa.ids.filter(id=>participle.ids.includes(id)));
  await drawer.getByRole('combobox',{name:'Coincidencia gramatical'}).selectOption('any');
  await expect.poll(resultIds).toEqual([...new Set([...aa.ids,...participle.ids])].sort());
  await drawer.getByRole('button',{name:'Limpiar etiquetas'}).click();
  await drawer.getByRole('combobox',{name:'Coincidencia gramatical'}).selectOption('all');
  for(const suffix of ['inf.aci','cum.historico','grado.comparativo','grado.superlativo','morph.inf.perfecto.pasiva','morph.inf.futuro.pasiva']){
    await toggle(suffix,true);
    await expect.poll(resultIds).toEqual(concept(suffix).ids);
    await toggle(suffix,false);
  }
  await tagSearch.fill('forma de infinitivo');
  await drawer.getByRole('checkbox',{name:'Forma de infinitivo',exact:true}).check();
  await drawer.getByRole('combobox',{name:'Tiempo del infinitivo'}).selectOption('presente');
  await drawer.getByRole('combobox',{name:'Voz del infinitivo'}).selectOption('activo');
  await expect.poll(resultIds).toEqual(concept('morph.inf.presente.activa').ids);
  await closeBankFilters(bank);
});


test('Examinator filtra el banco PAU ratificado y registra examen y repaso sin cambiar el pasaje activo', async ({ page }) => {
  test.setTimeout(180000);
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const root = frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true', {timeout:30000});
  const inventory = await root.evaluate(async () => {
    const { loadRatifiedRelease } = await import('/ThesaurusScriptorumLatinorum/modulos/cuaderno-integrado/ui/ratified-install.js');
    const root = '/ThesaurusScriptorumLatinorum/modulos/cuaderno-integrado/ui/';
    const { groupPauPassages } = await import(root+'pau-national-storage.js');
    const { prepareCommonOptions } = await import(root+'r30-common-options.js');
    const { pauCvIdentity } = await import(root+'atl-pau-cv-seed.js');
    const { data, seed, commonOptions } = await loadRatifiedRelease();
    const project = await prepareCommonOptions(seed.texts,commonOptions);
    const { active, membersById } = groupPauPassages(seed.texts,pauCvIdentity,project);
    const visible = active.map(text => ({id:text.id, candidateTagIds:(membersById.get(text.id)??[text])
      .flatMap(item=>data.annotations.get(item.id).candidateTagIds)}));
    const entry = id => ({id:'gram.ratified.'+id,label:[...data.concepts.values()].find(c=>c.id===id).label,
      ids:visible.filter(row=>row.candidateTagIds.includes(id)).map(row=>row.id)});
    return {aa:entry('aa'),part:entry('part.concertado'),inf:entry('morph.inf.presente.activa')};
  });
  const initial = await root.evaluate(()=>M.editPassage().texto);
  await frame.locator('[data-act="atlBank"]').click();
  const picker = frame.locator('.atl-exam-bank-picker');
  await expect(picker).toBeVisible({timeout:30000});
  await picker.getByRole('combobox',{name:'Procedencia',exact:true}).selectOption('only');
  await picker.locator('.atl-exam-bank-grammar > summary').click();
  const search = picker.getByRole('searchbox',{name:'Buscar etiquetas gramaticales'});
  const status = picker.getByRole('status');
  async function toggle(concept,checked) {
    await search.fill(concept.label);
    await picker.locator('input[value="'+concept.id+'"]').setChecked(checked);
  }
  await toggle(inventory.aa,true);
  await expect(status).toHaveText(inventory.aa.ids.length+' textos');
  await toggle(inventory.part,true);
  const intersection = inventory.aa.ids.filter(id=>inventory.part.ids.includes(id));
  await expect(status).toHaveText(intersection.length+' textos');
  const cards = picker.locator('.atl-exam-bank-result');
  expect((await cards.evaluateAll(rows=>rows.map(row=>row.dataset.sourceId))).every(id=>intersection.includes(id))).toBe(true);
  await picker.getByRole('combobox',{name:'Coincidencia gramatical'}).selectOption('any');
  await expect(status).toHaveText(new Set([...inventory.aa.ids,...inventory.part.ids]).size+' textos');
  await picker.getByRole('button',{name:'Limpiar etiquetas',exact:true}).click();
  await search.fill('forma de infinitivo');
  await picker.getByRole('checkbox',{name:'Forma de infinitivo',exact:true}).check();
  await picker.getByRole('combobox',{name:'Tiempo del infinitivo'}).selectOption('presente');
  await picker.getByRole('combobox',{name:'Voz del infinitivo'}).selectOption('activo');
  await expect(status).toHaveText(inventory.inf.ids.length+' textos');
  await picker.locator('.atl-exam-bank-grammar > summary').click();
  const card = cards.first();
  const sourceId = await card.getAttribute('data-source-id');
  expect(inventory.inf.ids).toContain(sourceId);
  await card.getByRole('button',{name:'Marcar usado en examen',exact:true}).click();
  const dialog = frame.locator('.modal').last();
  await expect(dialog.getByRole('heading',{name:'Registro académico de examen',exact:true})).toBeVisible();
  await dialog.getByLabel('Nivel educativo').selectOption('latin-ii');
  await dialog.getByLabel('Evaluación').selectOption('1');
  await dialog.getByRole('button',{name:'Guardar registro',exact:true}).click();
  await expect(card.locator('.atl-exam-bank-use')).toHaveText(/Examen parcial · \d{4}-\d{2}-\d{2} · Latín II/);
  await card.getByRole('button',{name:'Marcar usado en repaso',exact:true}).click();
  await expect(dialog.getByRole('heading',{name:'Registro académico de repaso',exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Guardar registro',exact:true}).click();
  await expect(card.locator('.atl-exam-bank-use')).toHaveText(/Ficha de repaso · \d{4}-\d{2}-\d{2} · Latín II.*Examen parcial · \d{4}-\d{2}-\d{2} · Latín II/);
  const stored = await root.evaluate(async (_,id)=>{
    const { localTeacherRecords } = await import('/ThesaurusScriptorumLatinorum/teacher-records.js');
    const records = localTeacherRecords().filter(([,row])=>row.passages?.some(p=>p.sourceId===id));
    return {uses:records.map(([key,row])=>[key.split(':')[2],row.status,row.purpose??null]).sort(),
      text:M.editPassage().texto};
  },sourceId);
  expect(stored.uses).toEqual([['exam','held',null],['notebook','delivered','repaso']]);
  expect(stored.text).toBe(initial);
  const criteria = await root.evaluate(async (_, id) => {
    const relative = '../cuaderno-integrado/';
    const { loadRatifiedRelease } = await import(relative + 'ui/ratified-install.js');
    const { authorityOfText } = await import(relative + 'core/bibliographic-authority.js');
    const { selectividadMetadata } = await import(relative + 'ui/atl-bank-curriculum.js');
    const text = (await loadRatifiedRelease()).seed.texts.find(row => row.id === id);
    return { author: authorityOfText(text).author.label, ...selectividadMetadata(text) };
  }, sourceId);
  await picker.getByRole('combobox', { name: 'Autor', exact: true }).selectOption(criteria.author);
  await picker.getByRole('combobox', { name: 'Año de PAU', exact: true }).selectOption(String(criteria.year));
  await picker.getByRole('combobox', { name: 'Convocatoria', exact: true }).selectOption(criteria.session);
  await picker.getByRole('combobox', { name: 'Comunidad', exact: true }).selectOption(criteria.community);
  await picker.getByRole('combobox', { name: 'Uso anterior', exact: true }).selectOption('review');
  await picker.getByRole('combobox', { name: 'Curso académico', exact: true }).selectOption({ index: 1 });
  await picker.getByRole('combobox', { name: 'Orden', exact: true }).selectOption('used');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toHaveAttribute('data-source-id', sourceId);
  await expect(cards.first().locator('.atl-exam-bank-use')).toHaveText(/Ficha de repaso · \d{4}-\d{2}-\d{2} · Latín II/);
  await picker.getByRole('combobox', { name: 'Procedencia', exact: true }).selectOption('exclude');
  await expect(picker.getByRole('combobox', { name: 'Año de PAU', exact: true })).toBeDisabled();
  await expect(picker.getByRole('combobox', { name: 'Año de PAU', exact: true })).toHaveValue('');
  await expect(cards).toHaveCount(0);

});

test('una ficha PAU reúne procedencias y títulos con filtros compatibles con una sola convocatoria', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  await useSinglePanel(page);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const search = bank.getByRole('searchbox');
  await search.fill('Aracne y Minerva comienzan a tejer');
  await expect(bank.getByRole('button', { name: 'Abrir ficha de «Aracne y Minerva comienzan a tejer»', exact: true })).toBeVisible({timeout:30000});
  await expect(bank.locator('.atl-bank-card')).toHaveCount(1);
  await search.fill('Tras informarse sobre la intención de sus soldados');
  const card = bank.getByRole('button', { name: 'Abrir ficha de «CÉSAR AVANZA HACIA ARÍMINO»', exact: true });
  await expect(card).toBeVisible({timeout:30000});
  await expect(bank.locator('.atl-bank-card')).toHaveCount(1);
  const row = card.locator('xpath=ancestor::article[1]');
  const sessions = row.locator('.atl-pau-sessions');
  await sessions.locator('summary').click();
  await expect(sessions.locator('li')).toHaveCount(2);
  await expect(sessions).toContainText('La Rioja');
  await expect(sessions).toContainText('Comunidad Valenciana');
  await expect(sessions).toContainText('Tras informarse sobre la intención de sus soldados');
  expect(await sessions.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);

  await openBankFilters(bank, 'pau');
  const drawer = bank.getByRole('dialog', { name: 'Filtros' });
  await drawer.getByLabel('Filtrar por comunidad autónoma').selectOption('La Rioja');
  await drawer.getByLabel('Filtrar por año de Selectividad').selectOption('2025');
  await expect(bank.locator('.atl-bank-card')).toHaveCount(0);
  await drawer.getByLabel('Filtrar por año de Selectividad').selectOption('2006');
  await closeBankFilters(bank);
  await expect(card).toBeVisible();
  await card.click();
  const reader = frame.locator('.modal .atl-bank-reader');
  await expect(reader.locator('.atl-reader-latin u')).toHaveCount(4);
  await reader.locator('.atl-pau-sessions > summary').click();
  await reader.locator('.atl-pau-sessions').getByRole('button', { name: /Tras informarse/ }).click();
  await expect(reader.locator('.atl-reader-exam')).toContainText('La Rioja');
  await expect(reader.locator('.atl-reader-latin u')).toHaveCount(0);

  const notebook = 'Cuaderno de dos convocatorias';
  const picker = frame.locator('.atl-use-notebook-picker');
  await reader.getByRole('button', { name: 'Usar para cuaderno', exact: true }).click();
  page.once('dialog', dialog => dialog.accept(notebook));
  await picker.getByRole('button', { name: 'Crear nuevo cuaderno', exact: true }).click();
  const saved = () => frame.locator('html').evaluate(async (_, title) => {
    const { WorkspaceRepository } = await import('../storage/workspace-repository.js');
    const { edition } = (await new WorkspaceRepository().listEditions()).find(row => row.edition.title === title) ?? {};
    return edition?.placements.map(({source,text}) => ({sourceId:source.sourceId, text})) ?? [];
  }, notebook);
  const originalId = 'pau.national.ampliacion.eb981fb19b2c714022fb-p01-l014';
  await expect.poll(async () => (await saved()).map(item => item.sourceId)).toEqual([originalId]);
  const before = await saved();
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await card.click();
  await reader.getByRole('button', { name: 'Usar para cuaderno', exact: true }).click();
  await picker.locator('.original-open-row').filter({ hasText: notebook }).getByRole('button', { name: 'Añadir', exact: true }).click();
  await expect(picker).toBeHidden();
  await expect.poll(saved).toEqual(before);
});

test('Examinator conserva el análisis de cada convocatoria y bloquea la repetición del pasaje en la opción B', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const root = frame.locator('html');
  const picker = frame.locator('.atl-exam-bank-picker');
  const open = async () => {
    await frame.locator('[data-act="atlBank"]').click();
    await expect(picker).toBeVisible({timeout:30000});
    await picker.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill('Las alforjas de los defectos');
    await expect(picker.locator('.atl-exam-bank-result')).toHaveCount(1);
    await picker.locator('.atl-pau-sessions > summary').click();
    await expect(picker.locator('.atl-pau-sessions li')).toHaveCount(5);
  };
  const analysis = () => root.evaluate(() => M.S.subr.filter(mark => mark.toks.length).map(mark => {
    const tokens = mark.toks.map(index => M.S.tokens[index]);
    return M.S.texto.slice(tokens[0].s, tokens.at(-1).e);
  }));
  const choose = year => picker.locator('.atl-pau-sessions').getByRole('button', { name: new RegExp(year) }).click();
  await open();
  await choose('2016');
  await expect.poll(analysis,{timeout:20000}).toEqual(['Hac re videre nostra mala non possumus']);

  await open();
  page.once('dialog', dialog => dialog.accept());
  await choose('2024');
  await expect.poll(analysis,{timeout:20000}).toEqual(['Peras imposuit Iuppiter nobis duas']);
  const selected = 'pau.national.ampliacion.5a08a441a62ad8661c1a-p02-l005';
  await expect.poll(() => root.evaluate(() => M.S.atlBankSource?.id)).toBe(selected);
  await frame.getByRole('button', { name: 'Añadir texto B', exact: true }).click();
  await open();
  await choose('2019');
  await expect(frame.getByText('Este pasaje ya está en la otra opción del examen.')).toBeVisible();
  expect(await root.evaluate(() => [M.S.atlBankSource.id, M.S.textoB.texto])).toEqual([selected, '']);
  await picker.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill('CÉSAR AVANZA HACIA ARÍMINO');
  await picker.locator('.atl-pau-sessions > summary').click();
  await picker.locator('.atl-pau-sessions').getByRole('button', { name: /Comunidad Valenciana/ }).click();
  await expect.poll(() => root.evaluate(() => M.S.textoB.atlBankSource?.id)).toBe('pau.cv.2025.julio.a');
  await expect(frame.locator('[data-q="evol"]').first()).toHaveValue('causam');
  const outputs = await root.evaluate(async () => {
    const snapshot = structuredClone(M.S);
    const printed = new DOMParser().parseFromString(M.Exam.printDoc(snapshot), 'text/html');
    const encoded = await M.Exam.docx(snapshot);
    const archive = await JSZip.loadAsync(encoded, { base64: true });
    const word = new DOMParser().parseFromString(await archive.file('word/document.xml').async('string'), 'application/xml');
    return [printed.querySelector('ol.s').textContent, word.documentElement.textContent];
  });
  for (const text of outputs) expect(text).toMatch(/B\. Evolución fonética de causam/u);
  await frame.getByRole('button', { name: 'Texto A', exact: true }).click();
  await open();
  page.once('dialog', dialog => dialog.accept());
  await choose('2026');
  await expect.poll(() => root.evaluate(() => M.S.atlBankSource?.id)).toBe('pau.national.seed.galicia-2026-ordinaria.texto');
  await expect.poll(async () => {
    const words = await analysis();
    return words.length > 0 && !words.includes('Peras imposuit Iuppiter nobis duas');
  },{timeout:20000}).toBe(true);
});

test('la auditoría de repetidos distingue PAU unificadas y cruces con el banco propio', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await expect(bank.getByRole('heading', { name: 'Banco general', exact: true })).toBeVisible({timeout:30000});
  const firstId = 'pau.national.ampliacion.a92e3903942f5f39ee2e-p01-l012';
  const secondId = 'pau.national.ampliacion.a92e3903942f5f39ee2e-p04-l011';
  const ownTitle = 'Cruce docente de auditoría con un título deliberadamente largo para comprobar que todos los botones de navegación permanecen dentro de sus tarjetas';
  const title = await frame.locator('html').evaluate(async (_element, ids) => {
    const root = '/ThesaurusScriptorumLatinorum/modulos/cuaderno-integrado/';
    const { loadRatifiedRelease } = await import(root+'ui/ratified-install.js');
    const { IndexedDbCorpusRepository } = await import(root+'storage/indexeddb-corpus-repository.js');
    const { upsertText } = await import(root+'core/editor-operations.js');
    const { seed } = await loadRatifiedRelease();
    const first = seed.texts.find(text => text.id === ids.firstId);
    const second = seed.texts.find(text => text.id === ids.secondId);
    if (!first || !second || first.latin !== second.latin) throw Error('Pareja catalana de prueba no encontrada');
    const repo = new IndexedDbCorpusRepository();
    const snapshot = await repo.load();
    const draft = { title: ids.ownTitle, latin: first.latin, author: '', work: '', reference: '', origin: {kind:'own'} };
    const next = upsertText(snapshot.corpus, draft, 'doc.audit-own-cross', '2026-12-12T12:00:00.000Z');
    await repo.save(next, snapshot.revision);
    return first.title;
  }, {firstId,secondId,ownTitle});
  await page.reload();
  await expect(bank.getByRole('heading', { name: 'Banco general', exact: true })).toBeVisible({timeout:30000});
  await openActions(bank, 'atl-management');
  await bank.getByRole('button', { name: 'Auditar textos repetidos', exact: true }).click();
  const audit = frame.locator('.modal').last();
  const scope = audit.getByRole('combobox', { name: 'Procedencia de las coincidencias' });
  const unified = audit.getByRole('checkbox', { name: 'Mostrar duplicados ya unificados' });
  const search = audit.getByRole('searchbox', { name: 'Buscar en coincidencias' });
  await expect(unified).not.toBeChecked();
  await search.fill(title);
  await expect(audit.locator('.atl-duplicate-resolved')).toHaveCount(0);
  await unified.check();
  await expect(audit.locator('.atl-duplicate-resolved')).toContainText(title);
  await scope.selectOption('without-pau');
  await expect(audit.locator('.atl-duplicate-resolved')).toHaveCount(0);
  await search.fill(ownTitle);
  await expect(audit.locator('.atl-duplicate-pending')).toContainText(ownTitle);
  await scope.selectOption('mixed');
  await expect(audit.locator('.atl-duplicate-pending')).toContainText(title);
  await expect(audit.getByRole('button', { name: 'Consultar «' + title + '»', exact: true }).first()).toBeVisible();
  await expect(audit.getByRole('button', { name: 'Editar «' + ownTitle + '»', exact: true }).first()).toBeVisible();
  const longButtons = await audit.locator('.atl-duplicate-pending .atl-duplicate-card').evaluateAll(cards => {
    for (const card of cards) card.querySelector(':scope > details').open = true;
    return cards.flatMap(card => [...card.querySelectorAll('.atl-duplicate-next button')].map(button => ({
      fits: button.getBoundingClientRect().right <= card.getBoundingClientRect().right + 1 &&
        button.scrollWidth <= button.clientWidth + 1
    })));
  });
  expect(longButtons.length).toBeGreaterThan(0);
  expect(longButtons.every(button => button.fits)).toBe(true);
  await scope.selectOption('own');
  await expect(audit.locator('.atl-duplicate-card')).toHaveCount(0);
  await scope.selectOption('mixed');
  await audit.getByRole('button', { name: 'Consultar «' + title + '»', exact: true }).first().click();
  const reader = frame.locator('.modal .atl-bank-reader');
  await expect(reader).toBeVisible();
  await expect(reader.getByRole('button', { name: 'Editar ficha', exact: true })).toHaveCount(0);
  await frame.locator('.modal').last().getByRole('button', { name: 'Volver al listado', exact: true }).click();
  await expect(scope).toHaveValue('mixed');
  await expect(unified).toBeChecked();
  await expect(search).toHaveValue(ownTitle);
});


test('el editor estrecho da espacio a los enunciados y a los fenómenos fonéticos sin desbordamientos', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const root = frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true', {timeout:30000});
  const editor = frame.locator('#editor');
  await expect(editor).toBeVisible();
  const metrics = await editor.evaluate(element => {
    // Fixture temporal de los controles reales; no se guarda ni modifica el examen.
    const host = document.createElement('div');
    host.className = 'card';
    host.style.width = 'min(100%, 350px)';
    host.innerHTML = '<div class="vlist"><div class="vrow"><input type="checkbox" class="von"><input type="text" class="vh" value="proficiscor, profectus sum (3ª)"><input type="text" class="vt" value="partir, marcharse, ponerse en camino"><input type="text" class="vn" value="verbo deponente"><button class="tbtn sm vsave">✓ Guardada</button><button class="xbtn">↺</button></div></div><div class="q4"><div class="qrow"><input class="it" type="text" value="auriculam"><span class="fen small muted">Síncopa de vocal postónica y evolución del grupo consonántico</span><button class="tbtn sm">Otra</button></div></div>';
    element.append(host);
    try {
      const row = host.querySelector('.vrow'), head = host.querySelector('.vh'), meaning = host.querySelector('.vt');
      const question = host.querySelector('.qrow'), phenomenon = host.querySelector('.fen');
      const bounds = node => node.getBoundingClientRect();
      return { row: bounds(row).width, head: bounds(head).width, meaning: bounds(meaning).width,
        phenomenon: bounds(phenomenon).width, question: bounds(question).width,
        fullPhenomenon: getComputedStyle(phenomenon).whiteSpace === 'normal',
        fits: [...host.querySelectorAll('button,input,span.fen')].every(node => bounds(node).right <= bounds(host).right + 1) };
    } finally { host.remove(); }
  });
  expect(metrics.head).toBeGreaterThan(metrics.row * .75);
  expect(metrics.meaning).toBeGreaterThan(metrics.row * .75);
  expect(metrics.phenomenon).toBeGreaterThan(metrics.question * .9);
  expect(metrics.fullPhenomenon).toBe(true);
  expect(metrics.fits).toBe(true);
});

test('las etiquetas largas y las acciones del banco caben en la tarjeta en los tres temas', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  await useSinglePanel(page);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await expect(bank.getByRole('heading', { name: 'Banco general', exact: true })).toBeVisible({timeout:30000});
  const first = bank.locator('article.cuaderno-home-text').first();
  await expect(first).toBeVisible();
  const metrics = await first.evaluate(card => {
    // Clone an actual rendered card, so the geometry uses precisely the production
    // CSS, DOM nesting and controls. The fixture never enters the corpus.
    const host = document.createElement('div');
    host.style.width = 'min(100%, 260px)';
    const fixture = card.cloneNode(true);
    host.append(fixture);
    card.closest('.atl-bank-list').append(host);
    const root = document.documentElement;
    const previous = root.getAttribute('data-cuaderno-theme');
    try {
      const tags = fixture.querySelector('.cuaderno-bank-row-tags');
      const labels = ['2.º Bachillerato', 'Oración subordinada circunstancial consecutiva con correlación de intensidad',
        'Participio concertado', '+ 38 etiquetas', '12 pendientes', 'Examen parcial · 2026-12-11 · Latín II'];
      tags.replaceChildren(...labels.map((label, index) => {
        const node = document.createElement(index === 1 || index === 2 ? 'button' : 'span');
        node.className = index < 4 ? 'grammar-chip' : 'small muted';
        node.textContent = label;
        return node;
      }));
      return ['light','dark','oled'].map(theme => {
        root.setAttribute('data-cuaderno-theme', theme);
        const box = fixture.getBoundingClientRect();
        const children = [...tags.children];
        return { theme, footerFits: fixture.querySelector('.atl-bank-card-footer').scrollWidth <= fixture.querySelector('.atl-bank-card-footer').clientWidth + 2,
          fits: children.every(node => {
            const b = node.getBoundingClientRect();
            return b.width > 0 && b.left >= box.left - 1 && b.right <= box.right + 1 &&
              node.scrollWidth <= node.clientWidth + 2;
          }), wraps: getComputedStyle(tags).flexWrap === 'wrap' };
      });
    } finally {
      host.remove();
      if (previous === null) root.removeAttribute('data-cuaderno-theme');
      else root.setAttribute('data-cuaderno-theme', previous);
    }
  });
  for (const result of metrics) {
    expect(result.footerFits, result.theme).toBe(true);
    expect(result.fits, result.theme).toBe(true);
    expect(result.wraps, result.theme).toBe(true);
  }
});

test('Cuadernos adapta el vocabulario al ancho del panel y conserva el espacio del botón táctil', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await expect(bank.getByRole('heading', { name: 'Banco general', exact: true })).toBeVisible({timeout:30000});
  const metrics = await frame.locator('#editor').evaluate(editor => {
    const host = document.createElement('section');
    host.className = 'edition-menu-content edition-menu-questions';
    host.style.width = 'min(100%, 300px)';
    host.innerHTML = '<section class="edition-vocab-entries card"><div class="edition-vocab-list vlist"><div class="edition-vocab-row vrow"><input type="checkbox" class="edition-vocab-include von"><input type="text" class="field-control edition-vocab-headword vh" value="proficiscor, profectus sum (3ª)"><input type="text" class="field-control edition-vocab-meaning vt" value="partir, marcharse, ponerse en camino"><input type="text" class="field-control edition-vocab-note vn" value="verbo deponente"><button class="tbtn sm vsave edition-vocab-save">Guardando…</button><button class="xbtn edition-vocab-reset">↺</button></div></div></section>';
    editor.append(host);
    try {
      const row = host.querySelector('.vrow'), box = row.getBoundingClientRect();
      const bounds = node => node.getBoundingClientRect();
      const reset = row.querySelector('.edition-vocab-reset'), save = row.querySelector('.edition-vocab-save');
      return { width: box.width, head: bounds(row.querySelector('.vh')).width, meaning: bounds(row.querySelector('.vt')).width,
        note: bounds(row.querySelector('.vn')).width, reset: bounds(reset).width, touch: matchMedia('(any-pointer: coarse)').matches,
        actionsSeparate: bounds(save).right <= bounds(reset).left + 1,
        fits: [...row.children].every(node => bounds(node).left >= box.left - 1 && bounds(node).right <= box.right + 1) };
    } finally { host.remove(); }
  });
  expect(metrics.head).toBeGreaterThan(metrics.width * .75);
  expect(metrics.meaning).toBeGreaterThan(metrics.width * .75);
  expect(metrics.note).toBeGreaterThan(metrics.width * .75);
  expect(metrics.reset).toBeGreaterThanOrEqual(metrics.touch ? 44 : 28);
  expect(metrics.actionsSeparate).toBe(true);
  expect(metrics.fits).toBe(true);
});

test('las listas académicas y el pie de Dropbox permanecen utilizables a 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const exam = page.frameLocator('#panel-examinator iframe');
  const root = exam.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true', {timeout:30000});
  await root.evaluate(() => M.openLists());
  const tabs = exam.locator('.ltabs');
  await expect(tabs).toBeVisible();
  await expect(tabs.locator('button')).toHaveCount(4);
  const metrics = await tabs.evaluate(tabs => {
    const bounds = node => node.getBoundingClientRect();
    const box = bounds(tabs), buttons = [...tabs.querySelectorAll('button')];
    return { rows: new Set(buttons.map(b => Math.round(bounds(b).top))).size,
      fits: buttons.every(b => bounds(b).left >= box.left - 1 && bounds(b).right <= box.right + 1 &&
        b.scrollWidth <= b.clientWidth + 2),
      widths: buttons.map(b => bounds(b).width),
      touch: matchMedia('(any-pointer: coarse)').matches,
      heights: buttons.map(b => bounds(b).height) };
  });
  expect(metrics.rows).toBe(2);
  expect(metrics.fits).toBe(true);
  expect(Math.max(...metrics.widths) - Math.min(...metrics.widths)).toBeLessThan(2);
  expect(metrics.heights.every(height => height >= (metrics.touch ? 44 : 36))).toBe(true);
  await tabs.getByRole('button', { name: 'Latinismos', exact: true }).click();
  await expect(tabs.getByRole('button', { name: 'Latinismos', exact: true })).toHaveClass(/\bon\b/);
  await exam.locator('.modal .mf').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await openShellSettings(page);
  await page.locator('#app-backup').click();
  await page.locator('#app-dropbox').click();
  const footer = page.locator('#dropbox-dialog .dropbox-footer');
  await expect(footer).toBeVisible();
  const buttons = await footer.evaluate(footer => [...footer.querySelectorAll('button')].map(button => {
    const r = button.getBoundingClientRect(), p = footer.getBoundingClientRect();
    return {top: r.top, fits: r.left >= p.left - 1 && r.right <= p.right + 1 && button.scrollWidth <= button.clientWidth + 2};
  }));
  expect(buttons).toHaveLength(2);
  expect(Math.abs(buttons[0].top - buttons[1].top)).toBeLessThan(2);
  expect(buttons.every(button => button.fits)).toBe(true);
});

test('la biblioteca conserva altura útil del catálogo y separa las referencias del latín', async ({ page }) => {
  await page.setViewportSize({width:320,height:760});
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const notebook = page.frameLocator('#panel-cuaderno iframe');
  const bank = notebook.locator('.cuaderno-home-bank[data-phase-one]');
  await expect(bank.getByRole('heading', { name: 'Banco general', exact: true })).toBeVisible({timeout:30000});
  await openActions(bank, 'atl-add-menu');
  await bank.getByRole('button', { name: 'Biblioteca latina', exact: true }).click();
  const lib = notebook.locator('#lib');
  await expect(lib.locator('.atl-library-author').first()).toBeVisible({timeout:30000});
  const height = await lib.locator('.llist').evaluate(list => list.getBoundingClientRect().height);
  expect(height).toBeGreaterThanOrEqual(90);
  const fits = await lib.evaluate(library => {
    const row = document.createElement('div');
    row.className = 'rl';
    row.innerHTML = '<span class="rc">12.145.168</span><span class="rx">Cæsar in Galliam profectus est.</span>';
    library.querySelector('.rtext').append(row);
    try {
      const citation = row.querySelector('.rc'), latin = row.querySelector('.rx');
      return citation.getBoundingClientRect().right <= latin.getBoundingClientRect().left + 1 &&
        citation.scrollWidth <= citation.clientWidth + 2;
    } finally { row.remove(); }
  });
  expect(fits).toBe(true);
  await lib.getByRole('button', { name: 'Volver al banco', exact: true }).click();
});

test('el lector muestra títulos descriptivos y distingue una cita literaria de una cita de examen', async ({page})=>{
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region',{name:'Banco de textos propios'});
  for (const [title, citation] of [
    ['Aníbal cruza el Ebro', 'XXI, 23'],
    ['La vara mágica.', 'ordinaria, opción B, p. 3'],
    ['Júpiter salva a Dánae y a Perseo', 'Perseus, 2 (adaptación)'],
    ['Los espectáculos ofrecidos por Nerón', 'Suetonio']
  ]) {
    await bank.getByRole('searchbox').fill(title);
    await bank.getByRole('button',{name:'Abrir ficha de «'+title+'»',exact:true}).click();
    const reader=frame.locator('.atl-bank-reader:visible');
    await expect(reader).toContainText(citation);
    const back=frame.getByRole('button',{name:'Volver al listado',exact:true});
    if (await back.isVisible()) await back.click();
  }
});

test('favoritos y reservas se consultan desde la barra o los filtros del banco', async ({page}) => {
  test.setTimeout(120000);
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const bank = page.frameLocator('#panel-cuaderno iframe').locator('.cuaderno-home-bank[data-phase-one]');
  const cards = bank.locator('article.cuaderno-home-text');
  const first = cards.first();
  const star = first.locator('.atl-favorite-star');
  const preview = bank.locator('.study-pane .atl-favorite-star');
  const favorites = bank.locator('.atl-filter-tools').getByRole('button', {name:/Favoritos/});
  const reserved = bank.locator('.atl-filter-tools').getByRole('button', {name:/Reservados para examen/});
  await expect(star).toBeVisible({timeout:30000});
  if (await bank.locator('.study-pane').isVisible()) await preview.click();
  else await star.click();
  await expect(star).toHaveText('★');
  await openActions(first, 'atl-card-more');
  await expect(first.getByRole('button', {name:'Quitar de favoritos',exact:true})).toHaveCount(0);
  await first.getByRole('button', {name:'Reservar para examen'}).click();
  await expect(first.getByRole('button', {name:/Reserva activa/})).toBeVisible();
  await page.reload();
  await expect(star).toBeVisible({timeout:30000});
  async function toggleFilter(shortcut, label) {
    if (await shortcut.isVisible()) return shortcut.click();
    await openBankFilters(bank, 'characteristics');
    await bank.getByRole('checkbox', {name:label, exact:true}).click();
    await closeBankFilters(bank);
  }
  await toggleFilter(reserved, 'Solo reservas activas');
  await expect(cards).toHaveCount(1);
  await expect(star).toHaveAttribute('aria-pressed','true');
  await toggleFilter(favorites, 'Solo favoritos');
  await expect(cards).toHaveCount(1);
  await star.click();
  await expect(cards).toHaveCount(0);
  await toggleFilter(favorites, 'Solo favoritos');
  await expect(star).toHaveText('☆');
  await openActions(first, 'atl-card-more');
  await first.getByRole('button', {name:'Finalizar reserva'}).click();
  await expect(cards).toHaveCount(0);
});
