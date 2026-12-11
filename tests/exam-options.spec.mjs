import { test, expect } from './isolated-bank.mjs';

const passages = [
  { title: 'El puente', text: 'Caesar in castra pervenit. Pons tempestate interruptus erat.', syntax: 'Pons tempestate interruptus erat.', word: 'pons', meaning: 'puente' },
  { title: 'Aníbal en Roma', text: 'Hannibal Romam venit. Fabius ei se obiecit.', syntax: 'Fabius ei se obiecit.', word: 'urbs', meaning: 'ciudad' },
];

test('Examinator conserva el vocabulario manual y el cursor durante un análisis tardío', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const field = frame.locator('textarea[data-k="texto"]');
  const root = frame.locator('html');
  await field.fill(passages[0].text);
  await expect.poll(() => root.evaluate(() => M.S.textAnalyzed)).toBe(passages[0].text);
  await frame.getByRole('button', { name: 'Añadir una entrada a mano', exact: true }).click();
  const headword = frame.locator('.new-manual .vh');
  const index = await headword.evaluate(input => input.closest('.vrow').dataset.k);
  const meaning = frame.locator('.vrow[data-k="' + index + '"] .vt');
  await headword.fill('pons');
  await meaning.fill('puente');
  await root.evaluate(() => {
    const call = M.call;
    M.call = async (method, args) => {
      if (method === 'analyze') {
        await new Promise(resolve => { window.releaseAnalysis = resolve; });
        M.call = call;
      }
      return call(method, args);
    };
    window.delayedAnalysis = M.analyzeNow(true);
  });
  await expect.poll(() => root.evaluate(() => typeof window.releaseAnalysis)).toBe('function');
  await meaning.fill('puente de piedra');
  await meaning.evaluate(input => input.setSelectionRange(3, 10));
  await root.evaluate(async () => { window.releaseAnalysis(); await window.delayedAnalysis; });
  await expect(meaning).toBeFocused();
  expect(await meaning.evaluate(input => [input.value, input.selectionStart, input.selectionEnd]))
    .toEqual(['puente de piedra', 3, 10]);
  expect(await root.evaluate(() => M.S.vocabItems.find(row => row.manual && row.head === 'pons')?.trad))
    .toBe('puente de piedra');
});

test('Scrinium conserva la sección activa si el editor no puede guardar antes de salir', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const root = frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true');
  const exam = page.getByRole('tab', { name: 'Examinator' });
  const notebooks = page.getByRole('tab', { name: 'Cuadernos' });
  await root.evaluate(() => {
    window.realPersist = M.persistNow;
    M.persistNow = () => false;
  });
  await frame.locator('[data-k="titulo"]').fill('Guardado antes de navegar');
  await notebooks.click();
  await expect(page.locator('#app-status')).toHaveText('El examen tiene cambios pendientes.');
  await expect(exam).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/#examinator$/);
  await root.evaluate(() => { M.persistNow = window.realPersist; });
  await notebooks.click();
  await expect(notebooks).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('atl-v1:examinator.current'))?.titulo))
    .toBe('Guardado antes de navegar');
});

test('Examinator detiene la descarga Word si se modifica el examen durante la exportación', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const root = frame.locator('html');
  const field = frame.locator('textarea[data-k="texto"]');
  await field.fill(passages[0].text);
  await expect.poll(() => root.evaluate(() => M.S.textAnalyzed)).toBe(passages[0].text);
  await frame.locator('[data-k="titulo"]').fill('Título original');
  await root.evaluate(() => {
    window.savedWord = [];
    window.api.saveFile = async value => { window.savedWord.push(value); };
    M.Exam.docx = async snapshot => {
      window.exportedTitle = snapshot.titulo;
      await new Promise(resolve => { window.releaseWord = resolve; });
      return 'word';
    };
  });
  const word = frame.locator('#btnDocx');
  if (!await word.isVisible()) await frame.getByRole('button', { name: 'Abrir menú de acciones' }).click();
  await word.click();
  await expect.poll(() => root.evaluate(() => window.exportedTitle)).toBe('Título original');
  await frame.locator('[data-k="titulo"]').fill('Título modificado');
  await root.evaluate(() => window.releaseWord());
  await expect(frame.getByText('El examen ha cambiado durante la exportación. Vuelve a intentarlo.')).toBeVisible();
  expect(await root.evaluate(() => window.savedWord)).toEqual([]);
});

test('Examinator conserva las opciones y exporta el vocabulario en dos columnas', async ({ page, hasTouch }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const field = frame.locator('textarea[data-k="texto"]');
  const body = frame.locator('body');
  const sheet = frame.locator('#sheet');
  const buttons = name => frame.getByRole('button', { name, exact: true });
  const click = name => buttons(name).click();
  const state = read => body.evaluate(read);
  const toolbar = async id => {
    const button = frame.locator(id);
    if (!await button.isVisible()) await click('Abrir menú de acciones');
    await button.click();
  };

  let marksA;
  for (const [k, passage] of passages.entries()) {
    if (k) await click('Añadir texto B');
    await frame.locator('[data-k="titulo"]').fill(passage.title);
    await field.fill(passage.text);
    await expect.poll(() => state(() => M.editPassage().textAnalyzed)).toBe(passage.text);
    await field.evaluate((area, sentence) => {
      const start = area.value.indexOf(sentence);
      area.setSelectionRange(start, start + sentence.length);
    }, passage.syntax);
    await field.press('Shift+F10');
    await frame.getByRole('menuitem', { name: 'Elegir oración para análisis sintáctico' }).click();
    await click('Desmarcar todas');
    await click('Añadir una entrada a mano');
    const newHead = frame.locator('.new-manual .vh');
    const index = await newHead.evaluate(input => input.closest('.vrow').dataset.k);
    await newHead.fill(passage.word);
    await frame.locator('.vrow[data-k="' + index + '"] .vt').fill(passage.meaning);
    await expect.poll(() => state(() => M.atlReusePending())).toBe(false);
    if (!k) {
      marksA = await state(() => M.S.subr);
      await frame.locator('[data-q="pref"]').first().fill('anteponer');
    }
  }

  expect(await state(() => M.S.subr)).toEqual(marksA);
  expect(await state(() => M.S.pref[0])).toBe('anteponer');
  if (hasTouch) await click('Vista previa');
  await expect(sheet.locator('.ttl .t')).toHaveText(['OPCIÓN A: El puente', 'OPCIÓN B: Aníbal en Roma']);
  await expect(sheet.locator('.syntaxSentence')).toHaveText(passages.map((passage, k) => 'AB'[k] + '. ' + passage.syntax));
  for (const index of [0, 1]) await expect(sheet.locator('.txt').nth(index).locator('u').first()).toBeVisible();
  const columns = sheet.locator('.vocOptions > div');
  await expect(columns.nth(0)).toHaveText('Vocabulario Apons: ‘puente’');
  await expect(columns.nth(1)).toHaveText('Vocabulario Burbs: ‘ciudad’');
  expect(await columns.evaluateAll(elements =>
    elements[0].getBoundingClientRect().right <= elements[1].getBoundingClientRect().left + 1)).toBe(true);
  await expect(sheet.locator('ol.q > li')).toHaveCount(4);

  const exported = await state(async () => {
    const { M } = window;
    M.S.interlineadoPuntos = 31.5;
    await M.ensureAnalyzed();
    const encoded = await M.Exam.docx(M.S);
    const zip = await window.JSZip.loadAsync(encoded, { base64: true });
    const doc = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
    const voc = [...doc.getElementsByTagName('w:tbl')].find(table => table.textContent.includes('Vocabulario A'));
    const print = new DOMParser().parseFromString(M.Exam.printDoc(M.S), 'text/html');
    return {
      word: [...voc.getElementsByTagName('w:tc')].map(cell => cell.textContent),
      syntax: [...doc.getElementsByTagName('w:p')].map(p => p.textContent).filter(text => /^[AB]\. /.test(text)),
      spacing: [...doc.getElementsByTagName('w:spacing')].filter(s => s.getAttribute('w:line') === '630').length,
      print: [...print.querySelectorAll('.vocOptions > div')].map(column => column.textContent),
      saved: M.persistNow()
    };
  });
  expect(exported.word).toEqual(['Vocabulario Apons: ‘puente’', 'Vocabulario Burbs: ‘ciudad’']);
  expect(exported.print).toEqual(exported.word);
  expect(exported.syntax).toEqual(passages.map((passage, k) => 'AB'[k] + '. ' + passage.syntax));
  expect(exported.spacing).toBe(2);
  expect(exported.saved).toBe(true);
  if (hasTouch) {
    const pdf = await state(async () => {
      await window.atlLoadPdfExporter();
      const blob = await window.EXPdf.generate(M.Exam.printDoc(M.S));
      return { size: blob.size, type: blob.type };
    });
    expect(pdf.size).toBeGreaterThan(1000);
    expect(pdf.type).toBe('application/pdf');
    await click('Editar examen');
  }
  await state(() => {
    window.api.saveFile = async ({ data }) => { window.savedExam = data; };
  });
  await toolbar('#btnSave');
  await expect.poll(() => state(() => Boolean(window.savedExam))).toBe(true);
  const saved = await state(() => window.savedExam);
  expect(JSON.parse(saved).textoB.texto).toBe(passages[1].text);

  await page.reload();
  await field.waitFor();
  await expect(field).toHaveValue(passages[0].text);
  await click('Texto B');
  await expect(field).toHaveValue(passages[1].text);
  await expect(sheet.locator('.syntaxSentence').last()).toHaveText('B. ' + passages[1].syntax);
  page.once('dialog', dialog => dialog.accept());
  await click('Quitar texto B');
  await expect(field).toHaveValue(passages[0].text);
  await expect(sheet.locator('.ttl .t')).toHaveText(['El puente']);
  await expect(sheet.locator('.voc .vh')).toHaveText(['Vocabulario']);

  await body.evaluate((_, saved) => { window.api.openFile = async () => ({ text: saved }); }, saved);
  await toolbar('#btnOpen');
  await expect(buttons('Texto B')).toBeVisible();
  await click('Texto B');
  await expect(field).toHaveValue(passages[1].text);

  const draft = JSON.parse(saved);
  // El archivo puede guardarse mientras el análisis del texto editado está pendiente.
  draft.textoB.texto = 'Hannibal venit.';
  await body.evaluate((_, saved) => { window.api.openFile = async () => ({ text: saved }); }, JSON.stringify(draft));
  await toolbar('#btnOpen');
  await expect(field).toHaveValue(passages[0].text);
  await click('Texto B');
  await expect(field).toHaveValue(draft.textoB.texto);
  await expect.poll(() => state(() => M.S.textoB.textAnalyzed)).toBe(draft.textoB.texto);
});

test('la pregunta sintáctica usa redonda para opción y elipsis sin cambiar el latín fuente', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const root = frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true');
  const data = await root.evaluate(async () => {
    const latin = 'Pons [...] tempestate … interruptus erat...';
    const S = structuredClone(M.S);
    S.texto = latin;
    S.textAnalyzed = latin;
    S.atlSyntax = {startUtf16:0,endUtf16:latin.length,exact:latin};
    S.textoB = structuredClone(S);
    const html = document.createElement('div');
    html.innerHTML = M.Exam.html(S);
    const rows = [...html.querySelectorAll('.syntaxSentence')];
    const printed = new DOMParser().parseFromString(M.Exam.printDoc(S), 'text/html');
    // docx() loads JSZip lazily: await the export before looking up the library.
    const encoded = await M.Exam.docx(S);
    const zip = await window.JSZip.loadAsync(encoded, {base64:true});
    const doc = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'),'application/xml');
    const paragraphs = [...doc.getElementsByTagName('w:p')].filter(p => /^[AB]\. Pons/.test(p.textContent));
    return {
      latin: S.texto,
      visible: rows.map(row => row.textContent),
      italics: rows.map(row => [...row.querySelectorAll('i')].map(i=>i.textContent)),
      styles: printed.querySelector('style').textContent,
      printed: [...printed.querySelectorAll('.syntaxSentence')].map(row=>row.textContent),
      word: paragraphs.map(p => [...p.getElementsByTagName('w:r')].map(r=>({
        text:r.textContent, italic:[...r.getElementsByTagName('w:i')].some(i=>i.getAttribute('w:val') !== '0')
      })))
    };
  });
  const expected = ['A. Pons tempestate … interruptus erat...', 'B. Pons tempestate … interruptus erat...'];
  expect(data.latin).toBe('Pons [...] tempestate … interruptus erat...');
  expect(data.visible).toEqual(expected);
  expect(data.printed).toEqual(expected);
  expect(data.styles).toContain('.syntaxSentence { font-weight: normal; font-style: normal;');
  expect(data.italics).toEqual([['Pons tempestate ', ' interruptus erat'], ['Pons tempestate ', ' interruptus erat']]);
  expect(data.word.map(p=>p.map(r=>r.text).join(''))).toEqual(expected);
  for (const row of data.word) {
    expect(row.filter(r=>r.italic).map(r=>r.text)).toEqual(['Pons tempestate ', ' interruptus erat']);
    expect(row.filter(r=>!r.italic).map(r=>r.text).join('')).toMatch(/^[AB]\. …\.\.\.$/);
  }
});
