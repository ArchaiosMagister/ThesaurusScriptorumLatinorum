import { requiredPatch as patch } from './required-patch.mjs';

export function optionEditor(source) {
  const fix = (anchor, replacement) => { source = patch(source, anchor, replacement, 'Opciones A y B de Examinator'); };
  const passageFunctions = /^(  (?:async )?function (?:setLemma|renderTextTools|renderSource|onClick|underlineCat|renderWords|wordMenu|markWord|reviewMark|renderSubr|renderVocab|requantify)\b|  M\.(?:refreshVocab|setTextFromLibrary|refreshFromBank) =)[\s\S]*?(?=^  (?:\S|$))/gm;
  // Cambiar sólo las referencias de las funciones que editan un pasaje.
  source = source.replace(passageFunctions, section => section.replaceAll('M.S', 'M.editPassage()'));
  fix('  let anaSeq = 0;', `  let editingB = false;
  M.editPassage = () => editingB && M.S?.textoB ? M.S.textoB : M.S;
  const belongsToExam = S => S === M.S || S === M.S?.textoB;
  const analyses = new WeakMap();
  const syncBusy = () => $('#busy').classList.toggle('hidden', !analyses.has(M.editPassage()));
  function switchPassage(useB) {
    closePop();
    editingB = useB;
    M.renderEditor();
    syncBusy();
    changed();
  }
  function newOptionB() {
    return { titulo: '', refAutor: '', refObra: '', refCita: '', source: 'own', urn: '',
      texto: '', textAnalyzed: '', tokens: [], subr: [], vocabItems: [],
      qty: M.S.qty, vocMode: 'elegir', prev: [] };
  }`);
  fix('  M.analyzeNow = async function (force) {\n    const S = M.S;', '  M.analyzeNow = async function (force, S = M.editPassage()) {\n    if (!belongsToExam(S)) return;\n    clearTimeout(timers.get(S));');
  fix('    const my = ++anaSeq;', '    const my = Symbol();\n    analyses.set(S, my);');
  fix('my === anaSeq && M.S === S', 'analyses.get(S) === my && belongsToExam(S)');
  fix("    $('#busy').classList.remove('hidden');", '    syncBusy();');
  fix(`      if (current()) $('#busy').classList.add('hidden');
    }
    if (!current()) return;
    renderWords(); renderVocab(); renderSubr(); renderQ4(); changed();`, `      const applied = current();
      if (analyses.get(S) === my) analyses.delete(S);
      syncBusy();
      if (applied) {
        if (S === M.editPassage()) { renderWords(); renderVocab(); renderSubr(); }
        renderQ4();
        changed();
      }
    }`);
  fix('    const candidates = P.prevCandidates(S);', '    if (S === M.S.textoB) return;\n    const candidates = P.prevCandidates(S);');
  fix(`    if (exam.texto !== exam.textAnalyzed) await M.analyzeNow();
    if (M.S !== exam || exam.texto !== exam.textAnalyzed) {`, `    if (exam.textoB && (!exam.texto.trim() || !exam.textoB.texto.trim()))
      throw new Error('Completa los textos A y B o quita el texto B.');
    const optionB = exam.textoB;
    for (const passage of [exam, optionB].filter(Boolean)) {
      if (passage.texto !== passage.textAnalyzed || passage.atlContextPending === passage.texto)
        await M.analyzeNow(true, passage);
    }
    if (!M.canExportExam(exam) || exam.textoB !== optionB) {`);
  fix('  const analyzeSoon = M.debounce(() => M.analyzeNow(), 700);', `  M.canExportExam = exam => M.S === exam &&
    (!exam.textoB || (exam.texto.trim() && exam.textoB.texto.trim())) &&
    [exam, exam.textoB].filter(Boolean)
    .every(passage => passage.texto === passage.textAnalyzed && passage.atlContextPending !== passage.texto);
  const timers = new WeakMap();
  function analyzeSoon(passage) {
    clearTimeout(timers.get(passage));
    timers.set(passage, setTimeout(() => {
      timers.delete(passage);
      void M.analyzeNow(false, passage);
    }, 700));
  }`);
  fix('if (!force && text === S.textAnalyzed) return;', 'if (!force && text === S.textAnalyzed && S.atlContextPending !== text) return;');
  fix('if (M.S !== S || S.tokens !== priorTokens)', 'if (!belongsToExam(S) || S.tokens !== priorTokens)');
  fix('M.renderEditor = function () {\n    const S = M.S;', 'M.renderEditor = function () {\n    const S = M.S, passage = M.editPassage();');
  fix('        <h3>Texto</h3>', `        <h3>Texto\${S.textoB ? (editingB ? ' B' : ' A') : ''}</h3>
        <div class="row" style="margin-bottom:8px">
          \${S.textoB ? \`<span class="seg" role="group" aria-label="Texto que se está editando">
            <button type="button" class="\${editingB ? '' : 'on'}" aria-pressed="\${!editingB}" data-act="editA">Texto A</button>
            <button type="button" class="\${editingB ? 'on' : ''}" aria-pressed="\${editingB}" data-act="editB">Texto B</button>
          </span><button type="button" class="tbtn" data-act="removeB">Quitar texto B</button>\`
            : '<button type="button" class="tbtn" data-act="addB">Añadir texto B</button>'}
        </div>`);
  fix('        <h3>Vocabulario</h3>', `        <h3>Vocabulario\${S.textoB ? (editingB ? ' B' : ' A') : ''}</h3>`);
  fix("      inp.value = S[inp.dataset.k] || '';", "      const state = ['tipo', 'asig'].includes(inp.dataset.k) ? S : passage;\n      inp.value = state[inp.dataset.k] || '';");
  fix(`        if (inp.dataset.k === 'texto' && inp.value !== S.texto) {
          preserveEditorial(S, inp.value);
          delete S.atlContextPending;
        }
        S[inp.dataset.k] = inp.value;`, `        if (inp.dataset.k === 'texto' && inp.value !== state.texto) {
          preserveEditorial(state, inp.value);
          delete state.atlContextPending;
        }
        state[inp.dataset.k] = inp.value;`);
  fix('          analyzeSoon();', '          analyzeSoon(passage);');
  fix(`      M.atlLatinContext?.bindExamContext(field, S, lit, {
        current: () => M.S === S,`, `      M.atlLatinContext?.bindExamContext(field, lit ? S : passage, lit, {
        current: () => M.S === S && (lit || M.editPassage() === passage),
        alternative: passage !== S,`);
  fix(`            ++anaSeq;
            $('#busy').classList.add('hidden');
            if (S.texto !== S.textAnalyzed || S.atlContextPending === S.texto) void M.analyzeNow(true);`, `            analyses.delete(passage);
            syncBusy();
            if (passage.texto !== passage.textAnalyzed || passage.atlContextPending === passage.texto) void M.analyzeNow(true, passage);`);
  fix("      const lit = field.hasAttribute('data-lit');", "      const lit = field.hasAttribute('data-lit');\n      if (!lit && editingB) field.dataset.textOption = 'B';");
  fix("    $('.qty', ed).value = S.qty;", "    $('.qty', ed).value = passage.qty;");
  fix("S.qty = e.target.value; M.store.set('qty', S.qty);", "passage.qty = e.target.value; M.store.set('qty', passage.qty);");
  fix('    if (d.bank) {\n      S.titulo = d.bank.title;', `    if (S !== M.S) {
      delete S.atlPauMorph;
      if (d.bank) {
        const document = d.bank.national || d.bank.textTemplate || d.bank.pau;
        S.titulo = d.bank.title;
        S.atlBankSource = { id: d.bank.id, updatedAt: d.bank.updatedAt };
        if (document?.underlines?.length) S.atlPauMorph = { text: d.text, underlines: document.underlines, national: true };
      } else delete S.atlBankSource;
      delete S.atlQuestionAnchors;
      if (!S.atlPauMorph) S.subr.push(...(d.bank?.underlines ?? [])
        .map(anchor => ({ cat: 'editorial', toks: [], anchor })));
      M.renderEditor();
      void M.analyzeNow(true, S);
      changed();
      return;
    }
    if (d.bank) {
      S.titulo = d.bank.title;`);
  fix('    const act = b.dataset.act;', `    const act = b.dataset.act;
    if (['addB', 'editA', 'editB', 'removeB'].includes(act)) {
      if (M.atlRequireReviewed?.() === false) return;
      if (act === 'addB') M.S.textoB = newOptionB();
      if (act === 'removeB') {
        const B = M.S.textoB;
        if ((B.texto.trim() || B.titulo?.trim() || B.vocabItems.length) && !window.confirm('¿Quitar el texto B y sus selecciones de este examen?')) return;
        delete M.S.textoB;
      }
      switchPassage(act === 'addB' || act === 'editB');
      const target = act === 'removeB' ? 'addB' : editingB ? 'editB' : 'editA';
      $('[data-act="' + target + '"]', $('#editor'))?.focus({ preventScroll: true });
      return;
    }`);
  const q4 = source.indexOf("    if (act === 'evolFilter')");
  const words = source.indexOf('  /* ---------- palabras del texto ---------- */', q4);
  source = source.slice(0, q4) + source.slice(q4, words).replace(/\(S([,)])/g, '(M.S$1') + source.slice(words);
  fix("    ++anaSeq; // invalidar respuestas pendientes del examen anterior\n    $('#busy').classList.add('hidden');\n    M.S = S;", "    editingB = false;\n    M.S = S;\n    syncBusy();");
  fix('    if (S.atlContextPending === S.texto || S.texto && S.texto !== S.textAnalyzed) M.analyzeNow(true);', `    if (S.textoB && (S.textoB.texto !== S.textoB.textAnalyzed || S.textoB.atlContextPending === S.textoB.texto))
      void M.analyzeNow(true, S.textoB);
    if (S.atlContextPending === S.texto || S.texto && S.texto !== S.textAnalyzed) M.analyzeNow(true, S);`);
  return source;
}

export function optionStart(source) {
  const fix = (anchor, replacement) => { source = patch(source, anchor, replacement, 'Archivos de examen con dos textos'); };
  fix("    if (saved.literatura !== undefined", `    if (saved.textoB !== undefined) {
      const B = saved.textoB;
      if (!obj(B) || B.textoB !== undefined || B.literatura !== undefined ||
          !Array.isArray(B.tokens) || !Array.isArray(B.subr) || !Array.isArray(B.vocabItems) || !Array.isArray(B.prev) ||
          typeof B.textAnalyzed !== 'string' || typeof B.qty !== 'string' || typeof B.vocMode !== 'string') {
        throw new Error('El texto B tiene un formato incorrecto.');
      }
      validateExam(B);
    }
    if (saved.literatura !== undefined`);
  fix("    if (saved.tokens && saved.tokens.some", `    const tokenTextLength = Math.max(saved.texto.length, saved.textAnalyzed?.length ?? 0);
    if (saved.tokens && saved.tokens.some`);
  fix("t.e > saved.texto.length", "t.e > tokenTextLength");
  fix("  async function exportDocx() {", `  function exportTextIsCurrent(exam, snapshot) {
    return M.canExportExam(exam) && exam.texto === snapshot.texto &&
      exam.textoB?.texto === snapshot.textoB?.texto;
  }
  async function exportDocx() {`);
  fix("      const data = await M.Exam.docx(exam);\n      if (M.S !== exam || exam.texto !== exam.textAnalyzed)", `      const snapshot = structuredClone(exam);
      const data = await M.Exam.docx(snapshot);
      if (!exportTextIsCurrent(exam, snapshot))`);
  fix("      await M.Exam.prepareLiterature(exam);\n      if (M.S !== exam) return;\n      if (exam.texto !== exam.textAnalyzed)", `      const snapshot = structuredClone(exam);
      await M.Exam.prepareLiterature(snapshot);
      if (M.S !== exam) return;
      if (!exportTextIsCurrent(exam, snapshot))`);
  fix("html: M.Exam.printDoc(exam)", "html: M.Exam.printDoc(snapshot)");
  fix('    const omitted = (S.vocabItems || []).filter', '    const omitted = [...(S.vocabItems || []), ...(S.textoB?.vocabItems || [])].filter');
  return source;
}

export function optionRender(source) {
  const fix = (anchor, replacement) => { source = patch(source, anchor, replacement, 'Opciones A y B · ' + anchor); };
  fix('  E.html = function (S) {', `  const optionLabel = k => 'AB'[k];
  const passages = S => S.textoB ? [S, S.textoB] : [S];
  const titleOf = (passage, label) => [label && 'OPCIÓN ' + label, passage.titulo].filter(Boolean).join(': ');
  const optionSyntax = (S, k) => k === 1 ? passages(S).flatMap((passage, index) => {
    const exact = E.syntaxText(passage);
    return S.textoB ? [{ label: optionLabel(index), exact }] : exact ? [{ exact }] : [];
  }) : [];
  const vocabColumns = S => passages(S).map(E.vocabList);
  E.html = function (S) {`);
  fix('    const voc = E.vocabList(S);\n    const bib', `    const vocab = vocabColumns(S), hasVocab = vocab.some(column => column.length);
    const texts = passages(S).map((passage, index) => {
    const title = titleOf(passage, S.textoB && optionLabel(index));
    const bib`);
  fix(/    const bib = window\.M\.atlExportBibliography[^\n]+(?=\n    const refHtml)/, m => m.replaceAll('S.ref', 'passage.ref'));
  const htmlText = /^<div class="ttl">[^\n]+\n<div class="txt[^\n]+\n/m;
  const block = source.match(htmlText)?.[0];
  fix(htmlText, '${texts}\n');
  fix('    const q4 = E.q4(S);', '    return `' + block
    .replaceAll('S.titulo', 'title').replace('voc.length', 'hasVocab && index === vocab.length - 1')
    .replace('E.textRuns(S)', 'E.textRuns(passage)')
    .replace('<div class="txt', '<div data-text-option="${optionLabel(index)}" class="txt') +
    '`;\n    }).join(\'\');\n    const q4 = E.q4(S);');
  fix(/^\$\{voc\.length \? `<div class="voc">[^\n]+/m, '${hasVocab ? `<div class="voc${S.textoB ? \' vocOptions\' : \'\'}">${vocab.map((column, index) => `<div><div class="vh">Vocabulario${S.textoB ? \' \' + optionLabel(index) : \'\'}</div>${column.map((v) => `<p>${runsHtml(E.vocabHeadRuns(v.head, v.lexicalKind))} ${esc(E.vocabGlosses(v))}${v.note ? ` (${esc(v.note)})` : \'\'}</p>`).join(\'\')}</div>`).join(\'\')}</div>` : \'\'}');
  fix('.page .voc p {', '.page .vocOptions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding-left: 0; padding-right: 0; }\n.page .vocOptions > div { padding: 0 7pt; min-width: 0; overflow-wrap: anywhere; }\n.page .vocOptions > div + div { border-left: .75pt solid #222; }\n.page .voc p {');
  fix('${k === 1 && E.syntaxText(S) ? `<p class="syntaxSentence">${esc(E.syntaxText(S))}</p>` : \'\'}',
    '${optionSyntax(S, k).map(({ label, exact }) => `<p class="syntaxSentence">${label ? `<strong>${label}.</strong> ` : \'\'}${esc(exact || \'Todo el texto\')}</p>`).join(\'\')}');
  fix('    const refRuns = [];', `    const vocab = vocabColumns(S), hasVocab = vocab.some(column => column.length);
    const exactPt = E.exactLatinLineSpacingPt(S);
    const lh = exactPt === null ? Math.round(240 * E.legacyLatinLineSpacing(S)) : Math.round(20 * exactPt);
    const lineRule = exactPt === null ? 'auto' : 'exact';
    passages(S).forEach((passage, index) => {
    const title = titleOf(passage, S.textoB && optionLabel(index));
    const refRuns = [];`);
  fix(/    const bib = window\.M\.atlExportBibliography[^\n]+(?=\n    if \(bib\.author\))/, m => m.replaceAll('S.ref', 'passage.ref'));
  fix("    if (S.refCita) { if (refRuns.length) refRuns.push({ t: ' ' }); refRuns.push({ t: S.refCita }); }",
    "    if (passage.refCita) { if (refRuns.length) refRuns.push({ t: ' ' }); refRuns.push({ t: passage.refCita }); }");
  fix('    if (S.titulo) tl.push([{ t: S.titulo, b: true }]);', '    if (title) tl.push([{ t: title, b: true }]);');
  fix(/    \/\/ Texto latino: Word[^\n]+\n[\s\S]+?(?=    \/\/ vocabulario)/, section => {
    const latin = section.match(/^    body \+= para\(E\.textRuns.*$/m)[0].replace('E.textRuns(S)', 'E.textRuns(passage)');
    return '    const afterLatin = hasVocab && index === vocab.length - 1 ? Math.round(20 * E.vocabGapPt(S)) : 120;\n' + latin + '\n    });\n';
  });
  fix("    if (voc.length) {\n      const ps = [para([{ t: 'Vocabulario', b: true }]", `    if (hasVocab) {
      const width = Math.floor(W / vocab.length);
      const columns = vocab.map((voc, index) => {
      const heading = S.textoB ? 'Vocabulario ' + optionLabel(index) : 'Vocabulario';
      const ps = [para([{ t: heading, b: true }]`);
  fix(/^      body \+= `<w:tbl>.*\$\{ps\.join\(''\)\}.*$/m, line => {
    const table = line.replace('${bd(6)}', '${bd(6)}${S.textoB ? \'<w:insideV w:val="single" w:sz="6" w:color="222222"/>\' : \'\'}')
      .replace('<w:gridCol w:w="${W}"/>', '${vocab.map(() => `<w:gridCol w:w="${width}"/>`).join(\'\')}')
      .replace('<w:tc><w:tcPr><w:tcW w:w="${W}" w:type="dxa"/></w:tcPr>${ps.join(\'\')}</w:tc>', "${columns.join('')}");
    return '      return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr>${ps.join(\'\')}</w:tc>`;\n      });\n' + table;
  });
  fix(/^      if \(k === 1 && E\.syntaxText\(S\)\) body \+= para\(.*$/m, line =>
    line.replace('if (k === 1 && E.syntaxText(S))', 'for (const { label, exact } of optionSyntax(S, k))')
      .replace('[{t:E.syntaxText(S),i:true}]', "[...(label ? [{ t: label + '. ', b: true }] : []), { t: exact || 'Todo el texto', i: true }]"));
  return source;
}
