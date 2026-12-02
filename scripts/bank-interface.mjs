export function modernizeBank(source) {
  const replace = (before, after) => {
    if (source.split(before).length !== 2) throw Error('Revisar la interfaz del banco: ' + before);
    source = source.replace(before, () => after);
  };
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
    addActions.setAttribute('aria-label', 'Añadir textos');
    if (!dedicated) {
        addActions.append(button('Pegar en el banco', () => pasteText('bank'), 'hbtn primary'),
            button('Biblioteca latina', openLibrary, 'hbtn'));
        bankActions.append(addActions);
    }
    if (administration) {
        const importDocuments = button('Importar Word al banco', () => importWord('bank'), 'hbtn');
        importDocuments.title = 'Selecciona archivos Word o TXT';
        addActions.append(importDocuments, button('Descargar plantilla TXT', downloadTeacherTxtTemplate, 'hbtn'),
            button('Importar PDF · PAU CV', openPauCvImport, 'hbtn'),
            button('Importar PDF · Selectividad', openNationalPauImport, 'hbtn'));
        const maintenance = el('div', 'atl-bank-action-group');
        maintenance.setAttribute('aria-label', 'Administrar el banco');
        maintenance.append(button('Auditar textos repetidos', openDuplicateAudit, 'hbtn'),
            button('Importar o exportar copias JSON', () => window.parent.document.getElementById('app-backup').click(), 'hbtn'));
        bankActions.append(maintenance);
    }`);
  const from = source.indexOf("    bankToolbar.append(bankField('Buscar'");
  const to = source.indexOf('    const resetBankFilters', from);
  if (from < 0 || to < 0) throw Error('Revisar los filtros del banco.');
  source = source.slice(0, from) + `    bankToolbar.classList.add('atl-search-toolbar');
    const searchField = bankField(dedicated ? 'Buscar en Selectividad' : 'Buscar en el banco', search, 'cuaderno-bank-search');
    if (dedicated) search.setAttribute('aria-label', 'Buscar en Selectividad');
    search.placeholder = 'Título, texto latino, autor, obra o referencia…';
    const searchClear = button('×', () => { search.value = ''; populate(); search.focus(); }, 'atl-search-clear');
    searchClear.setAttribute('aria-label', 'Borrar búsqueda');
    searchClear.hidden = !search.value;
    searchField.append(searchClear);
    bankToolbar.append(searchField);
    if (!dedicated) bankToolbar.append(bankField('Curso', filters.course, 'atl-primary-course'));
    else bankToolbar.append(bankField('Comunidad autónoma', filters.examCommunity, ''),
        bankField('Año', filters.examYear, ''), bankField('Convocatoria', filters.examSession, ''),
        bankField('Modelo', filters.examModel, ''));
    bankToolbar.append(bankField('Autor', authorSelect, ''), bankField('Dificultad', difficultySelect, ''),
        bankField('Ordenar por', sortSelect, ''));
    const moreFilters = el('div', 'atl-bank-more');
    moreFilters.id = 'atl-bank-more-filters';
    moreFilters.hidden = !bankState.moreFilters;
    const filterToggle = button('Más filtros', () => {
        moreFilters.hidden = !moreFilters.hidden;
        bankState.moreFilters = !moreFilters.hidden;
        filterToggle.setAttribute('aria-expanded', String(bankState.moreFilters));
    }, 'hbtn atl-filter-toggle');
    filterToggle.setAttribute('aria-label', 'Más filtros');
    filterToggle.setAttribute('aria-controls', moreFilters.id);
    filterToggle.setAttribute('aria-expanded', String(!moreFilters.hidden));
    const filterFields = el('div', 'atl-bank-more-fields');
    filterFields.append(bankField('Obra', filters.work, ''), bankField('Referencia', filters.reference, ''),
        bankField('Procedencia', filters.origin, ''), bankField('Uso', filters.usage, ''));
    const advancedTop = el('div', 'atl-advanced-top');
    const advancedSection = (title, id, content, active) => {
        const details = el('details', 'atl-advanced-section');
        details.dataset.section = id;
        const summary = el('summary', 'atl-advanced-summary');
        summary.append(el('span', '', title));
        details.append(summary, content);
        bankState.advancedOpen ??= {};
        details.open = bankState.advancedOpen[id] ?? (!matchMedia('(max-width: 550px)').matches || active);
        details.addEventListener('toggle', () => { bankState.advancedOpen[id] = details.open; });
        return details;
    };
    const examFields = el('div', 'atl-bank-more-fields');
    if (!dedicated) examFields.append(filters.examLabel, filters.excludeExamLabel,
        bankField('Año de Selectividad', filters.examYear, ''), bankField('Comunidad autónoma', filters.examCommunity, ''));
    examFields.append(bankField('Estado', filters.examProgress, ''));
    const progressBar = el('div', 'atl-pau-progress');
    const pauTexts = examTexts.filter(text => selectividadMetadata(text) && !isPauModel(text));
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
    (administration ? bankActions : examFields).append(progressBar);
    advancedTop.append(advancedSection(dedicated ? 'Progreso de Selectividad' : 'Selectividad', 'pau', examFields,
        Boolean(bankState.exam || bankState.excludeExam || bankState.examYear || bankState.examCommunity || bankState.examProgress)),
        advancedSection('Obra, procedencia y uso', 'origin', filterFields, Boolean(bankState.work || bankState.reference || bankState.origin || bankState.usage)));
    moreFilters.append(advancedTop);
    const filterChips = el('div', 'grammar-chips atl-bank-active-tags');
    filterChips.setAttribute('aria-label', 'Etiquetas de filtro activas');
` + source.slice(to);
  replace('    bank.append(bankToolbar, filters.panel);', `    const shortcuts = el('div', 'grammar-chips atl-bank-tag-shortcuts');
    shortcuts.setAttribute('aria-label', 'Etiquetas usadas en el banco');
    const counts = new Map();
    for (const text of scopedTexts) for (const id of text.tagIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    const frequent = catalogue.filter(tag => counts.has(tag.id) && bankTagVisible(tag.id) && !isInfinitiveTag(tag.id)).sort((a, b) =>
        Number(b.kind === 'custom') - Number(a.kind === 'custom') ||
        counts.get(b.id) - counts.get(a.id) || bankCollator.compare(a.label, b.label)).slice(0, 5);
    const quickTags = new Map();
    for (const item of frequent) {
        const chip = button(item.label + ' · ' + counts.get(item.id), () => filters.toggleTag(item.id), 'grammar-chip atl-bank-tag-chip');
        chip.dataset.group = GRAMMAR_GROUP_IDS.find(group => matchesGrammarTag(item.id, group, catalogue)) ?? 'custom';
        chip.setAttribute('aria-label', 'Ver textos con «' + item.label + '»');
        quickTags.set(item.id, chip);
        shortcuts.append(chip);
    }
    const quick = el('div', 'atl-bank-quick-tags');
    quick.hidden = !frequent.length;
    quick.append(el('span', 'atl-quick-label', 'Etiquetas frecuentes'), shortcuts);
    const grammarBlock = el('section', 'atl-advanced-grammar');
    const grammarTitle = el('h5', 'atl-facet-heading', 'Gramática');
    grammarBlock.append(grammarTitle, filters.panel);
    moreFilters.append(grammarBlock);
    const showResults = button('Ver resultados', () => {
        moreFilters.hidden = true;
        bankState.moreFilters = false;
        filterToggle.setAttribute('aria-expanded', 'false');
        filterToggle.focus({ preventScroll: true });
        resultsHeader.scrollIntoView({ block: 'nearest' });
    }, 'hbtn atl-show-results');
    moreFilters.append(showResults);
    const searchPanel = el('div', 'atl-bank-search-panel');
    searchPanel.append(bankToolbar);
    searchPanel.hidden = administration;
    bank.append(searchPanel);`);
  replace('    bank.append(bankResultCount);', `    const resultsHeader = el('div', 'atl-bank-results-header');
    const filterCount = el('span', 'atl-filter-count');
    filterCount.textContent = '0';
    filterCount.setAttribute('aria-hidden', 'true');
    filterToggle.replaceChildren(el('span', '', 'Más filtros'), filterCount);
    const filterTools = el('div', 'atl-filter-tools');
    const examShortcut = button('Solo Selectividad', () => {
        filters.setExamMode(filters.read().exam ? 'all' : 'only');
    }, 'hbtn atl-exam-shortcut');
    const excludeExamShortcut = button('Excluir Selectividad', () => {
        filters.setExamMode(filters.read().excludeExam ? 'all' : 'exclude');
    }, 'hbtn atl-filter-switch');
    excludeExamShortcut.setAttribute('aria-label', 'Excluir Selectividad');
    excludeExamShortcut.setAttribute('aria-pressed', String(filters.read().excludeExam));
    examShortcut.setAttribute('aria-label', 'Solo Selectividad');
    examShortcut.setAttribute('aria-pressed', String(filters.read().exam));
    filterTools.setAttribute('aria-label', 'Controles de filtrado');
    examShortcut.classList.add('atl-filter-switch');
    resetBankFilters.classList.add('atl-filter-reset');
    if (!dedicated) filterTools.append(examShortcut, excludeExamShortcut);
    filterTools.append(filterToggle, resetBankFilters);
    if (dedicated) {
        const archive = el('details', 'atl-exam-archive');
        archive.append(el('summary', '', 'Archivo por comunidades'));
        archive.open = Boolean(bankState.archiveOpen);
        archive.addEventListener('toggle', () => { bankState.archiveOpen = archive.open; });
        const list = el('div', 'atl-exam-community-list');
        for (const option of [...filters.examCommunity.options].slice(1)) {
            const browse = button(option.label, () => {
                filters.examCommunity.value = option.value;
                populate();
                filters.examCommunity.focus({ preventScroll: true });
                searchPanel.scrollIntoView({ block: 'start' });
            }, 'hbtn');
            list.append(browse);
        }
        archive.append(list);
        bank.insertBefore(archive, searchPanel);
    }
    resultsHeader.append(bankResultCount);
    searchPanel.append(filterTools, quick, filterChips, moreFilters, resultsHeader);`);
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

  replace("    const bulk = el('div', 'cuaderno-bank-bulk');", `    const bulk = el('details', 'cuaderno-bank-bulk');
    const bulkHeading = el('summary', '', 'Gestionar selección');`);
  replace('    bulk.append(selectedButton, deselect, removeSelected, selectionCount);', `    const bulkActions = el('div', 'atl-bank-action-group');
    const exportSelected = button('Exportar textos seleccionados', () =>
        window.parent.atlExportSelectedTexts([...selectedForRemoval]), 'hbtn');
    exportSelected.disabled = true;
    window.atlBankExportScope = administration ? undefined : () => ({ selected: [...selectedForRemoval], filtered: currentResults().map(text => text.id) });
    bulkActions.append(selectedButton, deselect, removeSelected, exportSelected, selectionCount);
    bulk.append(bulkHeading, bulkActions);`);
  replace('        removeSelected.disabled = selectedForRemoval.size === 0;', `        bulkHeading.textContent = selectedForRemoval.size ? 'Gestionar selección · ' + selectedForRemoval.size : 'Gestionar selección';
        exportSelected.disabled = selectedForRemoval.size === 0;
        exportSelected.textContent = 'Exportar textos seleccionados (' + selectedForRemoval.size + ')';
        const protectedSelection = [...selectedForRemoval].some(id => protectedIds.has(id));
        removeSelected.disabled = selectedForRemoval.size === 0 || protectedSelection;
        removeSelected.title = protectedSelection ? 'Desmarca los textos protegidos para quitar el resto.' : '';`);
  replace('            rowSummary.append(selection);', `            const footer = el('div', 'atl-bank-card-footer');
            const actions = el('div', 'atl-bank-card-actions');
            const tagAction = button('Etiquetar', () => openFromList(restoreFocus => tagBankText(text, restoreFocus, navigation)), 'tbtn sm');
            tagAction.setAttribute('aria-label', 'Etiquetar «' + text.title + '»');
            const readAction = button('Leer', openReader, 'tbtn sm');
            readAction.setAttribute('aria-label', 'Leer «' + text.title + '»');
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
            actions.append(readAction, button('Usar como examen', () => useBankText(text, 'examinator'), 'tbtn sm'),\n                button('Usar para cuaderno', () => useBankText(text, 'cuadernos'), 'tbtn sm'));\n            if (!selectividadMetadata(text)) actions.append(tagAction);\n            actions.append(selection);
            footer.append(actions);`);
  replace("                if (item) chips.append(el('span', 'grammar-chip', item.label));", `                if (item) {
                    const chip = button(item.label, () => filters.toggleTag(id), 'grammar-chip atl-bank-tag-chip');
                    chip.dataset.group = GRAMMAR_GROUP_IDS.find(group => matchesGrammarTag(id, group, catalogue)) ?? 'custom';
                    chip.setAttribute('aria-label', 'Filtrar por etiqueta «' + item.label + '»');
                    chip.setAttribute('aria-pressed', String(filters.isActive(id)));
                    chips.append(chip);
                }`);
  replace('            row.append(chips);', '            footer.prepend(chips);\n            row.append(footer);');
  replace('        const isFiltered = Boolean(search.value.trim()', `        filters.refresh();
        filterChips.replaceChildren();
        examShortcut.setAttribute('aria-pressed', String(criteria.exam));
        excludeExamShortcut.setAttribute('aria-pressed', String(criteria.excludeExam));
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
        if (criteria.mode !== 'all') clearFacet('Coincidencia: alguna etiqueta', filters.panel.querySelector('#atl-grammar-match'), 'all');
        const advancedCount = [criteria.work, criteria.reference.trim(), criteria.origin, criteria.usage,
            criteria.examYear, criteria.examCommunity, criteria.examProgress, criteria.examSession, criteria.examModel, criteria.includePending, criteria.mode !== 'all', ...criteria.tags].filter(Boolean).length;
        filterCount.textContent = String(advancedCount);
        filterCount.dataset.empty = String(!advancedCount);
        filterToggle.dataset.hasFilters = String(advancedCount > 0);
        filterToggle.title = advancedCount ? advancedCount + ' filtros avanzados activos' : 'Sin filtros avanzados activos';
        for (const [id, chip] of quickTags) chip.setAttribute('aria-pressed', String(criteria.tags.includes(id)));
        for (const id of criteria.tags) {
            const item = catalogue.find(tag => tag.id === id);
            if (!item) continue;
            const label = id === infinitiveId ? ['Forma de infinitivo', criteria.infTime, criteria.infVoice].filter(Boolean).join(' ') : item.label;
            const chip = button(label + ' ×', () => filters.toggleTag(id), 'grammar-chip atl-bank-tag-chip atl-facet-chip');
            chip.dataset.group = GRAMMAR_GROUP_IDS.find(group => matchesGrammarTag(id, group, catalogue)) ?? 'custom';
            chip.setAttribute('aria-label', 'Quitar filtro «' + label + '»');
            filterChips.append(chip);
        }
        const isFiltered = Boolean(search.value.trim()`);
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
