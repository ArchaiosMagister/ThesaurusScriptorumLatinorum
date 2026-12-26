import { latinPreview } from '../../../latin-preview.js';
import { difficultyText } from './bank-difficulty.js';
import { authorityOfText, bibliographySearch } from './bibliographic-authority.js';
import { quarterlyAuthors, quarterlyAuthor, legacyQuarterlyAuthor, validateQuarterlyReadingPreferences } from './quarterly-readings.js';
import { bankProvenance, ratifiedTag } from './ratified-bank.js';
import { guideMarkdown, ratifiedGuide } from './ratified-plan.js';
import { compileQuarterlyProgram, excludeQuarterlyReservations, defaultQuarterlyProgram, loadQuarterlyPrograms,
  maxBlocks, maxTexts, maxQuarterlyFileBytes, serializeQuarterlyProgram, checkQuarterlyProgram, permittedRoles, quarterlyGuide, quarterlyPositions, relativeSubjunctive } from './quarterly-program.js';
import { quarterlyAuthorAvailability, quarterlyAvailability, quarterlySelectionConflict, manualQuarterlyConflict, summarizeQuarterly, quarterlyRescueReasons, recoverQuarterlyNotebook, quarterlySolverInput, validatedQuarterlyReply, preserveManualQuarterlyChoices, introduces } from './quarterly-selection.js';
import { conceptFamilies, grammarFacets, grammarSectionPicker, selectividadLabel } from './atl-bank-curriculum.js';
import { markedLatinRuns } from '../core/atl-marked-latin.js';

const steps = ['Configuración', 'Selección y creación'];
const lastConfigurationKey = 'atl-v1:quarterly-last-configuration';
const roleLabels = { fondo: 'Fondo', progresivo: 'Progresivo', excluido: 'Excluido', interno: 'Sin programar' };
const originLabels = { personal: 'Textos personales', supplement: 'Suplementos didácticos', library: 'Biblioteca', selectividad: 'Selectividad' };
const textCount = count => count + (count === 1 ? ' texto' : ' textos');
const fold = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');

function element(tag, text = '', className = '') {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  if (className) result.className = className;
  return result;
}

function button(text, action, primary = false) {
  const result = element('button', text, primary ? 'hbtn primary' : 'hbtn');
  result.type = 'button';
  result.addEventListener('click', action);
  return result;
}

function field(label, control) {
  control.setAttribute('aria-label', label);
  const result = element('label', '', 'quarterly-field');
  result.append(element('span', label), control);
  return result;
}

function select(options, value, change) {
  const input = element('select');
  for (const [key, label] of options) input.append(new Option(label, key));
  input.value = value;
  input.addEventListener('change', () => change(input.value));
  return input;
}

function inputText(value, change, type = 'text') {
  const input = element('input');
  input.type = type;
  input.value = value;
  if (type === 'text') input.maxLength = 140;
  input.addEventListener('input', () => change(input.value));
  return input;
}

function quantity(value, change, automatic = false) {
  const input = element('input');
  input.type = 'number';
  input.min = '0';
  input.max = String(maxTexts);
  input.step = '1';
  input.inputMode = 'numeric';
  input.placeholder = automatic ? 'Automático' : '0';
  let accepted = value ?? '';
  input.value = accepted;
  input.addEventListener('change', () => {
    if (!input.validity.valid) {
      input.reportValidity();
      input.value = accepted;
      return;
    }
    const next = input.value === '' && automatic ? null : Number(input.value);
    accepted = next ?? '';
    input.value = accepted;
    if (next !== value) { value = next; change(next); }
  });
  return input;
}

function checkbox(value, change) {
  const input = element('input');
  input.type = 'checkbox';
  input.checked = value;
  input.addEventListener('change', () => change(input.checked));
  return input;
}

function card(title) {
  const result = element('section', '', 'quarterly-card');
  result.append(element('h3', title));
  return result;
}

function download(content, type, filename) {
  const href = URL.createObjectURL(new Blob([content], { type }));
  const link = element('a');
  link.download = filename;
  link.href = href;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 5000);
}

function downloadGuide(data, selection) {
  const report = summarizeQuarterly(data, selection);
  const missing = report.blocks.filter(block => block.introductionMissing);
  const notice = report.complete ? '' : '\n> Propuesta parcial.' +
    (missing.length ? ' Introducciones pendientes en ' + missing.map(block => block.position.join('.') + ' ' + block.title).join(', ') + '.' : '') +
    '\n\n';
  const markdown = guideMarkdown(quarterlyGuide(data, selection, ratifiedGuide));
  const headingEnd = markdown.indexOf('\n');
  download(markdown.slice(0, headingEnd + 1) + notice + markdown.slice(headingEnd + 1), 'text/markdown;charset=utf-8', 'guia-del-alumnado.md');
}

export function showQuarterlyWizard({ initialData, grammarIds, modal, create, returnFocus, savedNotebooks = [], reserved = () => false,
  used = () => false, refreshUsage = async () => {} }) {
  const withReservations = excludeQuarterlyReservations(initialData, reserved);
  const reservedCount = withReservations.reservedIds.size;
  let useGrammar = false;
  function compileProgram(data, configuration) {
    const pool = configuration.excludeReservations === false ? data : withReservations;
    if (!useGrammar) return compileQuarterlyProgram(pool, configuration);
    const unavailable = new Set(pool.unavailable);
    for (const id of pool.texts.keys()) if (!grammarIds.has(id)) unavailable.add(id);
    return compileQuarterlyProgram({ ...pool, unavailable }, configuration);
  }
  const catalogue = initialData.concepts;
  const authors = quarterlyAuthors(initialData);
  const legacyAuthors = quarterlyAuthors(initialData, true);
  const authorGroups = new Map([...authors.keys()].map(id => [id, new Set()]));
  const authorSearch = new Map();
  for (const [id, text] of initialData.texts) {
    const authority = initialData.auditedAuthors?.get(id) ?? quarterlyAuthor(text);
    authorGroups.get(authority.id).add((initialData.legacyAuditedAuthors?.get(id) ?? legacyQuarterlyAuthor(text)).id);
    authorSearch.set(authority.id, fold([authority.label, ...(authority.forms ?? [])].join(' ')));
  }
  const templates = loadQuarterlyPrograms(localStorage, catalogue);
  const original = () => defaultQuarterlyProgram(initialData);
  const suggestedTitle = scope => 'Latín II · Cuaderno de textos · ' + (scope ? 'Trimestre ' + scope : 'Curso completo');
  const panel = element('div', '', 'atl-ratified-panel quarterly-wizard');
  const navigation = element('ol', '', 'quarterly-steps');
  navigation.append(...steps.map(label => element('li', label)));
  navigation.setAttribute('role', 'list');
  navigation.setAttribute('aria-label', 'Pasos del creador');
  const screen = element('div', '', 'quarterly-screen');
  const feedback = element('p', '', 'quarterly-status');
  feedback.setAttribute('role', 'status');
  const footer = element('div', '', 'mf quarterly-actions quarterly-footer');
  panel.append(navigation);
  panel.append(feedback, screen);
  let step = 0, program = original(), stored, dirty = false, allowPoetry = false;
  let compiled, availability, selection = [], solved, worker, calculationTimer, status = '', busy = false, saving = false;
  let catalogueSearch = '', blockTerm = 0, candidateQuery = '', edit;
  const visibleTerms = new Set([1]);
  let authorTerm = 0, authorQuery = '';
  let authorCounts, refreshAuthorCounts = () => {};
  let advancedOpen = false, acceptedPartial = false, managementOpen = false;
  const advancedSections = new Set();
  let notebookTitle = suggestedTitle(0), titleDirty = false, closed = false, importGeneration = 0;
  let recoveryOmissions = [], manualChanged = false, calculationEpoch = 0, configurationWarning = '';
  const manualChoices = new Map();
  try {
    const last = JSON.parse(localStorage.getItem(lastConfigurationKey));
    if (last?.program) {
      last.program = checkQuarterlyProgram(last.program, catalogue, false);
      serializeQuarterlyProgram(last.program, catalogue);
      validateQuarterlyReadingPreferences(last.program, authors, legacyAuthors);
      program = last.program;
      stored = templates.list().find(record => record.id === last.templateId);
      allowPoetry = last.allowPoetry === true;
      authorTerm = blockTerm = program.scope ? program.scope - 1 : 0;
      notebookTitle = suggestedTitle(program.scope);
    }
  } catch {
    configurationWarning = 'La última programación no es compatible con el banco actual. Se conserva guardada y se ha abierto la plantilla Latín II.';
  }
  function rememberConfiguration() {
    try {
      localStorage.setItem(lastConfigurationKey, JSON.stringify({ program, templateId: stored?.id, allowPoetry }));
    } catch { /* A storage failure must not block planning. */ }
  }
  const hasChanges = () => dirty || manualChanged || titleDirty;
  const confirmDiscard = message => !hasChanges() || window.confirm(message);

  function tell(message) {
    status = message;
    feedback.textContent = status;
  }
  function cancelCalculation() {
    calculationEpoch++;
    clearTimeout(calculationTimer);
    calculationTimer = undefined;
    worker?.terminate();
    worker = undefined;
    busy = false;
  }
  function resetResult(keepChoices = false) {
    acceptedPartial = false;
    cancelCalculation();
    compiled = availability = solved = edit = authorCounts = undefined;
    selection = [];
    if (!keepChoices) manualChoices.clear();
    manualChanged = manualChoices.size > 0;
    tell('');
  }
  function changed() {
    dirty = true;
    importGeneration++;
    resetResult(true);
    rememberConfiguration();
    refreshAuthorCounts();
    if (manualChanged) tell('Vuelve a calcular para conservar las elecciones manuales que sigan siendo compatibles.');
  }
  function moveStep(index) {
    if (saving || index === step) return;
    importGeneration++;
    step = index;
    if (!busy) tell('');
    render();
    screen.querySelector('h2')?.focus({ preventScroll: true });
    panel.closest('.mb')?.scrollTo(0, 0);
  }
  function load(next, record) {
    if (closed || saving) return;
    if (!confirmDiscard('¿Cargar otra programación? Se conservarán las elecciones manuales compatibles.')) return;
    importGeneration++;
    program = structuredClone(checkQuarterlyProgram(next, catalogue, false));
    stored = record;
    configurationWarning = '';
    authorTerm = blockTerm = next.scope ? next.scope - 1 : 0;
    dirty = false;
    allowPoetry = false;
    recoveryOmissions = [];
    notebookTitle = suggestedTitle(next.scope);
    titleDirty = false;
    resetResult(true);
    step = 0;
    rememberConfiguration();
    render();
  }
  function compile() {
    if (!compiled) {
      compiled = compileProgram(initialData, program);
      availability = quarterlyAvailability(compiled, allowPoetry);
    }
    return compiled;
  }
  function attempt(action) {
    try { action(); } catch (error) { tell(error.message); }
  }
  function render() {
    const previousFocus = document.activeElement;
    const restoreFocus = screen.contains(previousFocus) || footer.contains(previousFocus);
    feedback.textContent = status;
    [...navigation.children].forEach((item, index) => {
      if (index === step) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    screen.replaceChildren();
    const heading = element('h2', steps[step], 'quarterly-step-heading');
    heading.tabIndex = -1;
    screen.append(heading);
    if (step === 0 && configurationWarning) screen.append(element('p', configurationWarning));
    footer.replaceChildren();
    if (step > 0) footer.append(button('Atrás', () => moveStep(step - 1)));
    if (step === 0) footer.append(button('Siguiente', () => attempt(() => {
      compile();
      moveStep(1);
      if (!solved && !busy) calculate();
    }), true));
    if (step === 0) programming();
    else preview();
    if (restoreFocus && !previousFocus.isConnected) heading.focus({ preventScroll: true });
  }

  function programSelector() {
    const list = templates.list();
    const options = [['default', 'Plantilla Latín II'], ...list.map(record => [record.id, record.program.title])];
    if (!stored && program.title !== original().title) options.push(['current', program.title]);
    const current = stored?.id ?? (options.at(-1)[0] === 'current' ? 'current' : 'default');
    const picker = select(options, current, value => {
      if (value === 'default') load(original());
      else if (value !== 'current') {
        const record = list.find(item => item.id === value);
        if (record) load(record.program, record);
      }
      if (picker.isConnected) picker.value = current;
    });
    const control = field('Programación elegida', picker);
    const incompatible = templates.incompatible();
    if (!incompatible.length) return control;
    const region = element('div');
    region.append(control);
    const group = element('details');
    group.append(element('summary', 'Programaciones guardadas incompatibles (' + incompatible.length + ')'));
    for (const { title, error } of incompatible) group.append(element('p', title + ' · ' + error));
    region.append(group);
    return region;
  }

  function general() {
    const section = element('div');
    const management = element('details', '', 'quarterly-template-controls');
    management.append(element('summary', 'Gestionar programaciones'));
    management.open = managementOpen;
    management.addEventListener('toggle', () => { if (management.isConnected) managementOpen = management.open; });
    const controls = element('div', '', 'quarterly-actions');
    controls.append(button('Nueva programación', () => {
      const blank = original();
      blank.title = 'Nueva programación';
      for (const id of Object.keys(blank.roles)) {
        const concept = catalogue.get(id);
        blank.roles[id] = permittedRoles(concept).includes('interno') ? 'interno' : 'excluido';
      }
      for (const term of blank.terms) term.blocks = [];
      load(blank);
    }), button('Duplicar programación', () => {
      stored = undefined;
      program.title = (program.title.slice(0, 125) + ' · copia');
      changed();
      render();
    }), button('Restaurar plantilla Latín II', () => load(original())));
    management.append(controls,
      field('Nombre de la programación', inputText(program.title, value => { program.title = value; changed(); })),
      button('Guardar programación', async event => {
        const control = event.currentTarget;
        control.disabled = true;
        const generation = ++importGeneration;
        const save = () => {
          if (closed || generation !== importGeneration) return;
          stored = templates.save(program, stored, () => crypto.randomUUID());
          dirty = false;
          rememberConfiguration();
          tell('Programación guardada en este dispositivo.');
          render();
        };
        try {
          if (navigator.locks) await navigator.locks.request('atl-v1:programaciones', save);
          else save();
        } catch (error) { tell(error.message); }
        finally { control.disabled = false; }
      }));
    const transfer = element('details', '', 'quarterly-template-controls');
    transfer.append(element('summary', 'Intercambiar archivos JSON'));
    const file = element('input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.addEventListener('change', async () => {
      const source = file.files[0];
      if (!source) return;
      file.value = ''; // Allow reselecting the same file even if this read is invalidated.
      const generation = ++importGeneration;
      try {
        if (source.size > maxQuarterlyFileBytes) throw Error('El archivo supera el tamaño de una programación.');
        const imported = JSON.parse(await source.text());
        if (closed || saving || generation !== importGeneration || step !== 0) return;
        serializeQuarterlyProgram(imported, catalogue);
        validateQuarterlyReadingPreferences(imported, authors, legacyAuthors);
        load(imported);
      } catch (error) { if (!closed && generation === importGeneration) tell(error.message); }
    });
    transfer.append(button('Exportar programación JSON', () => attempt(() => {
      download(serializeQuarterlyProgram(program, catalogue), 'application/json', 'programacion-latin-ii.json');
    })), field('Importar programación JSON', file));
    management.append(transfer);
    section.append(management);
    screen.append(section);
    if (savedNotebooks.length) {
      const recovery = element('details', '', 'quarterly-card');
      recovery.append(element('summary', 'Recuperar un cuaderno guardado'));
      const picker = select(savedNotebooks.map(book => [book.id, book.title]), savedNotebooks[0].id, () => {});
      recovery.append(field('Cuaderno guardado', picker), button('Recuperar programación y selección', () => attempt(() => {
        if (!confirmDiscard('Hay cambios sin guardar en la programación o selección. ¿Recuperar este cuaderno?')) return;
        const book = savedNotebooks.find(item => item.id === picker.value);
        const recovered = recoverQuarterlyNotebook(initialData, book, compileProgram);
        const nextAvailability = quarterlyAvailability(recovered.data, recovered.allowPoetry);
        const nextReport = summarizeQuarterly(recovered.data, recovered.selection);
        importGeneration++;
        resetResult();
        const {sequenceVersion, acceptance, auditedSources, auditReleaseSha256, ...recoveredProgram} = recovered.program;
        program = checkQuarterlyProgram(recoveredProgram, catalogue, false);
        allowPoetry = recovered.allowPoetry;
        compiled = recovered.data;
        availability = nextAvailability;
        selection = nextReport.selected;
        for (const { id, position } of selection) manualChoices.set(id, position);
        recoveryOmissions = recovered.omitted;
        notebookTitle = book.title;
        titleDirty = false;
        stored = undefined;
        dirty = false;
        solved = nextReport;
        rememberConfiguration();
        step = 1;
        tell('Cuaderno recuperado.');
        render();
      })));
      screen.append(recovery);
    }
  }

  function activeTerms() {
    return program.scope ? [program.scope - 1] : [0, 1, 2];
  }

  function programming() {
    refreshAuthorCounts = () => {};
    const top = element('div', '', 'quarterly-card quarterly-settings');
    top.append(programSelector(), field('Periodo', select([['0','Curso completo'],['1','Trimestre 1'],['2','Trimestre 2'],['3','Trimestre 3']], String(program.scope ?? 0), value => {
      program.scope = Number(value);
      if (program.scope) authorTerm = blockTerm = program.scope - 1;
      if (!titleDirty) notebookTitle = suggestedTitle(program.scope);
      changed(); render();
    })));
    const amounts = element('div', '', 'quarterly-amounts');
    for (const index of activeTerms()) {
      const term = program.terms[index];
      const row = element('fieldset');
      row.append(element('legend', term.title),
        field('Cantidad de textos', quantity(term.count, value => { term.count = value; changed(); }, true)),
        field('Refuerzo', quantity(term.reinforcement, value => { term.reinforcement = value; changed(); })));
      amounts.append(row);
    }
    top.append(amounts);
    const pauMode = program.origins.selectividad ? 'all' : program.rescue ? 'rescue' : 'off';
    top.append(field('Textos PAU', select([
      ['off', 'No incluir'], ['rescue', 'Solo para cubrir carencias'], ['all', 'Inclusión ordinaria']
    ], pauMode, mode => {
      program.origins.selectividad = mode === 'all';
      program.rescue = mode === 'rescue';
      changed();
    })));
    const preferences = element('details', '', 'quarterly-card');
    preferences.append(element('summary', 'Preferencias de selección'));
    for (const [key, label] of [
      ['authorVariety', 'Variar los autores'],
      ['preferUnused', 'Preferir textos sin uso registrado'],
      ['balanceReadings', 'Equilibrar extensión y riqueza gramatical'],
      ['excludeReservations', 'Excluir textos reservados para examen' + (reservedCount ? ' (' + reservedCount + ')' : '')]
    ]) {
      preferences.append(field(label, checkbox(program[key] ?? key === 'excludeReservations', value => {
        program[key] = value;
        changed();
      })));
    }
    if (grammarIds) {
      const restriction = field('Aplicar los filtros gramaticales del banco a este cuaderno', checkbox(useGrammar, value => {
        useGrammar = value;
        resetResult(true);
        render();
      }));
      restriction.append(element('small', 'Solo para esta selección, con las etiquetas del banco y sin propuestas pendientes. Se mantienen las cuotas de la plantilla.'));
      top.append(restriction);
    }
    screen.append(top, authorPicker(), field('Dificultad progresiva', checkbox(program.difficultyProgression === true, value => {
      program.difficultyProgression = value; changed();
    })), preferences);

    const advanced = element('details','','quarterly-card quarterly-advanced');
    advanced.append(element('summary','Configuración avanzada'));
    advanced.open = advancedOpen;
    const advancedBody = element('div','','quarterly-screen');
    advanced.append(advancedBody);
    screen.append(advanced);
    function fillAdvanced() {
      if (advancedBody.childElementCount) return;
      const background = element('details', '', 'quarterly-card');
      background.append(element('summary','Gramática de fondo · ' + Object.values(program.roles).filter(role => role === 'fondo').length + ' conceptos'));
      for (const [id, concept] of catalogue) if (program.roles[id] === 'fondo') background.append(element('p', concept.label));
      advancedBody.append(background);
      for (const [heading, fn] of [['Roles gramaticales', grammar], ['Bloques, cantidades específicas y cuotas', blocks], ['Procedencia, poesía y diagnóstico', criteria]]) {
        const section = element('details','','quarterly-card');
        section.append(element('summary', heading));
        const populate = () => {
          const before = screen.childElementCount;
          fn();
          section.append(...[...screen.children].slice(before));
        };
        section.open = advancedSections.has(heading);
        section.addEventListener('toggle', () => {
          if (!section.isConnected) return;
          if (section.open) {
            advancedSections.add(heading);
            if (section.childElementCount === 1) populate();
          } else advancedSections.delete(heading);
        });
        advancedBody.append(section);
        if (section.open) populate();
      }
      const before = screen.childElementCount;
      general();
      advancedBody.append(...[...screen.children].slice(before));
    }
    advanced.addEventListener('toggle', () => {
      if (!advanced.isConnected) return;
      advancedOpen = advanced.open;
      if (advanced.open) fillAdvanced();
    });
    if (advancedOpen) fillAdvanced();
  }

  function authorPicker() {
    const group = card('Autores por trimestre');
    group.classList.add('quarterly-authors');
    const tabs = element('div', '', 'quarterly-actions quarterly-author-tabs');
    tabs.setAttribute('aria-label', 'Trimestre de autores');
    const list = element('div', '', 'quarterly-author-list');
    const modes = [['all', 'Todos'], ['only', 'Solo seleccionados'], ['exclude', 'Excluir seleccionados']];
    const terms = activeTerms();
    const matching = () => [...authors].filter(([id]) => authorSearch.get(id).includes(fold(authorQuery.trim())));
    const countsStatus = element('p', '', 'quarterly-muted');
    const toggleTerm = index => { authorTerm = index; paint(); };

    function selected(rule, id) {
      if (!rule) return false;
      if (rule.catalogue === 1) return rule.ids.includes(id);
      const historical = [...authorGroups.get(id)];
      const hits = historical.filter(key => rule.ids.includes(key)).length;
      return hits === 0 ? false : hits === historical.length ? true : 'mixed';
    }

    function replaceRule(index, mode, ids) {
      const term = program.terms[index];
      if (term.authors && term.authors.catalogue !== 1 && mode !== 'all' &&
          !window.confirm('Esta selección usa identificadores históricos. ¿Actualizarla al catálogo de autores? Las agrupaciones pueden cambiar los textos admisibles.')) return false;
      if (mode === 'all') delete term.authors;
      else term.authors = { catalogue: 1, mode, ids: [...ids] };
      changed();
      return true;
    }

    function changeSelection(index, ids, checked) {
      const rule = program.terms[index].authors;
      if (!rule) return;
      const next = new Set([...authors.keys()].filter(id => selected(rule, id) === true));
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      if (replaceRule(index, rule.mode, next)) paint();
    }

    function column(node, index) {
      node.dataset.authorTerm = String(index);
      node.classList.toggle('quarterly-author-current', index === authorTerm);
      return node;
    }

    function updateCounts() {
      if (!group.isConnected) return;
      if (!authorCounts) {
        try {
          const countProgram = { ...program, terms: program.terms.map(term =>
            term.authors?.mode === 'only' && !term.authors.ids.length ? { ...term, authors: undefined } : term) };
          authorCounts = quarterlyAuthorAvailability(compileProgram(initialData, countProgram), allowPoetry);
        } catch { authorCounts = []; }
      }
      for (const cell of list.querySelectorAll('[data-author-count]')) {
        const index = Number(cell.closest('[data-author-term]').dataset.authorTerm);
        const rule = program.terms[index].authors;
        const count = rule?.mode === 'only' && !rule.ids.length ? 0 : authorCounts[index]?.get(cell.dataset.authorCount) ?? 0;
        cell.textContent = authorCounts.length ? String(count) : '—';
      }
      countsStatus.textContent = authorCounts.length ? 'Textos admisibles por trimestre' : 'Completa la programación para ver los recuentos.';
    }

    function paint(focus = document.activeElement) {
      const old = focus?.dataset.authorId && focus.closest('[data-author-term]')?.dataset.authorTerm;
      list.replaceChildren();
      tabs.replaceChildren(...terms.filter(() => terms.length > 1).map(index => {
        const tab = button(program.terms[index].title, () => toggleTerm(index), index === authorTerm);
        tab.setAttribute('aria-pressed', String(index === authorTerm));
        return tab;
      }));
      const table = element('table', '', 'quarterly-author-matrix');
      const header = element('tr');
      header.append(element('th', 'Autor'));
      for (const index of terms) {
        const term = program.terms[index];
        const cell = column(element('th'), index);
        cell.scope = 'col';
        const rule = term.authors;
        const mode = select(modes, rule?.mode ?? 'all', next => {
          if (rule && rule.catalogue !== 1 && next !== 'all') {
            term.authors = { ...rule, mode: next };
            changed(); paint();
          } else if (replaceRule(index, next, rule?.ids ?? [])) paint();
        });
        cell.append(element('span', term.title), field('Modo de autores · ' + term.title, mode));
        if (rule) {
          const actions = element('div', '', 'quarterly-actions');
          actions.append(button('Marcar resultados', () => changeSelection(index, matching().map(([id]) => id), true)),
            button('Desmarcar resultados', () => changeSelection(index, matching().map(([id]) => id), false)));
          cell.append(actions);
        }
        if (terms.length > 1) cell.append(field('Copiar selección a', select([
          ['', 'Elegir trimestre'], ...terms.filter(other => other !== index).map(other => [String(other), program.terms[other].title])
        ], '', value => {
          if (!value) return;
          const destination = program.terms[Number(value)];
          if (rule) destination.authors = structuredClone(rule);
          else delete destination.authors;
          changed(); paint();
        })));
        header.append(cell);
      }
      const head = element('thead');
      head.append(header);
      const body = element('tbody');
      for (const [id, label] of matching()) {
        const row = element('tr');
        const name = element('th', label);
        name.scope = 'row';
        row.append(name);
        for (const index of terms) {
          const cell = column(element('td'), index);
          const rule = program.terms[index].authors;
          if (rule) {
            const state = selected(rule, id);
            const check = checkbox(state === true, checked => changeSelection(index, [id], checked));
            check.indeterminate = state === 'mixed';
            check.setAttribute('aria-label', label + ' · ' + program.terms[index].title);
            check.dataset.authorId = id;
            cell.append(check);
          }
          const count = element('span', '', 'quarterly-author-count');
          count.dataset.authorCount = id;
          cell.append(count);
          row.append(cell);
        }
        body.append(row);
      }
      table.append(head, body);
      list.append(table);
      if (!body.childElementCount) list.append(element('p', 'Sin autores para esta búsqueda.'));
      if (old) [...list.querySelectorAll('[data-author-id]')].find(input =>
        input.dataset.authorId === focus.dataset.authorId && input.closest('[data-author-term]').dataset.authorTerm === old)?.focus();
      updateCounts();
    }

    group.append(field('Buscar autor', inputText(authorQuery, value => {
      authorQuery = value; paint();
    }, 'search')), tabs, countsStatus, list);
    refreshAuthorCounts = updateCounts;
    paint();
    queueMicrotask(updateCounts);
    return group;
  }

  function readingDifficulty(data, id) {
    const result = data.readingDifficulty.get(id);
    return 'Dificultad ' + difficultyText(result?.level) + (result?.level ? (result.manual ? ' · docente' : ' · estimada') : '');
  }

  function grammar() {
    const search = inputText(catalogueSearch, value => { catalogueSearch = value; paint(); }, 'search');
    const list = element('div', '', 'quarterly-catalogue');
    screen.append(field('Buscar concepto gramatical', search), list);
    function paint() {
      list.replaceChildren();
      const query = fold(catalogueSearch.trim());
      const groups = conceptFamilies(catalogue.values());
      for (const { id, label, sections } of groups) {
        const group = element('details', '', 'quarterly-card');
        group.open = Boolean(query) || list.childElementCount === 0;
        group.append(element('summary', label));
        const branches = new Map();
        const axes = !query && grammarFacets(id, sections.flatMap(([,items]) => items), [], () => {
          for (const branch of branches.values()) {
            const rows = [...branch.querySelectorAll('.quarterly-concept')];
            for (const row of rows) row.hidden = !axes.visible(row.dataset.concept);
            const total = rows.filter(row => !row.hidden).length;
            branch.hidden = !total;
            branch.firstElementChild.textContent = branch.dataset.caption + ' · ' + total;
            if (total && axes.value() && rows.some(row => !row.hidden && row.dataset.form)) branch.open = true;
          }
        });
        if (axes) group.append(axes.panel);
        const picker = !query && !axes && grammarSectionPicker(sections, label, () => {
          for (const [title, branch] of branches) {
            branch.hidden = Boolean(picker.value && title !== 'Construcción' && picker.value !== title);
            if (picker.value && picker.value === title) branch.open = true;
          }
        });
        if (picker) group.append(picker);
        for (const [title, members] of sections) {
          const concepts = members.filter(concept =>
            fold([label, title, concept.label, concept.id, concept.definition].join(' ')).includes(query));
          if (!concepts.length) continue;
          const branch = element('details', '', 'quarterly-subgroup');
          branch.open = Boolean(query) || !branches.size;
          branches.set(title, branch);
          branch.dataset.caption = title || 'Conceptos';
          branch.append(element('summary', (title || 'Conceptos') + ' · ' + concepts.length));
          for (const concept of concepts) {
            const allowed = permittedRoles(concept);
            const role = select(allowed.map(id => [id, roleLabels[id]]), program.roles[concept.id], value => {
              program.roles[concept.id] = value;
              if (value !== 'progresivo') for (const term of program.terms) for (const block of term.blocks) {
                block.goals = block.goals.filter(goal => goal.id !== concept.id);
              }
              changed();
            });
            role.disabled = allowed.length === 1;
            const row = field(concept.label, role);
            row.classList.add('quarterly-concept');
            row.dataset.concept = concept.id;
            if (title !== 'Construcción') row.dataset.form = 'true';
            if (allowed.length === 1 || relativeSubjunctive.has(concept.id)) {
              row.append(element('small', relativeSubjunctive.has(concept.id) ? 'Introducción en la tercera evaluación' : 'Veto ratificado'));
            }
            row.title = concept.definition;
            branch.append(row);
          }
          group.append(branch);
        }
        if (group.childElementCount > 1) list.append(group);
      }
      if (!list.childElementCount) list.append(element('p', 'No hay conceptos con esa búsqueda.'));
    }
    paint();
  }

  function conceptPicker(prompt, concepts) {
    const control = select([['', prompt]], '', () => {});
    for (const { label, sections } of conceptFamilies(concepts)) {
      const group = element('optgroup');
      group.label = label;
      for (const [, members] of sections)
        for (const concept of members) group.append(new Option(concept.label, concept.id));
      control.append(group);
    }
    return control;
  }

  function blocks() {
    const tabs = element('div', '', 'quarterly-actions');
    for (const [index, term] of program.terms.entries()) {
      const tab = button(term.title, () => { blockTerm = index; render(); }, index === blockTerm);
      tab.setAttribute('aria-pressed', String(index === blockTerm));
      tabs.append(tab);
    }
    screen.append(tabs);
    const term = program.terms[blockTerm], config = card('Evaluación ' + (blockTerm + 1));
    config.append(field('Nombre de la evaluación', inputText(term.title, value => { term.title = value; changed(); })));
    screen.append(config);
    const assigned = new Set(program.terms.flatMap(item => item.blocks.flatMap(block => block.goals.map(goal => goal.id))));
    const pending = [...catalogue].filter(([id]) => program.roles[id] === 'progresivo' && !assigned.has(id));
    const assignable = pending.filter(([id]) => blockTerm === 2 || !relativeSubjunctive.has(id));
    if (pending.length) screen.append(element('p', pending.length + ' contenidos progresivos pendientes de asignar.'));
    for (const [index, block] of term.blocks.entries()) {
      const group = card((index + 1) + ' · ' + block.title);
      const actions = element('div', '', 'quarterly-actions');
      const reorder = offset => {
        [term.blocks[index], term.blocks[index + offset]] = [term.blocks[index + offset], term.blocks[index]];
        changed(); render();
      };
      const previous = button('↑', () => reorder(-1));
      const next = button('↓', () => reorder(1));
      previous.title = 'Subir bloque';
      next.title = 'Bajar bloque';
      previous.setAttribute('aria-label', 'Subir bloque ' + (index + 1));
      next.setAttribute('aria-label', 'Bajar bloque ' + (index + 1));
      previous.disabled = index === 0;
      next.disabled = index === term.blocks.length - 1;
      actions.append(previous, next, button('Eliminar bloque', () => { term.blocks.splice(index, 1); changed(); render(); }));
      group.append(field('Nombre del bloque ' + (index + 1), inputText(block.title, value => { block.title = value; changed(); })),
        field('Textos del bloque ' + (index + 1), quantity(block.count ?? null, value => { block.count = value; changed(); }, true)), actions);
      const destinations = program.terms.flatMap((item, target) => target === blockTerm || item.blocks.length >= maxBlocks ||
          (target !== 2 && block.goals.some(goal => relativeSubjunctive.has(goal.id))) ? [] : [[String(target), item.title]]);
      if (destinations.length) {
        const transfer = select([['', 'Mover a otra evaluación'], ...destinations], '', value => {
          if (!value) return;
          const target = Number(value);
          const [currentBlock] = term.blocks.splice(index, 1);
          program.terms[target].blocks.push(currentBlock);
          blockTerm = target;
          changed();
          render();
        });
        group.append(field('Cambiar evaluación del bloque ' + (index + 1), transfer));
      }
      for (const goal of block.goals) {
        const label = catalogue.get(goal.id).label;
        const row = element('div', '', 'quarterly-goal');
        row.append(field('Cuota · ' + label, quantity(goal.quota, value => { goal.quota = value; changed(); })),
          button('Quitar del bloque', () => {
            block.goals = block.goals.filter(item => item !== goal);
            changed(); render();
          }));
        group.append(row);
      }
      if (block.goals.length >= 2 || block.joint) {
        const joint = block.joint ?? { quota: 0, mode: 'any' };
        group.append(field('Cuota conjunta del bloque ' + (index + 1), quantity(joint.quota, quota => {
          block.joint = { ...(block.joint ?? joint), quota }; changed();
        })), field('Criterio de la cuota conjunta ' + (index + 1), select([
          ['any', 'Al menos un concepto del bloque'], ['all', 'Todos los conceptos en la misma ficha']
        ], joint.mode, mode => { block.joint = { ...(block.joint ?? joint), mode }; changed(); })));
      }
      if (assignable.length) {
        const picker = conceptPicker('Elige un concepto', assignable.map(([, concept]) => concept));
        group.append(field('Concepto para el bloque ' + (index + 1), picker), button('Añadir concepto', () => {
          if (!picker.value) return;
          block.goals.push({ id: picker.value, quota: 1 });
          changed(); render();
        }));
      }
      screen.append(group);
    }
    const earlier = program.terms.slice(0, blockTerm).flatMap(item => item.blocks.flatMap(block => block.goals.map(goal => goal.id)));
    if (earlier.length || term.reviews?.length) {
      const review = card('Cuotas de repaso');
      const existing = term.reviews ?? [];
      for (const goal of existing) {
        const row = element('div', '', 'quarterly-goal');
        row.append(field('Repaso · ' + catalogue.get(goal.id).label, quantity(goal.quota, quota => { goal.quota = quota; changed(); })),
          button('Quitar repaso', () => { term.reviews = existing.filter(item => item !== goal); changed(); render(); }));
        review.append(row);
      }
      const options = earlier.filter(id => !existing.some(goal => goal.id === id));
      if (options.length) {
        const control = conceptPicker('Elige un concepto ya introducido', options.map(id => catalogue.get(id)));
        review.append(field('Concepto de repaso', control), button('Añadir cuota de repaso', () => {
          if (!control.value) return;
          term.reviews = [...existing, { id: control.value, quota: 1 }];
          changed();
          render();
        }));
      }
      screen.append(review);
    }
    const add = button('Añadir bloque', () => {
      term.blocks.push({ title: 'Bloque ' + (term.blocks.length + 1), goals: [] });
      changed(); render();
    }, true);
    add.disabled = term.blocks.length >= maxBlocks;
    screen.append(add);
  }

  function criteria() {
    const section = card('Textos admisibles');
    for (const origin of ['personal', 'supplement', 'library']) {
      section.append(field(originLabels[origin], checkbox(program.origins[origin], value => {
        program.origins[origin] = value; changed(); render();
      })));
    }
    section.append(field('Permitir textos en verso para este cuaderno', checkbox(allowPoetry, value => {
      allowPoetry = value; changed(); render();
    })), element('p', 'La poesía exige permiso por cuaderno. Las indeterminaciones se conservan y D26 permanece pendiente.'));
    screen.append(section);
    attempt(() => {
      const data = compile();
      const available = card('Disponibilidad individual por objetivo');
      available.append(element('p', 'El recuento es por objetivo. Los cupos o las coincidencias pueden limitar la selección conjunta.'));
      const results = element('div', '', 'quarterly-availability');
      const filter = field('Buscar objetivo', inputText('', paint, 'search'));
      if (data.targets.length) available.append(filter, results);
      else available.append(element('p', 'Esta programación carece de cuotas diagnósticas.'));
      function paint(query = '') {
        const matches = data.targets.filter(goal => fold(goal.label).includes(fold(query.trim())));
        results.replaceChildren();
        for (const [index, term] of data.termSettings.entries()) {
          const goals = matches.filter(item => item.trimester === index + 1);
          if (!goals.length) continue;
          const group = element('details', '', 'quarterly-availability-term');
          group.open = index === 0 || Boolean(query);
          group.append(element('summary', term.title + ' · ' + goals.length + ' cuotas'));
          for (const goal of goals) {
            const values = availability.goals[goal.id];
            group.append(element('p', goal.label + ' · cuota ' + goal.quota + ' · ' + values.own +
              ' admisibles ordinarias' + ((program.rescue || program.origins.selectividad) ? ' + ' + values.pau + ' de Selectividad' : '') +
              (term.reinforcement ? ' · refuerzo ' + values.reinforcement +
                ((program.rescue || program.origins.selectividad) ? ' + ' + values.reinforcementPAU + ' PAU' : '') : '')));
          }
          results.append(group);
        }
        if (!matches.length) results.append(element('p', 'No hay objetivos con esa búsqueda.'));
      }
      paint();
      screen.append(available);
    });
  }

  async function calculate() {
    if (saving || busy) return;
    cancelCalculation();
    const epoch = calculationEpoch;
    try {
      const data = compile();
      busy = true;
      if (data.configuration.preferUnused) {
        tell('Comprobando el historial docente…');
        // Include asynchronous storage in the cancellation boundary. Never
        // leave a busy wizard blocked indefinitely on an IndexedDB request.
        calculationTimer = setTimeout(() => {
          if (closed || epoch !== calculationEpoch) return;
          cancelCalculation();
          tell('La consulta del historial ha excedido el tiempo de espera. Puedes volver a buscar textos.');
          render();
        }, 30000);
        render();
        await refreshUsage();
        if (closed || epoch !== calculationEpoch) return;
        clearTimeout(calculationTimer);
        calculationTimer = undefined;
      }
      tell('Buscando textos…');
      try { worker = new Worker(new URL('./ratified-plan-worker.js', import.meta.url), { type: 'module' }); }
      catch (error) { cancelCalculation(); tell('No se pudo iniciar el cálculo: ' + error.message); render(); return; }
      const calculation = worker;
      const finish = reply => {
        if (calculation !== worker) return;
        cancelCalculation();
        if (reply?.error) tell(reply.error);
        else {
          try {
            const result = validatedQuarterlyReply(data, reply, allowPoetry);
            const choices = preserveManualQuarterlyChoices(data, result.plan.selected, manualChoices, allowPoetry);
            for (const id of choices.rejected) manualChoices.delete(id);
            solved = manualChoices.size || choices.rejected.length ? summarizeQuarterly(data, choices.entries) : result.plan;
            selection = solved.selected;
            acceptedPartial = false;
            manualChanged = manualChoices.size > 0;
            edit = undefined;
            tell(choices.rejected.length
              ? 'Se han dejado fuera ' + textCount(choices.rejected.length) + ' de la selección manual por incompatibilidad con la programación.'
              : '');
          } catch (error) { tell(error.message); }
        }
        render();
      };
      worker.onerror = () => finish({ error: 'No se pudo iniciar el cálculo.' });
      worker.onmessage = ({ data: reply }) => finish(reply);
      worker.onmessageerror = () => finish({ error: 'No se pudo recibir el resultado del cálculo.' });
      calculationTimer = setTimeout(() => finish({ error: 'El cálculo ha excedido el tiempo de espera. Puedes volver a intentarlo.' }), 75000);
      try { worker.postMessage({ id: 1, quarterly: true, input: quarterlySolverInput(data, used), allowPoetry }); } catch (error) {
        finish({ error: 'No se pudo enviar la programación al cálculo: ' + error.message });
        return;
      }
      render();
    } catch (error) {
      if (closed || epoch !== calculationEpoch) return;
      cancelCalculation();
      tell(error.message + ' Puedes volver a buscar textos.');
      render();
    }
  }

  function positionLabel(position) {
    const term = program.terms[position[0] - 1];
    return term.title + ' · ' + (position[2] ? 'Refuerzo' : term.blocks[position[1] - 1].title);
  }

  function setSelection(entries) {
    const before = new Map(selection.map(item => [item.id, item.position]));
    const after = new Map(entries.map(item => [item.id, item.position]));
    for (const id of before.keys()) if (!after.has(id)) manualChoices.set(id, null);
    for (const [id, position] of after) if (String(before.get(id)) !== String(position)) manualChoices.set(id, position);
    acceptedPartial = false;
    solved = summarizeQuarterly(compile(), entries);
    selection = solved.selected;
    manualChanged = true;
    edit = undefined;
    tell('');
    render();
  }

  function selectionEditor(data) {
    const group = card(edit?.mode === 'replace' ? 'Sustituir ficha' : edit?.mode === 'move' ? 'Mover ficha' : 'Añadir ficha');
    if (edit.position) group.append(element('p', positionLabel(edit.position)));
    const rest = selection.filter(item => item.id !== edit.id);
    const before = summarizeQuarterly(data, rest);
    // Eligibility is independent of the search text; compute it once per edit.
    const eligible = [...data.texts].flatMap(([id, text]) => {
      if (edit.mode === 'move' ? id !== edit.id : id === edit.id) return [];
      const positions = quarterlyPositions(data, id).filter(position => (!edit.fixed || String(position)===String(edit.position)) && !manualQuarterlyConflict(data, rest, id, position, allowPoetry, before));
      return positions.length ? [{ id, text, positions, search: fold(text.title + ' ' + text.latin + ' ' + bibliographySearch(text) + ' ' + selectividadLabel(text)) }] : [];
    });
    const list = element('div', '', 'quarterly-candidates');
    group.append(button('Cancelar cambio', () => { edit = undefined; render(); }));
    screen.append(group);
    if (edit.mode !== 'move') group.append(field('Buscar ficha', inputText(candidateQuery, value => {
      candidateQuery = value; paint();
    }, 'search')));
    group.append(list);

    function paint() {
      list.replaceChildren();
      const query = fold(candidateQuery.trim());
      let count = 0;
      for (const { id, text, positions, search } of eligible) {
        if (edit.mode !== 'move' && !search.includes(query)) continue;
        if (++count > 24) continue;
        const row = element('details', '', 'quarterly-card quarterly-text');
        const bib = authorityOfText(text);
        const origin = data.annotations.get(id).PAU ? selectividadLabel(text) : originLabels[text.bankProvenance ?? bankProvenance(text)];
        const label = [bib.author.label, bib.work, origin].filter(Boolean).join(' · ');
        row.append(element('summary', text.title + ' · ' + label), element('p', readingDifficulty(data, id)));
        const latin = element('p');
        latin.lang = 'la';
        const marks = [...(text.teacherDocx?.underlines ?? text.editorialUnderlines ?? []).map(mark => ({ ...mark, kind: 'morph-underline' })),
          ...(text.facsimileBold ?? []).map(mark => ({ ...mark, kind: 'facsimile-bold' }))];
        for (const run of markedLatinRuns(text.latin, marks)) {
          const node = run.bold ? element('strong', latinPreview(run.text)) : latinPreview(run.text);
          if (run.underline) {
            const underline = element('u');
            underline.append(node);
            latin.append(underline);
          } else latin.append(node);
        }
        const defaultPosition = positions.find(position => String(position) === String(edit.position)) ?? positions[0];
        const destination = select(positions.map(position => [String(position), positionLabel(position)]), String(defaultPosition), () => {});
        row.append(latin, field('Destino de ' + text.title, destination), button('Aplicar a la selección', () => attempt(() => {
          const position = destination.value.split(',').map(Number);
          const conflict = manualQuarterlyConflict(data, rest, id, position, allowPoetry);
          if (conflict) throw Error(conflict);
          setSelection([...rest, { id, position }]);
        }), true));
        if (edit.mode === 'move') row.open = true;
        list.append(row);
      }
      if (!count) list.append(element('p', 'No hay fichas admisibles para este cambio.'));
      else if (count > 24) list.prepend(element('p', '24 de ' + count + ' fichas admisibles. Acota con el buscador.'));
    }
    paint();
  }

  function preview() {
    const data = compile();
    screen.append(field('Título del cuaderno', inputText(notebookTitle, value => { notebookTitle = value; titleDirty = true; })));
    if (busy) {
      footer.append(button('Cancelar búsqueda', () => { cancelCalculation(); tell('Búsqueda cancelada.'); render(); }));
      return;
    }
    if (!solved) {
      footer.append(button('Buscar textos', calculate, true));
      return;
    }
    const rescueReasons = quarterlyRescueReasons(data, selection);
    review(data, solved, rescueReasons);
    if (edit) { selectionEditor(data); return; }

    const actions = element('div', '', 'quarterly-actions quarterly-text-toolbar');
    actions.append(element('strong', textCount(selection.length) + ' en la selección'),
      button('Añadir ficha', () => { edit = { mode: 'add' }; candidateQuery = ''; render(); }));
    actions.append(button('Recalcular', calculate));
    screen.append(actions);
    if (!selection.length) screen.append(element('p', 'No hay textos que encajen con estos criterios. Puedes volver a Configuración y revisarlos.'));
    const groups = new Map();
    for (const block of solved.blocks) {
      const position = block.position;
      const termIndex = position[0];
      const term = program.terms[termIndex - 1];
      if (!groups.has(termIndex)) {
        const detail = element('details', '', 'quarterly-text-term');
        detail.append(element('summary', term.title + ' · ' + textCount(solved.terms[termIndex - 1].count)));
        detail.open = Boolean(program.scope) || visibleTerms.has(termIndex);
        detail.addEventListener('toggle', () => {
          if (!detail.isConnected) return;
          if (detail.open) visibleTerms.add(termIndex);
          else visibleTerms.delete(termIndex);
        });
        groups.set(termIndex, detail);
        screen.append(detail);
      }
      const section = element('section', '', 'quarterly-reading-block');
      section.append(element('h3', block.title));
      const list = element('div', '', 'quarterly-reading-list');
      for (const item of selection.filter(entry => String(entry.position) === String(position))) {
        list.append(readingRow(data, item, rescueReasons));
      }
      if (!block.count) list.append(element('p', 'Sin textos', 'quarterly-muted'), button('Añadir en este bloque', () => {
        edit = { mode: 'add', fixed: true, position }; candidateQuery = ''; render();
      }));
      section.append(list);
      const group = groups.get(termIndex);
      group.append(section);
      if (position[1] === term.blocks.length && term.reinforcement) {
        const extra = element('section', '', 'quarterly-reading-block');
        extra.append(element('h3', 'Refuerzo'));
        for (const item of selection.filter(entry => entry.position[0] === termIndex && entry.position[2])) {
          extra.append(readingRow(data, item, rescueReasons));
        }
        extra.append(button('Añadir refuerzo', () => {
          edit = { mode: 'add', fixed: true, position: [...position, 1] }; candidateQuery = ''; render();
        }));
        group.append(extra);
      }
    }
  }

  function readingRow(data, item, rescueReasons) {
    const text = data.texts.get(item.id);
    const row = element('article', '', 'quarterly-selected');
    const detail = element('details');
    const label = element('summary');
    const bib = authorityOfText(text);
    const origin = item.pau ? selectividadLabel(text) : originLabels[text.bankProvenance ?? bankProvenance(text)];
    const source = [bib.author.label, bib.work, origin].filter(Boolean).join(' · ');
    const level = data.readingDifficulty.get(item.id)?.level;
    label.append(element('strong', text.title), element('span', source + (level ? ' · Dificultad ' + level + '/5' : ''), 'quarterly-muted'));
    const latin = element('p', latinPreview(text.latin), 'quarterly-latin');
    latin.lang = 'la';
    detail.append(label, latin, element('p', readingDifficulty(data, item.id)));
    const block = data.program.find(b => String(b.position) === String(item.position));
    const newContent = block?.ids.filter(id => data.annotations.get(item.id).featureStates[id]?.state === 'presencia_confirmada') ?? [];
    if (newContent.length) detail.append(element('p', 'Introduce ' + newContent.map(id => catalogue.get(id).label).join(', ')));
    if (item.covers.length) detail.append(element('p', 'Practica ' + item.covers.map(id => data.targets.find(goal => goal.id === id)?.label ?? id).join(', ')));
    const reasons = rescueReasons.get(item.id);
    if (reasons?.length) detail.append(element('p', 'Rescate PAU por ' + reasons.join(', ')));
    const actions = element('div', '', 'quarterly-actions');
    actions.append(button('Sustituir', () => { edit = { mode: 'replace', id: item.id, position: item.position, fixed: true }; candidateQuery = ''; render(); }));
    const secondary = element('details', '', 'quarterly-row-actions');
    const more = element('summary', 'Más acciones');
    more.setAttribute('aria-label', 'Más acciones · ' + text.title);
    secondary.append(more);
    if (!item.position[2]) secondary.append(button('Mover', () => { edit = { mode: 'move', id: item.id, position: item.position }; render(); }));
    secondary.append(button('Quitar', () => setSelection(selection.filter(entry => entry.id !== item.id))));
    actions.append(secondary);
    row.append(detail, actions);
    return row;
  }

  function review(data, report, rescueReasons) {
    const redundantRescue = [...rescueReasons.values()].some(reasons => !reasons.length);
    const partial = !report.complete || recoveryOmissions.length > 0;
    const name = element('section', '', 'quarterly-card');
    const list = element('ul', '', 'quarterly-final-counts');
    report.terms.forEach((term, i) => {
      if (program.scope && program.scope !== i + 1) return;
      list.append(element('li', program.terms[i].title + ' · ' + textCount(term.count) +
        (term.reinforcement ? ' y ' + term.reinforcement + ' de refuerzo' : '')));
    });
    name.append(element('p', report.covered + '/' + report.target + ' objetivos cubiertos · ' +
      report.missingBlocks + ' introducciones pendientes · ' + report.missingTexts + ' textos pendientes'), list);
    if (program.difficultyProgression) {
      const levels = report.selected.filter(item => !item.position[2]).map(item => data.readingDifficulty.get(item.id)?.level).filter(Boolean);
      const declines = levels.slice(1).filter((value, i) => value < levels[i]).length;
      if (levels.length) name.append(element('p', 'Dificultad · ' + levels[0] + '/5 al empezar, ' + levels.at(-1) + '/5 al terminar' +
        (declines ? ' · ' + declines + (declines === 1 ? ' descenso' : ' descensos') : ''), 'quarterly-muted'));
    }
    screen.append(name);

    const createBook = button('Crear cuaderno', () => void persist(data, createBook), true);
    createBook.disabled = Boolean(edit) || !selection.length || redundantRescue || (partial && !acceptedPartial);
    if (partial || redundantRescue) {
      const note = card('Antes de crear');
      note.classList.add('quarterly-review-note');
      const unavailable = element('ul');
      const unfilled = element('ul');
      for (const block of report.blocks.filter(item => item.introductionMissing)) {
        const possible = [...data.texts.keys()].some(id => introduces(data, id, block.position) &&
          !quarterlySelectionConflict(data, [], id, block.position, allowPoetry));
        (possible ? unfilled : unavailable).append(element('li', block.position.join('.') + ' ' + block.title));
      }
      if (unavailable.childElementCount) note.append(element('p', 'Sin texto introductorio con estos criterios'), unavailable);
      if (unfilled.childElementCount) note.append(element('p', 'Introducciones pendientes en esta selección'), unfilled);
      const gaps = element('ul');
      if (report.missing) gaps.append(element('li', (report.target - report.covered) +
        (report.target - report.covered === 1 ? ' objetivo con cuota pendiente' : ' objetivos con cuota pendiente')));
      if (report.missingTexts) gaps.append(element('li', 'Quedan cantidades de textos por cubrir. Puedes consultarlas en el detalle.'));
      if (recoveryOmissions.length) gaps.append(element('li', recoveryOmissions.length +
        (recoveryOmissions.length === 1 ? ' ficha quedó fuera al recuperar el cuaderno.' : ' fichas quedaron fuera al recuperar el cuaderno.')));
      if (redundantRescue) gaps.append(element('li', 'Revisa las fichas PAU de rescate que ya no cubren una carencia.'));
      if (gaps.childElementCount) note.append(gaps);
      if (partial) note.append(field('Acepto guardar el cuaderno como propuesta parcial', checkbox(acceptedPartial, value => {
        acceptedPartial = value; createBook.disabled = saving || Boolean(edit) || !selection.length || redundantRescue || !value;
      })));
      screen.append(note);
    }
    const details = reviewDetails(report);
    details.append(button('Descargar guía del cuaderno', () => downloadGuide(data, selection)));
    screen.append(details);
    footer.append(createBook);
  }

  function reviewDetails(report) {
    const details = element('details', '', 'quarterly-card quarterly-breakdown');
    details.append(element('summary', 'Ver detalle de cobertura'));
    const introduced = report.blocks.filter(block => block.introduction).length;
    const requested = report.blocks.filter(block => block.introduction || block.introductionMissing).length;
    details.append(element('p', introduced + '/' + requested + ' introducciones · ' + report.covered + '/' +
      report.target + ' cuotas cumplidas · ' + report.rescued + ' rescates PAU'));
    for (const block of report.blocks.filter(block => block.countMissing)) {
      details.append(element('p', positionLabel(block.position) + ' · ' + block.count + ' de ' + block.requested + ' textos'));
    }
    report.terms.forEach((term, i) => {
      if (term.countMissing || term.reinforcementMissing) details.append(element('p', program.terms[i].title + ' · ' +
        term.countMissing + ' ordinarios y ' + term.reinforcementMissing + ' de refuerzo por cubrir'));
    });
    const attained = element('details', '', 'quarterly-breakdown');
    attained.append(element('summary', 'Cuotas cumplidas'));
    for (const goal of report.goals) {
      const row = element('p', goal.label + ' · ' + goal.achieved + '/' + goal.required +
        (goal.reinforcement ? ' y ' + goal.reinforcement + ' de refuerzo' : ''));
      (goal.achieved < goal.required ? details : attained).append(row);
    }
    if (attained.childElementCount > 1) details.append(attained);
    for (const omission of recoveryOmissions) details.append(element('p', omission.title + ' · ' + omission.reason));
    return details;
  }

  async function persist(data, createButton) {
    if (saving) return;
    saving = true;
    const controls = [...dialog.el.querySelectorAll('button,input,select')].filter(control => !control.disabled);
    controls.forEach(control => { control.disabled = true; });
    panel.setAttribute('aria-busy', 'true');
    createButton.textContent = 'Guardando…';
    try {
      if (!notebookTitle.trim()) throw Error('Escribe el título del cuaderno.');
      const report = summarizeQuarterly(data,selection);
      if ((!report.complete || recoveryOmissions.length) && !acceptedPartial) throw Error('Confirma explícitamente las carencias antes de crear el cuaderno.');
      if ([...quarterlyRescueReasons(data, selection).values()].some(reasons => !reasons.length)) throw Error('Hay rescates PAU sin justificación.');
      const entries = selection.map((item, index) => {
        const conflict = quarterlySelectionConflict(data, selection.slice(0, index), item.id, item.position, allowPoetry);
        if (conflict) throw Error(conflict);
        const text = data.texts.get(item.id), [term, curriculumBlock, reinforcement] = item.position;
        return { text, placementTags: data.annotations.get(item.id).candidateTagIds.map(ratifiedTag),
          period: (reinforcement ? 'refuerzo-' : 'trimestre-') + term, curriculumBlock,
          ...(item.pau ? { displayTitle: text.title + ' · ' + selectividadLabel(text) } : {}) };
      });
      const id = await create(notebookTitle.trim(), entries, allowPoetry, JSON.stringify({...program, sequenceVersion: (initialData.r30Scope || initialData.r29Scope) ? 29 : 18, ...((initialData.r30Scope || initialData.r29Scope) && {auditReleaseSha256:initialData.auditReleaseSha256}), acceptance: {recoveryOmissions: recoveryOmissions.length, partial: !report.complete || Boolean(recoveryOmissions.length), missingBlocks: report.missingBlocks, missingQuotas: report.missing, missingTexts: report.missingTexts, missingBlockPositions: report.blocks.filter(b=>b.introductionMissing).map(b=>b.position)}}));
      saving = false;
      dirty = false;
      manualChanged = false;
      titleDirty = false;
      dialog.close();
      try { await window.parent.atlOpenRelated({ type: 'edición', id }); }
      catch (error) { window.alert('El cuaderno se ha guardado, pero no se pudo abrir automáticamente. Búscalo en Cuadernos. ' + error.message); }
    } catch (error) {
      tell(error.message);
      feedback.scrollIntoView({ block: 'nearest' });
    } finally {
      saving = false;
      createButton.textContent = 'Crear cuaderno';
      controls.forEach(control => { control.disabled = false; });
      panel.removeAttribute('aria-busy');
    }
  }

  const shell = window.parent.document.body;
  const header = shell.querySelector(':scope > header');
  const headerWasInert = header?.inert;
  const siblings = new Map();
  const restoreShell = () => {
    delete shell.dataset.quarterlyOpen;
    if (header) header.inert = headerWasInert;
    for (const [node, inert] of siblings) node.inert = inert;
  };
  const dialog = modal('Creador trimestral · Latín II', panel, [], {
    width: 'min(58rem, 96vw)',
    noFocus: true,
    beforeClose: () => !saving && confirmDiscard('Hay cambios sin guardar en la programación o selección. ¿Cerrar el creador?'),
    onClose: () => {
      closed = true;
      importGeneration++;
      cancelCalculation();
      window.removeEventListener('pagehide', restoreShell);
      restoreShell();
      returnFocus();
    }
  });
  dialog.el.classList.add('quarterly-dialog');
  dialog.el.append(footer);
  dialog.el.querySelector('.xbtn').setAttribute('aria-label', 'Cerrar creador trimestral');
  dialog.el.setAttribute('role', 'dialog');
  dialog.el.setAttribute('aria-modal', 'true');
  dialog.el.setAttribute('aria-label', 'Creador trimestral · Latín II');
  shell.dataset.quarterlyOpen = 'true';
  if (header) header.inert = true;
  const overlay = dialog.el.parentElement;
  for (const node of overlay.parentElement.children) {
    if (node === overlay || !(node instanceof HTMLElement)) continue;
    siblings.set(node, node.inert);
    node.inert = true;
  }
  dialog.el.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const stops = [...dialog.el.querySelectorAll('button, input, select, summary, a[href]')].filter(node =>
      !node.disabled && node.tabIndex >= 0 && node.getClientRects().length);
    const edge = event.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement === edge) {
      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
    }
  });
  window.addEventListener('pagehide', restoreShell, { once: true });
  render();
  screen.querySelector('h2')?.focus({ preventScroll: true });
}
