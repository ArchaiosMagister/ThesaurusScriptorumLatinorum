import { useSinglePanel, openShellSettings } from './scrinium-ui.mjs';
import { editBankCard, openBankAdd, openNotebookAdd } from './scrinium-ui.mjs';
import { writeFile } from 'node:fs/promises';
import { test, expect } from './isolated-bank.mjs';

const path = '/ThesaurusScriptorumLatinorum/';
const label = 'Menú contextual del texto latino';
const original = 'Cæsar, cognito consilio hostium, legiones suas in castra reduxit.';

async function select(field, value, from = 0) {
  await field.evaluate((area, { value, from }) => {
    const start = area.value.indexOf(value, from);
    if (start < 0) throw new Error('Selección ausente: ' + value);
    area.focus({ preventScroll: true });
    area.setSelectionRange(start, start + value.length);
  }, { value, from });
}

async function action(frame, field, value, name, from) {
  await select(field, value, from);
  await field.press('Shift+F10');
  await frame.getByRole('menu', { name: label }).getByRole('menuitem', { name, exact: true }).click();
}

async function openExam(page) {
  await page.goto(path + '#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const field = frame.locator('textarea[data-k=texto]');
  await expect(field).toBeVisible({timeout: 30000});
  return { frame, field, body: frame.locator('body') };
}

async function bankFixture(page, annotate = false) {
  await page.goto(path);
  await useSinglePanel(page);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const dialog = frame.locator('.modal').last();
  await openBankAdd(bank);
  await bank.getByRole('button', { name: 'Pegar texto' }).click();
  await dialog.getByRole('textbox', { name: 'Título', exact: true }).fill('Fuente contextual');
  const latin = dialog.getByRole('textbox', { name: 'Texto latino', exact: true });
  await latin.fill(original);
  if (annotate) await action(frame, latin, 'cognito consilio', 'Subrayar');
  await dialog.getByRole('button', { name: 'Guardar en el banco' }).click();
  // The dialog stays open during the transaction and the subsequent reload.
  // Wait for that user-visible completion before interacting with the bank.
  await expect(dialog).toBeHidden();
  const card = bank.getByRole('button', { name: 'Abrir ficha de «Fuente contextual»', exact: true });
  await expect(card).toBeVisible();
  await editBankCard(card);
  return { frame, bank, card, dialog, field: dialog.getByRole('textbox', { name: 'Texto latino', exact: true }) };
}

test('Banco protege Selectividad, persiste subrayados y Cuaderno edita una copia', async ({ page }) => {
  const { frame, bank, card, dialog } = await bankFixture(page, true);
  const save = dialog.getByRole('button', { name: 'Guardar cambios' });
  const sourceId = await card.getAttribute('data-source-id');
  expect(sourceId).toBeTruthy();
  const readStoredSource = () => frame.locator('body').evaluate(async (_, id) => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { WorkspaceRepository } = await import('../storage/workspace-repository.js');
    const saved = await Promise.all([new IndexedDbCorpusRepository().load(), new WorkspaceRepository().loadCorpus()]);
    return saved.flatMap(item => item.corpus.texts).find(item => item.id === id);
  }, sourceId);
  const before = await readStoredSource();
  expect(before.latin).toBe(original);
  expect(before.editorialUnderlines?.length).toBeGreaterThan(0);
  await dialog.getByRole('checkbox', { name: 'Selectividad', exact: true }).check();
  await save.click();
  // fill() can target the previous search input behind a saving modal. With
  // the real PAU catalogue, a lost query leaves this newly classified source
  // outside the first page. Assert the commit and close before searching.
  await expect(frame.locator('.atl-bank-editor-modal')).toBeHidden();
  const stored = await readStoredSource();
  expect(stored.id).toBe(sourceId);
  expect(stored.selectividad).toBeTruthy();
  expect(stored.latin).toBe(original);
  expect(stored.editorialUnderlines).toEqual(before.editorialUnderlines);
  const search = bank.getByRole('searchbox');
  await search.click();
  await search.fill('Fuente contextual');
  await expect(search).toHaveValue('Fuente contextual');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-source-id', sourceId);
  await card.click();
  await expect(dialog.locator('.atl-reader-latin')).toContainText(original);
  await expect(dialog.locator('.atl-reader-latin u')).toContainText('cognito consilio');
  await expect(dialog.getByRole('button', { name: 'Editar ficha', exact: true })).toBeHidden();
  await dialog.getByRole('button', { name: 'Usar para cuaderno', exact: true }).click();
  const picker = frame.locator('.atl-use-notebook-picker');
  page.once('dialog', prompt => prompt.accept('Cuaderno contextual'));
  await picker.getByRole('button', { name: 'Crear nuevo cuaderno', exact: true }).click();
  await expect(picker).toBeHidden();
  await frame.getByRole('button', { name: 'Editar texto', exact: true }).click();
  const copy = frame.locator('.edition-menu-text textarea').last();
  await action(frame, copy, 'cognito consilio', 'Omitir fragmento […]');
  await expect(copy).toHaveValue('Cæsar, […] hostium, legiones suas in castra reduxit.');
  await expect(frame.locator('.edition-latin .edition-underlined').filter({ hasText: 'cognito consilio' })).toHaveCount(0);
  await action(frame, copy, '[…]', 'Deshacer');
  await expect(copy).toHaveValue(original);
  await expect(frame.locator('.edition-latin .edition-underlined').filter({ hasText: 'cognito consilio' }).first()).toHaveText('cognito consilio');
  await action(frame, copy, 'cognito consilio', 'Rehacer');
  await expect(copy).toHaveValue('Cæsar, […] hostium, legiones suas in castra reduxit.');
  await page.getByRole('tab', { name: 'Banco de textos' }).click();
  await expect(search).toHaveValue('Fuente contextual');
  await expect(card).toHaveAttribute('data-source-id', sourceId);
  await card.click();
  await expect(dialog.locator('.atl-reader-latin')).toContainText(original);
  await expect(dialog.locator('.atl-reader-latin u')).toContainText('cognito consilio');
  expect((await readStoredSource()).editorialUnderlines).toEqual(before.editorialUnderlines);
});

test('Examinator opera sobre una aparición exacta y exporta Word y HTML de impresión', async ({ page }, info) => {
  const { frame, field, body } = await openExam(page);
  await field.fill('Caesar milit[es] Caesar copias misit.');
  await expect.poll(() => body.evaluate(() => window.M.S.textAnalyzed)).toContain('Caesar copias');
  await action(frame, field, '[es]', 'Quitar corchetes');
  await action(frame, field, 'es', 'Encerrar entre corchetes', 8);
  if (info.project.name === 'escritorio') {
    const coordinates = await field.evaluate(area => {
      area.style.font = '16px/22px monospace';
      area.focus();
      area.setSelectionRange(0, 0);
      const css = getComputedStyle(area);
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.font = '16px monospace';
      return { x: parseFloat(css.paddingLeft) + ctx.measureText('Caesar milit[es] Ca').width,
        y: parseFloat(css.paddingTop) + 10 };
    });
    await field.click({ button: 'right', position: coordinates });
    await expect(frame.getByRole('menu', { name: label })).toBeVisible();
    await frame.getByRole('menuitem', { name: 'Sustituir fragmento…' }).click();
    const dialog = frame.getByRole('dialog', { name: 'Sustituir fragmento…' });
    await expect(dialog.locator('blockquote')).toHaveText('Caesar');
    await dialog.getByRole('textbox').fill('Cæsar');
    await dialog.getByRole('button', { name: 'Aplicar' }).click();
    await expect(field).toHaveValue('Caesar milit[es] Cæsar copias misit.');
  }
  const lit = frame.locator('textarea[data-lit=texto]');
  await lit.fill('[Afranius Petreiusque] […] copias reduxerunt.');
  await action(frame, lit, 'Afranius Petreiusque', 'Subrayar');
  await expect(frame.locator('.litLatin u')).toHaveText('Afranius Petreiusque');
  await expect(frame.locator('.litLatin .nr')).toHaveText(['[', ']', '[…]']);
  const exported = await body.evaluate(async () => {
    const { M } = window;
    const encoded = await M.Exam.docx(M.S);
    const zip = await window.JSZip.loadAsync(encoded, { base64: true });
    const xml = await zip.file('word/document.xml').async('string');
    const parsed = new DOMParser().parseFromString(xml, 'application/xml');
    const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const flags = [...parsed.getElementsByTagNameNS(ns, 'r')]
      .filter(run => ['[', ']', '[…]', 'Afranius Petreiusque'].includes(run.textContent))
      .map(run => [run.textContent, Boolean(run.getElementsByTagNameNS(ns, 'i').length),
        Boolean(run.getElementsByTagNameNS(ns, 'u').length)]);
    const print = new DOMParser().parseFromString(M.Exam.printDoc(M.S), 'text/html');
    return { flags, print: print.querySelector('.litLatin u').textContent,
      menu: Boolean(print.querySelector('.atl-latin-context')) };
  });
  expect(exported.flags).toContainEqual(['Afranius Petreiusque', true, true]);
  expect(exported.flags).toContainEqual(['[…]', false, false]);
  expect(exported.print).toBe('Afranius Petreiusque');
  expect(exported.menu).toBe(false);
  expect(await body.evaluate(() => window.M.persistNow())).toBe(true);
  await page.reload();
  await expect(frame.locator('html')).toHaveAttribute('data-atl-exam-ready', 'true', { timeout: 15000 });
  await expect(lit).toHaveValue('[Afranius Petreiusque] […] copias reduxerunt.');
  await expect(frame.locator('.litLatin u')).toHaveText('Afranius Petreiusque');
});

test('botón táctil y teclado respetan el iframe, la selección y los tres temas', async ({ page, hasTouch }) => {
  const { frame, field } = await openExam(page);
  await field.fill(original);
  await expect.poll(() => frame.locator('body').evaluate(() => window.M.S.textAnalyzed)).toBe(original);
  for (const theme of ['light', 'dark', 'oled']) {
    await openShellSettings(page);
    await page.locator('#app-theme').selectOption(theme);
    if (hasTouch) {
      await field.tap();
      await select(field, 'hostium');
      await field.dispatchEvent('pointerup', { pointerType: 'touch', button: 0, bubbles: true });
      const trigger = frame.getByRole('button', { name: 'Abrir menú del texto latino' });
      await expect(trigger).toBeVisible();
      await trigger.tap();
    } else {
      await select(field, 'hostium');
      await field.press('Shift+F10');
    }
    const menu = frame.getByRole('menu', { name: label });
    await expect(menu).toBeVisible();
    expect(await menu.evaluate(element => {
      const box = element.getBoundingClientRect(), view = window.visualViewport;
      return box.left >= 0 && box.top >= 0 && box.right <= view.width && box.bottom <= view.height;
    })).toBe(true);
    if (!hasTouch) {
      await menu.getByRole('menuitem').first().press('End');
      await expect(menu.getByRole('menuitem').last()).toBeFocused();
    }
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    expect(await field.evaluate(area => area.value.slice(area.selectionStart, area.selectionEnd))).toBe('hostium');
  }
});

test('Banco consulta Collatinus, guarda vocabulario revisado y filtra una etiqueta anclada', async ({ page }) => {
  const { frame, card, dialog, field, bank } = await bankFixture(page);
  await action(frame, field, 'cognito consilio', 'Abrir Lexicon Classicum');
  const reading = frame.getByRole('dialog', { name: 'Lematización de cognito consilio' });
  await expect(reading.locator('.edition-lexical-lemma-name').first()).toBeVisible({ timeout: 15_000 });
  await reading.getByRole('button', { name: 'Cerrar ficha' }).click();

  await action(frame, field, 'hostium', 'Añadir al vocabulario');
  const vocabulary = frame.getByRole('dialog', { name: 'Añadir al vocabulario' });
  await expect(vocabulary.getByRole('textbox', { name: 'Enunciado latino' })).not.toHaveValue('hostium');
  await vocabulary.getByRole('textbox', { name: 'Significado en español' }).fill('enemigos en este pasaje');
  await vocabulary.getByRole('button', { name: 'Incorporar al vocabulario' }).click();

  await action(frame, field, 'cognito consilio hostium', 'Etiquetar gramaticalmente');
  const grammar = frame.getByRole('dialog', { name: 'Etiquetar gramaticalmente' });
  await grammar.getByRole('combobox', { name: 'Etiqueta gramatical' }).selectOption('gram.ablativo.absoluto');
  await grammar.getByRole('button', { name: 'Asignar al fragmento' }).click();
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  const chip = card.locator('xpath=ancestor::article[1]')
    .getByRole('button', { name: 'Filtrar por etiqueta «Ablativo absoluto»' });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(card).toBeVisible();

  const snapshot = () => frame.locator('body').evaluate(async () => {
    const { IndexedDbCorpusRepository } = await import('../storage/indexeddb-corpus-repository.js');
    const { WorkspaceRepository } = await import('../storage/workspace-repository.js');
    const saved = await Promise.all([new IndexedDbCorpusRepository().load(), new WorkspaceRepository().loadCorpus()]);
    return saved.flatMap(item => item.corpus.texts).find(item => item.title === 'Fuente contextual');
  });
  const stored = await snapshot();
  expect(stored.tagIds).not.toContain('gram.ablativo.absoluto');
  expect(stored.grammaticalSpans).toMatchObject([{ startUtf16: 7, exact: 'cognito consilio hostium', tagIds: ['gram.ablativo.absoluto'] }]);
  expect(stored.vocabulary).toMatchObject([{ meaning: 'enemigos en este pasaje', origin: 'manual' }]);

  await bank.getByRole('button', { name: 'Abrir ficha de «Fuente contextual»' }).click();
  const readOnly = frame.locator('.atl-reader-latin');
  await readOnly.evaluate(field => {
    field.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(field);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
  });
  await readOnly.press('Shift+F10');
  await expect(frame.getByRole('menuitem')).toHaveText(['Abrir Lexicon Classicum', 'Reconocer expresiones y nombres']);
  await readOnly.press('Escape');
});

test('Examinator conserva el vocabulario docente e invalida sólo el étimo seleccionado', async ({ page }) => {
  const { frame, field, body } = await openExam(page);
  const sample = await body.evaluate(() => {
    const { M } = window;
    const candidates = M.LexicalFilters.evolCandidates(M.S).filter(item => /^[a-z]+$/iu.test(item.w));
    M.S.evol = [];
    return candidates[0].w;
  });
  const latin = `Cæsar ${sample} ${sample} hostium copias in castra reduxit.`;
  await field.fill(latin);
  await expect.poll(() => body.evaluate(() => window.M.S.textAnalyzed), { timeout: 20_000 }).toBe(latin);
  await action(frame, field, 'hostium', 'Abrir Lexicon Classicum');
  const card = frame.getByRole('dialog', { name: 'Análisis morfológico de hostium' });
  await expect(card.locator('.ex-latin-lemma-title').first()).toBeVisible();
  // A debounced preview render or viewport change must not dismiss a
  // consultation whose anchor is still the editor's connected textarea.
  await body.evaluate(()=>{
    const marker=document.createElement('span');marker.id='atl-preview-test-marker';
    document.querySelector('#sheet').append(marker);
    M.preview();
    window.dispatchEvent(new Event('resize'));
  });
  await expect(frame.locator('#atl-preview-test-marker')).toHaveCount(0);
  await expect(card.locator('.ex-latin-lemma-title').first()).toBeVisible();
  await card.getByRole('button', { name: 'Cerrar análisis' }).click();

  await action(frame, field, 'hostium', 'Añadir al vocabulario');
  const vocab = frame.getByRole('dialog', { name: 'Añadir al vocabulario' });
  await vocab.getByRole('textbox', { name: 'Significado en español' }).fill('enemigos (entrada de prueba)');
  await vocab.getByRole('button', { name: 'Incorporar al vocabulario' }).click();
  await action(frame, field, sample, 'Añadir a pregunta o ejercicio', latin.indexOf(sample) + 1);
  const choices = frame.getByRole('dialog', { name: 'Añadir a pregunta o ejercicio' });
  await choices.getByRole('button', { name: 'Evolución fonética', exact: true }).click();
  await expect(frame.locator('[data-q=evol]').first()).not.toHaveValue('');
  const positioned = () => body.evaluate(() => window.M.S.atlQuestionAnchors[0]?.anchor.startUtf16 ?? null);
  expect(await positioned()).toBe(latin.lastIndexOf(sample));
  await action(frame, field, sample, 'Omitir fragmento […]', latin.indexOf(sample) + 1);
  await expect.poll(positioned).toBe(null);
  await expect(frame.locator('[data-q=evol]').first()).toHaveValue('');
  await expect.poll(() => body.evaluate(() => window.M.S.vocabItems.find(item => item.manual)?.trad)).toBe('enemigos (entrada de prueba)');
  await action(frame, field, '[…]', 'Deshacer');
  expect(await positioned()).toBe(latin.lastIndexOf(sample));
  await expect(field).toHaveValue(latin);
});

test('el PDF generado y los estilos de impresión conservan los signos y el subrayado', async ({ page }, info) => {
  test.skip(info.project.name !== 'escritorio', 'Una exportación PDF basta, con impresión HTML comprobada en los tres perfiles.');
  const { frame, field, body } = await openExam(page);
  const latin = '[Afranius Petreiusque] […] copias reduxerunt.';
  await field.fill(latin);
  await expect.poll(() => body.evaluate(() => window.M.S.textAnalyzed)).toBe(latin);
  await action(frame, field, 'Afranius Petreiusque', 'Subrayar');
  const pdf = await body.evaluate(async () => {
    const M = window.M, html = M.Exam.printDoc(M.S);
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const passage = parsed.querySelector('.txt');
    const normal = [...passage.querySelectorAll('.nr')].map(sign => sign.textContent);
    const marked = [...passage.querySelectorAll('u')].map(sign => sign.textContent).join('');
    await window.atlLoadPdfExporter();
    const blob = await window.EXPdf.generate(html);
    return { normal, marked, bytes: [...new Uint8Array(await blob.arrayBuffer())] };
  });
  expect(pdf.normal).toEqual(['[', ']', '[…]']);
  expect(pdf.marked).toContain('Afranius Petreiusque');
  const binary = Buffer.from(pdf.bytes);
  expect(binary.subarray(0, 5).toString()).toBe('%PDF-');
  const output = info.outputPath('impresion-contextual.pdf');
  await writeFile(output, binary);
  await info.attach('impresion-contextual', { path: output, contentType: 'application/pdf' });
});

test('Cuaderno incorpora un ejercicio compatible sin regenerar las otras opciones', async ({ page }) => {
  await page.goto(path);
  await page.getByRole('tab', { name: 'Cuadernos' }).click();
  const frame = page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog', prompt => prompt.accept('Ejercicios contextuales'));
  await frame.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await openNotebookAdd(frame);
  await frame.getByRole('button', { name: 'Pegar texto', exact: true }).click();
  const paste = frame.locator('.original-paste');
  const latin = 'Cæsar lupum portum abbatem advocatum conspexit.';
  await paste.getByRole('textbox', { name: 'Texto latino' }).fill(latin);
  await paste.getByRole('button', { name: 'Añadir al cuaderno' }).click();
  await expect(paste).toBeHidden();
  await frame.getByRole('button', { name: 'Editar texto', exact: true }).click();
  const editor = frame.locator('.edition-menu-text textarea').last();
  const snapshot = () => frame.locator('body').evaluate(async () => {
    const { WorkspaceRepository } = await import('../storage/workspace-repository.js');
    const entry = (await new WorkspaceRepository().listEditions()).find(row => row.edition.title === 'Ejercicios contextuales');
    return entry.edition.placements[0].questions.find(item => item.kind === 'choice').options;
  });
  const before = await snapshot();
  const originalWords = before.flatMap(item => item.slots.map(slot => slot.value.toLowerCase()));
  const selected = ['lupum', 'portum', 'abbatem', 'advocatum'].find(word => !originalWords.includes(word));
  await select(editor, selected);
  await editor.press('Shift+F10');
  await frame.getByRole('menuitem', { name: 'Añadir a pregunta o ejercicio' }).click();
  const panel = frame.getByRole('dialog', { name: 'Añadir a pregunta o ejercicio' });
  const phonetics = panel.getByRole('button', { name: /Evolución fonética/ }).first();
  await expect(phonetics).toBeVisible();
  await expect(panel.getByRole('button', { name: /Modificación preverbial/ })).toHaveCount(0);
  await phonetics.click();
  await expect(panel).toBeHidden();
  await expect.poll(async () => (await snapshot()).find(item => item.kind === 'phonetics').slots.some(slot =>
    slot.sourceAnchor?.exact === selected)).toBe(true);
  expect((await snapshot()).filter(item => item.kind !== 'phonetics')).toEqual(before.filter(item => item.kind !== 'phonetics'));
  await action(frame, editor, selected, 'Deshacer');
  await expect.poll(async () => (await snapshot()).find(item => item.kind === 'phonetics').slots.some(slot =>
    slot.sourceAnchor?.exact === selected)).toBe(false);
});

test('la ficha conserva la selección con clic secundario y pinta las omisiones en redonda', async ({ page }) => {
  const { frame, field } = await bankFixture(page);
  await select(field, 'cognito consilio');
  await field.click({ button: 'right' });
  await expect(frame.getByRole('menu', { name: label })).toBeVisible();
  await expect(field).toBeFocused();
  expect(await field.evaluate(area => area.value.slice(area.selectionStart, area.selectionEnd))).toBe('cognito consilio');
  await frame.getByRole('menuitem', { name: 'Omitir fragmento […]' }).click();
  const rendered = frame.locator('.atl-edit-latin-render');
  await expect(rendered.locator('.edition-roman')).toHaveText('[…]');
  await expect(rendered.locator('.edition-roman')).toHaveCSS('font-style', 'normal');
  await expect(rendered).toHaveCSS('font-style', 'italic');
  await field.fill('[...] copias reduxit.');
  await expect(rendered.locator('.edition-roman')).toHaveText('[...]');
});

test('la vista previa comparte el menú y conserva la edición independiente de A y B', async ({ page, hasTouch }) => {
  const { frame, field, body } = await openExam(page);
  const sourceA = 'Caesar castra posuit.\n  Caesar duos pontes instruxit.';
  const sourceB = 'Hannibal copias Romam duxit.';
  await field.fill(sourceA);
  await field.blur();
  await expect.poll(() => body.evaluate(() => M.S.textAnalyzed)).toBe(sourceA);
  await frame.getByRole('button', { name: 'Añadir texto B' }).click();
  await field.fill(sourceB);
  await field.blur();
  await expect.poll(() => body.evaluate(() => M.S.textoB.textAnalyzed)).toBe(sourceB);
  await body.evaluate(() => { M.S.textoB.subr = []; M.preview(); });
  await action(frame, field, 'Hannibal', 'Subrayar');
  const openPreview = frame.locator('[data-view="preview"]');
  const openEditor = frame.locator('[data-view="editor"]');
  if (await openPreview.isVisible()) await openPreview.click();
  const a = frame.locator('#sheet [data-text-option="A"]');
  const b = frame.locator('#sheet [data-text-option="B"]');
  async function waitForPreviewRender() {
    await body.evaluate(() => new Promise(resolve => {
      const sheet = document.querySelector('#sheet');
      const observer = new MutationObserver(() => { observer.disconnect(); resolve(); });
      observer.observe(sheet, { childList: true });
      M.preview();
    }));
  }
  await waitForPreviewRender();
  await expect(a).toHaveAttribute('data-latin-context', '');
  await expect(b.locator('u')).toHaveText('Hannibal');
  const menu = frame.getByRole('menu', { name: label });
  async function context(element, word, last = false) {
    await element.scrollIntoViewIfNeeded();
    const point = await element.evaluate((el, { word, last }) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let match;
      while (walker.nextNode()) {
        const node = walker.currentNode, i = last ? node.data.lastIndexOf(word) : node.data.indexOf(word);
        if (i !== -1) { match = { node, i }; if (!last) break; }
      }
      if (!match) throw Error(`Missing word ${word}`);
      const range = document.createRange();
      range.setStart(match.node, match.i);
      range.setEnd(match.node, match.i + word.length);
      const rect = range.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }, { word, last });
    if (!hasTouch) {
      const offset = await page.locator('#panel-examinator iframe').boundingBox();
      await page.mouse.click(offset.x + point.x, offset.y + point.y, { button: 'right' });
    } else {
      await element.evaluate(async (el, { x, y }) => {
        const target = document.elementFromPoint(x, y);
        const contact = { bubbles: true, isPrimary: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: y };
        if (target?.closest('[data-latin-context]') !== el || M.LatinReader.hitAt(x, y)?.paragraph !== el)
          throw Error('El punto de pulsación no pertenece al pasaje visible.');
        target.dispatchEvent(new PointerEvent('pointerdown', contact));
        await new Promise(resolve => setTimeout(resolve, 600));
        target.dispatchEvent(new PointerEvent('pointerup', contact));
      }, point);
    }
    await expect(menu).toBeVisible();
  }
  const rendered = (await a.textContent()).includes('Cæsar') ? 'Cæsar' : 'Caesar';
  await context(a, rendered, true);
  await menu.getByRole('menuitem', { name: 'Encerrar entre corchetes', exact: true }).click();
  await expect.poll(() => body.evaluate(() => M.S.texto)).toBe(sourceA.replace('  Caesar', '  [Caesar]'));
  await expect(b.locator('u')).toHaveText('Hannibal');
  expect(await body.evaluate(() => M.S.textoB.texto)).toBe(sourceB);
  await expect.poll(() => body.evaluate(() => M.S.textAnalyzed)).toBe(sourceA.replace('  Caesar', '  [Caesar]'));
  await waitForPreviewRender();
  await expect(a).toContainText('[');
  await context(b, 'copias');
  await menu.getByRole('menuitem', { name: 'Elegir oración para análisis sintáctico' }).click();
  expect(await body.evaluate(() => [M.S.atlSyntax ?? null, M.S.textoB.atlSyntax.exact])).toEqual([null, 'copias']);
  if (await openEditor.isVisible()) await openEditor.click();
  await expect(field).toHaveValue(sourceB);
  await frame.getByRole('button', { name: 'Texto A', exact: true }).click();
  await expect(field).toHaveValue(sourceA.replace('  Caesar', '  [Caesar]'));
  expect(await body.evaluate(() => M.persistNow())).toBe(true);
  await page.reload();
  await expect(frame.locator('html')).toHaveAttribute('data-atl-exam-ready', 'true', { timeout: 20000 });
  await expect(field).toHaveValue(sourceA.replace('  Caesar', '  [Caesar]'));
  expect(await body.evaluate(() => [M.S.textoB.texto, M.S.textoB.atlSyntax.exact, M.S.textoB.subr.find(mark => mark.anchor).anchor.exact]))
    .toEqual([sourceB, 'copias', 'Hannibal']);
});
test('Lexicon explica el doble dativo en Examinator', async ({page}) => {
  const engine=process.env.LEXICON_ENGINE_DIR;
  const {frame,field,body}=await openExam(page);
  const latin='Caesar duas cohortes castris praesidio reliquit.';
  await field.fill(latin);
  await field.blur();
  await expect.poll(()=>body.evaluate(()=>M.S.textAnalyzed),{timeout:20000}).toBe(latin);
  const pair=await body.evaluate(()=>M.S.tokens.filter(t=>['castris','praesidio'].includes(t.w)));
  if(engine) expect(pair.map(t=>t.sel.morpho),JSON.stringify(pair)).toEqual(['dativo plural','dativo singular']);
  const preview=frame.locator('[data-view="preview"]');
  if(await preview.isVisible())await preview.click();
  const paragraph=frame.locator('#sheet [data-text-option="A"]').first();
  await expect(paragraph).toContainText('castris');
  await body.evaluate(()=>new Promise(resolve=>{
    const observer=new MutationObserver(()=>{observer.disconnect();resolve()});
    observer.observe(document.querySelector('#sheet'),{childList:true});
    M.preview();
  }));
  await paragraph.scrollIntoViewIfNeeded();
  const position=await paragraph.evaluate(el=>{
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode, i=node.data.indexOf('castris');
      if(i<0)continue;
      const range=document.createRange();
      range.setStart(node,i);
      range.setEnd(node,i+7);
      const rect=range.getBoundingClientRect(), box=el.getBoundingClientRect();
      return {x:rect.left+rect.width/2-box.left,y:rect.top+rect.height/2-box.top};
    }
    throw Error('Falta castris en la vista previa');
  });
  await paragraph.click({position});
  const card=frame.locator('.ex-latin-card');
  await expect(card.getByText('Lexicon Classicum',{exact:true})).toBeVisible();
  if(engine){
    await expect(card.locator('.scrinium-construction')).toContainText('Doble dativo · Dativo de interés');
    await expect(card.locator('.ex-latin-selected')).toHaveText('dativo neutro plural');
  }
  await card.getByText('Otras interpretaciones',{exact:true}).click();
  await expect(card.locator('.scrinium-readings li').first()).toBeVisible();
  await expect(card.getByText('Diccionario Gaffiot',{exact:true})).toBeVisible();
});

for (const [view, open, selector] of [
  ['Banco', bankFixture, '.edition-lexical-preferred'],
  ['Examinator', openExam, '.ex-latin-selected'],
]) {
  test('Lexicon muestra el género de oppidum en ' + view, async ({page}) => {
    const { frame, field, body } = await open(page);
    const latin = 'Caesar ad oppidum venit.';
    await field.fill(latin);
    if (body) await expect.poll(() => body.evaluate(() => M.S.textAnalyzed), {timeout: 20000}).toBe(latin);
    await action(frame, field, 'oppidum', 'Abrir Lexicon Classicum');
    await expect(frame.locator(selector)).toContainText('acusativo neutro singular', {timeout: 20000});
  });
}
