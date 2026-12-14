import { requiredPatch as patch } from './required-patch.mjs';

export function createExamReadingCoordinator(){
  const requests=new WeakMap();
  return async function({passage,token,lid,belongs,read,build,changed}){
    const candidate=token.cands.find(c=>c.lid===lid);
    if(!candidate)return false;
    const tokens=passage.tokens, text=passage.texto, original=JSON.stringify(token), request=Symbol();
    requests.set(token,request);
    const current=()=>requests.get(token)===request&&belongs(passage)&&passage.tokens===tokens&&
      passage.texto===text&&passage.textAnalyzed===text&&tokens.includes(token)&&JSON.stringify(token)===original;
    if(!current())return false;
    try{
      const morpho=candidate.morphos[0]||'';
      const info=await read({lid,morpho,word:token.w});
      if(!current())return false;
      const next={...token,sel:{lid,morpho},lemma:candidate.lemma,proper:candidate.proper,atlManualReading:true,...info};
      const signature=()=>JSON.stringify([tokens.map(t=>t.sel),passage.qty,passage.vocMode,passage.vocabItems,passage.atlContextPending]);
      // Other words can be edited while the vocabulary query is pending.
      // Retry with their latest choices, without regenerating questions.
      for(let attempt=0;attempt<3;attempt++){
        if(!current())return false;
        const baseline=signature();
        const items=await build(tokens.map(t=>t===token?next:t));
        if(!current())return false;
        if(!items||signature()!==baseline)continue;
        Object.assign(token,next);
        passage.vocabItems=items;
        changed(passage);
        return true;
      }
      throw Error('El vocabulario cambió durante la consulta. Vuelve a elegir la lectura.');
    }finally{if(requests.get(token)===request)requests.delete(token);}
  };
}

export function optionEditor(source) {
  const fix = (anchor, replacement) => { source = patch(source, anchor, replacement, 'Opciones A y B de Examinator'); };
  const passageFunctions = /^(  (?:async )?function (?:setLemma|renderTextTools|renderSource|onClick|underlineCat|renderWords|wordMenu|markWord|reviewMark|renderSubr|renderVocab|requantify)\b|  M\.(?:refreshVocab|setTextFromLibrary|refreshFromBank) =)[\s\S]*?(?=^  (?:\S|$))/gm;
  // Cambiar sólo las referencias de las funciones que editan un pasaje.
  source = source.replace(passageFunctions, section => section.replaceAll('M.S', 'M.editPassage()'));
  fix('  let anaSeq = 0;', `  let editingB = false;
  M.editPassage = () => editingB && M.S?.textoB ? M.S.textoB : M.S;
  const belongsToExam = S => S === M.S || S === M.S?.textoB;
  const lexicalPassage = () => M.editPassage()?.atlPauLexical ? M.editPassage() : M.S;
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
  fix(`    const oldTokens = Array.isArray(S.tokens) ? S.tokens : [];
    const oldSubr = Array.isArray(S.subr) ? S.subr : [];
    const oldPrev = Array.isArray(S.prev) ? S.prev : [];
`, '');
  fix('      const context = M.atlLatinContext;', `      const oldTokens = Array.isArray(S.tokens) ? S.tokens : [];
      const oldSubr = Array.isArray(S.subr) ? S.subr : [];
      const oldPrev = Array.isArray(S.prev) ? S.prev : [];
      const choices = () => JSON.stringify([S.tokens?.map(token => [token.sel, token.atlManualReading]),
        S.subr, S.prev, S.vocabItems, S.qty, S.vocMode, S.atlQuestionAnchors, S.atlContextPending]);
      const baseline = choices();
      const context = M.atlLatinContext;`);
  fix('      if (!current() || !items) return;', `      if (!current() || !items) return;
      if (choices() !== baseline) {
        analyzeSoon(S, true);
        return;
      }`);
  fix("    $('#busy').classList.remove('hidden');", '    syncBusy();');
  fix(`      if (current()) $('#busy').classList.add('hidden');
    }
    if (!current()) return;
    renderWords(); renderVocab(); renderSubr(); renderQ4(); changed();`, `      const applied = current();
      if (analyses.get(S) === my) analyses.delete(S);
      syncBusy();
      if (applied) {
        if (S === M.editPassage()) { renderWords(); renderVocab(); renderSubr(); }
        if (S === M.S || (S === M.editPassage() && S.atlPauLexical)) renderQ4();
        changed();
      }
    }`);
  fix('    const candidates = P.prevCandidates(S);', '    if (S === M.S.textoB && !S.atlPauLexical) return;\n    const candidates = P.prevCandidates(S);');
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
  function analyzeSoon(passage, force = false) {
    clearTimeout(timers.get(passage));
    timers.set(passage, setTimeout(() => {
      timers.delete(passage);
      void M.analyzeNow(force, passage);
    }, 700));
  }`);
  fix('if (!force && text === S.textAnalyzed) return;', 'if (!force && text === S.textAnalyzed && S.atlContextPending !== text) return;');
  fix('if (M.S !== S || S.tokens !== priorTokens)', 'if (!belongsToExam(S) || S.tokens !== priorTokens)');
  fix('    if (tokens === S.tokens) S.vocabItems = items;', '    if (!fromText && tokens === S.tokens) S.vocabItems = items;');
  fix(`    const S = M.editPassage();
    const fresh = await M.vocabEntries({ lids: textLids(S), mode: S.qty });
    if (M.editPassage() !== S) return;`, `    const S = M.editPassage();
    const { tokens, texto, qty } = S;
    const selections = JSON.stringify(tokens.map(t => t.sel));
    const fresh = await M.vocabEntries({ lids: textLids(S), mode: qty }, tokens);
    if (!belongsToExam(S) || S.tokens !== tokens || S.texto !== texto || S.qty !== qty ||
        JSON.stringify(tokens.map(t => t.sel)) !== selections) return;`);
  fix(`  async function requantify() {
    const S = M.editPassage();
    const lids = S.vocabItems.filter((v) => v.lid && !v.eHead).map((v) => v.lid);
    if (!lids.length) return;
    const fresh = await M.vocabEntries({ lids, mode: S.qty });
    if (M.editPassage() !== S) return;
    const fm = new Map(fresh.map((e) => [e.lid, e]));
    for (const v of S.vocabItems) if (v.lid && !v.eHead && fm.has(v.lid)) v.head = fm.get(v.lid).head;
  }`, `  const quantityRequests = new WeakMap();
  async function requantify(S) {
    const request = Symbol(), { tokens, texto, qty } = S;
    quantityRequests.set(S, request);
    const lids = S.vocabItems.filter(v => v.lid && !v.eHead).map(v => v.lid);
    try {
      const fresh = lids.length ? await M.vocabEntries({ lids, mode: qty }, tokens) : [];
      if (quantityRequests.get(S) !== request || !belongsToExam(S) || S.tokens !== tokens ||
          S.texto !== texto || S.qty !== qty) return false;
      const fm = new Map(fresh.map(e => [e.lid,e]));
      for (const v of S.vocabItems) if (v.lid && !v.eHead && fm.has(v.lid)) v.head = fm.get(v.lid).head;
      if (M.editPassage() === S) renderVocab();
      changed();
      return true;
    } catch (error) {
      if (quantityRequests.get(S) === request && belongsToExam(S))
        M.toast('No se pudieron actualizar las cantidades: ' + error.message, 6500);
      return false;
    } finally {
      if (quantityRequests.get(S) === request) quantityRequests.delete(S);
    }
  }`);
  fix('    S.vocabItems = S.vocabItems.filter((v) => !v.customWord);',
    '    S.vocabItems = S.vocabItems.filter((v) => !v.customWord || v.manual || v.eHead || v.eTrad || v.eNote || v.explicitSelection);');
  fix('      if (v.manual || v.eHead || v.eTrad || v.eNote) items.push({ ...v, manual: true });',
    '      if (v.manual) items.push(v);\n      else if (v.eHead || v.eTrad || v.eNote) items.push({ ...v, manual: true });');
  fix('  function renderVocab() {', `  const vocabularyRows = new WeakMap();
  let vocabularyRowId = 0;
  function vocabularyRowKey(item) {
    if (!vocabularyRows.has(item)) vocabularyRows.set(item, ++vocabularyRowId);
    return vocabularyRows.get(item);
  }
  function renderVocab() {`);
  fix("    const box = $('.vlist', ed);", `    const box = $('.vlist', ed);
    const focused = document.activeElement;
    const inputClass = box.contains(focused) && ['vh', 'vt', 'vn'].find(name => focused.classList.contains(name));
    const focus = inputClass ? {
      key: focused.closest('.vrow')?.dataset.vocabKey,
      field: inputClass, start: focused.selectionStart, end: focused.selectionEnd, direction: focused.selectionDirection
    } : null;
    const scrollTop = ed.scrollTop;`);
  fix('    box.innerHTML = order.map(([v, k]) => `<div class="vrow ${v.on ? \'\' : \'off\'}" data-k="${k}">',
    '    box.innerHTML = order.map(([v, k]) => `<div class="vrow ${v.on ? \'\' : \'off\'}" data-k="${k}" data-vocab-key="${vocabularyRowKey(v)}">');
  fix("    box.oninput = (e) => {\n      if (!e.target.matches('.vh, .vt, .vn')) return;", `    if (focus?.key) {
      const input = box.querySelector('[data-vocab-key="' + focus.key + '"] .' + focus.field);
      if (input) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(focus.start, focus.end, focus.direction);
        ed.scrollTop = scrollTop;
      }
    }
    box.oninput = (e) => {
      if (!e.target.matches('.vh, .vt, .vn')) return;`);
  fix(`    await rebuildVocab(false, S);
    if (M.editPassage() !== S) return;
    renderVocab(); renderWords(); changed();`, `    await rebuildVocab(false, S);
    if (!belongsToExam(S)) return;
    if (M.editPassage() === S) { renderVocab(); renderWords(); }
    changed();`);
  fix('M.renderEditor = function () {\n    const S = M.S;', 'M.renderEditor = function () {\n    const S = M.S, passage = M.editPassage();');
  fix('        <h3>Texto</h3>', `        <h3>Texto\${S.textoB ? (editingB ? ' B' : ' A') : ''}</h3>
        <div class="row" style="margin-bottom:8px">
          \${S.textoB ? \`<span class="seg" role="group" aria-label="Texto que se está editando">
            <button type="button" class="\${editingB ? '' : 'on'}" aria-pressed="\${!editingB}" data-act="editA">Texto A</button>
            <button type="button" class="\${editingB ? 'on' : ''}" aria-pressed="\${editingB}" data-act="editB">Texto B</button>
          </span><button type="button" class="tbtn" data-act="removeB">Quitar texto B</button><button type="button" class="tbtn" data-act="atlCompareAB">Comparar A y B</button>\`
            : '<button type="button" class="tbtn" data-act="addB">Añadir texto B</button>'}
          <button type="button" class="tbtn" data-act="atlMarkUsage">Registrar uso…</button>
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
  fix('M.atlLatinContext?.bindExamPreview(sh, M.S);', `M.atlLatinContext?.bindExamPreview(sh, M.S, {
      report: M.toast, morphology, input: examContextInput, changed: examContextChanged
    });`);
  fix('  function switchPassage(useB) {', `  function examContextInput(passage, literature) {
    if (!literature && M.editPassage() !== passage) return null;
    return $(literature ? '#editor textarea[data-lit="texto"]' : '#editor textarea[data-k="texto"]');
  }
  function examContextChanged(passage, literature, textChanged) {
    if (!literature) {
      if (textChanged) {
        analyses.delete(passage);
        syncBusy();
        if (passage.texto !== passage.textAnalyzed || passage.atlContextPending === passage.texto)
          void M.analyzeNow(true, passage);
      }
      if (M.editPassage() === passage) { renderWords(); renderVocab(); renderSubr(); }
      if (passage === M.S) renderQ4();
    }
    changed();
  }
  function switchPassage(useB) {`);
  fix(`        academicChanged() { renderWords(); renderVocab(); renderSubr(); renderQ4(); changed(); },
        changed(textChanged) {
          if (!lit && textChanged) {
            analyses.delete(passage);
            syncBusy();
            if (passage.texto !== passage.textAnalyzed || passage.atlContextPending === passage.texto) void M.analyzeNow(true, passage);
          }
          if (!lit) { renderWords(); renderSubr(); renderQ4(); }
          changed();
        }`, `        academicChanged: () => examContextChanged(passage, lit, false),
        changed: textChanged => examContextChanged(passage, lit, textChanged)`);
  fix("      const lit = field.hasAttribute('data-lit');", "      const lit = field.hasAttribute('data-lit');\n      if (!lit && editingB) field.dataset.textOption = 'B';");
  fix("    $('.qty', ed).value = S.qty;", "    $('.qty', ed).value = passage.qty;");
  fix("S.qty = e.target.value; M.store.set('qty', S.qty); await requantify(); renderVocab(); changed();",
    "passage.qty = e.target.value; M.store.set('qty', passage.qty); await requantify(passage);");
  fix('    if (d.bank) {\n      S.titulo = d.bank.title;', `    if (S !== M.S && !d.bank?.pauPassage && !S.atlPauLexical && !S.atlNationalPau) {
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
    if (act === 'atlMarkUsage') { M.atlMarkUsage?.(); return; }
    if (act === 'atlCompareAB') { M.atlComparePassages?.(); return; }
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
  source = source.slice(0, q4) + source.slice(q4, words).replace(/\(S([,)])/g, '(lexicalPassage()$1') + source.slice(words);
  fix("    const S = M.S, box = $('#editor .q4');", "    const S = lexicalPassage(), box = $('#editor .q4');");
  fix('    const S = M.S, F = M.LexicalFilters;', '    const S = lexicalPassage(), F = M.LexicalFilters;');
  fix('    const F = M.LexicalFilters, S = M.S;', '    const F = M.LexicalFilters, S = lexicalPassage();');
  fix("    ++anaSeq; // invalidar respuestas pendientes del examen anterior\n    $('#busy').classList.add('hidden');\n    M.S = S;", "    editingB = false;\n    M.S = S;\n    syncBusy();");
  fix('    if (S.atlContextPending === S.texto || S.texto && S.texto !== S.textAnalyzed) M.analyzeNow(true);', `    if (S.textoB && (S.textoB.texto !== S.textoB.textAnalyzed || S.textoB.atlContextPending === S.textoB.texto))
      void M.analyzeNow(true, S.textoB);
    if (S.atlContextPending === S.texto || S.texto && S.texto !== S.textAnalyzed) M.analyzeNow(true, S);`);
  fix(/  async function setLemma\(t, lid\) \{[\s\S]*?\n  \}\n\n  \/\* ---------- editor ---------- \*\//,()=>`  const changeReading = (${createExamReadingCoordinator.toString()})();
  async function setLemma(t, lid) {
    const S=M.editPassage();
    try{
      await changeReading({passage:S,token:t,lid,belongs:belongsToExam,
        read:args=>M.call('tokenInfo',args),build:tokens=>rebuildVocab(true,S,tokens),
        changed:passage=>{if(M.editPassage()===passage){renderWords();renderVocab();renderSubr();}changed();}
      });
    }catch(error){if(belongsToExam(S))M.toast('No se pudo cambiar la lectura: '+error.message,6500);}
  }

  /* ---------- editor ---------- */`);
  fix('  M.refreshVocab = async function () {\n    const S = M.editPassage();','  const refreshRequests = new WeakMap();\n  M.refreshVocab = async function (S = M.editPassage()) {\n    if (!belongsToExam(S)) return;\n    const request = Symbol(), vocabulary = JSON.stringify(S.vocabItems);\n    refreshRequests.set(S,request);');
  fix('    if (!belongsToExam(S) || S.tokens !== tokens || S.texto !== texto || S.qty !== qty ||\n        JSON.stringify(tokens.map(t => t.sel)) !== selections) return;',
    '    if (refreshRequests.get(S)!==request || JSON.stringify(S.vocabItems)!==vocabulary || !belongsToExam(S) || S.tokens !== tokens || S.texto !== texto || S.qty !== qty ||\n        JSON.stringify(tokens.map(t => t.sel)) !== selections) return;');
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
  fix("  async function exportDocx() {", `  function assertExportIsCurrent(exam, baseline) {
    if (!M.canExportExam(exam) || JSON.stringify(exam) !== baseline)
      throw new Error('El examen ha cambiado durante la exportación. Vuelve a intentarlo.');
  }
  async function exportDocx() {`);
  fix(`      const data = await M.Exam.docx(exam);
      if (M.S !== exam || exam.texto !== exam.textAnalyzed) {
        throw new Error('El texto ha cambiado durante la exportación. Inténtalo de nuevo.');
      }`, `      const snapshot = structuredClone(exam);
      const baseline = JSON.stringify(snapshot);
      const data = await M.Exam.docx(snapshot);
      assertExportIsCurrent(exam, baseline);`);
  fix(`      await M.Exam.prepareLiterature(exam);
      if (M.S !== exam) return;
      if (exam.texto !== exam.textAnalyzed) {
        throw new Error('El texto ha cambiado durante la exportación. Inténtalo de nuevo.');
      }`, `      const snapshot = structuredClone(exam);
      const baseline = JSON.stringify(snapshot);
      await M.Exam.prepareLiterature(snapshot);
      assertExportIsCurrent(exam, baseline);`);
  fix("baseName(exam) + '.docx'", "baseName(snapshot) + '.docx'");
  fix("baseName(exam) + '.pdf'", "baseName(snapshot) + '.pdf'");
  fix("html: M.Exam.printDoc(exam)", "html: M.Exam.printDoc(snapshot)");
  fix('    const omitted = (S.vocabItems || []).filter', '    const omitted = [...(S.vocabItems || []), ...(S.textoB?.vocabItems || [])].filter');
  return source;
}

export function optionRender(source) {
  const fix = (anchor, replacement) => { source = patch(source, anchor, replacement, 'Opciones A y B · ' + anchor); };
  fix('  E.q4 = function (S) {', '  function lexicalQuestions(S) {');
  fix('  };\n  E.questions = [', `  }
  E.optionLexical = S => {
    if (!S.textoB?.atlPauLexical) return [];
    const b = lexicalQuestions(S.textoB);
    return JSON.stringify(b) === JSON.stringify(lexicalQuestions(S)) ? [] : b;
  };
  E.q4 = S => {
    const a = lexicalQuestions(S), b = E.optionLexical(S);
    if (!b.length) return a;
    return [
      ...a.map(question => [{ t: 'A. ', b: true }, ...question]),
      ...b.map(question => [{ t: 'B. ', b: true }, ...question])
    ];
  };
  E.questions = [`);
  fix("const last = k === (S.atlNationalPau ? E.q4(S).length - 1 : 3);", "const last = k === E.q4(S).length - 1;");
  fix("{ t: 'abcd'[k] + '.' }", "{ t: String.fromCharCode(97 + k) + '.' }");
  // A fixed title-to-text distance must not inherit the Latin line height.
  // CSS distributes extra leading around the first line; cancel its upper half
  // with the margin, keeping the requested baseline-to-baseline distance.
  fix('  E.pageCss = function (S) {', `  const titleGapPt = 6;
  E.pageCss = function (S) {
    const titleMarginPt = titleGapPt - (E.latinLineSpacingPt(S) - E.fontSize(S)) / 2;`);
  fix('margin: 12pt 0 6pt; hyphens: manual;', 'margin: ${titleMarginPt}pt 0 6pt; hyphens: manual;');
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
  fix('${k === 1 && E.syntaxText(S) ? `<p class="syntaxSentence">${runsHtml(E.syntaxRuns(E.syntaxText(S)))}</p>` : \'\'}',
    '${optionSyntax(S, k).map(({ label, exact }) => `<p class="syntaxSentence">${label ? `<strong>${label}.</strong> ` : \'\'}${runsHtml(E.syntaxRuns(exact))}</p>`).join(\'\')}');
  fix('    const refRuns = [];', `    const vocab = vocabColumns(S), hasVocab = vocab.some(column => column.length);
    // Use the effective spacing shown in Settings, also for legacy documents.
    // Auto/multiplier spacing recalculates line height for raised runs in
    // some Word-compatible editors. Exact spacing keeps the text editable
    // and its baseline-to-baseline distance intact.
    const wordLinePt = E.latinLineSpacingPt(S);
    const lh = Math.round(20 * wordLinePt);
    const lineRule = 'exact';
    // Word places more than half of the extra leading above the glyphs.
    // Keep a small fixed paragraph gap and compensate the extra leading
    // in the runs (half-points), without splitting words or wrapped lines.
    const raise = Math.round(1.4 * Math.max(0, wordLinePt - E.fontSize(S) * 1.15));
    const latinPosition = raise ? '<w:position w:val="' + raise + '"/>' : '';
    passages(S).forEach((passage, index) => {
    const title = titleOf(passage, S.textoB && optionLabel(index));
    const refRuns = [];`);
  fix(/    const bib = window\.M\.atlExportBibliography[^\n]+(?=\n    if \(bib\.author\))/, m => m.replaceAll('S.ref', 'passage.ref'));
  fix("    if (S.refCita) { if (refRuns.length) refRuns.push({ t: ' ' }); refRuns.push({ t: S.refCita }); }",
    "    if (passage.refCita) { if (refRuns.length) refRuns.push({ t: ' ' }); refRuns.push({ t: passage.refCita }); }");
  fix('    if (S.titulo) tl.push([{ t: S.titulo, b: true }]);', '    if (title) tl.push([{ t: title, b: true }]);');
  fix(/    \/\/ Texto latino: Word[^\n]+\n[\s\S]+?(?=    \/\/ vocabulario)/, section => {
    const latin = section.match(/^    body \+= para\(E\.textRuns.*$/m)[0]
      .replace('E.textRuns(S)', 'E.textRuns(passage)')
      .replace('w:before="240"', 'w:before="80"')
      .replace('<w:jc w:val="both"/>\x60);', '<w:jc w:val="both"/>\x60, latinPosition);');
    if (!latin.includes('latinPosition') || !latin.includes('w:before="80"')) throw Error('Separación fija de título en Word no aplicada.');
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
      .replace('E.syntaxRuns(E.syntaxText(S))', "[...(label ? [{ t: label + '. ', b: true }] : []), ...E.syntaxRuns(exact)]"));
  return source;
}
