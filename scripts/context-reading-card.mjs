import { requiredPatches as patches } from './required-patch.mjs';

// Shared by the module-based notebook and the classic Examinator script.
// Only format labels. Saved readings still match Collatinus by their raw morphology.
export function displayMorphology(morph, indication) {
  const match = /^(nominativo|vocativo|acusativo|genitivo|dativo|ablativo|locativo) (singular|plural)$/u.exec(morph);
  if (!match) return morph;
  const marker = /(?:^|,\s*)([mfn])\.(?:\s+(?:pl|sg)\.)?\s*$/u.exec(indication ?? '');
  if (!marker || /\b[mfn]\./u.test(indication.slice(0, marker.index))) return morph;
  const gender = { m: 'masculino', f: 'femenino', n: 'neutro' }[marker[1]];
  return [match[1], gender, match[2]].join(' ');
}

export function integrateNotebookContextCard(source) {
  return patches(source, [
    ["morph || 'Análisis no disponible'", "displayMorphology(morph, cand.im) || 'Análisis no disponible'"],
    ['export function attachLatinReadingCards(root, analyze, underline = null) {',
      `import { selectedTokens } from '../../shared/latin-context-academic.js';
import { fillLexicalCard } from '../../shared/scrinium-lexico/reading-controls.mjs';
${displayMorphology}
let contextReader;
let contextField;
export function dismissNotebookConsultation(field) {
    if (contextField !== field) return;
    contextReader?.();
    contextReader = contextField = undefined;
}
export function consultNotebookSelection(field, analyze, latin, range, point, saveReading, lexical, requestGaffiot = false) {
    contextReader?.();
    const reader = attachLatinReadingCards(field, analyze, null, false);
    contextReader = reader;
    contextField = field;
    reader.consult({ paragraph: field, ...range, latin, word: latin.slice(range.start, range.end),
        rect: new DOMRect(point.x, point.y, 0, 0), restoreFocus: point.anchor, manual: true, saveReading,
        lexical, requestGaffiot });
}
export function attachLatinReadingCards(root, analyze, underline = null, interactive = true) {`],
    ["        const latin = hit.paragraph.textContent ?? '';", "        const latin = hit.latin ?? hit.paragraph.textContent ?? '';"],
    ["    function fill(card, token, rect) {\n        card.querySelector('.edition-lexical-card-body')?.remove();",
      `    function fill(card, token, rect, append = false, saveReading) {
        if (!append) card.querySelector('.edition-lexical-card-body')?.remove();`],
    ["        const body = el('div', 'edition-lexical-card-body');", `        const body = el('div', 'edition-lexical-card-body');
        body.lexicalEvidence = token?.manualReading ? null : token?.latinEvidence;
        if (append && token) body.append(el('strong', 'edition-lexical-card-form', token.w));`],
    ["'Más probable según el contexto · '", "token.manualReading ? 'Lectura elegida · ' : 'Más probable según el contexto · '"],
    ["        card.append(body);", `        if (saveReading && token) {
            const alternatives = token.cands.flatMap(candidate => candidate.morphos.map(morpho => ({
                label: candidate.lemma + ' · ' + (displayMorphology(morpho, candidate.im) || candidate.im || 'sin descripción'),
                lid: candidate.lid, morpho
            })));
            if (alternatives.length > 1) {
                const label = el('label', 'edition-lexical-choice', 'Lectura de esta palabra');
                const choices = el('select', 'field-control');
                choices.append(new Option('Seleccionar lectura', ''));
                for (const [index, reading] of alternatives.entries()) {
                    const option = new Option(reading.label, String(index));
                    option.selected = reading.lid === token.sel?.lid && reading.morpho === token.sel?.morpho;
                    choices.append(option);
                }
                const feedback = el('p', 'small muted');
                feedback.setAttribute('role', 'status');
                const save = el('button', 'tbtn', 'Guardar lectura');
                save.type = 'button';
                save.onclick = async () => {
                    if (!choices.value) return;
                    const { lid, morpho } = alternatives[Number(choices.value)];
                    save.disabled = true;
                    try {
                        feedback.textContent = await saveReading(token, { lid, morpho })
                            ? 'Lectura guardada.' : 'No se pudo guardar la lectura.';
                    } catch (error) { feedback.textContent = error.message; }
                    finally { save.disabled = false; }
                };
                label.append(choices);
                body.prepend(label, save, feedback);
            }
        }
        card.append(body);`],
    ["        document.body.append(card);", `        document.body.append(card);
        if (hit.restoreFocus && hit.restoreFocus !== hit.paragraph) {
            const exit = card.querySelector('.edition-lexical-close');
            const restore = () => hit.restoreFocus.focus({ preventScroll: true });
            exit.focus({ preventScroll: true });
            exit.addEventListener('click', restore);
            card.addEventListener('keydown', event => { if (event.key === 'Escape') restore(); });
        }`],
    ["            const token = result.find(t => t.s === hit.start && t.e === hit.end && t.w === hit.word) ?? null;\n            fill(card, token, hit.rect);",
      `            if (hit.manual) {
                const current = hit.paragraph.value ?? hit.paragraph.textContent;
                if (!hit.paragraph.isConnected || current !== latin) { close(); return; }
                let tokens = selectedTokens(result, latin, hit);
                const exact = tokens.length === 1 && tokens[0].s === hit.start && tokens[0].e === hit.end;
                if (!tokens.length && hit.word.trim() !== latin.trim()) tokens = await analyze(hit.word);
                if (req !== latest || !card.isConnected || !hit.paragraph.isConnected ||
                    (hit.paragraph.value ?? hit.paragraph.textContent) !== latin) return;
                card.querySelector('.edition-lexical-card-body')?.remove();
                if (tokens.length > 1) tokens.forEach(token => fill(card, token, hit.rect, true));
                else fill(card, tokens[0] ?? null, hit.rect, false, exact ? hit.saveReading : undefined);
            } else {
                const token = result.find(t => t.s === hit.start && t.e === hit.end && t.w === hit.word) ?? null;
                fill(card, token, hit.rect);
            }
            const extension = hit.lexical ?? (hit.paragraph.dataset.placementId ?
                underline?.lexical?.(hit.paragraph.dataset.placementId) : undefined);
            void fillLexicalCard(card, hit, {
                latin, ...extension, analysisLatin: latin, tokens: result,
                requested: hit.requestGaffiot,
                current: () => req === latest && (hit.paragraph.value ?? hit.paragraph.textContent) === latin &&
                    (!extension?.current || extension.current()),
                layout: () => position(card, hit.rect)
            }).catch(() => {});`],
    ["    let pointerDown = null;", "    let pointerDown = null;\n    let lastRect = null;"],
    ["        if (window.matchMedia('(max-width: 560px)').matches) {", "        const compact = window.matchMedia('(max-width: 560px)').matches;\n        card.classList.toggle('edition-lexical-sheet', compact);\n        if (compact) {"],
    ["        const y = below + card.offsetHeight < window.innerHeight - 12 ? below : Math.max(10, above);", "        const proposed = below + card.offsetHeight < window.innerHeight - 12 ? below : above;\n        const y = Math.max(0, Math.min(Math.max(0, window.innerHeight - card.offsetHeight - 8), Math.max(8, proposed)));"],
    ["        pop = card;\n        position(card, hit.rect);", "        pop = card;\n        lastRect = hit.rect;\n        position(card, hit.rect);"],
    ["    document.addEventListener('keydown', escape);", "    function resizeCard() {\n        if (pop?.isConnected && lastRect) position(pop, lastRect);\n    }\n    window.addEventListener('resize', resizeCard);\n    window.visualViewport?.addEventListener('resize', resizeCard);\n    document.addEventListener('keydown', escape);"],
    ["        document.removeEventListener('keydown', escape);", "        window.removeEventListener('resize', resizeCard);\n        window.visualViewport?.removeEventListener('resize', resizeCard);\n        document.removeEventListener('keydown', escape);"],
    ["    root.addEventListener('pointermove', move);", "    if (interactive) {\n    root.addEventListener('pointermove', move);"],
    ["    document.addEventListener('pointerdown', outside);", "    }\n    document.addEventListener('pointerdown', outside);"],
    ["    return () => {\n        cancelHover();", "    const dispose = () => {\n        cancelHover();"],
    ["        document.removeEventListener('keydown', escape);\n    };", "        document.removeEventListener('keydown', escape);\n    };\n    dispose.consult = show;\n    return dispose;"]
  ], 'Consulta contextual de Collatinus en Banco y Cuaderno');
}

export function integrateExamContextCard(source) {
  const prepared = source.replaceAll("(hit.literature ? 'literatura' : 'texto') + ':' +",
    "(hit.literature ? 'literatura' : hit.paragraph.dataset.textOption || 'texto') + ':' +");
  return patches(prepared, [
    ["  let popup = null, opened = '', request = 0, hoverTimer, downAt = null;", `${displayMorphology}
  let popup = null, opened = '', request = 0, hoverTimer, downAt = null, active = null, cardResize;`],
    ["morph || 'Análisis no especificado'", "displayMorphology(morph, cand.im) || 'Análisis no especificado'"],
    ["  function dismiss() {\n    request++;","  function dismiss() {\n    cardResize?.disconnect();\n    cardResize = undefined;\n    active = null;\n    request++;"],
    ["  function reset() { cancelHover(); dismiss(); }", `  function activeCurrent() {
    if (!active || !popup?.isConnected || M.S !== active.exam) return false;
    const {hit,passage,source} = active;
    const field = hit.paragraph;
    return field.isConnected && (field.value ?? field.textContent) === hit.latin &&
      passage === passageFor(field) && source === (hit.literature ? active.exam.literatura?.texto : passage?.texto);
  }
  function reset() {
    cancelHover();
    // Preview redraws replace sheet nodes, not the editor's textarea.
    if (active?.hit.manual && active.hit.paragraph instanceof HTMLTextAreaElement && activeCurrent()) {
      locate(popup,active.hit.rect);
      return;
    }
    dismiss();
  }`],
    ["    popup = card;\n    locate(card, hit.rect);",`    popup = card;
    active = {exam,passage,source,hit};
    locate(card, hit.rect);
    // Opening dictionary settings, selecting a local file and asynchronous
    // results can grow the card after its initial positioning.
    if (typeof ResizeObserver === 'function') {
      cardResize = new ResizeObserver(() => {
        if (popup === card && activeCurrent()) locate(card, hit.rect);
      });
      cardResize.observe(card);
    }`],
    ["    const top = below + card.offsetHeight <= window.innerHeight - 12\n      ? below : Math.max(10, rect.top - card.offsetHeight - 10);",
      `    const proposed = below + card.offsetHeight <= window.innerHeight - 12
      ? below : rect.top - card.offsetHeight - 10;
    const top = Math.max(0, Math.min(Math.max(0, window.innerHeight - card.offsetHeight - 8), Math.max(8, proposed)));`],
    ["    if (window.innerWidth <= 600) return; // Hoja inferior: CSS móvil.",
      "    if (window.innerWidth <= 600) { for (const key of ['width','top','left']) card.style.removeProperty(key); return; } // Hoja inferior: CSS móvil."],
    ["    if (popup) dismiss(); // Evitar fichas descolocadas después del zoom/giro.",
      "    if (!popup) return;\n    if (activeCurrent()) locate(popup,active.hit.rect);\n    else dismiss();"],
    ["  function tokenAt(tokens, hit) {", `  const passageFor = field => field.dataset.textOption === 'B' ? M.S.textoB : M.S;
  async function selectionAnalysis(field, latin, range, literature, sourceOffsets = false) {
    const exam = passageFor(field);
    const raw = literature ? exam.literatura?.texto : exam.texto;
    const tokens = !literature && raw === exam.textAnalyzed ? exam.tokens : await analyzed(raw);
    if (sourceOffsets || field instanceof HTMLTextAreaElement)
      return { selected: tokens.filter(token => token.s >= range.start && token.e <= range.end &&
        latin.slice(token.s, token.e) === token.w), tokens, analysisLatin: raw };
    const selected = wordList(latin).map((word, ordinal) => ({ ...word, ordinal }))
      .filter(word => word.start >= range.start && word.end <= range.end)
      .map(word => tokenAt(tokens, word)).filter(Boolean);
    return { selected, tokens, analysisLatin: raw };
  }
  function tokenAt(tokens, hit) {`],
    ["  function render(card, token, hit) {\n    card.querySelector('.ex-latin-card-body')?.remove();",
      "  function render(card, token, hit, append) {\n    if (!append) card.querySelector('.ex-latin-card-body')?.remove();"],
    ["    const body = node('div', 'ex-latin-card-body');",
      "    const body = node('div', 'ex-latin-card-body');\n    body.lexicalEvidence = token?.manualReading ? null : token?.latinEvidence;\n    if (append && token) body.append(node('strong', '', token.w));"],
    ["    const source = hit.literature ? exam.literatura?.texto : exam.texto;",
      "    const passage = passageFor(hit.paragraph);\n    const source = hit.literature ? exam.literatura?.texto : passage?.texto;"],
    ["      if (current !== request || M.S !== exam ||\n          !sheet.contains(hit.paragraph) || hit.paragraph.textContent !== hit.latin ||\n          source !== (hit.literature ? exam.literatura?.texto : exam.texto)) return;",
      "      if (current !== request) return;\n      if (!activeCurrent()) { dismiss(); return; }"],
    ["      const { token } = await tokenFor(hit, exam);", `      const analysis = hit.manual ?
        await selectionAnalysis(hit.paragraph, hit.latin, hit, hit.literature) : await tokenFor(hit, passage);
      let tokens = hit.manual ? analysis.selected : [analysis.token];
      if (hit.manual && !tokens.length && hit.word.trim() !== hit.latin.trim()) tokens = await analyzed(hit.word);`],
    ["      render(card, token, hit);",
      `      card.querySelector('.ex-latin-card-body')?.remove();
      if (tokens.length > 1) tokens.forEach(token => render(card, token, hit, true));
      else render(card, tokens[0], hit);
      const section = hit.literature ? exam.literatura : passage;
      void M.atlLatinContext?.addExamLexicalControls(card, hit, exam, section, analysis, () =>
        current === request && M.S === exam && section === (hit.literature ? exam.literatura : passageFor(hit.paragraph)) &&
        section.texto === source && (hit.paragraph.value ?? hit.paragraph.textContent) === hit.latin,
      () => locate(card, hit.rect)).catch(() => {});`],
    ["    if (!finePointer || event.buttons || event.pointerType === 'touch') return;",
      "    if (!finePointer || event.buttons || event.pointerType === 'touch' || document.querySelector('.atl-latin-context')) return;"],
    ["  sheet.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });",
      "  sheet.addEventListener('pointerdown', (e) => { cancelHover(); downAt = { x: e.clientX, y: e.clientY }; });"],
    ["  M.LatinReader = { reset };", `  M.LatinReader = { reset, hitAt,
    async tokensForSelection(...args) { return (await selectionAnalysis(...args)).selected; },
    consult(field, latin, range, point, literature, requestGaffiot = false, saveLexical) {
      return show({ paragraph: field, latin, ...range, word: latin.slice(range.start, range.end),
        rect: new DOMRect(point.x, point.y, 0, 0), literature, manual: true, requestGaffiot, saveLexical });
    }
  };`]
  ], 'Consulta contextual de Collatinus en Examinator');
}
