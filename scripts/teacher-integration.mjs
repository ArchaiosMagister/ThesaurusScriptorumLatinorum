import { requiredPatch } from './required-patch.mjs';

export function integrateTeacherNotebooks(source) {
  const patch = (before, after) => { source = requiredPatch(source, before, after, 'Datos docentes de cuadernos'); };
  source = `import { academicYear, evaluations, levels, notebookStatuses, planNotebookDelivery, putTeacherRecord, readTeacherRecord, teacherRecordsOf, validYear, yearKey } from '../../../teacher-records.js';
import { choiceField } from '../../shared/teacher-forms.js';
import { notifyUsageChange, reservationMatcher } from '../../shared/text-usage.js';
` + source;
  patch("    const year = field('Curso académico', edition.academicYear ?? '', 'Ej. 2026-2027', 20);", `    const year = field('Curso académico', edition.academicYear ?? '', 'Ej. ' + academicYear(), 20);
    const levelList = el('datalist');
    levelList.id = 'atl-notebook-levels';
    levelList.append(...levels.map(([, label]) => new Option(label, label)));
    course.setAttribute('list', levelList.id);
    const evaluation = choiceField('Evaluación', evaluations, edition.academicEvaluation ?? '');
    const state = choiceField('Estado', notebookStatuses, edition.academicStatus ?? '');
    const group = field('Grupo de la entrega (opcional)', '', 'Ej. B', 40);
    const newDelivery = el('input');
    newDelivery.type = 'checkbox';
    const delivery = el('label');
    delivery.append(newDelivery, el('span', '', 'Registrar nueva entrega con los pasajes actuales'));
    const updateDelivery = () => { group.parentElement.hidden = delivery.hidden = !['delivered', 'archived'].includes(state.input.value); };
    state.input.addEventListener('change', updateDelivery);
    updateDelivery();
    content.append(levelList, evaluation.label, state.label, delivery);`);
  patch("                await workspace.commitEdition(edition.id, record.revision,\n                    { command: 'ui.edit-notebook-metadata', targetId: edition.id, timestamp },", `                const enteredYear = year.value.trim();
                if (enteredYear !== (edition.academicYear ?? '') && enteredYear && !validYear(yearKey(enteredYear)))
                    throw Error('Indica el curso académico con el formato AAAA-AAAA.');
                let change, previousRecord;
                try {
                await workspace.commitEdition(edition.id, record.revision,
                    { command: 'ui.edit-notebook-metadata', targetId: edition.id, timestamp },`);
  patch("                        return { ...previous, updatedAt: timestamp, title: title.value.trim() || previous.title, notebookCourse: course.value.trim(), academicYear: year.value.trim() };\n                    });", `                        const next = { ...previous, updatedAt: timestamp, title: title.value.trim() || previous.title,
                            notebookCourse: course.value.trim(), academicYear: enteredYear };
                        if (evaluation.input.value) next.academicEvaluation = evaluation.input.value;
                        else delete next.academicEvaluation;
                        if (state.input.value) next.academicStatus = state.input.value;
                        else delete next.academicStatus;
                        change = planNotebookDelivery(next, teacherRecordsOf('notebook'), newDelivery.checked, timestamp, group.value.trim() || undefined);
                        if (change) {
                            previousRecord = readTeacherRecord(change[0]);
                            putTeacherRecord(...change);
                        }
                        return next;
                    });
                    notifyUsageChange();
                } catch (issue) {
                    if (change && JSON.stringify(readTeacherRecord(change[0])) === JSON.stringify(change[1])) {
                        if (previousRecord) putTeacherRecord(change[0], previousRecord);
                        else localStorage.removeItem(change[0]);
                    }
                    throw issue;
                }`);
  patch(`        meta.append(el('dt', '', 'Curso'), el('dd', '', edition.notebookCourse || 'Sin especificar'),
            el('dt', '', 'Curso académico'), el('dd', '', edition.academicYear || 'Sin especificar'));`,
    `        if (edition.notebookCourse) meta.append(el('dt', '', 'Curso'), el('dd', '', edition.notebookCourse));
        if (edition.academicYear) meta.append(el('dt', '', 'Curso académico'), el('dd', '', edition.academicYear));`);
  patch("        if (edition.notebookCourse || edition.academicYear) card.append(meta);", `        if (edition.academicEvaluation) meta.append(el('dt', '', 'Evaluación'),
            el('dd', '', evaluations.find(([id]) => id === edition.academicEvaluation)?.[1]));
        if (edition.academicStatus) meta.append(el('dt', '', 'Estado'),
            el('dd', '', notebookStatuses.find(([id]) => id === edition.academicStatus)?.[1]));
        if (edition.notebookCourse || edition.academicYear || edition.academicEvaluation || edition.academicStatus) card.append(meta);`);
  patch("                if (!latest || isPauModel(latest)) throw Error('El texto ya no está disponible en el banco oficial.');", `                if (!latest || isPauModel(latest)) throw Error('El texto ya no está disponible en el banco oficial.');
                if (reservationMatcher()(latest, pauGroups.membersById.get(latest.id)))
                    throw Error('El texto está reservado para examen. Finaliza la reserva desde su ficha para añadirlo.');`);
  patch("    const availableTexts = pauGroups.active.filter(t => !alreadyUsed(t) &&\n      !(t.courseIds ?? []).includes(excludedCourse));", `    const reserved = reservationMatcher();
    const availableTexts = pauGroups.active.filter(t => !alreadyUsed(t) &&
      !(t.courseIds ?? []).includes(excludedCourse) && !reserved(t, pauGroups.membersById.get(t.id)));`);
  patch("    const excludedCount = pauGroups.active.length - alreadyCount - availableTexts.length;", `    const excludedCount = pauGroups.active.filter(t => !alreadyUsed(t) && (t.courseIds ?? []).includes(excludedCourse)).length;
    const reservedCount = pauGroups.active.length - alreadyCount - excludedCount - availableTexts.length;
    if (reservedCount) panel.append(el('p', 'small muted', reservedCount + ' textos reservados para examen.'));`);
  patch('    const before = await repo.load();\n    const annotated = input.editorialUnderlines', `    if (reservationMatcher()(input)) throw Error('Este pasaje está reservado para examen.');
    const before = await repo.load();
    const annotated = input.editorialUnderlines`);
  patch("                        const sourceId = await saveBankText({ title: data.title, latin: data.latin,",
    "                        if (reservationMatcher()(data)) throw Error('Este pasaje está reservado para examen: ' + file);\n" +
    "                        const sourceId = await saveBankText({ title: data.title, latin: data.latin,");
  // The generic planner also rechecks reservations immediately before saving.
  const generic = '                const saved = await bankAnalysisIndex(texts, catalogue, isRejectedProposal);';
  if (source.includes(generic)) {
    patch("                const texts = filtered && results ? results() : pauGroups.active.filter(text => !isPauModel(text));", `                const pool = filtered && results ? results() : pauGroups.active.filter(text => !isPauModel(text));
                const reserved = reservationMatcher();
                const texts = pool.filter(text => !reserved(text, pauGroups.membersById.get(text.id)));
                const reservedCount = pool.length - texts.length;`);
    patch('                return { texts, catalogue, automatic: new Map', '                return { texts, catalogue, reservedCount, automatic: new Map');
    patch('                if (plan.some(({ text }) => JSON.stringify(text) !== JSON.stringify(current.get(text.id))))', `                const reserved = reservationMatcher();
                if (plan.some(({ text }) => reserved(text, pauGroups.membersById.get(text.id))))
                    throw Error('Hay textos reservados desde la previsualización. Actualiza la cobertura.');
                if (plan.some(({ text }) => JSON.stringify(text) !== JSON.stringify(current.get(text.id))))`);
  }
  if (source.includes('initialData: bindLocalRatifiedTexts(')) {
    patch('initialData: bindLocalRatifiedTexts(ratifiedRelease.data, corpus.texts),',
      'initialData: bindLocalRatifiedTexts(ratifiedRelease.data, corpus.texts), reserved: text => reserved(text, pauGroups.membersById.get(text.id)),\n            refreshUsage, used: text => usageLookup(text, pauGroups.membersById.get(text.id)).some(isRecordedUse),');
    patch('                assertQuarterlySourceCurrent(ratifiedRelease.data, latest.texts, plan);',
      `                assertQuarterlySourceCurrent(ratifiedRelease.data, latest.texts, plan);
                const preferences = JSON.parse(curriculumProgram);
                if (preferences.preferUnused) {
                    const latestUses = teacherUsageIndex(await loadUsageIndex());
                    const previousUses = usageLookup ?? latestUses;
                    if (plan.some(({ text }) => {
                        const aliases = pauGroups.membersById.get(text.id);
                        return !previousUses(text, aliases).some(isRecordedUse) && latestUses(text, aliases).some(isRecordedUse);
                    })) throw Error('Hay textos con usos registrados desde el cálculo. Vuelve a buscar textos.');
                }
                const reserved = reservationMatcher();
                if (preferences.excludeReservations !== false &&
                    plan.some(({ text }) => reserved(text, pauGroups.membersById.get(text.id))))
                    throw Error('Hay textos reservados desde el cálculo. Cierra y vuelve a abrir el creador.');`);
  }
  return source;
}

export function integrateTeacherBank(source, ratifiedRelease) {
  const patch = (before, after) => { source = requiredPatch(source, before, after, 'Funciones docentes del banco'); };
  source = `import { isTeacherKey, searchCriteria } from '../../../teacher-records.js';
import { hasCollectionText, isBankCollectionKey } from '../../../bank-collections-model.js';
import { comparisonPanel } from '../../../passage-comparison.js';
import { bankSearchSnapshot } from './atl-global-search-bank.js';
import { compareLastUse, excludeForExam, profileFor, registerBankExam, restoreBankSession, saveBankSession,
    savedSearches, showTeacherHistory, teacherFilters, teacherUsageIndex, toggleFavorite, wordCount,
    activeReservationIndex, changeReservation, usageIndicators, showBankCollections } from './atl-teacher-bank.js';
` + source;
  patch('import { findTextUses, loadUsageIndex, recordedSourceIds, usageList }', 'import { academicFilter, findTextUses, isRecordedUse, loadUsageIndex, watchUsageChanges }');
  patch('let bankSection = \'general\';\nconst bankScroll = new Map();', `const bankSession = restoreBankSession();
for (const [id, state] of Object.entries(bankStates)) {
    const saved = bankSession.states?.[id];
    if (saved) Object.assign(state, searchCriteria(saved), { view: saved.view, visible: new Map(saved.visible ?? []) });
}
let bankSection = Object.hasOwn(bankSections, bankSession.section) ? bankSession.section : 'general';
const bankScroll = new Map(bankSession.positions ?? []);
let bankSuspended = false;
let refreshBankCollections = () => {};

window.atlReadSearchBank = async () => {
    const [latest,historical]=await Promise.all([loadCombinedCorpus(),repo.load()]);
    const groups=typeof groupRatifiedPau==='function'?groupRatifiedPau(latest.texts):groupPauPassages(latest.texts,pauCvIdentity);
    return bankSearchSnapshot(latest,groups,[],historical.corpus);
};
function bankFavoriteButton(text, afterChange) {
    const control = button('', () => {
        try {
            toggleFavorite(text);
            const marked = profileFor(text).favorite;
            for (const item of document.querySelectorAll('[data-favorite-id]')) {
                if (item.dataset.favoriteId === text.id) paintFavorite(item, marked, text);
            }
            afterChange();
        } catch (error) { M.toast(error.message, 6500); }
    }, 'tbtn sm atl-favorite-star');
    control.dataset.favoriteId = text.id;
    paintFavorite(control, profileFor(text).favorite, text);
    return control;
}
function paintFavorite(control, marked, text) {
    const label = marked ? 'Quitar de favoritos' : 'Marcar como favorito';
    const star = marked ? '★' : '☆';
    control.textContent = star;
    control.title = label;
    control.setAttribute('aria-label', label + ' «' + text.title + '»');
    control.setAttribute('aria-pressed', String(marked));
}
window.atlOpenSearchBankText = async reference => {
    if(document.querySelector('.modal-bg, dialog[open]'))throw Error('Cierra primero el diálogo abierto en el banco.');
    const latest=await loadCombinedCorpus();
    const groups=typeof groupRatifiedPau==='function'?groupRatifiedPau(latest.texts):groupPauPassages(latest.texts,pauCvIdentity);
    const text=groups.active.find(item=>item.id===reference.id);
    if(!text||text.latin!==reference.latin)throw Error('La ficha cambió o ya no está disponible. Actualiza la búsqueda.');
    window.parent.scriniumRecent?.('bank',text.id);
    const position=captureBankScroll();
    const readOnly=()=>{throw Error('Abre la ficha desde su listado para modificarla.');};
    const reusable = !isPauModel(text) && !groups.hiddenIds.has(text.id);
    openBankReader({texts:[text],selected:text,catalogue:allGrammarTags(latest),modal:(...args)=>M.modal(...args),
        consultLatin:consultBankLatin, longPress:true,
        favoriteButton:()=>bankFavoriteButton(text, () => {
            updateUseBadges(bankView);
            refreshBankUses(position);
        }),
        useExam:reusable ? item=>useBankText(item,'examinator',{purpose:'exam'}) : undefined,
        useReview:reusable ? item=>useBankText(item,'examinator',{purpose:'review'}) : undefined,
        useNotebook:reusable ? item=>useBankText(item,'cuadernos') : undefined,
        readOnly:true,edit:readOnly,tag:readOnly,remove:readOnly,usage:showTextUses,
        difficultyFor:item=>assessBankDifficulty(item),isProtected:()=>true,
        membersFor:item=>groups.membersById.get(item.id)??[item],
        onClose:()=>restoreBankScroll(position),onError:error=>M.toast(error.message,7000)});
};

function rememberBank() { saveBankSession(bankStates, bankScroll, bankSection); }
function rememberBankScroll() {
    if (bankSuspended || window.frameElement?.parentElement.hidden || document.body.dataset.atlBank !== 'true' || !bankView?.isConnected || bankView.hidden) return;
    bankScroll.set(bankSection, captureBankScroll());
    rememberBank();
}
window.addEventListener('atl-bank-suspend', () => {
    rememberBankScroll();
    bankSuspended = true;
});
window.addEventListener('pagehide', rememberBankScroll);
let scrollFrame;
document.addEventListener('scroll', () => {
    if (scrollFrame !== undefined) return;
    scrollFrame = requestAnimationFrame(() => { scrollFrame = undefined; rememberBankScroll(); });
}, true);`);
  patch("            bankSection = id;\n            bankView.replaceChildren(renderBank());", "            bankSection = id;\n            rememberBank();\n            bankView.replaceChildren(renderBank());");
  patch("    const showBank = view === 'banco';", `    const showBank = view === 'banco';
    const returning = showBank && (bankSuspended || document.body.dataset.atlBank !== 'true' || !bankView);
    if (!showBank) rememberBankScroll();`);
  patch("    if (showBank) {\n        const request = ++usageRequest;", `    if (showBank) {
        const section = bankSection;
        const position = returning && !window.frameElement?.parentElement.hidden && bankScroll.get(section);
        if (!window.frameElement?.parentElement.hidden) bankSuspended = false;
        if (position) restoreBankScroll(position);
        if (returning) refreshBankCollections();
        const request = ++usageRequest;`);
  patch("if (bankView?.isConnected && !bankView.hidden) bankScroll.set(bankSection, captureBankScroll());",
    "if (!bankSuspended && !window.frameElement?.parentElement.hidden && bankView?.isConnected && !bankView.hidden) bankScroll.set(bankSection, captureBankScroll());");
  const historyStart = source.indexOf('async function showTextUses(text) {');
  const historyEnd = source.indexOf('let usesReady', historyStart);
  if (historyStart === -1 || historyEnd === -1) throw Error('Historial del banco no localizado.');
  source = source.slice(0, historyStart) + `async function showTextUses(text) {
    try {
        const matches = findTextUses(await loadUsageIndex(), text, undefined, pauGroups.membersById.get(text.id) ?? []);
        showTeacherHistory({ text, matches, modal: (...args) => M.modal(...args),
            open: (document, placement) => window.parent.atlOpenRelated(document, placement).catch(error => M.toast(error.message, 6500)),
            updated: reopen => { refreshTeacherUses(); if (reopen) void showTextUses(text); },
            report: message => M.toast(message, 6000), register: () => registerTextExam(text) });
    } catch (error) { M.toast(error.message, 6500); }
}

function registerTextExam(text) {
    return registerBankExam(text, pauGroups.membersById.get(text.id), (...args) => M.modal(...args),
        refreshTeacherUses, message => M.toast(message, 6000));
}

let matchesFor = () => [], activeReservations = activeReservationIndex();
function bankReservations(text) { return activeReservations(text, pauGroups.membersById.get(text.id)); }
function drawUsageBadge(badge, text) {
    badge.replaceChildren(...usageIndicators(text, bankUses(text), bankReservations(text), () => showTextUses(text), rows => {
        const list = el('ul', 'atl-usage-summary');
        for (const {title, detail} of rows) {
            const item = el('li');
            item.append(el('strong', '', title), el('div', 'small muted', detail));
            list.append(item);
        }
        M.modal('Usado en', list, [{ label: 'Cerrar', primary: true }]);
    }));
    if (usesUnavailable) badge.append(button('Historial no disponible', () => showTextUses(text), 'tbtn sm atl-usage-indicator'));
    badge.hidden = !badge.childElementCount;
}
function bankUses(text) { return matchesFor(text, pauGroups.membersById.get(text.id)); }
function refreshTeacherUses() {
    activeReservations = activeReservationIndex();
    if (document.getElementById('editor').dataset.atlReady && document.body.dataset.atlBank === 'true') syncBankView();
}
window.addEventListener('storage', event => {
    if (isBankCollectionKey(event.key)) refreshBankCollections();
    else if (isTeacherKey(event.key)) refreshTeacherUses();
});
watchUsageChanges(refreshTeacherUses);
` + source.slice(historyEnd);
  patch(`            usedSourceIds = recordedSourceIds(corpus.texts, entries);
            for (const text of pauGroups.active) {
                if (pauGroups.membersById.get(text.id)?.some(item => usedSourceIds.has(item.id))) usedSourceIds.add(text.id);
            }`, `            const lookup = teacherUsageIndex(entries), cache = new Map();
            activeReservations = activeReservationIndex();
            matchesFor = (text, aliases) => {
                if (!cache.has(text.id)) cache.set(text.id, lookup(text, aliases));
                return cache.get(text.id);
            };`);
  patch("        badge.hidden = !usedSourceIds.has(badge.dataset.atlSourceUse);", `        const text = pauGroups.active.find(item => item.id === badge.dataset.atlSourceUse);
        if (text) drawUsageBadge(badge, text);`);
  patch("            usage.hidden = !usedSourceIds.has(text.id);", "            drawUsageBadge(usage, text);");
  patch("            usesUnavailable = true;\n            refreshBankUses();", `            usesUnavailable = true;
            updateUseBadges(bankView);
            refreshBankUses();`);
  patch("            usesUnavailable = false;\n            updateUseBadges(bankView);\n            refreshBankUses();",
    "            usesUnavailable = false;\n            updateUseBadges(bankView);\n            refreshBankUses(section === bankSection && !bankSuspended && !window.frameElement?.parentElement.hidden ? position : null);");
  patch("    refreshBankUses = () => { if (bank.isConnected && bankState.usage) refreshResults(); };", `    let scrollAfterUsage;
    refreshBankUses = position => {
        if (!bank.isConnected || administration || !(bankState.favorites || bankState.usage || bankState.prepare || bankState.sort === 'last-use' || bankState.reservedOnly)) return;
        if (position) scrollAfterUsage = position;
        refreshResults();
    };`);
  patch("    }\n    function appendBankSection(title, texts) {", `        if (scrollAfterUsage) {
            restoreBankScroll(scrollAfterUsage);
            scrollAfterUsage = undefined;
        }
    }
    function appendBankSection(title, texts) {`);
  patch("    const bankState = bankStates[section];", `    const bankState = bankStates[section];
    const teacher = teacherFilters({ ...searchCriteria(bankState) }, () => populate(), () => {
        moreFilters.close();
        openCollections();
    });
    function openComparison(text) {
        const item = row => ({id:row.id,title:row.title,latin:row.latin,
            attribution:[row.source?.author,row.source?.work,row.source?.reference].filter(Boolean).join(' · ')});
        M.modal('Comparar pasajes',comparisonPanel(item(text),pauGroups.active.map(item)),[{label:'Cerrar'}],
            {width:'min(60rem, 96vw)'});
    }
    function openCollections(text) {
        try {
            showBankCollections({text, aliases: text ? pauGroups.membersById.get(text.id) ?? [] : [],
                availableIds: new Set(corpus.texts.map(item=>item.id)),
                initial: teacher.controls.collection.input.value,
                modal: (...args) => M.modal(...args),
                updated: () => refreshBankCollections(),
                report: message => M.toast(message,6500)});
        } catch (error) { M.toast(error.message,6500); }
    }
    refreshBankCollections = () => {
        if (!bank.isConnected || administration) return;
        const changed = teacher.refreshCollections();
        if (changed && teacher.controls.collection.input.value) {
            // The refresh may be deferred until the manager or action menu
            // closes. Restore after populate(), never before that rebuild.
            if (!bankSuspended && !window.frameElement?.parentElement.hidden)
                scrollAfterUsage = captureBankScroll();
            refreshResults();
        }
    };`);
  patch("    const advancedTop = el('div', 'atl-advanced-top');",
    "    characteristics.append(...teacher.main);\n    if (!administration) characteristics.append(teacher.collectionPanel);\n    filters.panel.append(teacher.highlight);\n    const academic = academicFilter(filters.usage, section, populate);\n    provenance.append(academic.group, teacher.exam);\n    const advancedTop = el('div', 'atl-advanced-top');");
  patch("    moreFilters.append(filterHeader, advancedTop);", `    if (!administration) advancedTop.append(savedSearches({
        section, state: () => ({ ...bankState, ...teacher.read(), ...filters.read(), query: search.value, sort: sortSelect.value }),
        load: criteria => {
            moreFilters.close();
            Object.assign(bankState, searchCriteria(criteria));
            filters.usage.value = bankState.usage;
            academic.sync();
            bankState.visible.clear();
            bankScroll.set(section, { page: 0, editor: 0 });
            rememberBank();
            const view = bankView;
            view.replaceChildren(renderBank());
            restoreBankScroll(bankScroll.get(section));
            requestAnimationFrame(() => view.querySelector('input[type="search"]')?.focus({ preventScroll: true }));
        },
        report: message => M.toast(message)
    }));
    moreFilters.append(filterHeader, advancedTop);`);
  patch("    sortSelect.value = bankState.sort;", "    sortSelect.append(new Option('Último uso · sin uso primero', 'last-use'));\n    sortSelect.value = bankState.sort;");
  patch("        filters.reset();\n        populate();", "        filters.reset();\n        teacher.reset();\n        populate();");
  patch('        const referenceNeedle = foldLatin(reference);', `        const referenceNeedle = foldLatin(reference);
        const criteria = teacher.read();
        const selectedCollection = teacher.collectionMembers();
        const scope = { year: yearKey(criteria.prepareYear), level: criteria.prepareLevel };`);
  patch("            if (usage && usedSourceIds.has(t.id) !== (usage === 'used')) return false;", `            if (criteria.minWords || criteria.maxWords) {
                const count = wordCount(t.latin);
                if (criteria.minWords && count < Number(criteria.minWords) || criteria.maxWords && count > Number(criteria.maxWords)) return false;
            }
            if (criteria.favorites && !profileFor(t).favorite) return false;
            if (selectedCollection && !hasCollectionText(selectedCollection,t,pauGroups.membersById.get(t.id) ?? [])) return false;
            if (criteria.reservedOnly && !bankReservations(t).length) return false;
            if (usage && bankUses(t).some(academic.matches) !== (usage === 'used')) return false;
            if (criteria.prepare && (!validYear(scope.year) || !scope.level || !usesReady || usesUnavailable ||
                excludeForExam(bankUses(t), scope, criteria.excludeNotebooks, criteria.excludeExams, criteria.excludeUnknown))) return false;`);
  patch("            if (sortSelect.value === 'exam-community') {", `            if (sortSelect.value === 'last-use') {
                const order = compareLastUse(bankUses(a), bankUses(b));
                if (order) return order;
            }
            if (sortSelect.value === 'exam-community') {`);
  patch('        const criteria = filters.read();\n        Object.assign(bankState, criteria,',
    '        const criteria = { ...filters.read(), ...teacher.read() };\n        Object.assign(bankState, criteria,');
  patch('        bankState.query = search.value;\n        if (searchFrame',
    '        bankState.query = search.value;\n        rememberBank();\n        if (searchFrame');
  patch('    filterTools.append(hideUsed, filterToggle);', `    const quickFilters = new Map();
    filterTools.append(hideUsed);
    for (const [key, label] of [['favorites', '★ Favoritos'], ['reservedOnly', '⚑ Reservados para examen']]) {
        const input = teacher.controls[key].input;
        const toggle = button(label, () => {
            input.checked = !input.checked;
            input.dispatchEvent(new Event('change'));
        }, 'hbtn atl-quick-filter');
        quickFilters.set(key, toggle);
        filterTools.append(toggle);
    }
    filterTools.append(filterToggle);`);
  patch('        filterChips.replaceChildren();', `        rememberBank();
        for (const [key, toggle] of quickFilters) toggle.setAttribute('aria-pressed', String(criteria[key]));
        filterChips.replaceChildren();`);
  patch("        activeSelect(filters.usage, 'Uso');", `        academic.sync();
        activeSelect(filters.usage, 'Uso');
        if (criteria.minWords) clearFacet('Mínimo: ' + criteria.minWords + ' palabras', teacher.controls.minWords.input, '');
        if (criteria.maxWords) clearFacet('Máximo: ' + criteria.maxWords + ' palabras', teacher.controls.maxWords.input, '');
        if (criteria.reservedOnly) clearFacet('Reservas activas', teacher.controls.reservedOnly.input, '');
        if (criteria.favorites) clearFacet('Favoritos', teacher.controls.favorites.input, '');
        activeSelect(teacher.controls.collection.input, 'Colección');
        if (criteria.highlight) clearFacet('Resaltar construcciones', teacher.controls.highlight.input, '');
        if (criteria.prepare) {
            const chip = button('Preparar examen ×', () => {
                teacher.controls.prepare.input.checked = false;
                teacher.controls.prepare.input.dispatchEvent(new Event('change'));
            }, 'grammar-chip atl-bank-tag-chip atl-facet-chip');
            filterChips.append(chip);
        }`);
  patch("        if (criteria.usage && !usesReady) {", `        if (!teacher.controls.minWords.input.validity.valid || !teacher.controls.maxWords.input.validity.valid ||
            (criteria.minWords && criteria.maxWords && Number(criteria.minWords) > Number(criteria.maxWords))) {
            listing.replaceChildren();
            bankResultCount.textContent = 'Indica un intervalo válido de palabras.';
            selectedButton.disabled = true;
            resetBankFilters.disabled = false;
            return;
        }
        if (criteria.prepare && (!validYear(yearKey(criteria.prepareYear)) || !criteria.prepareLevel)) {
            listing.replaceChildren();
            bankResultCount.textContent = 'Indica el curso académico y el nivel en Filtros.';
            selectedButton.disabled = true;
            resetBankFilters.disabled = false;
            return;
        }
        if ((criteria.usage || criteria.prepare || sortSelect.value === 'last-use') && (!usesReady || usesUnavailable)) {
            listing.replaceChildren();`);
  patch("        } else if (viewSelect.value === 'list') {",
    "        } else if (viewSelect.value === 'list' || sortSelect.value === 'last-use') {");
  patch('{ ...inline, openReader, filters, words: wordCount(text.latin) }',
    '{ ...inline, openReader, filters, favoriteButton, words: wordCount(text.latin) }');
  patch("            more.panel.append(button('Ver usos anteriores', () => showTextUses(text), 'tbtn sm'));", `            const favoriteButton = () => bankFavoriteButton(text, () => {
                const badge = row.querySelector('[data-atl-source-use]');
                if (badge) drawUsageBadge(badge, text);
                if (bankState.favorites) refreshResults();
            });
            actions.append(favoriteButton());
            const reservations = bankReservations(text);
            const reserve = button(reservations.length ? 'Finalizar reserva' : 'Reservar para examen', () => {
                try { changeReservation(text, reservations); refreshTeacherUses(); refreshResults(); }
                catch (error) { M.toast(error.message, 6500); }
            }, 'tbtn sm');
            more.panel.append(button('Colecciones…', () => openCollections(text), 'tbtn sm'),
                button('Comparar con otro texto…', () => { more.menu.open = false; openComparison(text); }, 'tbtn sm'), reserve, button('Ver usos anteriores', () => showTextUses(text), 'tbtn sm'),
                button('Registrar uso en examen', () => registerTextExam(text), 'tbtn sm'));`);
  patch('                pendingTags: bankState.includePending ? pendingIndex : undefined, automaticFor, difficultyFor,', `                pendingTags: bankState.includePending ? pendingIndex : undefined, automaticFor, difficultyFor,
                constructions: bankState.highlight ? { tags: bankState.tags, mode: bankState.mode, infTime: bankState.infTime, infVoice: bankState.infVoice } : null,
                teacherNote: item => profileFor(item).note,
                ${ratifiedRelease ? 'verifiedSpans: item => auditedReadingSpans(ratifiedRelease?.data, item),' : ''}`);
  patch("    return window.parent.atlUseBankText(destination, text, options).catch",
    `    const state = bankStates[bankSection];
    const scope = state.prepare ? { year: yearKey(state.prepareYear), level: state.prepareLevel } : undefined;
    const aliases = (pauGroups.membersById.get(text.id) ?? []).map(({ id, updatedAt }) => ({ id, updatedAt }));
    return window.parent.atlUseBankText(destination, text, { ...options, scope, aliases }).catch`);
  patch("            const words = text.latin.trim().split(/\\s+/u).filter(Boolean).length;", "            const words = wordCount(text.latin);");
  patch("                    const clone = { ...saved.edition, id, legacyNotebookId: null,", "                    const clone = { ...saved.edition, id, legacyNotebookId: null, academicStatus: 'draft',");
  return source;
}
