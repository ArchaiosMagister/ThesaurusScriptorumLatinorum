import { latinWords } from './latin-context-edit.js';
import { requiredPatch as patch } from './required-patch.mjs';

export function editorialEditor(source) {
  const fix=(a,b)=>{source=patch(source,a,b,'Mejoras editoriales de Examinator')};
  fix('Elegir Miles Gloriosus, Eneida IV o Heroida I…', 'Elegir texto literario…');
  fix("const changed = () => { M.persist(); M.preview(); };","const changed = () => { renderTextTools(); M.persist(); M.preview(); };");
  fix('  M.renderEditor = function () {',String.raw`  function renderTextTools() {
    const S = M.S, count = $('#atlWordCount'), selected = $('#atlSyntaxSelection'), clear = $('#atlSyntaxClear');
    if (!S || !count) return;
    const n = Array.from((${latinWords.toString()})(S.texto)).length;
    count.textContent = n + (n === 1 ? ' palabra' : ' palabras');
    const exact = M.Exam.syntaxText(S);
    if (selected) selected.textContent = exact || (S.atlNationalPau ? 'No se incluirá análisis sintáctico. Selecciona una oración para añadirlo.' : 'Se analizará el texto completo. Selecciona una oración y abre el menú contextual.');
    if (clear) clear.hidden = !exact;
  }
  M.renderEditor = function () {`);
  fix('<span class="muted srcHint"></span><textarea data-k="texto"','<span class="muted srcHint"></span> <span id="atlWordCount" class="muted small" role="status"></span><textarea data-k="texto"');
  fix('      </div>\n      <div class="card">\n        <h3>Palabras del texto','        <div class="row"><span class="small" id="atlSyntaxSelection"></span><button type="button" class="tbtn" id="atlSyntaxClear" data-act="atlSyntaxClear" hidden>Analizar todo el texto</button></div>\n      </div>\n      <div class="card">\n        <h3>Palabras del texto');
  fix('    const act = b.dataset.act;',"    const act = b.dataset.act;\n    if (act === 'atlSyntaxClear') { delete S.atlSyntax; changed(); return; }");
  fix('    renderWords(); renderVocab(); renderSubr(); renderQ4();\n  };','    renderWords(); renderVocab(); renderSubr(); renderQ4(); renderTextTools();\n  };');
  fix('        renderWords(); M.preview();','        renderWords(); renderTextTools(); M.preview();');
  fix("    if (S.texto !== S.textAnalyzed) {\n      box.innerHTML = '<div class=\"muted small\">Análisis del nuevo texto pendiente. No se mostrarán las entradas del texto anterior.</div>';\n      $('.vhint', ed).textContent = 'Comprueba el texto antes de exportar; puedes reintentarlo desde Word o PDF.';\n      return;\n    }","    const stale = S.texto !== S.textAnalyzed;\n    const visible = S.vocabItems.map((v,k) => [v,k]).filter(([v]) => !stale || v.manual);\n    const pending = stale ? 'Análisis pendiente. Las entradas manuales siguen disponibles. ' : '';");
  fix('const on = S.vocabItems.filter((v) => v.on).length;','const on = visible.filter(([v]) => v.on).length;');
  fix("$('.vhint', ed).textContent = description + (incomplete","$('.vhint', ed).textContent = pending + description + (incomplete");
  fix("const order = S.vocabItems.map((v, k) => [v, k]).sort(","const order = visible.sort(");
  fix("        M.Vocabulary.saveCorrection(v);","        if (v.atlForm) { changed(); M.toast('Entrada de esta forma conservada en el examen.'); return; }\n        M.Vocabulary.saveCorrection(v);");
  fix("    delete S.atlContextPending;\n    delete S.atlSpelling;\n    delete S.atlQuestionAnchors;\n    S.subr = S.subr.filter(mark => !mark.anchor);\n    Object.assign(S, { source:","    delete S.atlSyntax;\n    delete S.atlContextPending;\n    delete S.atlSpelling;\n    delete S.atlQuestionAnchors;\n    S.subr = S.subr.filter(mark => !mark.anchor);\n    Object.assign(S, { source:");
  fix('    if (textChanged) {\n      delete S.atlContextPending;',"    if (textChanged) {\n      M.atlLatinContext?.moveSyntax(S, d.text);\n      delete S.atlContextPending;");
  return source;
}

// Las nuevas importaciones de PAU nacional usan el modelo docente ordinario.
export function prepareNationalExamExercises(S, doc, P) {
  // The official witness is a source, not a document format. The existing
  // atlNationalPau flag is reserved for previously saved documentary exams.
  delete S.atlNationalPau;
  S.atlPauLexical = true;
  S.subr = [];
  if (doc.underlines?.length) {
    S.atlPauMorph = { text: S.texto, underlines: doc.underlines.map(mark => ({ ...mark })), national: true };
  } else delete S.atlPauMorph;

  // The ordinary model has two preverb bases, with three and two derivatives.
  // Empty slots are filled by restoreQuestionChoices after text analysis.
  const bases = doc.preverbBases ?? [];
  S.prev = [0, 1].map(k => ({ txt: bases[k] ?? '', n: k === 0 ? 3 : 2, rows: [], lplain: '' }));
  const lexical = doc.lexical ?? {};
  if (lexical.phonetics?.length) S.evol = lexical.phonetics.map(w => ({ w, g: '' }));
  else P.evol(S);
  if (lexical.prefix?.length) S.pref = [...lexical.prefix];
  else P.pref(S);
  if (lexical.latinism?.length) S.latin = [...lexical.latinism];
  else P.latin(S);
}

// Compatibilidad con los documentos antiguos guardados en formato PAU nacional.
// No cambiar sus preguntas ni puntuaciones al abrirlos.
export function editorialQuestions(S, E) {
  const syntax = E.syntaxText(S);
  if (S.textoB) {
    const questions = S.atlNationalPau ? [
      'Traducción de uno de los dos textos.',
      'Análisis sintáctico de la oración correspondiente al texto traducido.',
      'Análisis morfológico de las palabras subrayadas en el texto traducido.',
      ...(E.q4(S).length ? [E.optionLexical?.(S).length ? 'Léxico de la opción traducida.' : 'Léxico.'] : [])
    ] : [
      'Traducción de uno de los dos textos. (4p.)',
      'Análisis sintáctico de la oración correspondiente al texto traducido. (1p.)',
      'Análisis morfológico de las palabras subrayadas en el texto traducido. (1p.)',
      E.optionLexical?.(S).length ? 'Elige dos preguntas de léxico de la opción traducida (2p.).' : E.questions[3]
    ];
    return S.documento === 'repaso' ? questions.map(q => q.replace(/\s*\(\d+p\.\)/g, '')) : questions;
  }
  const syntaxLabel = 'Análisis sintáctico de la siguiente oración del texto traducido.';
  if (S.atlNationalPau) return [
    'Traducción del texto.',
    ...(syntax ? [syntaxLabel] : []),
    ...(S.subr?.length ? ['Análisis morfológico de las palabras subrayadas.'] : []),
    ...(E.q4(S).length ? ['Léxico.'] : [])
  ];
  return E.questions.map((q, k) => {
    if (k === 1 && syntax) q = q.replace('Análisis sintáctico del texto.', syntaxLabel);
    return S.documento === 'repaso' ? q.replace(/\s*\(\d+p\.\)/g, '') : q;
  });
}

// Only the derived syntax question is cleaned; the selected source remains exact.
export function syntaxSentenceRuns(raw) {
  const clean = String(raw ?? '').replace(/\s*\[\s*(?:\.{3}|…)\s*\]\s*/gu,
    (marker, offset, input) => offset === 0 || offset + marker.length === input.length ||
      /^[,.;:!?)]/u.test(input.slice(offset + marker.length)) ? '' : ' ').trim();
  if (!clean) return [{ t: 'Todo el texto' }];
  return clean.split(/(\.{3,}|…+)/u).filter(Boolean).map(t =>
    /^(?:\.{3,}|…+)$/u.test(t) ? { t } : { t, i: true });
}

export function editorialRender(source) {
  const fix=(a,b)=>{source=patch(source,a,b,'Maquetación editorial de Examinator')};
  fix('  E.vocabList = function (S) {',String.raw`  E.syntaxText = S => {
    const a = S.atlSyntax, text = String(S.texto || '');
    return a && Number.isSafeInteger(a.startUtf16) && Number.isSafeInteger(a.endUtf16) &&
      a.startUtf16 >= 0 && a.endUtf16 <= text.length && a.startUtf16 < a.endUtf16 &&
      text.slice(a.startUtf16,a.endUtf16) === a.exact
      ? E.textRuns(S,{start:a.startUtf16,end:a.endUtf16}).map(run=>run.t).join('') : '';
  };
  E.syntaxRuns = ${syntaxSentenceRuns.toString()};
  E.vocabHeadRuns = (head, lexicalKind) => {
    const s = String(head || '');
    if (lexicalKind) return [{t:s,i:true},{t:':'}];
    const m = /^(.*?)\s*(\((?:[1-4](?:\.?[ªa])?|3\.?[ªa]?\s*mixta|irreg\.|adv\.|conj\.)\))$/iu.exec(s);
    if (m) return [{t:m[1],i:true},{t:' '+m[2]+':'}];
    const pp = /^(.*?)\s*\(pp\.\s+de\s+([^()]+)\)$/iu.exec(s);
    if (pp) return [{t:pp[1],i:true},{t:' (pp. de '},{t:pp[2],i:true},{t:'):'}];
    return [{t:s+':',i:true}];
  };
  E.vocabList = function (S) {`);
  fix(String.raw`E.questionList = (S) => S.atlNationalPau ? [
    'Traducción del texto.',
    ...(S.subr?.length ? ['Análisis morfológico de las palabras subrayadas.'] : []),
    ...(E.q4(S).length ? ['Léxico.'] : [])
  ] : E.questions.map((q) => S.documento === 'repaso' ? q.replace(/\s*\(\d+p\.\)/g, '') : q);`, `E.questionList = S => (${editorialQuestions.toString()})(S, E);`);
  fix('<i>${esc(v.head)}:</i>','${runsHtml(E.vocabHeadRuns(v.head, v.lexicalKind))}');
  fix("[{ t: v.head + ':', i: true }, { t: ' ' + E.vocabGlosses(v) + (v.note ? ' (' + v.note + ')' : '') }]","[...E.vocabHeadRuns(v.head, v.lexicalKind), { t: ' ' + E.vocabGlosses(v) + (v.note ? ' (' + v.note + ')' : '') }]");
  fix('.page ol.q > li { font-weight: bold;','.page .syntaxSentence { font-weight: normal; font-style: normal; text-align: center; margin: 3pt 0 0; white-space: pre-wrap; }\n.page ol.q > li { font-weight: bold;');
  fix('${esc(q)}${(S.atlNationalPau ? k === E.questionList(S).length - 1 && q4.length : k === 3) ?','${esc(q)}${k === 1 && E.syntaxText(S) ? `<p class="syntaxSentence">${runsHtml(E.syntaxRuns(E.syntaxText(S)))}</p>` : \'\'}${(S.atlNationalPau ? k === E.questionList(S).length - 1 && q4.length : k === 3) ?');
  fix('    });\n    const hue = Math.round(E.q4Space(S) * 567);','      if (k === 1 && E.syntaxText(S)) body += para(E.syntaxRuns(E.syntaxText(S)), \'<w:spacing w:before="60" w:after="0"/><w:ind w:left="709"/><w:jc w:val="center"/>\');\n    });\n    const hue = Math.round(E.q4Space(S) * 567);');
  return source;
}


export function editorialMotor(source){
  source=patch(source,'    const head = X.enunciado(lem, mode || \'modelo\');\n    const full = X.enunciado(lem, \'todas\');','    const head = X.vocabEnunciado(lem, mode || \'modelo\');\n    const full = X.vocabEnunciado(lem, \'todas\');','Enunciado de vocabulario');
  source=patch(source,'out.push({ lid, head: vocabLigatures(head, full, X.headOf(lem)), trad: g.trad, note: g.note,','out.push({ lid, head: vocabLigatures(head, full, X.headOf(lem)), participleHead: vocabLigatures(X.participleHead(lem,mode || \'modelo\'),X.participleHead(lem,\'todas\'),X.headOf(lem)), pos: lem.pos, trad: g.trad, note: g.note,','Participios del vocabulario');
  return patch(source,'module.exports = { lat, formsOf, form1, qty, syllableInfo, shortGloss, catOf, enunciado, headOf, plain, atone, deramise };',String.raw`// Collatinus distingue modelos de flexión: su ascendencia NO equivale
// necesariamente a la conjugación (audio hereda de capio, por ejemplo).
const vocabConjugations = {
  amo:'1ª', do:'1ª', imitor:'1ª', moneo:'2ª', licet:'2ª', uereor:'2ª',
  lego:'3ª', dico:'3ª', edo:'3ª', sequor:'3ª', capio:'3ª mixta', facio:'3ª mixta',
  patior:'3ª mixta', morior:'3ª mixta', audio:'4ª', scio:'4ª', potior:'4ª',
  fero:'irreg.', aio:'irreg.', uolo:'irreg.', nolo:'irreg.', malo:'irreg.',
  sum:'irreg.', absum:'irreg.', possum:'irreg.', prosum:'irreg.', fio:'irreg.', eo:'irreg.'
};
function participleHead(L, mode) {
  if (!(L.pos || '').includes('v')) return '';
  const p = form1(L,303), f = form1(L,315), n = form1(L,327);
  if (!p || !f || !n) return '';
  return qty(p,mode)+', –a, –um (pp. de '+qty(headOf(L),mode)+')';
}
function vocabEnunciado(L, mode) {
  const pos = L.pos || '', lemma = headOf(L);
  if (pos.includes('v') && !pos.includes('n')) {
    const conj = vocabConjugations[L.modeleNom];
    const present = form1(L,121) || lemma;
    const deponent = /r$/.test(plain(present));
    const perfect = form1(L,139), supine = form1(L,265);
    const pp = form1(L,303) || (supine && supine.replace(/[uūŭ]m$/u,'us'));
    const parts = [qty(present,mode)];
    if (deponent && pp) parts.push(qty(pp,mode)+' sum');
    if (!deponent && perfect) parts.push(qty(perfect,mode));
    // Semideponentes: no atribuir un perfecto sintético inexistente.
    if (!deponent && !perfect && pp && /\bsum\b/.test(L.indMorph || '')) parts.push(qty(pp,mode)+' sum');
    else if (!deponent && supine) parts.push(qty(supine,mode));
    return parts.join(', ')+(conj?' ('+conj+')':'');
  }
  const base=enunciado(L,mode);
  // c = conjunción, d = adverbio. El contexto resolverá c/d en la interfaz.
  if (pos && /^[cd]+$/.test(pos)) return base + (pos.includes('c')?' (conj.)':' (adv.)');
  return base;
}
module.exports = { lat, formsOf, form1, qty, syllableInfo, shortGloss, catOf, enunciado, vocabEnunciado, participleHead, headOf, plain, atone, deramise };`,'Paradigmas del vocabulario');
}

export function editorialVocabulary(source){
  return patch(source,'      const preferred = V.find([t && t.lplain, t && t.lemma, e.head]);',String.raw`      const selected = tokens.filter(token=>token.sel?.lid===e.lid);
      if (e.pos?.includes('c') && e.pos?.includes('d')) {
        const readings = selected.map(token=>token.sel?.morpho||'');
        const adv = readings.length && readings.every(reading=>/adverbio/i.test(reading));
        if (adv) e.head = e.head.replace(/\s*\(conj\.\)$/u,' (adv.)');
      }
      const preferred = V.find([t && t.lplain, t && t.lemma, e.head]);`,'Categoría contextual de las partículas');
}
