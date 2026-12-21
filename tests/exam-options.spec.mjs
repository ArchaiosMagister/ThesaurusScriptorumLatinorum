import { writeFile } from 'node:fs/promises';
import { test, expect } from './isolated-bank.mjs';
import { expectSavedExamRevision } from './exam-save-assertions.mjs';

// Measure the actual native History dialog in each theme. The print iframe
// may scroll horizontally to preserve the paper format, but its parent and
// the accessible close action must fit the viewport.
async function expectHistoryDialogGeometry(page,dialog) {
  const root=page.locator('html');
  const original=await root.getAttribute('data-theme');
  try{
    for(const theme of ['light','dark','oled']){
      await root.evaluate((el,value)=>{el.dataset.theme=value;},theme);
      const measured=await dialog.evaluate(el=>{
        const r=el.getBoundingClientRect();
        const close=[...el.querySelectorAll('button')].find(button=>button.textContent.trim()==='Cerrar').getBoundingClientRect();
        return {overflow:el.scrollWidth-el.clientWidth,left:r.left,right:r.right,width:innerWidth,
          top:r.top,bottom:r.bottom,height:innerHeight,closeBottom:close.bottom,closeTop:close.top,
          buttonHeight:close.height,touch:matchMedia('(pointer:coarse)').matches};
      });
      expect(measured.overflow).toBeLessThanOrEqual(1);
      expect(measured.left).toBeGreaterThanOrEqual(-1);
      expect(measured.right).toBeLessThanOrEqual(measured.width+1);
      expect(measured.top).toBeGreaterThanOrEqual(-1);
      expect(measured.bottom).toBeLessThanOrEqual(measured.height+1);
      expect(measured.closeTop).toBeGreaterThanOrEqual(measured.top-1);
      expect(measured.closeBottom).toBeLessThanOrEqual(measured.bottom+1);
      expect(measured.buttonHeight).toBeGreaterThanOrEqual(measured.touch?43:35);
    }
  }finally{
    await root.evaluate((el,value)=>{if(value===null)delete el.dataset.theme;else el.dataset.theme=value;},original);
  }
}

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
      saved: await M.persistNow()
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

  const broken = JSON.parse(saved);
  // Mutating just the Latin leaves the old syntactic anchor inconsistent.
  // Such a file must not replace the active document.
  broken.textoB.texto = 'Hannibal venit.';
  await body.evaluate((_, saved) => { window.api.openFile = async () => ({ text: saved }); }, JSON.stringify(broken));
  await toolbar('#btnOpen');
  await expect(frame.locator('.toast')).toContainText('No se pudo abrir el examen');
  await expect(field).toHaveValue(passages[1].text);
  // Use the same projection as the editor's input handler, without changing
  // the live document or triggering the reuse confirmation while importing.
  const draft = await field.evaluate(() => {
    const next = structuredClone(M.S);
    const B = next.textoB;
    M.atlLatinContext.conservativeExamFormatting(B, 'Hannibal venit.');
    B.texto = 'Hannibal venit.';
    delete B.atlContextPending;
    return next;
  });
  expect(draft.textoB.texto).toBe('Hannibal venit.');
  expect(draft.textoB.textAnalyzed).toBe(passages[1].text);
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


test('la sintaxis conserva las ligaduras visibles de A y B sin cambiar sus anclajes', async ({page}) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame=page.frameLocator('#panel-examinator iframe'),root=frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready','true');
  const data=await root.evaluate(async()=>{
    const source='Caesar adest. Caesar proelium poetae narravit.';
    const selected='Caesar proelium poetae narravit.';
    const S=structuredClone(M.S);
    const tokens=[...source.matchAll(/\p{L}+/gu)].map((m,i)=>({i,s:m.index,e:m.index+m[0].length,w:m[0],
      lig:({Caesar:'Cæsar',proelium:'prœlium',poetae:'poetæ'})[m[0]]??m[0]}));
    const start=source.lastIndexOf(selected);
    Object.assign(S,{texto:source,textAnalyzed:source,tokens,subr:[],
      atlSyntax:{startUtf16:start,endUtf16:source.length,exact:selected}});
    S.textoB=structuredClone(S);
    // In B the teacher has chosen to retain the literal ae of the selected Caesar.
    S.textoB.atlSpelling=[{startUtf16:start,endUtf16:start+6,exact:'Caesar'}];
    const before=JSON.stringify(S);
    const html=new DOMParser().parseFromString(M.Exam.html(S),'text/html');
    const printed=new DOMParser().parseFromString(M.Exam.printDoc(S),'text/html');
    const encoded=await M.Exam.docx(S);
    const zip=await window.JSZip.loadAsync(encoded,{base64:true});
    const doc=new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'),'application/xml');
    const stale={...S,textAnalyzed:'Texto anterior'};
    const invalid={...S,atlSyntax:{...S.atlSyntax,exact:'anclaje incorrecto'}};
    // An editorial underline inside a token splits the same word in the
    // main projection; the syntax projection must use the same boundaries.
    const split={...S,subr:[{cat:'editorial',toks:[],anchor:{startUtf16:start+1,endUtf16:start+2,exact:'a'}}]};
    return {main:[...html.querySelectorAll('.txt')].map(e=>e.textContent),
      syntax:[...html.querySelectorAll('.syntaxSentence')].map(e=>e.textContent),
      printed:[...printed.querySelectorAll('.syntaxSentence')].map(e=>e.textContent),
      word:[...doc.getElementsByTagName('w:p')].map(p=>p.textContent).filter(t=>/^[AB]\. (?:Cæsar|Caesar)/u.test(t)),
      stale:M.Exam.syntaxText(stale),invalid:M.Exam.syntaxText(invalid),split:M.Exam.syntaxText(split),
      splitMain:M.Exam.textRuns(split).map(r=>r.t).join(''),unchanged:JSON.stringify(S)===before};
  });
  const expected=['A. Cæsar prœlium poetæ narravit.','B. Caesar prœlium poetæ narravit.'];
  expect(data.main).toEqual(['Cæsar adest. Cæsar prœlium poetæ narravit.','Cæsar adest. Caesar prœlium poetæ narravit.']);
  expect(data.syntax).toEqual(expected);
  expect(data.printed).toEqual(expected);
  expect(data.word).toEqual(expected);
  expect(data.stale).toBe('Caesar proelium poetae narravit.');
  expect(data.invalid).toBe('');
  expect(data.split).toBe('Caesar prœlium poetæ narravit.');
  expect(data.splitMain.endsWith(data.split)).toBe(true);
  expect(data.unchanged).toBe(true);
});


test('la separación entre el filete inferior y el latín no depende del interlineado de A y B', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const root = frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true');
  const result = await root.evaluate(async () => {
    const state = structuredClone(M.S);
    const text = 'Caesar in Galliam venit. Romani pontem fecerunt. Milites ad castra pervenerunt. Dux copias reduxit.';
    Object.assign(state, { titulo: 'Título A', texto: text, textoB: { titulo: 'Título B', texto: text, tokens: [], subr: [], vocabItems: [] },
      tamano: 11, tokens: [], subr: [], vocabItems: [], literatura: { texto: '' } });
    // The print DOM shares the preview CSS. Measure text range geometry, not
    // the paragraph box, whose leading intentionally changes with line height.
    const sample = document.createElement('div');
    sample.style.cssText = 'position:fixed;left:-10000px;top:0;width:400px;visibility:hidden';
    document.body.append(sample);
    const values = [];
    try {
      for (const pt of [18, 30, 48]) {
        state.interlineadoPuntos = pt;
        sample.innerHTML = '<style>' + M.Exam.pageCss(state) + '</style>' + M.Exam.html(state);
        const texts = [...sample.querySelectorAll('.txt')];
        const distances = texts.map(el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const line = range.getClientRects()[0];
          return line.top - el.previousElementSibling.getBoundingClientRect().bottom;
        });
        const encoded = await M.Exam.docx(state);
        const zip = await window.JSZip.loadAsync(encoded, { base64: true });
        const xml = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
        const paragraphs = [...xml.getElementsByTagName('w:p')].filter(el => el.textContent === text);
        values.push({ pt, distances, word: paragraphs.map(el => {
          const spacing = el.getElementsByTagName('w:spacing')[0];
          return [spacing.getAttribute('w:before'), spacing.getAttribute('w:line'), spacing.getAttribute('w:lineRule'),
            Number(el.getElementsByTagName('w:position')[0]?.getAttribute('w:val') || 0)];
        }) });
      }
      delete state.interlineadoPuntos;
      state.interlineado = 3;
      const encoded = await M.Exam.docx(state);
      const zip = await window.JSZip.loadAsync(encoded, { base64: true });
      const xml = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
      return { values, legacy: [...xml.getElementsByTagName('w:p')].filter(el => el.textContent === text)
        .map(el => el.getElementsByTagName('w:spacing')[0].getAttribute('w:line')) };
    } finally { sample.remove(); }
  });
  const first = result.values[0].distances[0];
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThan(14);
  let previousRaise = -1;
  for (const { pt, distances, word } of result.values) {
    expect(distances).toHaveLength(2);
    for (const distance of distances) expect(Math.abs(distance - first)).toBeLessThan(2);
    expect(word).toHaveLength(2);
    for (const [before, line, rule, raise] of word) {
      expect([before, line, rule]).toEqual(['80', String(pt * 20), 'exact']);
      expect(raise).toBeGreaterThan(previousRaise);
    }
    previousRaise = word[0][3];
  }
  expect(result.legacy).toEqual(['660', '660']);
});

test('retirar archivos sin registro docente conserva los exámenes completos y elimina las referencias de uso', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#historial');
  await expect(page.getByRole('tab', { name: 'Historial', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.evaluate(async () => {
    const { recordExam, notifyUsageChange } = await import('./modulos/shared/text-usage.js');
    const { openLocalDatabase } = await import('./recovery-history.js');
    await recordExam('history-local', 'Archivo local A/B', {
      titulo: 'Archivo local A/B', texto: 'Caesar venit.', textoB: { texto: 'Roma ardet.' }, extra: 'Documento íntegro'
    });
    await recordExam('history-other', 'Archivo no seleccionado', { texto: 'Milites pugnant.' });
    const db = await openLocalDatabase('atl-v1:exam-archive', db => db.createObjectStore('exams', { keyPath: 'id' }), 'Archivo bloqueado.');
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('exams', 'readwrite');
        tx.oncomplete = resolve; tx.onabort = () => reject(tx.error);
        tx.objectStore('exams').put({ id: 'history-remote', title: 'Referencia de otro dispositivo',
          usageOnly: true, snapshot: { documento: 'repaso', texto: 'Hostes fugiunt.' } });
      });
    } finally { db.close(); }
    notifyUsageChange();
  });
  const local = page.locator('.history-card[data-archive-id="history-local"]');
  const remote = page.locator('.history-card[data-archive-id="history-remote"]');
  const other = page.locator('.history-card[data-archive-id="history-other"]');
  await expect(local).toContainText('Sin registro docente');
  await expect(local.locator('.history-passages li')).toHaveCount(2);
  await expect(local.getByRole('button', { name: 'Abrir documento guardado' })).toBeVisible();
  await expect(remote).toBeVisible();
  await expect(remote.getByRole('button', { name: 'Abrir documento guardado' })).toHaveCount(0);
  const withdraw = local.getByRole('button', { name: 'Quitar del historial', exact: true });
  page.once('dialog', dialog => dialog.dismiss());
  await withdraw.click();
  await expect(local).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await withdraw.click();
  await expect(local).toHaveCount(0);
  page.once('dialog', dialog => dialog.accept());
  await remote.getByRole('button', { name: 'Quitar del historial', exact: true }).click();
  await expect(remote).toHaveCount(0);
  await expect(other).toBeVisible();

  await page.reload();
  await expect(other).toBeVisible();
  await expect(local).toHaveCount(0);
  await expect(remote).toHaveCount(0);
  const localFiles=page.locator('.history-local-files');
  await expect(localFiles).toBeVisible();
  await localFiles.locator('summary').click();
  const recovered=localFiles.locator('li').filter({hasText:'Archivo local A/B'});
  await expect(recovered.getByRole('button',{name:'1 versión…',exact:true})).toBeVisible();
  await expect(localFiles).not.toContainText('Referencia de otro dispositivo');
  const state = await page.evaluate(async () => {
    const { savedExam, loadArchivedExamUsages, loadUsageIndex, recordExam, removeArchivedExamUsage } = await import('./modulos/shared/text-usage.js');
    const { readSyncData } = await import('./backup-store.js');
    const saved = await savedExam('history-local');
    const archives = await loadArchivedExamUsages();
    const indexed = await loadUsageIndex();
    const synced = await readSyncData();
    const stale = archives.find(row => row.id === 'history-other');
    await recordExam('history-other', stale.title, { texto: 'Milites redeunt.' });
    let conflict = false;
    try { await removeArchivedExamUsage(stale); } catch { conflict = true; }
    return { saved, archives: archives.map(row => row.id),
      indexed: indexed.filter(row => row.document.type === 'examen' || row.document.editor === 'examinator').map(row => row.document.id),
      synced: synced.data.usages.map(([id]) => id), conflict,
      other: await savedExam('history-other') };
  });
  expect(state.saved).toEqual({ titulo: 'Archivo local A/B', texto: 'Caesar venit.', textoB: { texto: 'Roma ardet.' }, extra: 'Documento íntegro' });
  expect(state.archives).toEqual(['history-other']);
  expect(state.indexed).toEqual(['history-other']);
  expect(state.synced).toEqual(['history-other']);
  expect(state.conflict).toBe(true);
  expect(state.other).toEqual({ texto: 'Milites redeunt.' });
});

test('el selector real admite .examen y .json de repaso sin filtrar tipos desconocidos en iPadOS', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const root = frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true');
  const saved = await root.evaluate(() => ({
    ...M.newExam(), examinator: 1, documento: 'repaso', tipo: 'Texto de repaso',
    titulo: 'Ficha de repaso', texto: 'Caesar venit.', textAnalyzed: 'Caesar venit.',
    atlArchiveId: 'regression-file-picker-review'
  }));
  async function importFile(name, mimeType, content) {
    const open = frame.locator('#btnOpen');
    if (!await open.isVisible()) await frame.getByRole('button', { name: 'Abrir menú de acciones' }).click();
    const pending = page.waitForEvent('filechooser');
    await open.click();
    const chooser = await pending;
    // The native Files sheet is not emulated by Playwright; this checks its
    // actual input contract rather than replacing window.api.openFile.
    expect(await chooser.element().getAttribute('accept')).toBeNull();
    await chooser.setFiles({ name, mimeType, buffer: Buffer.from(content) });
  }
  await importFile('repaso.examen', 'application/octet-stream', JSON.stringify(saved));
  await expect(frame.locator('textarea[data-k="texto"]')).toHaveValue(saved.texto);
  await expect.poll(() => root.evaluate(() => [M.S.documento, M.S.titulo])).toEqual(['repaso', saved.titulo]);
  await expect(frame.getByText('Examen abierto.', { exact: true })).toBeVisible();
  await importFile('repaso.json', 'application/json', JSON.stringify({ ...saved, titulo: 'Ficha JSON' }));
  await expect.poll(() => root.evaluate(() => [M.S.documento, M.S.titulo])).toEqual(['repaso', 'Ficha JSON']);
  await expect.poll(() => root.evaluate(() => M.atlReusePending())).toBe(false);
  await importFile('archivo-ajeno.txt', 'text/plain', 'Esto no es un examen.');
  await expect(frame.locator('.toast')).toContainText('No se pudo abrir el examen');
  await expect.poll(() => root.evaluate(() => [M.S.documento, M.S.titulo, M.S.texto]))
    .toEqual(['repaso', 'Ficha JSON', saved.texto]);
});


test('abrir archivos antiguos no sobrescribe el historial y una referencia distinta no abre la copia local', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#historial');
  await expect(page.getByRole('tab', { name: 'Historial', exact: true })).toHaveAttribute('aria-selected', 'true');
  const result = await page.evaluate(async () => {
    const { recordExam, importArchivedExam, savedExam, loadArchivedExamUsages, removeArchivedExamUsage,
      loadUsageIndex, isRecordedUse } = await import('./modulos/shared/text-usage.js');
    const { openLocalDatabase } = await import('./recovery-history.js');
    const newest = { titulo:'Archivo', documento:'final', texto:'Caesar venit.', textoB:{texto:'Roma ardet.'} };
    const older = { ...newest, textoB:{texto:'Roma manet.'} };
    await recordExam('versioned', 'Archivo', newest);
    const imported = await importArchivedExam('versioned', 'Archivo', older);
    const retained = await savedExam('versioned');
    const original = (await loadArchivedExamUsages()).find(row=>row.id==='versioned');
    await removeArchivedExamUsage(original);
    const reopened = await importArchivedExam('versioned', 'Archivo', older);
    const hidden = !(await loadArchivedExamUsages()).some(row=>row.id==='versioned');
    await recordExam('remote-difference','Archivo',newest);
    const db = await openLocalDatabase('atl-v1:exam-archive', db=>db.createObjectStore('exams',{keyPath:'id'}),'Archivo bloqueado.');
    try {
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('exams','readwrite');
        tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
        tx.objectStore('exams').put({id:'remote-difference',title:'Archivo',snapshot:newest,usage:older});
      });
    } finally {db.close();}
    const entries = (await loadUsageIndex()).filter(row=>row.document.id==='remote-difference');
    const doc = entries[0].document;
    const exact = await savedExam('remote-difference', doc.archiveSignature);
    return {imported,retained,reopened,hidden,mismatch:doc.archiveMismatch,usageOnly:doc.usageOnly,
      exact: exact ?? null,confirmed:entries.some(isRecordedUse),
      held:isRecordedUse({document:{type:'examen',status:'held'}})};
  });
  expect(result).toEqual({imported:'preserved',retained:{titulo:'Archivo',documento:'final',texto:'Caesar venit.',textoB:{texto:'Roma ardet.'}},
    reopened:'preserved',hidden:true,mismatch:true,usageOnly:true,exact:null,confirmed:false,held:true});
});

test('Examinator no sobrescribe el guardado de otra ventana al ocultarse ni al editar una sesión obsoleta', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const root = frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready','true');
  const result = await root.evaluate(async () => {
    M.S.titulo='Original';
    const initial=await M.persistNow();
    const newer={...M.S,titulo:'Guardado externo'};
    localStorage.setItem('atl-v1:examinator.current',JSON.stringify(newer));
    const clean=await M.persistNow();
    const afterClean=JSON.parse(localStorage.getItem('atl-v1:examinator.current')).titulo;
    M.S.titulo='Edición obsoleta';
    const dirty=await M.persistNow();
    const afterDirty=JSON.parse(localStorage.getItem('atl-v1:examinator.current')).titulo;
    return {initial,clean,afterClean,dirty,afterDirty,local:M.S.titulo};
  });
  expect(result).toEqual({initial:true,clean:true,afterClean:'Guardado externo',dirty:false,afterDirty:'Guardado externo',local:'Edición obsoleta'});
});


test('dos ventanas que parten del mismo borrador tienen un único guardado ganador', async ({page, context}) => {
  const url = '/ThesaurusScriptorumLatinorum/#examinator';
  await page.goto(url);
  const a = page.frameLocator('#panel-examinator iframe').locator('html');
  await expect(a).toHaveAttribute('data-atl-exam-ready', 'true');
  await a.evaluate(async () => { M.S.titulo = 'Borrador común'; await M.persistNow(); });
  const second = await context.newPage();
  try {
    await second.goto(url);
    const b = second.frameLocator('#panel-examinator iframe').locator('html');
    await expect(b).toHaveAttribute('data-atl-exam-ready', 'true');
    const attempts = [[a, 'Ventana A'], [b, 'Ventana B']];
    const results = await Promise.all(attempts.map(([frame, title]) => frame.evaluate(async (_, title) => {
      M.S.titulo = title;
      return { title, saved: await M.persistNow(), displayed: M.S.titulo };
    }, title)));
    expect(results.filter(result => result.saved)).toHaveLength(1);
    expect(results.map(result => result.displayed)).toEqual(['Ventana A', 'Ventana B']);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('atl-v1:examinator.current')).titulo);
    expect(stored).toBe(results.find(result => result.saved).title);
  } finally { await second.close(); }
});

test('una importación con candidatos morfológicos dañados conserva el examen abierto', async ({page})=>{
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame=page.frameLocator('#panel-examinator iframe'), root=frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready','true');
  await root.evaluate(async ()=>{
    M.S.titulo='Documento intacto';
    await M.persistNow();
    const broken={...M.newExam(),examinator:1,titulo:'No debe abrirse',texto:'Roma',textAnalyzed:'Roma',
      tokens:[{i:0,s:0,e:4,w:'Roma',cands:[null],sel:null}]};
    window.api.openFile=async()=>({text:JSON.stringify(broken)});
  });
  const open=frame.locator('#btnOpen');
  if(!await open.isVisible())await frame.getByRole('button',{name:'Abrir menú de acciones'}).click();
  await open.click();
  await expect(frame.locator('.toast')).toContainText('No se pudo abrir el examen');
  expect(await root.evaluate(()=>M.S.titulo)).toBe('Documento intacto');
});

test('el historial conserva los registros válidos aunque otro registro esté dañado',async({page})=>{
  await page.goto('/ThesaurusScriptorumLatinorum/#historial');
  await expect(page.getByRole('tab',{name:'Historial',exact:true})).toHaveAttribute('aria-selected','true');
  await page.evaluate(()=>{
    const key='atl-v1:docente:exam:valid-recovery';
    localStorage.setItem(key,JSON.stringify({title:'Registro legible',year:'2026-2027',level:'latin-ii',
      evaluation:'1',type:'partial',status:'held',date:'2026-12-01',recordedAt:'2026-12-01T10:00:00.000Z',
      documentId:'valid-recovery',passages:[{latin:'Roma ardet.'}]}));
    localStorage.setItem('atl-v1:docente:exam:invalid-recovery','{bad');
  });
  await page.reload();
  await expect(page.locator('.history-card[data-record-key="atl-v1:docente:exam:valid-recovery"]')).toContainText('Registro legible');
  await expect(page.getByRole('button',{name:'Descargar registros dañados'})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('atl-v1:docente:exam:invalid-recovery'))).toBe('{bad');
});

test('las cantidades de B se actualizan aunque el docente vuelva a A antes de la respuesta',async({page})=>{
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame=page.frameLocator('#panel-examinator iframe'),root=frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready','true');
  await root.evaluate(()=>{
    const a=M.newExam();
    a.texto=a.textAnalyzed='Roma';
    a.vocabItems=[{lid:11,head:'A original',trad:'A',on:true}];
    a.textoB={titulo:'B',texto:'Caesar',textAnalyzed:'Caesar',tokens:[],subr:[],vocabItems:[
      {lid:12,head:'B original',trad:'B',on:true},{lid:13,head:'Manual',trad:'M',eHead:true,on:true}
    ],qty:'modelo',vocMode:'elegir',prev:[]};
    M.loadExam(a);
    const real=M.vocabEntries;
    M.vocabEntries=(args,tokens,...rest)=>new Promise(resolve=>{
      window.releaseQuantity=()=>{M.vocabEntries=real;resolve([{lid:12,head:'B actualizado'}]);};
      window.quantityTokensAreB=tokens===a.textoB.tokens;
    });
  });
  await frame.getByRole('button',{name:'Texto B',exact:true}).click();
  await frame.locator('.qty').selectOption('largas');
  await expect.poll(()=>root.evaluate(()=>typeof window.releaseQuantity)).toBe('function');
  await frame.getByRole('button',{name:'Texto A',exact:true}).click();
  await root.evaluate(()=>window.releaseQuantity());
  await expect.poll(()=>root.evaluate(()=>M.S.textoB.vocabItems.map(v=>v.head))).toEqual(['B actualizado','Manual']);
  expect(await root.evaluate(()=>[M.S.vocabItems[0].head,window.quantityTokensAreB])).toEqual(['A original',true]);
});

test('dos guardados simultáneos de la misma revisión de archivo no pueden sobrescribirse',async({page})=>{
  await page.goto('/ThesaurusScriptorumLatinorum/#historial');
  const result=await page.evaluate(async()=>{
    const {recordExamRevision,savedExam,savedExamVersions}=await import('./modulos/shared/text-usage.js');
    const id='revision-concurrente',first=crypto.randomUUID();
    const initial={texto:'Roma',atlArchiveId:id,atlArchiveRevision:first};
    await recordExamRevision(id,'Original',initial,null);
    const proposed=['Caesar','Cicero'].map(texto=>({...initial,texto,atlArchiveRevision:crypto.randomUUID()}));
    const results=await Promise.allSettled(proposed.map(snapshot=>recordExamRevision(id,'Original',snapshot,first)));
    const winner=await savedExam(id);
    return {results:results.map(r=>r.status==='fulfilled'?'saved':r.reason.name),winner:winner.texto,
      versions:(await savedExamVersions(id)).map(entry=>entry.snapshot.texto)};
  });
  expect(result.results.sort()).toEqual(['ExamArchiveConflict','saved']);
  expect(['Caesar','Cicero']).toContain(result.winner);
  expect(result.versions).toEqual([result.winner,'Roma']);
});

test('la recuperación de la copia automática dañada verifica el original antes de sustituirla',async({page})=>{
  await page.goto('/ThesaurusScriptorumLatinorum/#historial');
  await page.evaluate(()=>localStorage.setItem('atl-v1:examinator.current','{broken-current'));
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const root=page.frameLocator('#panel-examinator iframe').locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready','true');
  const originals=await page.evaluate(async()=>{
    const {readDamagedTeacherOriginals}=await import('./recovery-history.js');
    return (await readDamagedTeacherOriginals()).map(({key,raw})=>[key,raw]);
  });
  expect(originals).toContainEqual(['atl-v1:examinator.current','{broken-current']);
  expect(await root.evaluate(()=>M.S.texto)).toBe('');
});
test('Historial duplica un examen completo con identificador independiente', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const root = frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true', { timeout: 20000 });
  const original = await root.evaluate(async () => {
    const [{ recordExamRevision }, { span }] = await Promise.all([
      import('../shared/text-usage.js'), import('../shared/latin-context-edit.js')
    ]);
    const A = 'Caesar castra posuit.', B = 'Hannibal copias Romam duxit.';
    const snapshot = { ...structuredClone(M.S), titulo: 'Original histórico', refAutor: 'César',
      texto: A, textAnalyzed: A, tokens: [], subr: [{ cat: 'editorial', toks: [], anchor: span(A, { start: 0, end: 6 }) }],
      textoB: { texto: B, refAutor: 'Livio', textAnalyzed: B, tokens: [], subr: [], prev: [], qty: 'modelo', vocMode: 'elegir',
        vocabItems: [{ manual: true, on: true, head: 'copia', trad: 'tropas' }], atlSyntax: span(B, { start: 0, end: B.length }) },
      atlArchiveId: 'original-duplicable', atlArchiveRevision: crypto.randomUUID() };
    await recordExamRevision(snapshot.atlArchiveId, snapshot.titulo, snapshot, null);
    const { putTeacherRecord } = await import('../../teacher-records.js');
    const recordedAt = '2026-12-11T12:00:00.000Z';
    putTeacherRecord('atl-v1:docente:exam:original-b', { title: 'Realización de B', documentId: snapshot.atlArchiveId,
      date: '2026-12-11', year: '2026-2027', level: 'latin-ii', evaluation: '1', recordedAt,
      type: 'final', status: 'held', passages: [{ latin: B, position: 'Texto B' }] });
    putTeacherRecord('atl-v1:docente:notebook:original-empty', { title: 'Registro antiguo sin pasajes',
      documentId: snapshot.atlArchiveId, recordedAt, year: '', level: '', evaluation: '',
      purpose: 'repaso', status: 'delivered', passages: [] });
    return snapshot;
  });
  await page.getByRole('tab', { name: 'Historial' }).click();
  const panel = page.locator('#panel-historial');
  const group = panel.locator('.history-document[data-document-id="original-duplicable"]');
  await expect(group.getByRole('heading', { name: original.titulo, exact: true })).toBeVisible({ timeout: 15000 });
  await expect(group.locator(':scope > details > summary')).toHaveText('Ver registros (3)');
  await expect(group.locator('.history-card')).toHaveCount(0);
  const state = panel.getByRole('combobox', { name: 'Estado', exact: true });
  await state.selectOption('pending');
  await expect(panel.locator('.history-card[data-archive-id="original-duplicable"]')).toBeVisible();
  await expect(group).toHaveCount(0);
  await state.selectOption('used');
  await expect(group.locator(':scope > details > summary')).toHaveText('Ver registros (2)');
  await state.selectOption('');
  await expect(group.locator(':scope > details > summary')).toHaveText('Ver registros (3)');
  await group.getByRole('button', { name: '1 versión…', exact: true }).click();
  const versions = page.getByRole('dialog',{name:'Versiones del documento'});
  await expect(versions).toContainText('Versiones del documento');
  await expect(versions.getByRole('combobox', {name:'Documento guardado'})).toHaveCount(0);
  await expect(versions.getByRole('checkbox', {name:'Mostrar exámenes realizados y repasos entregados'})).toHaveCount(0);
  await expect(versions.locator('.atl-version-preview')).toContainText(original.textoB.texto);
  await expect(page.getByRole('tab',{name:'Historial'})).toHaveAttribute('aria-selected','true');
  await versions.getByRole('button',{name:'Cerrar',exact:true}).click();
  await group.locator(':scope > details > summary').click();
  await expect(group.locator('.history-card')).toHaveCount(3);
  page.on('dialog', async dialog => { await dialog.accept(); });
  const duplicate = 'Duplicar como borrador';
  const incomplete = page.locator('.history-card').filter({ has: page.getByRole('heading', { name: 'Registro antiguo sin pasajes' }) });
  await expect(incomplete).toBeVisible();
  await expect(incomplete.getByRole('button', { name: duplicate })).toHaveCount(0);
  const usedB = page.locator('.history-card').filter({ has: page.getByRole('heading', { name: 'Realización de B' }) });
  await usedB.getByRole('button',{name:'Ver examen realizado',exact:true}).click();
  const legacyView=page.getByRole('dialog',{name:'Entrega registrada'});
  await expect(legacyView.getByRole('status')).toContainText('sin una revisión completa identificada');
  await expect(legacyView.locator('.history-exact')).toHaveText([original.textoB.texto]);
  await expect(legacyView.locator('iframe')).toHaveCount(0);
  await legacyView.getByRole('button',{name:'Cerrar',exact:true}).click();
  await usedB.getByRole('button', { name: duplicate }).click();
  await expect(frame.locator('textarea[data-k="texto"]')).toHaveValue(original.texto);
  const draft = await root.evaluate(() => structuredClone(M.S));
  expect(draft.atlArchiveId).toBeTruthy();
  expect(draft.atlArchiveId).not.toBe(original.atlArchiveId);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('atl-v1:examinator.current'))?.atlArchiveId))
    .toBe(draft.atlArchiveId);
  expect(draft.atlArchiveRevision).toBeUndefined();
  expect(draft.subr).toEqual(original.subr);
  expect(draft.textoB).toEqual(original.textoB);
  await frame.getByRole('button',{name:'Comparar A y B',exact:true}).click();
  const comparison=frame.locator('.modal:has(.atl-passage-comparison)');
  await expect(comparison.locator('.atl-comparison-latin')).toHaveText([original.texto,original.textoB.texto]);
  await comparison.getByRole('button',{name:'Cerrar',exact:true}).click();
  await frame.locator('[data-k="titulo"]').fill('Borrador derivado');
  await root.evaluate(async () => { await M.persistNow(); });
  await page.reload();
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true', { timeout: 20000 });
  await expect(frame.locator('[data-k="titulo"]')).toHaveValue('Borrador derivado');
  expect(await root.evaluate(async (_, id) => (await import('../shared/text-usage.js')).savedExam(id), original.atlArchiveId))
    .toEqual(original);
});

test('los perfiles de formato conservan A y B, el léxico y las preguntas, y sobreviven a la recarga',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
 const frame=page.frameLocator('#panel-examinator iframe'), root=frame.locator('html');
 await expect(root).toHaveAttribute('data-atl-exam-ready','true');
 const fields=['fuente','tamano','interlineado','interlineadoPuntos','espacioVocabularioPuntos','espacioPreguntas','hueco'];
 const original=await root.evaluate((_,fields)=>{
  const A=M.S;
  Object.assign(A,{titulo:'Perfil A',texto:'Gallia est.',textAnalyzed:'Gallia est.',tokens:[],subr:[],
   vocabItems:[{manual:true,on:true,head:'Gallia, -ae',trad:'Galia'}],pref:['anteponer'],
   textoB:{titulo:'Perfil B',texto:'Roma ardet.',textAnalyzed:'Roma ardet.',tokens:[],subr:[],
    vocabItems:[{manual:true,on:true,head:'Roma, -ae',trad:'Roma'}],prev:[],evol:[],pref:[],latin:[],qty:'modelo',vocMode:'elegir'},
   fuente:'Palatino Linotype',tamano:10.5,interlineado:3,interlineadoPuntos:31.5,
   espacioVocabularioPuntos:0,espacioPreguntas:0.6,hueco:2.2});
  const content=Object.fromEntries(Object.entries(A).filter(([k])=>!fields.includes(k)));
  return {format:Object.fromEntries(fields.map(k=>[k,A[k]])),content:JSON.parse(JSON.stringify(content)),
   defaults:fields.map(k=>M.store.get(k,null))};
 },fields);
 async function settings(){
  const control=frame.locator('#btnSettings');
  if(!await control.isVisible())await frame.getByRole('button',{name:'Abrir menú de acciones'}).click();
  await control.click();
  const profiles=frame.locator('.atl-format-profiles');
  await profiles.locator('summary').click();
  await expect(profiles.getByRole('button',{name:'Guardar formato actual',exact:true})).toBeEnabled();
  return profiles;
 }
 let profiles=await settings();
 await profiles.getByRole('textbox',{name:'Nombre del perfil'}).fill('Examen espacioso');
 await profiles.getByRole('button',{name:'Guardar formato actual',exact:true}).click();
 await expect(profiles.getByRole('status')).toHaveText('Perfil guardado.');
 const id=await profiles.getByRole('combobox',{name:'Perfil guardado'}).inputValue();
 expect(id).toMatch(/^atl-v1:docente:format:/u);
 await frame.locator('.modal .mf').getByRole('button',{name:'Cerrar',exact:true}).click();
 await root.evaluate(()=>Object.assign(M.S,{fuente:'Georgia',tamano:12,interlineado:2,interlineadoPuntos:null,
   espacioVocabularioPuntos:null,espacioPreguntas:1,hueco:3}));
 profiles=await settings();
 await profiles.getByRole('combobox',{name:'Perfil guardado'}).selectOption(id);
 await profiles.getByRole('button',{name:'Aplicar',exact:true}).click();
 await expect(profiles.getByRole('status')).toHaveText('Perfil aplicado a este examen.');
 const applied=await root.evaluate((_,fields)=>({
   format:Object.fromEntries(fields.map(k=>[k,M.S[k]])),
   content:Object.fromEntries(Object.entries(M.S).filter(([k])=>!fields.includes(k))),
   defaults:fields.map(k=>M.store.get(k,null))
 }),fields);
 expect(applied).toEqual(original);
 await frame.locator('.modal .mf').getByRole('button',{name:'Cerrar',exact:true}).click();
 expect(await root.evaluate(()=>M.persistNow())).toBe(true);
 await page.reload();
 await expect(root).toHaveAttribute('data-atl-exam-ready','true');
 profiles=await settings();
 await profiles.getByRole('combobox',{name:'Perfil guardado'}).selectOption(id);
 await expect(profiles.getByRole('textbox',{name:'Nombre del perfil'})).toHaveValue('Examen espacioso');
 expect(await root.evaluate((_,fields)=>Object.fromEntries(fields.map(k=>[k,M.S[k]])),fields)).toEqual(original.format);
 // Profiles are ordinary independently identified teacher records. Deleting
 // one uses the existing withdrawal mechanism, not a document operation.
 page.once('dialog',dialog=>dialog.accept());
 await profiles.getByRole('button',{name:'Eliminar perfil',exact:true}).click();
 await expect(profiles.getByRole('status')).toHaveText('Perfil eliminado.');
 expect(await root.evaluate((_,id)=>({active:localStorage.getItem(id),withdrawal:JSON.parse(localStorage.getItem('atl-v1:docente-retirado:'+id))}),id))
  .toEqual({active:null,withdrawal:expect.objectContaining({title:'Examen espacioso',format:original.format})});
 expect(await root.evaluate((_,fields)=>Object.fromEntries(fields.map(k=>[k,M.S[k]])),fields)).toEqual(original.format);
});

test('una variante selectiva de B conserva el original histórico y no traslada las referencias de A',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
 const frame=page.frameLocator('#panel-examinator iframe'),root=frame.locator('html');
 await expect(root).toHaveAttribute('data-atl-exam-ready','true');
 const original=await root.evaluate(async()=>{
  const {recordExamRevision}=await import('../shared/text-usage.js');
  const A='Caesar venit.',B='Roma ardet.';
  const snapshot={...structuredClone(M.S),titulo:'Original de variantes',texto:A,textAnalyzed:A,tokens:[],subr:[],
    prev:[{txt:'venit',n:3,i:1,lplain:'venio',rows:[2]},{txt:'manual',n:2}],
    atlSyntax:{startUtf16:0,endUtf16:6,exact:'Caesar'},
    textoB:{titulo:'B independiente',texto:B,textAnalyzed:B,tokens:[],subr:[],prev:[],qty:'modelo',vocMode:'elegir',
     vocabItems:[{manual:true,on:true,head:'Roma',trad:'Roma'}],atlSyntax:{startUtf16:0,endUtf16:4,exact:'Roma'}},
    literatura:{texto:'Liber.',traduccion:'Libro',autor:'',obra:'',cita:'',urn:''},
    atlArchiveId:'selective-variant',atlArchiveRevision:crypto.randomUUID()};
  await recordExamRevision(snapshot.atlArchiveId,snapshot.titulo,snapshot,null);
  return snapshot;
 });
 await page.getByRole('tab',{name:'Historial'}).click();
 const card=page.locator('.history-card').filter({has:page.getByRole('heading',{name:original.titulo,exact:true})});
 await expect(card).toBeVisible();
 await card.getByRole('button',{name:'Comparar A y B',exact:true}).click();
 const comparison=page.getByRole('dialog',{name:'Comparar pasajes'});
 await expect(comparison.locator('.atl-comparison-latin')).toHaveText([original.texto,original.textoB.texto]);
 await comparison.getByRole('button',{name:'Cerrar',exact:true}).click();
 await card.getByRole('button',{name:'Crear variante…',exact:true}).click();
 const modal=frame.locator('.modal:has(.atl-exam-variant)');
 await expect(modal).toBeVisible();
 await modal.getByRole('combobox',{name:'Textos que se conservan'}).selectOption('b');
 await modal.getByRole('checkbox',{name:'Conservar literatura'}).uncheck();
 await modal.getByRole('button',{name:'Crear variante',exact:true}).click();
 await expect(frame.locator('textarea[data-k="texto"]')).toHaveValue(original.textoB.texto);
 const draft=await root.evaluate(()=>structuredClone(M.S));
 expect(draft.atlArchiveId).not.toBe(original.atlArchiveId);
 expect(draft.atlArchiveRevision).toBeUndefined();
 expect(draft.textoB).toBeUndefined();
 expect(draft.atlSyntax).toEqual(original.textoB.atlSyntax);
 expect(draft.vocabItems).toEqual(original.textoB.vocabItems);
 expect(draft.prev).toEqual([{txt:'',n:3,rows:[],lplain:''},{txt:'manual',n:2}]);
 expect(draft.literatura.texto).toBe('');
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('atl-v1:examinator.current'))?.atlArchiveId)).toBe(draft.atlArchiveId);
 expect(await root.evaluate(async(_,id)=>(await import('../shared/text-usage.js')).savedExam(id),original.atlArchiveId)).toEqual(original);
});

test('deshacer y rehacer del borrador separa A y B y protege la revisión',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
 const frame=page.frameLocator('#panel-examinator iframe'),root=frame.locator('html');
 await expect(root).toHaveAttribute('data-atl-exam-ready','true');
 const title=frame.locator('[data-k="titulo"]'),history=frame.locator('.atl-exam-undo');
 const scope=history.getByRole('combobox',{name:'Ámbito de deshacer y rehacer'});
 const undo=history.getByRole('button',{name:'Deshacer',exact:true}),redo=history.getByRole('button',{name:'Rehacer',exact:true});
 await title.fill('Título A original');
 await frame.getByRole('button',{name:'Añadir texto B',exact:true}).click();
 await title.fill('Título B independiente');
 await scope.selectOption('a');
 await expect(undo).toBeEnabled();await undo.click();
 await expect(redo).toBeEnabled();
 expect(await root.evaluate(()=>[M.S.titulo,M.S.textoB.titulo])).toEqual(['','Título B independiente']);
 await redo.click();await expect(undo).toBeEnabled();
 expect(await root.evaluate(()=>[M.S.titulo,M.S.textoB.titulo])).toEqual(['Título A original','Título B independiente']);
 await scope.selectOption('b');
 page.once('dialog',dialog=>dialog.accept());
 await frame.getByRole('button',{name:'Quitar texto B',exact:true}).click();
 await scope.selectOption('b');
 await undo.click();await expect(redo).toBeEnabled();
 expect(await root.evaluate(()=>M.S.textoB.titulo)).toBe('Título B independiente');
 await redo.click();await expect(undo).toBeEnabled();
 expect(await root.evaluate(()=>M.S.textoB)).toBeUndefined();
 await scope.selectOption('a');
 await root.evaluate(()=>{window.realUndoVerify=M.atlVerifyUndoDraft;M.atlVerifyUndoDraft=async()=>false;});
 await undo.click();await expect(undo).toBeEnabled();
 await expect(frame.getByText('El borrador guardado cambió o no pudo verificarse. No se ha aplicado el paso.',{exact:true})).toBeVisible();
 expect(await root.evaluate(()=>M.S.titulo)).toBe('Título A original');
 await root.evaluate(()=>{M.atlVerifyUndoDraft=window.realUndoVerify;M.loadExam(M.newExam());});
 await expect(undo).toBeDisabled();await expect(redo).toBeDisabled();
});
test('el historial de edición espera al análisis y conserva el glosario manual sin regenerarlo al deshacer',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
 const frame=page.frameLocator('#panel-examinator iframe'),root=frame.locator('html');
 await expect(root).toHaveAttribute('data-atl-exam-ready','true');
 const field=frame.locator('textarea[data-k="texto"]'),history=frame.locator('.atl-exam-undo');
 await field.fill('Roma est.');
 await expect.poll(()=>root.evaluate(()=>M.S.textAnalyzed)).toBe('Roma est.');
 await frame.getByRole('button',{name:'Añadir una entrada a mano',exact:true}).click();
 await frame.locator('.new-manual .vh').fill('Roma');
 const manualIndex=await root.evaluate(()=>M.S.vocabItems.findIndex(v=>v.manual));
 await frame.locator('.vrow[data-k="'+manualIndex+'"] .vt').fill('Roma manual');
 const before=await root.evaluate(()=>structuredClone(M.S));
 await root.evaluate(()=>{
  const call=M.call;
  window.undoAnalyses=0;
  M.call=async(method,args)=>{
   if(method==='analyze'){window.undoAnalyses++;await new Promise(resolve=>window.releaseUndoAnalysis=resolve);}
   return call(method,args);
  };
 });
 await field.fill('Roma fuit.');
 await expect(history.getByRole('button',{name:'Deshacer',exact:true})).toBeDisabled();
 await expect.poll(()=>root.evaluate(()=>typeof window.releaseUndoAnalysis)).toBe('function');
 await field.blur();
 await root.evaluate(()=>window.releaseUndoAnalysis());
 await expect.poll(()=>root.evaluate(()=>M.S.textAnalyzed)).toBe('Roma fuit.');
 await expect.poll(()=>root.evaluate(()=>M.atlReusePending())).toBe(false);
 const undo=history.getByRole('button',{name:'Deshacer',exact:true}),redo=history.getByRole('button',{name:'Rehacer',exact:true});
 await expect(undo).toBeEnabled();await undo.click();await expect(redo).toBeEnabled();
 expect(await root.evaluate(()=>({texto:M.S.texto,tokens:M.S.tokens,vocabItems:M.S.vocabItems,subr:M.S.subr})))
   .toEqual({texto:before.texto,tokens:before.tokens,vocabItems:before.vocabItems,subr:before.subr});
 expect(await root.evaluate(()=>window.undoAnalyses)).toBe(1);
 await redo.click();await expect(undo).toBeEnabled();
 await expect(field).toHaveValue('Roma fuit.');
 expect(await root.evaluate(()=>window.undoAnalyses)).toBe(1);
});

test('las versiones archivadas se recuperan como borrador independiente sin publicar usos anteriores',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
 const frame=page.frameLocator('#panel-examinator iframe'),root=frame.locator('html');
 await expect(root).toHaveAttribute('data-atl-exam-ready','true');
 const revisions=await root.evaluate(async()=>{
  const {recordExamRevision}=await import('../shared/text-usage.js');
  const id='version-recovery',first={...structuredClone(M.S),titulo:'Examen con versiones',texto:'Roma est.',textAnalyzed:'Roma est.',
   tokens:[],subr:[],textoB:{titulo:'B original',texto:'Gallia est.',textAnalyzed:'Gallia est.',tokens:[],subr:[],vocabItems:[{manual:true,on:true,head:'Gallia',trad:'Galia'}],prev:[],qty:'modelo',vocMode:'elegir'},
   atlArchiveId:id,atlArchiveRevision:crypto.randomUUID()};
  await recordExamRevision(id,first.titulo,first,null);
  const second={...first,titulo:'Examen revisado de la segunda evaluación: documento con modificaciones y un título especialmente extenso',texto:'Roma fuit.',textAnalyzed:'Roma fuit.',atlArchiveRevision:crypto.randomUUID()};
  await recordExamRevision(id,second.titulo,second,first.atlArchiveRevision);
  return {first,second};
 });
 await expect(frame.locator('#btnExamVersions')).toHaveCount(0);
 await page.getByRole('tab',{name:'Historial'}).click();
 const card=page.locator('.history-card[data-archive-id="version-recovery"]');
 await card.getByRole('button',{name:'2 versiones…',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Versiones del documento'});
 await expect(modal).toContainText('Examen revisado');
 await expect(modal.getByRole('combobox',{name:'Documento guardado'})).toHaveCount(0);
 const version=modal.getByRole('combobox',{name:'Versión',exact:true});
 await expect(version.locator('option')).toHaveCount(2);
 await expect(version.locator('option').first()).toHaveText(/^Actual · \d/u);
 await expect(version.locator('option').nth(1)).toHaveText(/^Anterior 1 · \d/u);
 await expectHistoryDialogGeometry(page,modal);
 await version.selectOption('1');
 await expect(modal.locator('.atl-version-preview')).toContainText('Roma est.');
 await expect.poll(()=>root.evaluate(()=>M.atlVerifyUndoDraft())).toBe(true);
 page.once('dialog',dialog=>dialog.accept());
 await modal.getByRole('button',{name:'Abrir como borrador independiente',exact:true}).click();
 // Observe removal directly: the dialog can disappear between isVisible()
 // and a second locator read, which would then wait for a detached status.
 await expect(modal).toHaveCount(0);
 await expect.poll(()=>root.evaluate(()=>M.atlVerifyUndoDraft())).toBe(true);
 await expect(frame.locator('textarea[data-k="texto"]')).toHaveValue(revisions.first.texto);
 const result=await root.evaluate(async()=>{
  const {savedExamVersions,loadArchivedExamUsages}=await import('../shared/text-usage.js');
  return {draft:structuredClone(M.S),versions:(await savedExamVersions('version-recovery')).map(e=>e.snapshot),
   uses:(await loadArchivedExamUsages()).filter(row=>row.id==='version-recovery')};
 });
 expect(result.draft.atlArchiveId).not.toBe(revisions.first.atlArchiveId);
 expect(result.draft.atlArchiveRevision).toBeUndefined();
 expect(result.draft.textoB.texto).toBe(revisions.first.textoB.texto);
 expect(result.draft.textoB.vocabItems).toEqual(revisions.first.textoB.vocabItems);
 expect(result.versions).toEqual([revisions.second,revisions.first]);
 expect(result.uses).toHaveLength(1);
 expect(result.uses[0].passages[0].latin).toBe(revisions.second.texto);
});

test('Historial separa pendientes de entregas y permite retirar revisiones sin eliminar el uso docente',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
 const frame=page.frameLocator('#panel-examinator iframe'),root=frame.locator('html');
 await expect(root).toHaveAttribute('data-atl-exam-ready','true');
 const before=await root.evaluate(async()=>{
  const {recordExamRevision,savedExam,loadArchivedExamUsages}=await import('../shared/text-usage.js');
  const {putTeacherRecord,teacherKey,readTeacherRecord}=await import('../../teacher-records.js');
  const base={...structuredClone(M.S),titulo:'Examen entregado',texto:'Roma est.',textAnalyzed:'Roma est.',tokens:[],subr:[]};
  const first={...base,atlArchiveId:'version-completed',atlArchiveRevision:crypto.randomUUID()};
  await recordExamRevision(first.atlArchiveId,first.titulo,first,null);
  const second={...first,texto:'Roma fuit.',textAnalyzed:'Roma fuit.',atlArchiveRevision:crypto.randomUUID()};
  await recordExamRevision(second.atlArchiveId,second.titulo,second,first.atlArchiveRevision);
  const pending={...second,titulo:'Examen pendiente',atlArchiveId:'version-pending',atlArchiveRevision:crypto.randomUUID()};
  await recordExamRevision(pending.atlArchiveId,pending.titulo,pending,null);
  const record=teacherKey('exam','version-delivery');
  putTeacherRecord(record,{title:'Examen entregado',documentId:second.atlArchiveId,passages:[{latin:second.texto}],
   year:'2026-2027',level:'latin-ii',evaluation:'1',recordedAt:'2026-12-14T09:00:00.000Z',
   date:'2026-12-14',type:'partial',status:'held',editor:'examinator'});
  return {record:readTeacherRecord(record),snapshot:await savedExam(second.atlArchiveId),uses:await loadArchivedExamUsages(),active:structuredClone(M.S)};
 });
 await page.getByRole('tab',{name:'Historial'}).click();
 const panel=page.locator('#panel-historial'),state=panel.getByRole('combobox',{name:'Estado',exact:true});
 await state.selectOption('pending');
 const completed=panel.locator('[data-record-key="atl-v1:docente:exam:version-delivery"]');
 const pending=panel.locator('.history-card[data-archive-id="version-pending"]');
 await expect(completed).toHaveCount(0);
 await expect(pending.getByRole('button',{name:'1 versión…',exact:true})).toBeVisible();
 await state.selectOption('used');
 await expect(pending).toHaveCount(0);
 await completed.getByRole('button',{name:'2 versiones…',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Versiones del documento'});
 const version=modal.getByRole('combobox',{name:'Versión',exact:true});
 await expect(modal.getByRole('combobox',{name:'Documento guardado'})).toHaveCount(0);
 await expect(version.locator('option')).toHaveCount(2);
 await version.selectOption('1');
 const remove=modal.getByRole('button',{name:'Eliminar versión',exact:true});
 await expect(remove).toBeEnabled();
 page.once('dialog',dialog=>dialog.dismiss());
 await remove.click();
 await expect(version.locator('option')).toHaveCount(2);
 page.once('dialog',dialog=>dialog.accept());
 await remove.click();
 await expect(modal.getByRole('status')).toContainText('Versión eliminada');
 await expect(version.locator('option')).toHaveCount(1);
 await expect(modal.locator('.atl-version-preview')).toContainText('Roma fuit.');
 const removeAll=modal.getByRole('button',{name:'Eliminar del archivo de versiones',exact:true});
 await expect(removeAll).toBeEnabled();
 page.once('dialog',dialog=>dialog.accept());
 await removeAll.click();
 await expect(modal.getByRole('status')).toContainText('Documento retirado');
 await expect(version).toBeDisabled();
 await expect(version.locator('option')).toHaveText(['No hay versiones completas']);
 await expect(modal.getByRole('button',{name:'Abrir como borrador independiente',exact:true})).toBeDisabled();
 await modal.getByRole('button',{name:'Cerrar',exact:true}).click();
 await expect(completed.getByRole('button',{name:/versiones?…/i})).toHaveCount(0);
 await expect(completed.getByRole('button',{name:'Ver examen realizado',exact:true})).toBeVisible();
 await expect(page.getByRole('tab',{name:'Historial'})).toHaveAttribute('aria-selected','true');
 const after=await root.evaluate(async()=>{
  const {savedExam,savedExamVersions,loadArchivedExamUsages,loadExamVersionCatalogue}=await import('../shared/text-usage.js');
  const {teacherKey,readTeacherRecord}=await import('../../teacher-records.js');
  return {record:readTeacherRecord(teacherKey('exam','version-delivery')),snapshot:await savedExam('version-completed'),
   uses:await loadArchivedExamUsages(),active:structuredClone(M.S),retired:await savedExamVersions('version-completed'),
   catalogue:await loadExamVersionCatalogue()};
 });
 expect(after.record).toEqual(before.record);
 expect(after.snapshot).toEqual(before.snapshot);
 expect(after.uses).toEqual(before.uses);
 expect(after.active).toEqual(before.active);
 expect(after.retired).toEqual([]);
 expect(after.catalogue.map(row=>row.id)).toEqual(['version-pending']);
});


test('la entrega fija preguntas y vocabulario completos y se consulta en Historial sin sustituir el borrador', async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
 const frame=page.frameLocator('#panel-examinator iframe'),root=frame.locator('html');
 await expect(root).toHaveAttribute('data-atl-exam-ready','true');
 await root.evaluate(async()=>{
  const text='Roma est.',other='Milites pugnant.';
  const state={...structuredClone(M.S),titulo:'Entrega exacta de la segunda evaluación: revisión del documento utilizado con un título especialmente extenso',documento:'parcial',
    texto:text,textAnalyzed:text,tokens:[],subr:[],vocabItems:[{head:'Roma',trad:'Glosa conservada de A',manual:true,on:true}],vocMode:'elegir',
    textoB:{titulo:'Opción B',texto:other,textAnalyzed:other,tokens:[],subr:[],prev:[],qty:'modelo',vocMode:'elegir',
      vocabItems:[{head:'miles',trad:'Glosa conservada de B',manual:true,on:true}]},
    literatura:{texto:'',traduccion:''}};
  M.loadExam(state);
  await M.persistNow();
 });
 await expect(frame.locator('[data-act="atlMarkUsage"]')).toHaveCount(0);
 if(!await frame.locator('#btnAcademicHistory').isVisible())await frame.locator('#btnMobileMenu').click();
 await frame.locator('#btnAcademicHistory').click();
 const form=frame.locator('.atl-teacher-usage-form');
 await form.getByLabel('Pasajes del registro').selectOption('b');
 await form.getByLabel('Estado',{exact:true}).selectOption('held');
 await form.getByLabel('Nivel educativo').selectOption('latin-ii');
 await form.getByLabel('Evaluación').selectOption('1');
 await frame.getByRole('button',{name:'Guardar registro',exact:true}).click();
 await expect(form).toBeHidden();
 const captured=await root.evaluate(async()=>{
  const {teacherRecordsOf}=await import('../../teacher-records.js');
  const {savedExamDelivery,savedExamVersions,recordExamRevision}=await import('../shared/text-usage.js');
  const [key,record]=teacherRecordsOf('exam')[0];
  const snapshot=await savedExamDelivery(record.documentId,record.deliveryRevision);
  const visible=await savedExamVersions(record.documentId);
  const revised={...structuredClone(M.S),atlArchiveRevision:crypto.randomUUID()};
  revised.vocabItems=[{head:'Roma',trad:'Glosa posterior de A',manual:true,on:true}];
  revised.textoB.vocabItems=[{head:'miles',trad:'Glosa posterior de B',manual:true,on:true}];
  await recordExamRevision(record.documentId,revised.titulo,revised,M.S.atlArchiveRevision??null);
  M.loadExam(revised);
  await M.persistNow();
  return {key,record,snapshot,visible,active:structuredClone(M.S)};
 });
 expect(captured.record.passages).toMatchObject([{position:'Texto B',latin:'Milites pugnant.'}]);
 expect(captured.snapshot.textoB.vocabItems[0].trad).toBe('Glosa conservada de B');
 expect(captured.visible).toEqual([]);
 const history=page.getByRole('tab',{name:'Historial'});
 await history.click();
 const panel=page.locator('#panel-historial');
 await panel.getByRole('combobox',{name:'Estado',exact:true}).selectOption('used');
 const card=panel.locator('[data-record-key="'+captured.key+'"]');
 await card.getByRole('button',{name:'Ver examen realizado',exact:true}).click();
 const viewer=page.getByRole('dialog',{name:'Entrega registrada'});
 await expect(viewer.getByRole('status')).toContainText('Copia completa conservada');
 await expect(viewer).toContainText('Pasajes cuyo uso consta en el registro: Texto B');
 const printed=viewer.frameLocator('iframe').locator('body');
 await expect(printed).toContainText('Glosa conservada de B');
 await expect(printed).not.toContainText('Glosa posterior de B');
 await expectHistoryDialogGeometry(page,viewer);
 await expect(history).toHaveAttribute('aria-selected','true');
 expect(await root.evaluate(()=>structuredClone(M.S))).toEqual(captured.active);
 await viewer.getByRole('button',{name:'Cerrar',exact:true}).click();
 await card.getByRole('button',{name:'Crear variante…',exact:true}).click();
 const variant=frame.locator('.modal:has(.atl-exam-variant)');
 await variant.getByRole('combobox',{name:'Textos que se conservan'}).selectOption('b');
 await variant.getByRole('button',{name:'Crear variante',exact:true}).click();
 await expect(frame.locator('textarea[data-k="texto"]')).toHaveValue('Milites pugnant.');
 const draft=await root.evaluate(()=>structuredClone(M.S));
 expect(draft.atlArchiveId).not.toBe(captured.record.documentId);
 expect(draft.vocabItems[0].trad).toBe('Glosa conservada de B');
});


test('Guardar en iPad ofrece .examen y .json idénticos, con compartición y versión local independiente', async ({page}) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame=page.frameLocator('#panel-examinator iframe');
  const root=frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready','true');
  await root.evaluate(()=>{
    // Reproduce iPadOS with desktop user agent and a share sheet that rejects
    // unknown extensions. Native Files itself is not emulated by Playwright.
    Object.defineProperty(navigator,'platform',{configurable:true,value:'MacIntel'});
    Object.defineProperty(navigator,'maxTouchPoints',{configurable:true,value:5});
    Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>files[0].name.endsWith('.json')});
    Object.defineProperty(navigator,'share',{configurable:true,value:({files})=>{
      const file=files[0];
      window.sharedExam=file.text().then(text=>({name:file.name,text}));
      return Promise.resolve();
    }});
  });
  const title='Guardado de prueba iPad';
  await frame.locator('[data-k="titulo"]').fill(title);
  const save=frame.locator('#btnSave');
  if(!await save.isVisible())await frame.getByRole('button',{name:'Abrir menú de acciones'}).click();
  await save.click();
  const dialog=frame.getByRole('dialog',{name:'Archivo de examen preparado'});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link',{name:'Descargar .examen'})).toBeVisible();
  await expect(dialog.getByRole('link',{name:'Descargar .json'})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Compartir .examen'})).toHaveCount(0);
  // Do not fetch blob URLs: connect-src intentionally forbids them. Exercise
  // both actual download links and read the files saved by the browser instead.
  const {readFile}=await import('node:fs/promises');
  const files=[];
  for(const extension of ['.examen','.json']){
    const link=dialog.getByRole('link',{name:'Descargar '+extension,exact:true});
    const pending=page.waitForEvent('download');
    await link.click();
    const download=await pending;
    expect(await download.failure()).toBeNull();
    expect(download.suggestedFilename()).toBe(await link.getAttribute('download'));
    files.push({name:download.suggestedFilename(),text:await readFile(await download.path(),'utf8')});
    await expect(dialog).toBeVisible();
  }
  expect(files.map(f=>f.name.slice(f.name.lastIndexOf('.')))).toEqual(['.examen','.json']);
  expect(files[0].text).toBe(files[1].text);
  const snapshot=JSON.parse(files[0].text);
  expect(snapshot.titulo).toBe(title);
  await dialog.getByRole('button',{name:'Compartir .json'}).click();
  await expect.poll(()=>root.evaluate(()=>window.sharedExam)).toEqual(files[1]);
  await expect(dialog).toBeVisible();
  await expectSavedExamRevision(root,snapshot);
  await expect(frame.getByText('Examen descargado (archivo .examen).',{exact:true})).toHaveCount(0);
  await dialog.getByRole('button',{name:'Cerrar',exact:true}).click();
  await expect(dialog).toHaveCount(0);
});

test('Guardar en escritorio solicita una descarga .examen real sin confirmar el guardado en disco', async ({page,hasTouch})=>{
  test.skip(hasTouch,'La descarga directa de escritorio se prueba sin emulación táctil.');
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame=page.frameLocator('#panel-examinator iframe');
  await expect(frame.locator('html')).toHaveAttribute('data-atl-exam-ready','true');
  await frame.locator('[data-k="titulo"]').fill('Guardado escritorio');
  const pending=page.waitForEvent('download');
  await frame.locator('#btnSave').click();
  const download=await pending;
  expect(download.suggestedFilename()).toMatch(/\.examen$/);
  expect(await download.failure()).toBeNull();
  const {readFile}=await import('node:fs/promises');
  const snapshot=JSON.parse(await readFile(await download.path(),'utf8'));
  expect(snapshot.titulo).toBe('Guardado escritorio');
  await expectSavedExamRevision(frame.locator('html'),snapshot);
  await expect(frame.getByText('Examen descargado (archivo .examen).',{exact:true})).toHaveCount(0);
});

test('El PDF contiene dentro de la hoja números de dos cifras y letras de subapartado', async ({page}, testInfo) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const root = page.frameLocator('#panel-examinator iframe').locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready', 'true');
  const result = await root.evaluate(async () => {
    await window.atlLoadPdfExporter();
    const doc = new DOMParser().parseFromString(M.Exam.printDoc(M.S), 'text/html');
    const list = doc.querySelector('ol.q');
    list.replaceChildren();
    for (let n = 1; n <= 12; n++) {
      const row = list.appendChild(doc.createElement('li'));
      row.textContent = 'Analiza las palabras subrayadas en el texto.';
      if (n === 10) row.insertAdjacentHTML('beforeend', '<ol class="s"><li>Indica el caso.</li><li>Indica el número.</li></ol>');
    }
    const html = doc.documentElement.outerHTML;
    const pending = window.EXPdf.generate(html);
    // El exportador monta una copia temporal antes de esperar a las fuentes.
    const host = document.querySelector('[data-pdf-export="host"]');
    const paper = host.getBoundingClientRect();
    const markers = [...host.querySelectorAll('ol > li')].map(li => {
      const marker = li.firstElementChild;
      const rect = marker?.getBoundingClientRect();
      const bounds = li.getBoundingClientRect();
      return rect && rect.left >= paper.left && rect.width > 0 &&
        rect.right <= bounds.left + parseFloat(getComputedStyle(li).paddingLeft) + 1 &&
        getComputedStyle(li).listStyleType === 'none' ? marker.textContent : null;
    });
    const blob = await pending;
    const url = await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
    return { markers, pdf: url.split(',')[1], removed: !host.isConnected };
  });
  expect(result.markers).toEqual(['1.', '2.', '3.', '4.', '5.', '6.', '7.', '8.', '9.', '10.', 'a.', 'b.', '11.', '12.']);
  expect(result.removed).toBe(true);
  const bytes = Buffer.from(result.pdf, 'base64');
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  await writeFile(testInfo.outputPath('numeracion.pdf'), bytes);
});
