import { bankReader } from './teaching-tools.mjs';
import { requiredPatch } from './required-patch.mjs';

// Keep this transformation independently testable: its anchors refer to
// the template produced by integrateNotebook, not to the vendored engine.
export function guardBankRefresh(source) {
  const replace = (before, after) => {
    source = requiredPatch(source, before, () => after, 'Protección de interacción del banco');
  };
  replace('    const refreshResults = () => {', `    const analysisPresentation = result => JSON.stringify([result?.automatic ?? [], result?.pending ?? []]);
    let refreshAfterActions = false;
    bank.addEventListener('toggle', event => {
        if (!refreshAfterActions || !event.target.matches('.atl-actions') || bank.querySelector('.atl-actions[open]')) return;
        refreshAfterActions = false;
        refreshResults();
    }, true);
    const refreshResults = () => {`);
  replace('            if (interactionPending()) { refreshResults(); return; }', `            if (bank.querySelector('.atl-actions[open]')) {
                refreshAfterActions = true;
                return;
            }
            if (interactionPending()) { refreshResults(); return; }
            if (document.querySelector('.modal-bg')) { refreshResults(); return; }`);
  // Only actual changes in visible analysis justify rebuilding cards. The
  // current flag affects analysis scheduling, not labels, filters or difficulty.
  replace('        analysisIndex.clear();', `        const previousAnalysis = new Map(analysisIndex);
        analysisIndex.clear();`);
  replace('        if (interactionPending()) refreshResults(); else populate();', `        const changed = [...new Set([...previousAnalysis.keys(), ...analysisIndex.keys()])].some(id =>
            analysisPresentation(previousAnalysis.get(id)) !== analysisPresentation(analysisIndex.get(id)));
        if (changed) refreshResults();`);
  replace('            if (JSON.stringify(previous) !== JSON.stringify(next) && (previous || next.automatic.length || next.pending.length))',
    '            if (analysisPresentation(previous) !== analysisPresentation(next))');
  replace('    refreshBankUses = () => { if (bank.isConnected && bankState.usage) populate(); };',
    '    refreshBankUses = () => { if (bank.isConnected && bankState.usage) refreshResults(); };');
  return source;
}

export function modernizeBank(source) {
  const replace = (before, after) => {
    if (source.split(before).length !== 2) throw Error('Revisar la interfaz del banco: ' + before);
    source = source.replace(before, () => after);
  };
  replace('    bank.append(listing);', `    bank.append(listing);
    if (!administration) (${bankReader})(bank,listing,resultsHeader,button,el);`);
  replace('            rowSummary.append(read);', `            read.study = inline => openResultsReader(text, navigation, undefined, { ...inline, openReader, filters, words: wordCount(text.latin) });
            rowSummary.append(read);`);
  replace("        if (!selected.size) {", "        if (![...selected].some(bankTagAssignable)) {");
  replace("        for (const id of selected) {", "        for (const id of [...selected].filter(bankTagAssignable)) {");
  replace("    manual.append(search);", "    manual.append(createInfinitiveAssignment(setTag), search);");
  replace("            const chip = el('span', 'grammar-chip', nameOf(id));", `            const chip = isInfinitiveTag(id)
                ? button(nameOf(id) + ' ×', () => setTag(id, false), 'grammar-chip')
                : el('span', 'grammar-chip', nameOf(id));
            if (isInfinitiveTag(id)) chip.setAttribute('aria-label', 'Quitar «' + nameOf(id) + '»');`);
  replace("                for (const tag of all) {",
    "                for (const tag of all.filter(item => bankTagAssignable(item.id) || (item.id === acceptedTag && !isGrammarGrouping(item.id) && !isRetiredTag(item.id)))) {");
  replace("    const manual = el('details', 'cuaderno-bank-manual');",
    `    const custom = el('form', 'atl-create-tag');
    const name = el('input');
    name.placeholder = 'Ej. Repaso del segundo trimestre';
    name.setAttribute('aria-label', 'Nombre de etiqueta propia');
    const feedback = el('p', 'small muted');
    feedback.setAttribute('role', 'status');
    const create = button('Añadir etiqueta propia', () => {
        const label = name.value.trim();
        if (!isCustomTagLabelValid(label)) {
            feedback.textContent = 'Introduce un nombre de etiqueta válido.';
            name.focus();
            return;
        }
        let tag = findTagByLabel(label, all);
        if (tag && !bankTagAssignable(tag.id)) {
            feedback.textContent = 'Ese nombre se reserva para una categoría gramatical.';
            return;
        }
        if (!tag) {
            tag = { id: 'custom.' + crypto.randomUUID(), label, kind: 'custom', parentId: null };
            all.push(tag);
            appendTagOption(tag, list);
        }
        setTag(tag.id, true);
        feedback.textContent = '«' + tag.label + '» se aplicará al guardar.';
        name.value = '';
        name.focus();
    }, 'hbtn');
    custom.addEventListener('submit', event => { event.preventDefault(); create.click(); });
    custom.append(el('strong', '', 'Etiqueta propia'), name, create, feedback);
    panel.append(custom);
    const manual = el('details', 'cuaderno-bank-manual');`);
  replace("    for (const tag of all) {\n        const label = el('label', 'cuaderno-bank-tag-option'), check = el('input');",
    "    function appendTagOption(tag, target) {\n        const label = el('label', 'cuaderno-bank-tag-option'), check = el('input');");
  replace("        list.append(label);\n    }\n    search.addEventListener('input', () => {",
    "        target.append(label);\n    }\n    for (const tag of all.filter(item => bankTagAssignable(item.id) && !isInfinitiveTag(item.id))) appendTagOption(tag, list);\n    search.addEventListener('input', () => {");
  replace("                        const next = attachGrammarTags(saved.corpus, text.id, [...selected], allGrammarTags(corpus));",
    `                        const live = saved.corpus.texts.find(item => item.id === text.id);
                        if (live.latin !== text.latin || JSON.stringify([...live.tagIds].sort()) !== JSON.stringify([...text.tagIds].sort()))
                            throw Error('El texto o sus etiquetas cambiaron en otra pestaña. Cierra esta ventana y vuelve a abrir la ficha.');
                        const latest = allGrammarTags(saved.corpus, allGrammarTags(corpus));
                        const ids = [...selected].map(id => {
                            const staged = all.find(tag => tag.id === id);
                            return latest.some(tag => tag.id === id) ? id : findTagByLabel(staged.label, latest)?.id ?? id;
                        });
                        const next = attachGrammarTags(saved.corpus, text.id, compactGrammarTags(ids), [...latest, ...all]);`);
  replace("el('span', 'cuaderno-bank-eyebrow', 'ARCHIVO DE TEXTOS'), el('h4', '', 'Banco de textos propios'), el('p', 'small muted', 'Consulta, ordena y edita tus pasajes sin abrir un cuaderno.')",
    "el('h4', '', bankSections[section])");
  replace("    bankActions.append(button('Pegar en el banco', () => pasteText('bank'), 'hbtn primary'), button('Biblioteca latina', openLibrary, 'hbtn'), button('Importar Word al banco', () => importWord('bank'), 'hbtn'), button('Auditar textos repetidos', openDuplicateAudit, 'hbtn'));",
    `    const addActions = el('div', 'atl-bank-action-group');
    const addMenu = actionDisclosure('Añadir', 'atl-add-menu');
    const management = actionDisclosure('Más ▾', 'atl-management');
    management.summary.setAttribute('aria-label', 'Más opciones del banco');
    addActions.append(addMenu.menu);
    const maintenance = management.panel;
    for (const link of [...nav.children]) {
        if (!['Importación y administración', 'Selectividad'].includes(link.textContent) && !link.hasAttribute('aria-current'))
            maintenance.append(link);
    }
    nav.remove();
    addMenu.panel.append(button('Pegar texto', () => pasteText('bank'), 'hbtn'),
        button('Biblioteca latina', openLibrary, 'hbtn'),
        button('Importar Word o TXT', () => importWord('bank'), 'hbtn'),
        button('Importar PDF · PAU CV', openPauCvImport, 'hbtn'),
        button('Importar PDF · Selectividad', openNationalPauImport, 'hbtn'));
    addActions.append(management.menu);
    maintenance.append(button('Auditar textos repetidos', openDuplicateAudit, 'hbtn'));
    maintenance.append(button('Importar o exportar copias JSON', () => window.parent.document.getElementById('app-backup').click(), 'hbtn'),
        button('Descargar plantilla TXT', downloadTeacherTxtTemplate, 'hbtn'));
    bankActions.append(addActions);
`);
  const from = source.indexOf("    bankToolbar.append(bankField('Buscar'");
  const to = source.indexOf('    const resetBankFilters', from);
  if (from < 0 || to < 0) throw Error('Revisar los filtros del banco.');
  source = source.slice(0, from) + `    bankToolbar.classList.add('atl-search-toolbar');
    const searchField = bankField(dedicated ? 'Buscar en Selectividad' : 'Buscar en el banco', search, 'cuaderno-bank-search');
    if (dedicated) search.setAttribute('aria-label', 'Buscar en Selectividad');
    search.placeholder = 'Título, texto latino, autor, obra o referencia…';
    const searchClear = button('×', () => { search.value = ''; search.dispatchEvent(new Event('input')); search.focus(); }, 'atl-search-clear');
    searchClear.setAttribute('aria-label', 'Borrar búsqueda');
    searchClear.hidden = !search.value;
    searchField.append(searchClear);
    bankToolbar.append(searchField);
    const viewSelect = el('select');
    viewSelect.append(new Option('Por corpus', 'grouped'), new Option('Lista continua', 'list'));
    viewSelect.value = bankState.view ?? 'grouped';
    viewSelect.addEventListener('change', () => {
        bankState.view = viewSelect.value;
        populate();
    });
    const display = actionDisclosure('Vista', 'atl-bank-display');
    display.summary.setAttribute('aria-label', 'Visualización');
    display.panel.append(bankField('Ordenar por', sortSelect, ''), bankField('Vista', viewSelect, ''));
    bankToolbar.append(display.menu);
    const moreFilters = el('dialog', 'atl-bank-more atl-filter-drawer');
    moreFilters.id = 'atl-bank-more-filters';
    moreFilters.setAttribute('aria-labelledby', 'atl-filter-title');
    const filterToggle = button('Filtros', () => {
        moreFilters.showModal();
        filterToggle.setAttribute('aria-expanded', 'true');
        scheduleFacetCounts();
    }, 'hbtn atl-filter-toggle');
    filterToggle.setAttribute('aria-controls', moreFilters.id);
    filterToggle.setAttribute('aria-haspopup', 'dialog');
    filterToggle.setAttribute('aria-expanded', 'false');
    moreFilters.addEventListener('close', () => {
        filterToggle.setAttribute('aria-expanded', 'false');
        filterToggle.focus({ preventScroll: true });
    });
    const filterHeader = el('header', 'atl-filter-header');
    const filterTitle = el('h3', '', 'Filtros');
    filterTitle.id = 'atl-filter-title';
    const closeFilters = button('Cerrar', () => moreFilters.close(), 'hbtn');
    closeFilters.autofocus = true;
    filterHeader.append(filterTitle, closeFilters);
    const filterFields = el('div', 'atl-bank-more-fields');
    filterFields.append(bankField('Autor', authorSelect, ''), bankField('Obra', filters.work, ''),
        bankField('Referencia', filters.reference, ''));
    const characteristics = el('div', 'atl-bank-more-fields');
    characteristics.append(bankField('Curso', filters.course, ''), bankField('Dificultad', difficultySelect, ''));
    const provenance = el('div', 'atl-bank-more-fields');
    provenance.append(bankField('Procedencia', filters.origin, ''), bankField('Uso', filters.usage, ''));
    const advancedTop = el('div', 'atl-advanced-top');
    const advancedSection = (title, id, content, active) => {
        const details = el('details', 'atl-advanced-section');
        details.dataset.section = id;
        const summary = el('summary', 'atl-advanced-summary');
        summary.append(el('span', '', title));
        details.append(summary, content);
        bankState.advancedOpen ??= {};
        details.open = bankState.advancedOpen[id] ?? active;
        details.addEventListener('toggle', () => { bankState.advancedOpen[id] = details.open; });
        return details;
    };
    const examFields = el('div', 'atl-bank-more-fields');
    examFields.append(bankField('Comunidad autónoma', filters.examCommunity, ''), bankField('Año', filters.examYear, ''),
        bankField('Convocatoria', filters.examSession, ''), bankField('Modelo', filters.examModel, ''), bankField('Opción', filters.examOption, ''),
        bankField('Estado', filters.examProgress, ''));
    const progressBar = el('div', 'atl-pau-progress');
    const pauTexts = pauGroups.active.filter(text => selectividadMetadata(text) && !isPauModel(text));
    const doneCount = pauTexts.filter(pauIsDone).length;
    const progressSummary = el('span', 'small muted', doneCount + ' de ' + pauTexts.length + ' textos hechos');
    const resetDone = button('Reiniciar todos los «Hecho»', async () => {
        if (!window.confirm('¿Desmarcar todos los textos de Selectividad hechos para empezar un nuevo curso? No se borrará ningún texto ni etiqueta.')) return;
        resetDone.disabled = true;
        try {
            await setPauDone(null, false);
            M.toast('Estados de Selectividad reiniciados.');
        } finally { resetDone.disabled = false; }
    }, 'hbtn');
    resetDone.disabled = !doneCount;
    progressBar.append(progressSummary, resetDone);
    maintenance.append(progressBar);
    advancedTop.append(advancedSection('Gramática', 'grammar', filters.panel, Boolean(bankState.tags.length || bankState.includePending)),
        advancedSection('Autor, obra y referencia', 'bibliography', filterFields, Boolean(bankState.author !== 'all' || bankState.work || bankState.reference)),
        advancedSection('Selectividad', 'pau', examFields, Boolean(bankState.examYear || bankState.examCommunity || bankState.examProgress || bankState.examSession || bankState.examModel || bankState.examOption)),
        advancedSection('Características del texto', 'characteristics', characteristics, Boolean(bankState.course || bankState.difficulty)),
        advancedSection('Procedencia y uso', 'origin', provenance, Boolean(bankState.origin || bankState.usage)));
    moreFilters.append(filterHeader, advancedTop);
    {
        const archive = el('details', 'atl-exam-archive');
        archive.append(el('summary', '', 'Archivo por comunidades'));
        const list = el('div', 'atl-exam-community-list');
        for (const option of [...filters.examCommunity.options].slice(1)) {
            list.append(button(option.label, () => {
                filters.setExamMode('only');
                filters.examCommunity.value = option.value;
                filters.examCommunity.dispatchEvent(new Event('change'));
                filters.examCommunity.focus({ preventScroll: true });
            }, 'hbtn'));
        }
        archive.append(list);
        examFields.append(archive);
    }
    const filterChips = el('div', 'grammar-chips atl-bank-active-tags');
    filterChips.setAttribute('aria-label', 'Filtros activos');
    filterChips.addEventListener('click', event => {
        if (event.target.closest('button')) filterToggle.focus({ preventScroll: true });
    });
` + source.slice(to);
  source = guardBankRefresh(source);
  replace('    bankToolbar.append(resetBankFilters);', '');
  replace("    const showBank = view === 'banco';", `    const showBank = view === 'banco';
    if (!showBank) bankView?.querySelector('.atl-filter-drawer[open]')?.close();`);
  replace("            bankView.querySelector('[aria-current=\"page\"]').focus({ preventScroll: true });",
    "            bankView.querySelector('.cuaderno-bank-main-actions .atl-bank-action-group > button')?.focus({ preventScroll: true });");
  replace("        sortSelect.value = defaultSort;\n        difficultySelect.value = '';",
    "        difficultySelect.value = '';");
  replace("        search.value = '';\n        authorSelect.value = 'all';", "        authorSelect.value = 'all';");
  replace("        resetBankFilters.disabled = !isFiltered && sortSelect.value === defaultSort && criteria.mode === 'all';",
    "        resetBankFilters.disabled = !filterChips.childElementCount;");
  replace("    bankHeading.append(bankHeadingCopy, el('span', 'cuaderno-bank-total', scopedTexts.length + (scopedTexts.length === 1 ? ' texto distinto' : ' textos distintos')));",
    "    bankHeading.append(bankHeadingCopy);");

  replace('    bank.append(bankToolbar, filters.panel);', `    const showResults = button('Ver resultados', () => moreFilters.close(), 'hbtn primary');
    const filterFooter = el('footer', 'atl-filter-footer');
    filterFooter.append(resetBankFilters, showResults);
    moreFilters.append(filterFooter);
    const searchPanel = el('div', 'atl-bank-search-panel');
    bank.append(bankToolbar, searchPanel, moreFilters);`);
  replace('    bank.append(bankResultCount);', `    const resultsHeader = el('div', 'atl-bank-results-header');
    const filterCount = el('span', 'atl-filter-count');
    filterCount.setAttribute('aria-hidden', 'true');
    filterToggle.replaceChildren(el('span', '', 'Filtros'), filterCount);
    const filterTools = el('div', 'atl-filter-tools');
    const corpusOptions = el('div', 'atl-corpus-options');
    corpusOptions.setAttribute('role', 'group');
    corpusOptions.setAttribute('aria-label', 'Corpus');
    const corpusButtons = new Map();
    for (const [mode, label] of [['all', 'Todos'], ['only', 'Selectividad'], ['exclude', 'No PAU']]) {
        const option = button(label, () => filters.setExamMode(mode), 'hbtn');
        corpusButtons.set(mode, option);
        corpusOptions.append(option);
    }
    resetBankFilters.textContent = 'Limpiar filtros';
    resetBankFilters.classList.add('atl-filter-reset');
    if (!dedicated) filterTools.append(corpusOptions);
    const hideUsed = button('Ocultar usados', () => {
        filters.usage.value = filters.usage.value === 'unused' ? '' : 'unused';
        filters.usage.dispatchEvent(new Event('change'));
    }, 'hbtn atl-hide-used');
    filterTools.append(hideUsed, filterToggle);
    const shortCount = el('span', 'atl-short-count');
    shortCount.setAttribute('aria-hidden', 'true');
    bankHeadingCopy.append(shortCount, bankResultCount);
    bankResultCount.classList.add('atl-live-count');
    const formatCount = new Intl.NumberFormat('es-ES', {useGrouping:'always'});
    function refreshCount() {
        const message = bankResultCount.textContent;
        const parts = /^Mostrando ([0-9]+) de ([0-9]+) textos?$/.exec(message);
        if (!parts) { shortCount.textContent = message; return; }
        const shown = Number(parts[1]), total = Number(parts[2]);
        shortCount.textContent = (shown === total ? '' : formatCount.format(shown) + ' de ') +
            formatCount.format(total) + (total === 1 ? ' texto' : ' textos');
    }
    new MutationObserver(refreshCount).observe(bankResultCount, {childList:true,subtree:true,characterData:true});
    refreshCount();
    searchPanel.append(filterTools, filterChips);
    bank.append(resultsHeader);`);
  replace("        } else if (dedicated) {\n            appendBankSection('Textos de Selectividad', matching);",
    "        } else if (viewSelect.value === 'list') {\n            appendBankSection('Resultados', matching);\n        } else if (dedicated) {\n            appendBankSection('Textos de Selectividad', matching);");
  replace("        selectedButton.textContent = isFiltered ? 'Seleccionar resultados (' + matching.length + ')' :\n            'Seleccionar todo el banco (' + matching.length + ')';",
    "        selectedButton.textContent = 'Seleccionar resultados (' + matching.length + ')';");
  replace("        const isFiltered = Boolean(search.value.trim() || difficultySelect.value || criteria.work || criteria.reference.trim() || criteria.origin || criteria.usage || criteria.course || criteria.exam || criteria.excludeExam || criteria.examYear || criteria.examCommunity || criteria.examProgress || criteria.examSession || criteria.examModel ||\n            criteria.tags.length || criteria.includePending) || authorSelect.value !== 'all';", "");
  replace('    bank.append(bulk);', '    resultsHeader.append(bulk);');
  replace(`    bulk.append(el('p', 'small muted', 'Selecciona los resultados de la búsqueda o marca textos individuales. ' +
        'Los cuadernos editoriales no se borrarán. Los textos de cuadernos históricos están protegidos.'));`, '');
  replace("'Selección y borrado de varios textos del banco'", "'Gestionar varios textos del banco'");
  replace("'Seleccionar para quitar: '", "'Seleccionar texto: '");
  replace('            checkbox.disabled = protectedIds.has(text.id);', '');
  replace("            if (checkbox.disabled)\n                selection.title = 'Protegido: se utiliza en un cuaderno histórico';",
    "            if (protectedIds.has(text.id)) selection.title = 'Se puede exportar. Está protegido contra el borrado.';");
  replace('            if (!protectedIds.has(text.id))\n                selectedForRemoval.add(text.id);',
    '            selectedForRemoval.add(text.id);');
  replace("            selection.append(checkbox, el('span', '', 'Seleccionar'));", '            selection.append(checkbox);');

  replace("    const bulk = el('div', 'cuaderno-bank-bulk');", `    const bulk = el('div', 'cuaderno-bank-bulk');
    const bulkHeading = button('Seleccionar', () => {
        bankState.selecting = !bankState.selecting;
        bank.dataset.selecting = String(bankState.selecting);
        bulkHeading.setAttribute('aria-pressed', String(bankState.selecting));
        bulkActions.hidden = !bankState.selecting;
        if (!bankState.selecting) selectedForRemoval.clear();
        updateSelection();
    }, 'hbtn');
    bulkHeading.setAttribute('aria-pressed', String(Boolean(bankState.selecting)));
    bank.dataset.selecting = String(Boolean(bankState.selecting));
    bank.dataset.phaseOne = 'true';`);
  replace('    bulk.append(selectedButton, deselect, removeSelected, selectionCount);', `    const bulkActions = el('div', 'atl-bank-action-group');
    const exportSelected = button('Exportar textos seleccionados', () =>
        window.parent.atlExportSelectedTexts([...selectedForRemoval]), 'hbtn');
    exportSelected.disabled = true;
    const outsideResults = el('span', 'small muted');
    let visibleResults = [];
    window.atlBankExportScope = administration ? undefined : () => ({ selected: [...selectedForRemoval], filtered: visibleResults.map(text => text.id) });
    bulkActions.append(selectedButton, deselect, removeSelected, exportSelected, selectionCount, outsideResults);
    bulkActions.hidden = !bankState.selecting;
    bulk.append(bulkHeading, bulkActions);`);
  replace('        removeSelected.disabled = selectedForRemoval.size === 0;', `        bulkHeading.textContent = bankState.selecting ? 'Salir de la selección' : 'Seleccionar';
        exportSelected.disabled = selectedForRemoval.size === 0;
        exportSelected.textContent = 'Exportar textos seleccionados (' + selectedForRemoval.size + ')';
        const hiddenSelection = selectedForRemoval.size - visibleResults.filter(text => selectedForRemoval.has(text.id)).length;
        outsideResults.hidden = hiddenSelection === 0;
        outsideResults.textContent = hiddenSelection + ' fuera de los resultados';
        const protectedSelection = [...selectedForRemoval].some(id => protectedIds.has(id));
        removeSelected.disabled = selectedForRemoval.size === 0 || protectedSelection;
        removeSelected.title = protectedSelection ? 'Desmarca los textos protegidos para quitar el resto.' : '';`);
  replace('    const selectedForRemoval = new Set();', `    const selectedForRemoval = bankState.selectedIds ??= new Set();
    const availableIds = new Set(pauGroups.active.map(text => text.id));
    for (const id of selectedForRemoval) if (!availableIds.has(id)) selectedForRemoval.delete(id);`);
  replace('        for (const text of currentResults())', '        for (const text of visibleResults)');
  replace('            rowSummary.append(selection);', `            const footer = el('div', 'atl-bank-card-footer');
            footer.dataset.count = words + (words === 1 ? ' palabra' : ' palabras');
            const actions = el('div', 'atl-bank-card-actions');
            const tagAction = button('Etiquetar', () => openFromList(restoreFocus => tagBankText(text, restoreFocus, navigation)), 'tbtn sm');
            tagAction.setAttribute('aria-label', 'Etiquetar «' + text.title + '»');
            const use = actionDisclosure('Usar', 'atl-card-use');
            use.panel.append(button('Usar como examen', () => useBankText(text, 'examinator'), 'tbtn sm'),
                button('Usar para cuaderno', () => useBankText(text, 'cuadernos'), 'tbtn sm'));
            const more = actionDisclosure('⋯', 'atl-card-more');
            more.summary.setAttribute('aria-label', 'Acciones de «' + text.title + '»');
            if (selectividadMetadata(text) && !isPauModel(text)) {
                const done = el('input');
                done.type = 'checkbox';
                done.checked = pauIsDone(text);
                done.setAttribute('aria-label', 'Hecho: ' + text.title);
                const doneLabel = el('label', 'atl-pau-done');
                doneLabel.append(done, el('span', '', 'Hecho'));
                row.dataset.pauDone = String(done.checked);
                done.addEventListener('change', async () => {
                    const checked = done.checked;
                    done.disabled = true;
                    try { await setPauDone(text.id, checked); }
                    catch (error) {
                        done.checked = !checked;
                        M.toast('No se pudo guardar el estado: ' + error.message, 5500);
                    } finally { done.disabled = false; }
                });
                actions.append(doneLabel);
            }
            more.panel.append(button('Acciones del pasaje',()=>{more.menu.open=false;window.parent.scriniumPassage?.(text.latin,text.id);},'tbtn sm'));
            more.panel.append(button('Ver usos anteriores', () => showTextUses(text), 'tbtn sm'));
            if (!selectividadMetadata(text)) {
                more.panel.append(button('Editar ficha', () => openFromList(restoreFocus => openBankTextEditor(text, restoreFocus, navigation)), 'tbtn sm'), tagAction);
                if (!protectedIds.has(text.id)) more.panel.append(button('Eliminar del banco', () => removeBankText(text), 'tbtn sm'));
            }
            actions.append(use.menu, more.menu, selection);
            footer.append(actions);`);
  replace("                if (item) chips.append(el('span', 'grammar-chip', item.label));", `                if (item) {
                    const chip = button(item.label, () => filters.toggleTag(id), 'grammar-chip atl-bank-tag-chip');
                    chip.dataset.group = GRAMMAR_GROUP_IDS.find(group => matchesBankGrammarTag(id, group, catalogue)) ?? 'custom';
                    chip.setAttribute('aria-label', 'Filtrar por etiqueta «' + item.label + '»');
                    chip.setAttribute('aria-pressed', String(filters.isActive(id)));
                    chips.append(chip);
                }`);
  replace('            row.append(chips);', '            footer.prepend(chips);\n            row.append(footer);');
  replace('    function currentResults() {', `    let facetFrame;
    function scheduleFacetCounts() {
        if (!moreFilters.open || facetFrame !== undefined) return;
        facetFrame = requestAnimationFrame(() => {
            facetFrame = undefined;
            if (!bank.isConnected || !moreFilters.open) return;
            const criteria = filters.read();
            filters.refresh(criteria.usage && (!usesReady || usesUnavailable) ? [] : currentResults({ ignoreGrammar: true }),
                text => [...bankTagIds(text), ...automaticFor(text.id), ...pendingFor(text.id)], verifiedGrammarSpans);
        });
    }
    function currentResults({ ignoreGrammar = false } = {}) {`);
  replace('            if (tags.length) {', '            if (!ignoreGrammar && tags.length) {');
  replace('        return corpus.texts.filter(t => {', '        const filtered = corpus.texts.filter(t => {');
  replace('        }).sort((a, b) => {\n            const authorA', `        });
        if (ignoreGrammar) return filtered;
        return filtered.sort((a, b) => {
            const authorA`);
  replace('    function populate() {\n        listing.replaceChildren();', '    function populate() {\n        listing.replaceChildren();\n        visibleResults = [];');
  replace('        const matching = currentResults();', '        const matching = visibleResults = currentResults();');
  replace('        if (criteria.usage && !usesReady) {', `        scheduleFacetCounts();
        filterChips.replaceChildren();
        hideUsed.setAttribute('aria-pressed', String(criteria.usage === 'unused'));
        const corpusMode = criteria.exam ? 'only' : criteria.excludeExam ? 'exclude' : 'all';
        for (const [mode, option] of corpusButtons) option.setAttribute('aria-pressed', String(mode === corpusMode));
        searchClear.hidden = !search.value;
        const clearFacet = (label, control, value) => {
            const chip = button(label + ' ×', () => {
                if (control.type === 'checkbox') control.checked = false;
                else control.value = value;
                populate();
            }, 'grammar-chip atl-bank-tag-chip atl-facet-chip');
            chip.setAttribute('aria-label', 'Quitar filtro «' + label + '»');
            filterChips.append(chip);
        };
        const activeSelect = (control, prefix, empty = '') => {
            if (control.value !== empty) clearFacet(prefix + ': ' + control.selectedOptions[0]?.textContent, control, empty);
        };
        activeSelect(filters.course, 'Curso');
        activeSelect(authorSelect, 'Autor', 'all');
        activeSelect(difficultySelect, 'Dificultad');
        activeSelect(filters.work, 'Obra');
        activeSelect(filters.origin, 'Procedencia');
        activeSelect(filters.usage, 'Uso');
        activeSelect(filters.examYear, 'Selectividad');
        activeSelect(filters.examCommunity, 'Comunidad');
        activeSelect(filters.examProgress, 'Estado PAU');
        activeSelect(filters.examSession, 'Convocatoria');
        activeSelect(filters.examModel, 'Modelo');
        activeSelect(filters.examOption, 'Opción');
        if (criteria.reference.trim()) clearFacet('Referencia: ' + criteria.reference.trim(), filters.reference, '');
        if (criteria.exam) clearFacet('Solo Selectividad', filters.examLabel.querySelector('input'), '');
        if (criteria.excludeExam) clearFacet('Excluir Selectividad', filters.excludeExamLabel.querySelector('input'), '');
        if (criteria.includePending) {
            const chip = button('Propuestas pendientes ×', () => {
                filters.panel.querySelector('.atl-bank-tag-controls input[type="checkbox"]').checked = false;
                populate();
            }, 'grammar-chip atl-bank-tag-chip atl-facet-chip');
            chip.setAttribute('aria-label', 'Quitar filtro «Propuestas pendientes»');
            filterChips.append(chip);
        }
        if (criteria.mode !== 'all') clearFacet(criteria.mode === 'text' ? 'Coincidencia: todas en el texto' : 'Coincidencia: alguna etiqueta', filters.panel.querySelector('#atl-grammar-match'), 'all');
        for (const id of criteria.tags) {
            const item = catalogue.find(tag => tag.id === id);
            const label = id === infinitiveId ? ['Forma de infinitivo', criteria.infTime, criteria.infVoice].filter(Boolean).join(' ') : item?.label ?? filters.filterLabel(id);
            const chip = button(label + ' ×', () => filters.toggleTag(id), 'grammar-chip atl-bank-tag-chip atl-facet-chip');
            chip.dataset.group = GRAMMAR_GROUP_IDS.find(group => matchesBankGrammarTag(id, group, catalogue)) ?? 'custom';
            chip.setAttribute('aria-label', 'Quitar filtro «' + label + '»');
            filterChips.append(chip);
        }
        filterCount.textContent = String(filterChips.childElementCount);
        filterToggle.setAttribute('aria-label', 'Filtros (' + filterChips.childElementCount + ' activos)');
        if (criteria.usage && !usesReady) {`);
  replace('function renderBank() {', `function placeActionPanel(menu) {
    const summary = menu.querySelector(':scope > summary');
    const panel = menu.querySelector(':scope > .atl-actions-panel');
    if (!summary || !panel || getComputedStyle(panel).position === 'static') return;
    const view = window.visualViewport;
    const left = view?.offsetLeft ?? 0, top = view?.offsetTop ?? 0;
    const width = view?.width ?? innerWidth, height = view?.height ?? innerHeight;
    const margin = 8, gap = 4;
    const anchor = summary.getBoundingClientRect();
    if (anchor.bottom <= top + margin || anchor.top >= top + height - margin || anchor.right <= left || anchor.left >= left + width) { menu.open = false; return; }
    panel.style.position = 'fixed';
    panel.style.inset = 'auto';
    panel.style.maxWidth = 'min(16rem, ' + Math.max(1, width - margin * 2) + 'px)';
    panel.style.maxHeight = Math.max(1, height - margin * 2) + 'px';
    const below = Math.max(0, top + height - margin - anchor.bottom - gap);
    const above = Math.max(0, anchor.top - top - margin - gap);
    const natural = panel.getBoundingClientRect().height;
    const down = natural <= below || below >= above;
    const available = down ? below : above;
    panel.style.maxHeight = Math.max(1, Math.min(height - margin * 2, Math.max(44, available))) + 'px';
    const rect = panel.getBoundingClientRect();
    panel.style.left = Math.max(left + margin, Math.min(anchor.right - rect.width, left + width - rect.width - margin)) + 'px';
    panel.style.top = Math.max(top + margin, Math.min(down ? anchor.bottom + gap : anchor.top - gap - rect.height,
        top + height - margin - rect.height)) + 'px';
}
function repositionActionPanels(event) {
    for (const menu of document.querySelectorAll('.atl-actions[open]')) {
        const panel = menu.querySelector(':scope > .atl-actions-panel');
        if (event?.target instanceof Node && panel?.contains(event.target)) continue;
        placeActionPanel(menu);
    }
}
window.addEventListener('resize', repositionActionPanels);
window.addEventListener('scroll', repositionActionPanels, true);
window.visualViewport?.addEventListener('resize', repositionActionPanels);
window.visualViewport?.addEventListener('scroll', repositionActionPanels);
document.addEventListener('click', event => {
    for (const menu of document.querySelectorAll('.atl-actions[open]')) {
        if (!menu.contains(event.target)) menu.open = false;
    }
});
function actionDisclosure(label, className) {
    const menu = el('details', 'atl-actions ' + className);
    const summary = el('summary', 'hbtn', label);
    const panel = el('div', 'atl-actions-panel');
    menu.append(summary, panel);
    menu.setAttribute('name', 'atl-action-disclosure');
    menu.addEventListener('toggle', () => {
        if (menu.open) {
            for (const other of document.querySelectorAll('.atl-actions[open]')) {
                if (other !== menu) other.open = false;
            }
            placeActionPanel(menu);
        } else {
            panel.style.removeProperty('position');
            panel.style.removeProperty('inset');
            panel.style.removeProperty('left');
            panel.style.removeProperty('top');
            panel.style.removeProperty('max-width');
            panel.style.removeProperty('max-height');
        }
    });
    menu.addEventListener('focusout', event => {
        if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
    });
    menu.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !menu.open) return;
        event.stopPropagation();
        menu.open = false;
        summary.focus();
    });
    panel.addEventListener('click', event => {
        if (!event.target.closest('button')) return;
        if (panel.contains(document.activeElement)) summary.focus({ preventScroll: true });
        menu.open = false;
    });
    return { menu, summary, panel };
}
function renderBank() {`);
  replace("            read.addEventListener('click', () => selectividadMetadata(text) ? openReader() : openFromList(restoreFocus => openBankTextEditor(text, restoreFocus, navigation)));",
    "            read.addEventListener('click', () => openReader());");
  replace("            read.title = selectividadMetadata(text) ? 'Consultar ficha de Selectividad' : 'Editar ficha';",
    "            read.title = 'Abrir ficha de lectura';\n            read.setAttribute('aria-label', 'Abrir ficha de «' + text.title + '»');");
  replace("            titleGroup.append(el('strong', '', text.title));\n            titleGroup.append(el('span', 'cuaderno-home-text-source', source || 'Autor y obra sin indicar'));",
    `            const citation = el('strong', 'atl-card-citation');
            if (source) renderCitation(citation, text);
            else citation.textContent = text.title;
            titleGroup.append(citation);
            if (source && text.title !== source) titleGroup.append(el('span', 'cuaderno-home-text-source', text.title));`);
  replace("            if (excerpt)\n                titleGroup.append(el('span', 'cuaderno-home-text-snippet', excerpt.slice(0, 115) + (excerpt.length > 115 ? '…' : '')));",
    `            const origin = text.origin?.kind === 'library' ? 'Biblioteca latina' :
                text.origin?.kind === 'own' ? 'Texto propio' : 'Procedencia sin registrar';
            if (!label) titleGroup.append(el('span', 'atl-card-provenance', origin));
            if (excerpt) {
                const snippet = el('span', 'cuaderno-home-text-snippet');
                snippet.refreshPreview = () => {
                    snippet.textContent = bank.dataset.ligatures === 'false' ? excerpt : latinPreview(excerpt);
                };
                snippet.refreshPreview();
                snippet.lang = 'la';
                titleGroup.append(snippet);
            }`);
  replace("            rowSummary.append(read);", `            const words = text.latin.trim().split(/\\s+/u).filter(Boolean).length;
            titleGroup.append(el('span', 'atl-card-word-count', words + (words === 1 ? ' palabra' : ' palabras')));
            rowSummary.append(read);`);
  replace("            if (remaining) chips.append(el('span', 'small muted', '+' + remaining));",
    "            if (remaining) chips.append(button('+' + remaining + ' etiquetas', openReader, 'grammar-chip'));");
  replace("        card.append(cover, meta);", `        card.append(cover);
        if (edition.notebookCourse || edition.academicYear) card.append(meta);`);
  replace("        const buttons = el('div', 'cuaderno-home-card-actions');\n        buttons.append(button('Abrir', () => openNotebook(edition.id), 'hbtn primary'), button('Hacer copia', async () => {",
    `        const notebookActions = actionDisclosure('⋯', 'atl-notebook-actions');
        notebookActions.summary.setAttribute('aria-label', 'Acciones de «' + edition.title + '»');
        const buttons = notebookActions.panel;
        buttons.append(button('Renombrar y editar datos', () => editNotebookMetadata(record), 'hbtn'),
            button('Duplicar cuaderno', async () => {
                await writeSource(async () => {
                    if (!await composer.flush()) throw Error('Hay cambios pendientes de guardar.');
                    const saved = await workspace.loadEdition(edition.id);
                    if (!saved) throw Error('El cuaderno ya no está disponible.');
                    const id = 'edition.copy.' + crypto.randomUUID();
                    const timestamp = new Date().toISOString();
                    const clone = { ...saved.edition, id, legacyNotebookId: null,
                        title: saved.edition.title.slice(0, 190) + ' (copia)', createdAt: timestamp, updatedAt: timestamp };
                    await workspace.commitEdition(id, 0, { command: 'ui.duplicate-notebook', targetId: id, timestamp }, () => clone);
                    await openNotebook(id);
                });
            }, 'hbtn'));
        buttons.append(button('Descargar copia del cuaderno', async () => {`);
  replace("        buttons.append(button('Editar datos', () => editNotebookMetadata(record), 'hbtn'));\n        card.append(buttons);",
    "        card.append(notebookActions.menu);");
  replace("    const course = field('Curso',", "    const title = field('Título', edition.title, '', 200);\n    const course = field('Curso',");
  replace("return { ...previous, updatedAt: timestamp, notebookCourse: course.value.trim(), academicYear: year.value.trim() };",
    "return { ...previous, updatedAt: timestamp, title: title.value.trim() || previous.title, notebookCourse: course.value.trim(), academicYear: year.value.trim() };");
  replace("    actions.append(button('Importar cuaderno', () => restore.click(), 'hbtn'), restore);",
    `    const copies = actionDisclosure('Copias de seguridad', 'atl-notebook-copies');
    copies.panel.append(button('Importar cuaderno', () => restore.click(), 'hbtn'), restore);
    actions.append(copies.menu);`);
  replace("    home.append(backups);", "    copies.panel.append(...[...backups.children].slice(1));");
  replace("    const exports = el('div', 'cuaderno-header-exports');",
    "    const exportMenu = actionDisclosure('Exportar', 'cuaderno-header-exports');");
  replace("    exports.append(word, pdf);", "    exportMenu.panel.append(word, pdf);");
  replace("    header.append(exports);", "    header.append(exportMenu.menu);");
  replace("    if (active())\n        panel.append(button('Pegar texto propio', () => { close(); pasteText(); }, 'tbtn'));", '');
  replace("Elige textos del banco propio.", "Elige uno o varios textos del banco.");
  replace("Buscar en el banco propio…", "Buscar en el banco…");
  replace("Cuaderno creado. Selecciona un pasaje en Biblioteca.", "Cuaderno creado. Pulsa «Añadir textos» para elegir el primer pasaje.");
  source = requiredPatch(source, /        const actions = el\('div', 'cuaderno-add-actions'\);[\s\S]*?        addPanel\.append\(actions\);/u,
    `        const add = actionDisclosure('Añadir textos', 'atl-notebook-add');
        const bank = document.getElementById('btnLists');
        const library = document.getElementById('btnLib');
        bank.textContent = 'Texto del banco';
        library.textContent = 'Biblioteca de autores';
        bank.removeAttribute('title');
        library.removeAttribute('title');
        const sources = el('div', 'atl-text-sources');
        sources.setAttribute('role', 'group');
        sources.setAttribute('aria-label', 'Origen del texto');
        sources.append(bank, library, button('Pegar texto', pasteText, 'hbtn'));
        add.panel.append(sources, button('Importar Word', importWord, 'hbtn'));
        addPanel.append(add.menu);`);

  // Work on the generated tag editor alone; keep its persistence and Collatinus handlers.
  const tagStart = source.indexOf('function tagBankText(');
  const tagEnd = source.indexOf('function pasteText(', tagStart);
  if (tagStart < 0 || tagEnd < 0) throw Error('Revisar espacio de etiquetado.');
  let editor = source.slice(tagStart, tagEnd);
  const modalAnchor = "    M.modal('Etiquetas de «' + text.title + '»', panel,";
  if (!editor.includes(modalAnchor)) throw Error('Revisar ventana de etiquetas.');
  editor = editor.replace(modalAnchor, 
    "    const heading = el('div', 'atl-tag-heading');\n" +
    "    heading.append(el('h3', '', text.title), el('p', 'muted', [text.source.author, text.source.work, text.source.reference].filter(Boolean).join(' · ')));\n" +
    "    const summary = el('section', 'atl-tag-summary');\n" +
    "    summary.append(el('h3', '', 'Etiquetas confirmadas'), current);\n" +
    "    const left = el('div', 'atl-tag-passage-column');\n" +
    "    left.append(heading, passage, summary, review);\n" +
    "    const right = el('aside', 'atl-tag-catalog-column');\n" +
    "    manual.open = true;\n" +
    "    right.append(el('h3', '', 'Catálogo gramatical'), manual, custom);\n" +
    "    const intro = panel.querySelector(':scope > p');\n" +
    "    if (intro) { intro.classList.add('atl-tag-intro'); right.append(intro); }\n" +
    "    panel.replaceChildren(left, right);\n" +
    "    const dialog = M.modal('Etiquetas de «' + text.title + '»', panel,");
  // Insert width option at the end of the existing modal invocation.
  const close = editor.lastIndexOf(']);');
  if (close < 0) throw Error('Revisar cierre de etiquetado.');
  editor = editor.slice(0, close) + "], { width: 'min(1440px, 98vw)', noFocus: true });\n    dialog.el.classList.add('atl-bank-tag-modal');" + editor.slice(close + 3);
  editor = editor.replace("const chip = isInfinitiveTag(id)\n                ? button(nameOf(id) + ' ×', () => setTag(id, false), 'grammar-chip')\n                : el('span', 'grammar-chip', nameOf(id));\n            if (isInfinitiveTag(id)) chip.setAttribute('aria-label', 'Quitar «' + nameOf(id) + '»');",
    "const chip = button(nameOf(id) + ' ×', () => setTag(id, false), 'grammar-chip');\n            chip.setAttribute('aria-label', 'Quitar «' + nameOf(id) + '»');");
  editor = editor.replace("        label.append(check, el('span', '', ('· '.repeat(catalogDepth(tag, all))) + tag.label));",
    "        label.dataset.group = GRAMMAR_GROUP_IDS.find(group => matchesGrammarTag(tag.id, group, all)) ?? 'custom';\n        label.append(check, el('span', '', ('· '.repeat(catalogDepth(tag, all))) + tag.label));");
  // Preserve the original save body, but share it between Save and navigation.
  const tagReplace = (from, to) => {
    if (editor.split(from).length !== 2) throw Error('Revisar navegación de etiquetas: ' + from);
    editor = editor.replace(from, () => to);
  };
  tagReplace('function tagBankText(text) {', 'function tagBankText(text, onClose, navigation) {\n    if (selectividadMetadata(text)) { M.toast("La ficha de Selectividad es de solo lectura."); return; }');
  tagReplace('    const reviewReady = bankReviewKey(text).then(key => {',
    "    const initialTags = JSON.stringify([...selected].sort());\n" +
    "    const decisionFingerprint = () => JSON.stringify([[...rejected].sort(), [...corrected].sort(([a], [b]) => a.localeCompare(b))]);\n" +
    "    let initialDecisions = decisionFingerprint();\n" +
    "    const dirty = () => JSON.stringify([...selected].sort()) !== initialTags || decisionFingerprint() !== initialDecisions;\n" +
    "    const reviewReady = bankReviewKey(text).then(key => {");
  tagReplace('        if (pending.length) renderProposals();', '        initialDecisions = decisionFingerprint();\n        if (pending.length) renderProposals();');
  const modalStart = editor.indexOf("    const dialog = M.modal('Etiquetas de «'");
  const saveStart = editor.indexOf("{ label: 'Guardar etiquetas', primary: true, onclick: async () => {", modalStart);
  const endMatch = /\}\s*\}\s*\], \{ width: 'min\(1440px, 98vw\)'/u.exec(editor.slice(saveStart));
  const saveEnd = endMatch ? saveStart + endMatch.index : -1;
  if (modalStart < 0 || saveStart < 0 || saveEnd < saveStart) throw Error('Revisar guardado y navegación de etiquetas.');
  const saveBody = editor.slice(saveStart + "{ label: 'Guardar etiquetas', primary: true, onclick: async () => {".length, saveEnd);
  const afterModal = editor.indexOf("dialog.el.classList.add('atl-bank-tag-modal');", saveEnd);
  if (afterModal < 0) throw Error('Revisar clase del etiquetador.');
  editor = editor.slice(0, modalStart) + `    const ordered = navigation?.results() ?? [text];
    const index = ordered.findIndex(item => item.id === text.id);
    let destination = null, saving = false, allowClose = false;
    const nav = el('nav', 'atl-edit-nav atl-tag-nav');
    nav.setAttribute('aria-label', 'Navegar por los textos filtrados');
    const position = el('span', 'atl-edit-position');
    position.textContent = index < 0 ? 'Fuera del filtro' : (index + 1) + ' de ' + ordered.length;
    const persist = async () => {${saveBody}};
    const save = async () => {
        if (saving) return false;
        saving = true;
        panel.inert = true;
        try {
            await reviewReady;
            if (reviewKey) {
                const latest = readBankReview(reviewKey, text.latin);
                const latestFingerprint = JSON.stringify([[...latest.rejected].sort(), [...latest.corrected].sort(([a], [b]) => a.localeCompare(b))]);
                if (latestFingerprint !== initialDecisions) throw Error('Las decisiones de Collatinus cambiaron en otra pestaña. Vuelve a abrir la ficha.');
            }
            await persist();
            allowClose = true;
            return true;
        } catch (error) {
            destination = null;
            M.toast('No se han guardado las etiquetas: ' + (error.message || String(error)), 6500);
            return false;
        } finally {
            saving = false;
            panel.inert = false;
        }
    };
    const move = async offset => {
        if (saving || index < 0) return;
        const target = ordered[index + offset];
        if (!target) return;
        await reviewReady;
        if (saving || !panel.isConnected) return;
        if (dirty()) {
            if (!window.confirm('Hay etiquetas sin guardar. ¿Guardarlas y abrir la otra ficha?')) return;
            destination = target.id;
            if (!await save()) return;
        } else {
            destination = target.id;
            allowClose = true;
        }
        dialog.close();
    };
    const previous = button('Anterior', () => move(-1), 'hbtn atl-edit-nav-button');
    const next = button('Siguiente', () => move(1), 'hbtn atl-edit-nav-button');
    previous.disabled = index <= 0;
    next.disabled = index < 0 || index >= ordered.length - 1;
    nav.append(previous, position, next);
    const guard = () => allowClose || (!saving && (!dirty() || window.confirm('¿Cerrar sin guardar los cambios de etiquetas?')));
    const afterClose = () => {
        if (!destination) { onClose?.(text.id); return; }
        const id = destination;
        destination = null;
        queueMicrotask(() => {
            const target = (navigation?.results() ?? []).find(item => item.id === id);
            if (target) tagBankText(target, onClose, navigation);
            else { onClose?.(text.id); M.toast('El texto ya no coincide con los filtros activos.'); }
        });
    };
    const dialog = M.modal('Etiquetas de «' + text.title + '»', panel, [
        { label: 'Cancelar' }, { label: 'Guardar etiquetas', primary: true, onclick: save }
    ], { width: 'min(1440px, 98vw)', noFocus: true, beforeClose: guard, onClose: afterClose });
    dialog.el.classList.add('atl-bank-tag-modal');
    dialog.el.querySelector('.mh').insertBefore(nav, dialog.el.querySelector('.xbtn'));` + editor.slice(afterModal + "dialog.el.classList.add('atl-bank-tag-modal');".length);
  source = source.slice(0, tagStart) + editor + source.slice(tagEnd);
  return source;
}

export function placePublicQuarterlyEntry(source) {
  const start = source.indexOf('    function openPlanner() {');
  const end = source.indexOf('    let analysisRequest =', start);
  if (start < 0 || end < 0) throw Error('Revisar el acceso al creador trimestral.');
  const bankLauncher = "    if (!administration) bankActions.append(plannerButton);";
  const localPlanner = source.slice(start, end);
  const launcher = localPlanner.slice(0, localPlanner.indexOf(bankLauncher))
    .replace('    function openPlanner() {', `function publicQuarterlyEntry(results) {
    const catalogue = allGrammarTags(corpus);
    function openPlanner() {`)
    .replace('filtered ? currentResults() : bankTexts.filter(text => !isPauModel(text))',
      'filtered && results ? results() : pauGroups.active.filter(text => !isPauModel(text))');
  if (!launcher.includes('filtered && results')) throw Error('Revisar el origen de textos del creador.');
  const access = launcher + '    return plannerButton;\n}\n';
  source = source.slice(0, start) + '    maintenance.append(publicQuarterlyEntry(currentResults));\n' +
    localPlanner.slice(localPlanner.indexOf(bankLauncher) + bankLauncher.length) + source.slice(end);
  return source.replace('function renderHome() {', access + `function renderHome() {`)
    .replace("    actions.append(copies.menu);",
      "    actions.append(publicQuarterlyEntry(() => bankStates.general.results?.() ?? pauGroups.active), copies.menu);");
}

export function integrateGrammarStatistics(source, teaching = true) {
  const start = "            const openReader = () => openFromList(restoreFocus => openBankReader({\n";
  const end = "            }));\n";
  const from = source.indexOf(start), to = source.indexOf(end, from);
  if (from < 0 || to < 0) throw Error('No se localiza el lector para las estadísticas.');
  const options = source.slice(from + start.length, to)
    .replace('texts: navigation.results(), selected: text,', 'texts: inline ? [selected] : navigation.results(), selected,');
  source = source.slice(0, from) +
    "            const openReader = () => openFromList(restoreFocus => openResultsReader(text, navigation, restoreFocus));\n" +
    source.slice(to + end.length);
  source = requiredPatch(source, '    function appendBankSection(title, texts) {', `    function openResultsReader(selected, navigation, restoreFocus, inline) {
        if (!inline || inline.userSelected) window.parent.scriniumRecent?.('bank',selected.id);
        openBankReader({
            inline,
${options}        });
    }
    function appendBankSection(title, texts) {`, 'Lector de estadísticas');
  if (!teaching) return source;
  source = requiredPatch(source, '    bankActions.append(addActions);', `    bankActions.append(addActions);
    if (!administration && ratifiedRelease?.data.teachingBank) {
        const statistics = button('Estadísticas gramaticales', () => showGrammarStatistics({
            texts: pauGroups.active.filter(text => bankProvenance(text) === 'selectividad'),
            membersFor,
            data: ratifiedRelease.data,
            modal: (...args) => M.modal(...args),
            open: texts => openResultsReader(texts[0], { results: () => texts }, () => management.summary.focus({ preventScroll: true }))
        }), 'hbtn');
        maintenance.prepend(statistics);
    }`, 'Acceso a estadísticas');
  return "import { showGrammarStatistics } from './grammar-statistics.js';\n" + source;
}
