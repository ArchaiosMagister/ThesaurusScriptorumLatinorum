import {notebookTools} from './teaching-tools.mjs';
import { requiredPatches } from './required-patch.mjs';

export function integrateNotebookEditorWorkspace(source) {
  return requiredPatches(source, [
    ["import { bindLatinContext, createContextHistory, showLatinField }", `import { renderNotebookWords } from './atl-notebook-words.js';
import { dismissNotebookConsultation } from './latin-reading-card.js';
import { latinWords } from '../../shared/latin-context-edit.js';
import { bindLatinContext, createContextHistory, dismissLatinContext, showLatinField }`],
    ["        saved: next => {", "        saved: (next, slotTarget) => {"],
    [`            exportReview = null;
            paint();
        },
        status: setMessage, repaint: paint,`, `            exportReview = null;
            if (slotTarget && refreshChoiceSlot(slotTarget)) paintPreview();
            else paint();
        },
        status: setMessage, repaint: paint,`],
    ["                        term.querySelector('input')?.classList.add('it');", `                        const control = term.querySelector('input');
                        control.classList.add('it');
                        control.dataset.choiceSlotId = slot.id;`],
    ["function numberField(label, value, min, max, step, change, live = false) {",
      "function numberField(label, value, min, max, step, change, live = false, currentValue) {"],
    ["        if (n !== lastValid) {", "        if (n !== (currentValue?.() ?? lastValid)) {"],
    ["        input.value = String(lastValid);", "        input.value = String(currentValue?.() ?? lastValid);"],
    ["    let vocabularyAnalysisTimer;", `    let vocabularyAnalysisTimer;
    let updateNotebookWords;
    const wordAnalysis = {};
    let navigationRequest = 0, vocabularyRequest = 0;
    async function analyzeNotebookPlacement(placement) {
        const tokens = await options.onAnalyzeMorphology(placement.text.latin);
        return correctNotebookReadings(placement, tokens);
    }
    async function analyzeNotebookVocabulary(placement) {
        const tokens = options.onAnalyzeMorphology && await analyzeNotebookPlacement(placement);
        return options.onAnalyzeVocabulary(placement.text.latin, placement.vocabularyQuantityMode ?? 'modelo',
            undefined, tokens || undefined);
    }
    function refreshVisibleVocabulary(placementId) {
        if (selection()?.id !== placementId) return;
        const card = element.querySelector('.edition-vocab-entries');
        if (!card) return;
        const editing = () => card.contains(document.activeElement) &&
            document.activeElement.matches('input:not([type="checkbox"]), textarea');
        const refresh = () => {
            if (!card.isConnected || selection()?.id !== placementId || editing() ||
                card.querySelector('.edition-vocab-add:not([hidden])')) return;
            const focused = card.contains(document.activeElement) ? document.activeElement : null;
            const container = node('div');
            menuVocabulary(container, selection());
            const replacement = container.firstElementChild;
            card.replaceWith(replacement);
            if (focused instanceof HTMLButtonElement) {
                [...replacement.querySelectorAll('button')].find(button => button.textContent === focused.textContent &&
                    button.getAttribute('aria-label') === focused.getAttribute('aria-label'))?.focus({ preventScroll: true });
            }
        };
        if (editing() || card.querySelector('.edition-vocab-add:not([hidden])'))
            card.onfocusout = () => setTimeout(refresh, 0);
        else refresh();
    }
    function currentLatinSpacing() {
        return extraLatinSpacingPt(draft.format.fontSizePt, draft.format.lineSpacingPt);
    }
    function maximumExtraSpacing(format) {
        return Math.min(45, extraLatinSpacingPt(format.fontSizePt, 80));
    }
    function setLatinSpacing(extra) {
        apply((edition, at) => validateEdition({ ...edition, updatedAt: at,
            format: { ...edition.format, lineSpacingPt: exactLatinLineHeightPt(edition.format.fontSizePt, extra) } }));
        for (const control of element.querySelectorAll('.edition-latin-spacing input')) {
            if (document.activeElement !== control)
                control.value = String(currentLatinSpacing());
        }
    }`],
    ["    let bibliographyExpanded = true;\n", ""],
    ["    function menuText(panel, p) {\n        if (p.source.kind", `    function refreshTextTags(p) {
        const tagPanel = element.querySelector('.edition-tags-summary');
        if (tagPanel) renderTextTags(tagPanel, p);
        const warning = element.querySelector('.edition-tags-review');
        if (warning) renderTextReview(warning, p);
    }
    function menuText(panel, p) {
        const mutate = (key) => (value) => {
            const previousLatin = selection()?.text.latin;
            apply((e, at) => editPlacementText(e, p.id, key,
                key === 'latin' || key === 'title' ? value : value.trim() || null, at));
            if (key === 'title') {
                const option = element.querySelector('.edition-navigation select')?.selectedOptions[0];
                if (option?.value === p.id) option.textContent = selection()?.text.title || p.text.title;
            }
            if (key !== 'latin' || previousLatin === selection()?.text.latin) return;
            refreshTextTags(selection());
            scheduleNotebookVocabulary(p.id);
        };
        const title = textField('Título del texto', p.text.title, mutate('title'));
        const fields = node('div', 'edition-bibliography-fields');
        fields.append(textField('Autor', p.text.author ?? '', mutate('author')),
            textField('Obra', p.text.work ?? '', mutate('work')),
            textField('Pasaje o referencia', p.text.reference ?? '', mutate('reference')));
        const latin = textField('Texto latino', p.text.latin, mutate('latin'), true);
        latin.classList.add('edition-latin-field');
        const textArea = latin.querySelector('textarea');
        textArea.setAttribute('aria-label', 'Texto latino');
        textArea.lang = 'la';
        textArea.spellcheck = false;
        textArea.setAttribute('autocapitalize', 'off');
        textArea.setAttribute('autocorrect', 'off');
        const count = node('span', 'small muted edition-word-count');
        count.setAttribute('role', 'status');
        const updateCount = () => {
            const words = Array.from(latinWords(textArea.value)).length;
            count.textContent = words + (words === 1 ? ' palabra' : ' palabras');
        };
        for (const event of ['input', 'atl-latin-change']) {
            textArea.addEventListener(event, updateCount);
            textArea.addEventListener(event, () => dismissNotebookConsultation(textArea));
        }
        updateCount();
        latin.insertBefore(count, textArea);
        panel.append(title, fields, latin);
        bindNotebookContext(textArea, p);
        if (!options.onAnalyzeMorphology) panel.append(academics.renderTextSelect(p, textArea));
        const tools = node('div', 'edition-text-tools row');
        if (p.source.kind`],
    ["            panel.append(action('Actualizar desde el banco', () => refreshPlacementSource(p.id)));", `            tools.append(action('Actualizar desde el banco', () => refreshPlacementSource(p.id), 'tbtn'));`],
    [`        if (options.onEditGrammarTags) {
            const tags = placementGrammarTags(p);
            const tagPanel = node('section', 'edition-tags-summary');
            tagPanel.setAttribute('aria-label', 'Etiquetas del texto en edición');
            tagPanel.append(node('strong', '', 'Etiquetas gramaticales de este texto'));`, `        const tagPanel = node('details', 'edition-tags-summary');
        renderTextTags(tagPanel, p);
        tools.append(tagPanel);
        const warning = node('p', 'hint edition-tags-review');
        renderTextReview(warning, p);
        panel.append(tools, warning);
        if (!options.onAnalyzeMorphology) return null;
        const editionId = draft.id;
        const activePlacement = () => draft?.id === editionId && selection()?.id === p.id ? selection() : null;
        const words = renderNotebookWords(node, textArea, activePlacement, options.onAnalyzeMorphology, wordAnalysis);
        updateNotebookWords = words.update;
        return words.section;
    }
    function renderTextTags(tagPanel, p) {
            const tags = placementGrammarTags(p);
            tagPanel.replaceChildren(node('summary', '', 'Etiquetas gramaticales' +
                (tags.length ? ' (' + tags.length + ')' : '')));
`],
    [/            const review = \(p\.grammaticalSpans[\s\S]+?(?=        panel\.append\(tagPanel\);)/u, ""],
    [/        panel\.append\(tagPanel\);\n        \}\n        const mutate = [\s\S]+?(?=    function menuQuestions)/u, `    }
    function renderTextReview(warning, p) {
        const review = [...p.text.markup, ...(p.grammaticalSpans ?? []), ...(p.grammarReview ?? [])]
            .filter(item => item.reviewRequired);
        warning.hidden = !review.length;
        warning.textContent = review.length ? 'Revisa las marcas o lecturas afectadas: ' +
            [...new Set(review.map(item => '«' + item.exact + '»'))].join(', ') + '.' : '';
    }
    function scheduleNotebookVocabulary(placementId) {
        clearTimeout(vocabularyAnalysisTimer);
        ++vocabularyRequest;
        const placement = selection();
        if (!options.onAnalyzeVocabulary || placement?.id !== placementId) return;
        const editionId = draft.id, latin = placement.text.latin;
        vocabularyAnalysisTimer = setTimeout(() => {
            if (draft?.id === editionId && selection()?.id === placementId && selection().text.latin === latin)
                void refreshCollatinusVocabulary(placement, true);
        }, 700);
    }
`],
    ["        for (const q of p.questions) {\n            if (q.kind === 'choice') menuVocabulary(panel, p);", `        const translation = node('section', 'card edition-translation-card');
        translation.append(node('h3', '', 'Traducción y sintaxis'));
        panel.append(translation);
        for (const q of p.questions) {
            if (q.kind === 'choice') menuVocabulary(panel, p);`],
    [`            const heading = {
                translation: '1. Traducción', syntax: '2. Sintaxis',
                morphology: '3. Morfología', choice: '4. Elección',
            }[q.kind] ?? q.kind;`, `            const language = q.kind === 'translation' || q.kind === 'syntax';
            if (language) section.classList.remove('card');
            const heading = {
                translation: 'Traducción', syntax: 'Sintaxis',
                morphology: 'Análisis morfológico', choice: 'Preguntas y ejercicios',
            }[q.kind];`],
    ["            top.append(check, node('h3', '', heading), points);", "            top.append(node(language ? 'h4' : 'h3', '', heading), check, points);"],
    ["    function menuQuestions(panel, p) {", "    function menuQuestions(panel, p, textArea) {"],
    ["    function menuQuestions(panel, p, textArea) {", `    function refreshChoiceSlot({ placementId, questionId, optionId, slotId }) {
        const placement = selection();
        if (placement?.id !== placementId) return false;
        const choice = placement.questions.find(question => question.id === questionId)
            ?.options?.find(item => item.id === optionId);
        const slot = choice?.slots.find(item => item.id === slotId);
        const input = element.querySelector('[data-choice-slot-id="' + CSS.escape(slotId) + '"]');
        if (!input || !slot) return false;
        input.value = displayedAcademicSlotValue(choice.kind, slot);
        return true;
    }
    function menuQuestions(panel, p, textArea) {`],
    ["            menuQuestions(panel, placement);", "            menuQuestions(panel, placement, text.querySelector('textarea'));"],
    ["                academics.renderMorph(section, p, q);", `                const morphology = node('div', 'edition-morphology-body');
                academics.renderMorph(morphology, p, q);
                section.append(morphology);`],
    [`                section.append(action('Elegir palabra en el texto', () => {
                    const latin = element.querySelector('.edition-menu-text textarea');
                    latin?.focus({ preventScroll: true });
                    latin?.scrollIntoView({ block: 'center' });
                }, 'tbtn'));`, `                if (options.onAnalyzeMorphology) {
                    const actions = academics.renderTextSelect(p, textArea);
                    actions.querySelector('.hint')?.remove();
                    actions.prepend(action('Elegir palabra en el texto', () => {
                        textArea.focus();
                        textArea.scrollIntoView({ block: 'center' });
                    }, 'tbtn'));
                    section.append(actions);
                }`],
    ["            panel.append(section);\n        }\n        const total = scorePlacement", "            (language ? translation : panel).append(section);\n        }\n        const total = scorePlacement"],
    ["        if (isError)\n            return 'error';\n        if (value.startsWith('Cambios pendientes de guardar'))", `        if (isError && /^(?:No se puede guardar todavía|Error: cambios conservados)/u.test(value))
            return 'error';
        if (value.startsWith('Cambios pendientes de guardar'))`],
    ["    function setMessage(value, isError = false) {", `    let lastSaveState = 'notice';
    function setMessage(value, isError = false) {
        const state = visualSaveState(value, isError);
        if (state !== 'notice') lastSaveState = state;
        else if (draft && current && !saving && saveTimer === null &&
            JSON.stringify(draft) === JSON.stringify(current.edition)) lastSaveState = 'saved';`],
    ["el.dataset.saveState = visualSaveState(value, isError);", "el.dataset.saveState = lastSaveState;"],
    ["status.dataset.saveState = visualSaveState(message, error);", "status.dataset.saveState = lastSaveState;"],
    ["        paintPreview();\n    }\n    function apply(operation)", "        paintPreview();\n        updateNotebookWords?.();\n    }\n    function apply(operation)"],
    ["        element.replaceChildren();\n        const header = node('div', 'edition-toolbar');", `        const previousField = element.querySelector('.edition-menu-text textarea');
        if (previousField) {
            dismissLatinContext(previousField);
            dismissNotebookConsultation(previousField);
        }
        updateNotebookWords = undefined;
        element.replaceChildren();
        const header = node('div', 'edition-toolbar');`],
    ["            menuText(text, placement);\n            panel.append(text);", `            const words = menuText(text, placement);
            panel.append(text);
            if (words) panel.append(words);`],
    ["    let zoom = 85, loaded = false, loading = null;", "    let zoom = Math.min(85, Math.max(25, Math.floor((innerWidth - 28) / 7.94))), loaded = false, loading = null;"],
    ["'Zoom (%)', zoom, 50, 130, 5", "'Zoom (%)', zoom, 25, 130, 'any'"],
    ["zoomOut.disabled = zoom <= 50;", "zoomOut.disabled = zoom <= 25;"],
    ["zoom = Math.max(50, Math.min(130, value));", "zoom = Math.max(25, Math.min(130, value));"],
    ["        const nav = node('div', 'edition-navigation');", `        const nav = node('nav', 'edition-navigation');
        nav.setAttribute('aria-label', 'Navegación de textos del cuaderno');`],
    ["        previous.disabled = n === 0 || idx <= 0;", `        previous.disabled = n === 0 || idx <= 0;
        function navigationLabel(button, label, character) {
            button.setAttribute('aria-label', label);
            const arrow = node('span', 'edition-navigation-arrow', character);
            arrow.setAttribute('aria-hidden', 'true');
            button.replaceChildren(node('span', 'edition-navigation-label', label), arrow);
        }
        navigationLabel(previous, 'Anterior', '‹');`],
    ["        next.disabled = n === 0 || idx >= n - 1;", `        next.disabled = n === 0 || idx >= n - 1;
        navigationLabel(next, 'Siguiente', '›');`],
    ["        nav.append(previous, node('strong', 'edition-counter', n ? 'Texto ' + (idx + 1) + ' de ' + n : 'Sin textos'), next);", `        previous.dataset.navigate = 'previous';
        next.dataset.navigate = 'next';`],
    [`        nav.append(selector);
        const whole = action(session.mode === 'whole-notebook' ? 'Ver texto seleccionado' : 'Ver cuaderno completo', () => navigate(session?.mode === 'whole-notebook' ? { placementId: selection()?.id ?? draft.placements[0]?.id ?? '' } : 'whole'));
        whole.disabled = !n;
        nav.append(whole);
        nav.setAttribute('aria-label', 'Navegación de textos encima de la vista previa');`, `        selector.dataset.navigate = 'select';
        const counter = node('strong', 'edition-counter', n ? 'Texto ' + (idx + 1) + ' de ' + n : 'Sin textos');
        nav.append(previous, selector, counter, next);
        const whole = action('', () => {
            session = moveSession(draft, session, session.mode === 'whole-notebook'
                ? { placementId: selection().id } : 'whole');
            paintPreview();
        }, 'tbtn edition-preview-mode');
        whole.disabled = !n;`],
    ["        element.append(mobileSwitch);", `        const workbar = node('div', 'edition-workbar');
        workbar.dataset.view = mobile;
        workbar.append(mobileSwitch);
        element.append(workbar);`],
    ["        element.insertBefore(navMenus, mobileSwitch);", `        workbar.append(navMenus);
        workbar.append(nav);
        workbar.append((${notebookTools})(draft,selection(),action,navigate));
        window.parent.scriniumRecent?.('notebook',draft.id);`],
    ["        previewStack.append(nav);\n", ""],
    [`        if (options.onAddSource)
            bar.append(action('+ Añadir al cuaderno', options.onAddSource, 'btn btn-primary edition-add-source'));`, ''],
    ["        zoomControls.append(zoomIn, zoomField, zoomOut);\n        bar.append(zoomControls);", `        zoomControls.append(zoomOut, zoomField, zoomIn);
        const spacing = numberField('Interlineado latino del cuaderno (+pt)',
            extraLatinSpacingPt(draft.format.fontSizePt, draft.format.lineSpacingPt), 0, maximumExtraSpacing(draft.format),
            'any', setLatinSpacing, true, currentLatinSpacing);
        spacing.classList.add('edition-latin-spacing');
        bar.append(whole, zoomControls, spacing);`],
    [`        // Los controles Anterior / Siguiente van justo encima del papel; no se
        // reproducen en la cabecera ni alteran el modelo al cambiar de posición.
`, ''],
    ["        const placements = session.mode === 'whole-notebook' ? draft.placements :", `        const mode = element.querySelector('.edition-preview-mode');
        if (mode) {
            mode.textContent = session.mode === 'whole-notebook' ? 'Ver texto seleccionado' : 'Ver cuaderno completo';
        }
        const placements = session.mode === 'whole-notebook' ? draft.placements :`],
    ["x.format.lineSpacingPt = exactLatinLineHeightPt(n, extra);",
      "x.format.lineSpacingPt = exactLatinLineHeightPt(n, Math.min(extra, maximumExtraSpacing(x.format)));"],
    [`        spacing.append(numberField('Espacio adicional entre líneas (pt)', extraLatinSpacingPt(f.fontSizePt, f.lineSpacingPt), 0, 45, 'any', n => {
            update(x => { x.format.lineSpacingPt = exactLatinLineHeightPt(x.format.fontSizePt, n); });
        }, true), numberField('Separación entre preguntas (pt)'`, `        const latinSpacing = numberField('Espacio adicional entre líneas (pt)',
            extraLatinSpacingPt(f.fontSizePt, f.lineSpacingPt), 0, maximumExtraSpacing(f), 'any', setLatinSpacing, true, currentLatinSpacing);
        latinSpacing.classList.add('edition-latin-spacing');
        spacing.append(latinSpacing, numberField('Separación entre preguntas (pt)'`],
    ["    function changeEdition(id) {", `    function canEnrichOnSelection() { return true; }
    function changeEdition(id) {`],
    [`            const activePlacement = selection();
            if (autoApply && activePlacement) await academics.classifyMarkedMorphology(activePlacement.id);
            await completeVocabularyForSelection();
            paint();
        })();
    }
    function navigate(command) {`, `            if (canEnrichOnSelection()) {
                const activePlacement = selection();
                if (autoApply && activePlacement) await academics.classifyMarkedMorphology(activePlacement.id);
                await completeVocabularyForSelection();
            }
            paint();
        })();
    }
    function navigate(command) {`],
    [`        if (autoApply) await academics.classifyMarkedMorphology(placementId);
        await completeVocabularyForSelection();`, `        if (canEnrichOnSelection()) {
            if (autoApply) await academics.classifyMarkedMorphology(placementId);
            await completeVocabularyForSelection();
        }`],
    [`    function navigate(command) {
        return (async () => {
            if (!draft || !session || !await flush())
                return;
            academics.clear();
            vocabPreview = null;
            exportReview = null;
            session = moveSession(draft, session, command);
            const activePlacement = selection();
            if (autoApply && activePlacement) await academics.classifyMarkedMorphology(activePlacement.id);
            await completeVocabularyForSelection();
            paint();
        })();
    }`, `    async function navigate(command) {
        const request = ++navigationRequest;
        const editionId = draft?.id;
        const focused = document.activeElement?.dataset.navigate;
        if (!editionId || !session || !await flush() || draft?.id !== editionId ||
            request !== navigationRequest) return;
        ++vocabularyRequest;
        academics.clear();
        vocabPreview = null;
        exportReview = null;
        session = moveSession(draft, session, command);
        const placement = selection();
        paint();
        if (focused && document.activeElement === document.body) {
            const nav = element.querySelector('.edition-navigation');
            const control = nav?.querySelector('[data-navigate="' + focused + '"]:not(:disabled)');
            (control ?? nav?.querySelector('select'))?.focus({ preventScroll: true });
        }
        if (!canEnrichOnSelection()) return;
        if (autoApply && placement) {
            const isCurrent = () => draft?.id === editionId && request === navigationRequest &&
                selection()?.id === placement.id;
            void academics.classifyMarkedMorphology(placement.id, (source, question, words) => {
                if (!isCurrent()) return;
                const latest = selection();
                const currentQuestion = latest.questions.find(item => item.id === question.id);
                if (latest.text.latin !== source.text.latin ||
                    JSON.stringify(latest.text.markup) !== JSON.stringify(source.text.markup) ||
                    JSON.stringify(latest.grammarReview) !== JSON.stringify(source.grammarReview) ||
                    JSON.stringify(currentQuestion) !== JSON.stringify(question)) return;
                const updated = { ...currentQuestion, words };
                apply((edition, at) => validateEdition({ ...edition, updatedAt: at,
                    placements: edition.placements.map(item => item.id !== latest.id ? item : {
                        ...item, questions: item.questions.map(q => q.id === updated.id ? updated : q)
                    }) }));
                const body = element.querySelector('.edition-morphology-body');
                if (body && !body.contains(document.activeElement)) {
                    body.replaceChildren();
                    academics.renderMorph(body, selection(), updated);
                }
            }).catch(error => {
                if (isCurrent()) setMessage('No se pudo completar la morfología: ' + error.message, true);
            });
        }
        void completeVocabularyForSelection();
    }`],
    ["async function addCollatinusVocabulary(placementId, entries, latin) {", "async function addCollatinusVocabulary(placementId, entries, latin, isCurrent = () => true) {"],
    ["        if (!p || p.text.latin !== latin)\n            return false;\n        const seen", "        if (!p || p.text.latin !== latin || !isCurrent())\n            return false;\n        const seen"],
    [/            \/\/ Collatinus se resuelve de forma asíncrona\.[\s\S]+?se marcan por defecto\.'\);/u, `            refreshVisibleVocabulary(placementId);
            if (isCurrent() && selection()?.id === placementId)
                setMessage('Collatinus: ' + next.length +
                    ' entradas analizadas. Los nombres propios y gentilicios se marcan por defecto.');`],
    [`        const editionId = draft.id;
        const { id, text, vocabularyQuantityMode } = placement;
        try {
            const entries = await options.onAnalyzeVocabulary(text.latin, vocabularyQuantityMode ?? 'modelo');
            if (draft?.id === editionId)
                await addCollatinusVocabulary(id, entries, text.latin);
        } catch (error) {
            setMessage('Collatinus: ' + (error.message || String(error)), true);
        }`, `        const isCurrent = vocabularyAnalysisGuard(placement);
        try {
            const entries = await analyzeNotebookVocabulary(placement);
            if (isCurrent()) await addCollatinusVocabulary(placement.id, entries, placement.text.latin, isCurrent);
        } catch (error) {
            if (isCurrent()) setMessage('Collatinus: ' + (error.message || String(error)), true);
        }`],
    ["    async function completeVocabularyForSelection() {", `    function vocabularyAnalysisGuard(placement) {
        const editionId = draft.id, request = ++vocabularyRequest;
        return () => {
            const latest = selection();
            return vocabularyRequest === request && draft?.id === editionId && latest?.id === placement.id &&
                latest.text.latin === placement.text.latin &&
                latest.vocabularyQuantityMode === placement.vocabularyQuantityMode &&
                JSON.stringify(latest.grammarReview) === JSON.stringify(placement.grammarReview);
        };
    }
    async function completeVocabularyForSelection() {`],
    [`        if (!draft || !await flush())
            return;
        const source = draft.placements.find(x => x.id === p.id);
        if (!source)
            return;
        const editionId = draft.id, latin = source.text.latin;
        const qty = source.vocabularyQuantityMode ?? 'modelo';
        setMessage('Analizando vocabulario con Collatinus…');
        try {
            const entries = await options.onAnalyzeVocabulary(latin, qty);`, `        const source = selection();
        if (!draft || source?.id !== p.id) return;
        const isCurrent = vocabularyAnalysisGuard(source);
        if (!await flush() || !isCurrent()) return;
        setMessage('Analizando vocabulario con Collatinus…');
        try {
            const entries = await analyzeNotebookVocabulary(source);
            if (!isCurrent()) return;`],
    [`            if (!draft || draft.id !== editionId ||
                draft.placements.find(x => x.id === p.id)?.text.latin !== latin) {
                setMessage('El texto ha cambiado durante el análisis. No se ha sobrescrito el vocabulario.', true);
                return;
            }
`, ''],
    [`            const focus = document.activeElement;
            if (focus instanceof HTMLElement && focus.closest('.edition-vocab-add,.edition-menu-text textarea'))
                paintPreview();
            else
                paint();`, '            refreshVisibleVocabulary(p.id);'],
    ["            setMessage('No se pudo actualizar Collatinus: ' +", "            if (isCurrent()) setMessage('No se pudo actualizar Collatinus: ' +"],
    ["                            const candidates = await options.onAnalyzeVocabulary(latest.text.latin, latest.vocabularyQuantityMode ?? 'modelo');", `                            if (selection()?.id !== latest.id) return;
                            const isCurrent = vocabularyAnalysisGuard(latest);
                            const candidates = await analyzeNotebookVocabulary(latest);
                            if (!isCurrent()) return;`],
  ], 'Área de edición de Cuadernos');
}

export function alignNotebookWorkspaceHeader(source) {
  return requiredPatches(source, [
    ["            originalNew.textContent = '+';", "            originalNew.textContent = 'Crear cuaderno';"],
    ["            originalNew.setAttribute('aria-label', 'Nuevo cuaderno');", "            originalNew.removeAttribute('aria-label');"],
    ["    const header = document.querySelector('body > header');\n    for (const id", `    const header = document.querySelector('body > header');
    const addSlot = header?.querySelector('.atl-notebook-header-add');
    for (const id`],
    ["    const left = document.getElementById('editor');\n    const page", `    addSlot?.replaceChildren();
    const left = document.getElementById('editor');
    const page`],
    ["        summary.append(addPanel);", "        addSlot?.append(addPanel);"],
    ["    header.append(exportMenu.menu, setting);", `    const actions = el('div', 'atl-notebook-header-actions');
    actions.append(el('div', 'atl-notebook-header-add'), setting, exportMenu.menu);
    header.append(actions);`],
  ], 'Cabecera y lecturas del editor de Cuadernos');
}
