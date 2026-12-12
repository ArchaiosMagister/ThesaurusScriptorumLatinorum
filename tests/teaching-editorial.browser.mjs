import { openShellSettings } from './scrinium-ui.mjs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { openActions, openBankFilters, closeBankFilters } from './scrinium-ui.mjs';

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
  const visibleControls = actions.locator(':scope > button, :scope > .atl-bank-action-group > details > summary');
  // Initial migration and rendering of the full 1,194-card bank is
  // asynchronous on WebKit; measure geometry only after the actual heading exists.
  await expect(heading).toBeVisible({timeout:30000});
  await expect(actions.getByRole('button', { name: 'Estadísticas gramaticales', exact: true })).toBeVisible();
  await expect(actions.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true })).toBeVisible();
  await expect(visibleControls).toHaveCount(4);
  await frame.locator('html').evaluate(() => document.fonts.ready.then(() => undefined));
  const sizes = [[320,568],[375,667],[390,844],[430,932],[507,800],[600,700],
    [768,1024],[820,1180],[844,390],[960,600],[1180,820],[1440,900]];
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
        const search = el.querySelector(':scope > .atl-bank-search-panel');
        const controls = [...actions.querySelectorAll(':scope > button, :scope > .atl-bank-action-group > details > summary')];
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
    const { data, commonOptions } = await loadRatifiedRelease();
    const hidden = new Set(commonOptions.map(pair => pair.aliasId));
    const visible = [...data.annotations.values()].filter(row => row.PAU && !hidden.has(row.id));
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
    const { data, commonOptions } = await loadRatifiedRelease();
    const hidden = new Set(commonOptions.map(pair=>pair.aliasId));
    const visible = [...data.annotations.values()].filter(row=>row.PAU && !hidden.has(row.id));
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
