import { difficultyText } from './bank-difficulty.js';
import { quarterlyAuthors, validateQuarterlyReadingPreferences } from './quarterly-readings.js';
import { bankProvenance, ratifiedTag } from './ratified-bank.js';
import { guideMarkdown, ratifiedGuide } from './ratified-plan.js';
import { compileQuarterlyProgram, excludeQuarterlyReservations, defaultQuarterlyProgram, loadQuarterlyPrograms,
  maxBlocks, maxTexts, maxQuarterlyFileBytes, serializeQuarterlyProgram, permittedRoles, quarterlyGuide, quarterlyPositions, relativeSubjunctive } from './quarterly-program.js';
import { quarterlyAvailability, quarterlySelectionConflict, manualQuarterlyConflict, summarizeQuarterly, quarterlyRescueReasons, recoverQuarterlyNotebook, quarterlySolverInput, validatedQuarterlyReply, introduces } from './quarterly-selection.js';
import { selectividadLabel } from './atl-bank-curriculum.js';
import { markedLatinRuns } from '../core/atl-marked-latin.js';

const steps = ['Programación', 'Textos', 'Cuaderno'];
const roleLabels = { fondo: 'Fondo', progresivo: 'Progresivo', excluido: 'Excluido', interno: 'Sin programar' };
const originLabels = { personal: 'Textos personales', supplement: 'Suplementos didácticos', library: 'Biblioteca', selectividad: 'Selectividad' };
const dimensionLabels = { morfologia: 'Morfología', sintaxis: 'Sintaxis', mixta: 'Otros contenidos' };
const familyLabels = {
  verb: 'Verbo', morph: 'Formas verbales', irr: 'Verbos irregulares', sub: 'Subordinación',
  rel: 'Oraciones de relativo', acc: 'Acusativo', dat: 'Dativo', inf: 'Infinitivo', part: 'Participio', ex: 'Exclusiones ratificadas'
};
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

export function showQuarterlyWizard({ initialData, modal, create, returnFocus, savedNotebooks = [], reserved = () => false }) {
  initialData = excludeQuarterlyReservations(initialData, reserved);
  const reservedCount = initialData.reservedIds.size;
  const catalogue = initialData.concepts;
  const authors = quarterlyAuthors(initialData);
  const expandedAuthors = new Set();
  const templates = loadQuarterlyPrograms(localStorage, catalogue);
  const original = () => defaultQuarterlyProgram(initialData);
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
  if (reservedCount) panel.append(element('p',
    reservedCount + ' textos reservados para examen quedan fuera del cálculo. Revisa las plazas y cuotas pendientes tras calcular.',
    'quarterly-status'));
  panel.append(feedback, screen);
  let step = 0, program = original(), stored, dirty = false, allowPoetry = false;
  let compiled, availability, selection = [], solved, worker, calculationTimer, status = '', busy = false, saving = false;
  let catalogueSearch = '', blockTerm = 0, candidateQuery = '', edit;
  const visibleTerms = new Set([1]);
  const defaultNotebookTitle = 'Latín II · Cuaderno de textos';
  let advancedOpen = false, acceptedPartial = false, managementOpen = false;
  const advancedSections = new Set();
  let notebookTitle = defaultNotebookTitle, titleDirty = false, closed = false, importGeneration = 0;
  let recoveryOmissions = [], manualChanged = false;
  const hasChanges = () => dirty || manualChanged || titleDirty;
  const confirmDiscard = message => !hasChanges() || window.confirm(message);

  function tell(message) {
    status = message;
    feedback.textContent = status;
  }
  function cancelCalculation() {
    clearTimeout(calculationTimer);
    calculationTimer = undefined;
    worker?.terminate();
    worker = undefined;
    busy = false;
  }
  function resetResult() {
    acceptedPartial = false;
    cancelCalculation();
    compiled = availability = solved = edit = undefined;
    selection = [];
    manualChanged = false;
    tell('');
  }
  function changed() {
    const discarded = manualChanged;
    dirty = true;
    importGeneration++;
    resetResult();
    if (discarded) tell('La programación ha cambiado; la selección manual anterior se ha invalidado. Vuelve a calcular.');
  }
  function moveStep(index) {
    if (saving || index === step || (index === 2 && (!solved || busy || !selection.length || Boolean(edit)))) return;
    importGeneration++;
    step = index;
    if (!busy) tell('');
    render();
    screen.querySelector('h2')?.focus({ preventScroll: true });
    panel.closest('.mb')?.scrollTo(0, 0);
  }
  function load(next, record) {
    if (closed || saving) return;
    if (!confirmDiscard('Hay cambios sin guardar en la programación o selección. ¿Cargar otra programación?')) return;
    importGeneration++;
    program = structuredClone(next);
    stored = record;
    blockTerm = next.scope ? next.scope - 1 : 0;
    dirty = false;
    allowPoetry = false;
    recoveryOmissions = [];
    notebookTitle = defaultNotebookTitle;
    titleDirty = false;
    resetResult();
    step = 0;
    render();
  }
  function compile() {
    if (!compiled) {
      compiled = compileQuarterlyProgram(initialData, program);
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
    const heading = element('h2', ['Elige las lecturas del curso', 'Revisa la selección', 'Guarda el cuaderno'][step]);
    heading.tabIndex = -1;
    screen.append(heading);
    footer.replaceChildren();
    if (step > 0) footer.append(button('Atrás', () => moveStep(step - 1)));
    if (step === 0) footer.append(button('Siguiente', () => attempt(() => {
      compile();
      moveStep(1);
      if (!solved && !busy) calculate();
    }), true));
    if (step === 1) {
      const next = button('Siguiente', () => moveStep(2), true);
      next.disabled = !solved || busy || !selection.length || Boolean(edit);
      footer.append(next);
    }
    [programming, () => preview(false), () => preview(true)][step]();
    if (restoreFocus && !previousFocus.isConnected) heading.focus({ preventScroll: true });
  }

  function general() {
    const section = element('div');
    const management = element('details', '', 'quarterly-card quarterly-template-controls');
    management.append(element('summary', 'Gestionar programaciones'));
    management.open = managementOpen;
    management.addEventListener('toggle', () => { if (management.isConnected) managementOpen = management.open; });
    const list = templates.list();
    const options = [['default', 'Plantilla Latín II'], ...list.map(record => [record.id, record.program.title])];
    const saved = select(options, stored?.id ?? 'default', () => {});
    const choose = button('Recuperar programación', () => {
      if (saved.value === 'default') { load(original()); return; }
      const record = templates.list().find(item => item.id === saved.value);
      if (!record) {
        tell('La programación ya no está disponible. Vuelve a abrir la lista de programaciones.');
        return;
      }
      load(record.program, record);
    });
    const controls = element('div', '', 'quarterly-actions');
    controls.append(choose, button('Nueva programación', () => {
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
    management.append(field('Programaciones guardadas', saved), controls,
      field('Nombre de la programación', inputText(program.title, value => { program.title = value; changed(); })),
      button('Guardar programación', async event => {
        const control = event.currentTarget;
        control.disabled = true;
        const generation = ++importGeneration;
        const save = () => {
          if (closed || generation !== importGeneration) return;
          stored = templates.save(program, stored, () => crypto.randomUUID());
          dirty = false;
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
        validateQuarterlyReadingPreferences(imported, authors);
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
        const recovered = recoverQuarterlyNotebook(initialData, book, compileQuarterlyProgram);
        const nextAvailability = quarterlyAvailability(recovered.data, recovered.allowPoetry);
        const nextReport = summarizeQuarterly(recovered.data, recovered.selection);
        importGeneration++;
        resetResult();
        const {sequenceVersion, acceptance, auditedSources, auditReleaseSha256, ...recoveredProgram} = recovered.program;
        program = recoveredProgram;
        allowPoetry = recovered.allowPoetry;
        compiled = recovered.data;
        availability = nextAvailability;
        selection = nextReport.selected;
        recoveryOmissions = recovered.omitted;
        notebookTitle = book.title;
        titleDirty = false;
        stored = undefined;
        dirty = false;
        solved = nextReport;
        step = 1;
        tell('Cuaderno recuperado.');
        render();
      })));
      screen.append(recovery);
    }
  }

  function programming() {
    const top = element('div', '', 'quarterly-card');
    top.append(field('Alcance', select([['0','Curso completo'],['1','1.ª evaluación'],['2','2.ª evaluación'],['3','3.ª evaluación']], String(program.scope ?? 0), value => {
        program.scope = Number(value); if (program.scope) blockTerm = program.scope - 1; changed(); render();
      })));
    if (program.scope > 1) top.append(element('p', 'Se dan por impartidas las evaluaciones anteriores.', 'quarterly-muted'));
    const pauMode = program.origins.selectividad ? 'all' : program.rescue ? 'rescue' : 'off';
    top.append(field('Textos PAU', select([
      ['off', 'No incluir'], ['rescue', 'Solo para cubrir carencias'], ['all', 'Incluir en la selección']
    ], pauMode, mode => {
      program.origins.selectividad = mode === 'all';
      program.rescue = mode === 'rescue';
      changed();
    })), field('Favorecer dificultad ascendente', checkbox(program.difficultyProgression === true, value => {
      program.difficultyProgression = value; changed();
    })));
    screen.append(top);
    const background = element('details', '', 'quarterly-card');
    background.append(element('summary','Gramática de fondo · ' + Object.values(program.roles).filter(role => role === 'fondo').length + ' conceptos'));
    for (const [id, concept] of catalogue) if (program.roles[id] === 'fondo') background.append(element('p', concept.label));

    const tabs = element('div', '', 'quarterly-actions quarterly-term-tabs');
    program.terms.forEach((term,i) => {
      const tab = button(term.title, () => { blockTerm=i; render(); }, i===blockTerm);
      tab.setAttribute('aria-pressed',String(i===blockTerm)); tabs.append(tab);
    });
    screen.append(tabs);
    const term = program.terms[blockTerm];
    screen.append(authorPicker(term, blockTerm));
    const sequence = element('details', '', 'quarterly-card quarterly-quantities');
    const openAmounts = term.count != null || term.reinforcement > 0 || term.blocks.some(block => block.count != null);
    sequence.append(element('summary', 'Bloques y cantidades'));
    sequence.open = openAmounts;
    for (const [i, block] of term.blocks.entries()) {
      const row = element('div', '', 'quarterly-sequence-row');
      row.append(element('strong', (blockTerm + 1) + '.' + (i + 1) + ' ' + block.title),
        field('Textos del bloque ' + (i + 1), quantity(block.count ?? null, value => { block.count = value; changed(); }, true)));
      sequence.append(row);
    }
    sequence.append(field('Total ordinario exacto de la evaluación', quantity(term.count, value => { term.count = value; changed(); }, true)),
      field('Refuerzo al cierre', quantity(term.reinforcement, value => { term.reinforcement = value; changed(); })));
    screen.append(sequence);
    general();
    const advanced = element('details','','quarterly-card quarterly-advanced');
    advanced.append(element('summary','Configuración avanzada'));
    advanced.open = advancedOpen;
    const advancedBody = element('div','','quarterly-screen');
    advanced.append(advancedBody); screen.append(advanced);
    function fillAdvanced() {
      if (advancedBody.childElementCount) return;
      advancedBody.append(background);
      for (const [heading,fn] of [['Roles gramaticales',grammar],['Editar bloques y cuotas',blocks],['Procedencia y diagnóstico',criteria]]) {
        const section = element('details','','quarterly-card'); section.append(element('summary',heading));
        const populate=()=>{ const before=screen.childElementCount; fn(); section.append(...[...screen.children].slice(before)); };
        section.open=advancedSections.has(heading);
        section.addEventListener('toggle',()=>{
          if (!section.isConnected) return;
          if (section.open) { advancedSections.add(heading); if(section.childElementCount===1) populate(); }
          else advancedSections.delete(heading);
        });
        advancedBody.append(section);
        if (section.open) populate();
      }
    }
    advanced.addEventListener('toggle',()=>{ advancedOpen=advanced.open; if (advanced.open) fillAdvanced(); });
    if (advancedOpen) fillAdvanced();
  }

  function authorPicker(term, index) {
    const group = element('details', '', 'quarterly-card quarterly-authors');
    const summary = element('summary');
    const choices = element('fieldset', '', 'quarterly-author-list');
    const modes = [['all', 'Todos los autores'], ['only', 'Solo los seleccionados'], ['exclude', 'Excluir los seleccionados']];
    const mode = select(modes, term.authors?.mode ?? 'all', next => {
      if (next === 'all') delete term.authors;
      else term.authors = { mode: next, ids: term.authors?.ids ?? [] };
      changed();
      paint();
    });
    group.open = expandedAuthors.has(index);
    group.append(summary, field('Filtro de autores', mode), choices);
    group.addEventListener('toggle', () => {
      if (!group.isConnected) return;
      if (group.open) expandedAuthors.add(index);
      else expandedAuthors.delete(index);
    });
    function updateSummary() {
      const filter = term.authors;
      if (!filter) summary.textContent = 'Autores · Todos';
      else {
        const names = filter.ids.map(id => authors.get(id) ?? id);
        const selected = names.length > 3 ? names.slice(0, 3).join(', ') + ' y ' + (names.length - 3) + ' más' : names.join(', ');
        summary.textContent = 'Autores · ' + (filter.mode === 'only' ? 'Solo ' : 'Excluir ') + (selected || 'elige autores');
      }
    }
    function paint() {
      updateSummary();
      choices.hidden = !term.authors;
      choices.replaceChildren(element('legend', 'Autores de la evaluación'));
      if (!term.authors) return;
      for (const [id, label] of authors) {
        choices.append(field(label, checkbox(term.authors.ids.includes(id), selected => {
          term.authors.ids = selected ? [...term.authors.ids, id] : term.authors.ids.filter(key => key !== id);
          changed();
          updateSummary();
        })));
      }
    }
    paint();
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
      const groups = new Map();
      const query = fold(catalogueSearch.trim());
      for (const concept of catalogue.values()) {
        if (!fold(concept.label + ' ' + concept.id + ' ' + concept.definition).includes(query)) continue;
        const family = familyLabels[concept.id.split('.')[0]] ?? 'Otros';
        if (!groups.has(concept.dimension)) groups.set(concept.dimension, new Map());
        const families = groups.get(concept.dimension);
        if (!families.has(family)) families.set(family, []);
        families.get(family).push(concept);
      }
      for (const [dimension, families] of groups) {
        const group = element('details', '', 'quarterly-card');
        group.open = Boolean(query) || list.childElementCount === 0;
        group.append(element('summary', dimensionLabels[dimension] ?? dimension));
        for (const [family, concepts] of families) {
          const branch = element('details', '', 'quarterly-subgroup');
          branch.open = Boolean(query) || group.childElementCount === 1;
          branch.append(element('summary', family + ' · ' + concepts.length));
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
            if (allowed.length === 1 || relativeSubjunctive.has(concept.id)) {
              row.append(element('small', relativeSubjunctive.has(concept.id) ? 'Introducción en la tercera evaluación' : 'Veto ratificado'));
            }
            row.title = concept.definition;
            branch.append(row);
          }
          group.append(branch);
        }
        list.append(group);
      }
      if (!groups.size) list.append(element('p', 'No hay conceptos con esa búsqueda.'));
    }
    paint();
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
    config.append(field('Nombre de la evaluación', inputText(term.title, value => { term.title = value; changed(); })),
      field('Textos ordinarios de la evaluación', quantity(term.count, value => { term.count = value; changed(); }, true)),
      field('Textos de refuerzo al cierre', quantity(term.reinforcement, value => { term.reinforcement = value; changed(); })));
    config.append(element('p', 'Las cantidades indicadas son exactas. Deja la cantidad ordinaria vacía para elegir automáticamente la extensión.'));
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
      group.append(field('Nombre del bloque ' + (index + 1), inputText(block.title, value => { block.title = value; changed(); })), actions);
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
        const picker = select([['', 'Elige un concepto'], ...assignable.map(([id, concept]) => [id, concept.label])], '', () => {});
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
        const control = select([['', 'Elige un concepto ya introducido'], ...options.map(id => [id, catalogue.get(id).label])], '', () => {});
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
    section.append(field('Incluir Selectividad como fuente ordinaria', checkbox(program.origins.selectividad === true, value => {
      program.origins.selectividad = value; changed(); render();
    })));
    const rescue = checkbox(program.rescue, value => {
      program.rescue = value; changed(); render();
    });
    rescue.disabled = program.origins.selectividad === true;
    section.append(field('Rescate excepcional de Selectividad', rescue), field('Permitir textos en verso para este cuaderno', checkbox(allowPoetry, value => {
      if (manualChanged && !window.confirm('Cambiar el permiso de verso invalidará la selección manual. ¿Continuar?')) { render(); return; }
      allowPoetry = value; resetResult(); render();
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

  function calculate() {
    if (saving || busy || (manualChanged && !window.confirm('El cálculo reemplazará los cambios manuales de la selección. ¿Continuar?'))) return;
    attempt(() => {
      const data = compile();
      cancelCalculation();
      busy = true;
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
            solved = result.plan;
            selection = solved.selected;
            acceptedPartial = false;
            manualChanged = false;
            edit = undefined;
            tell('');
          } catch (error) { tell(error.message); }
        }
        render();
      };
      worker.onerror = () => finish({ error: 'No se pudo iniciar el cálculo.' });
      worker.onmessage = ({ data: reply }) => finish(reply);
      worker.onmessageerror = () => finish({ error: 'No se pudo recibir el resultado del cálculo.' });
      calculationTimer = setTimeout(() => finish({ error: 'El cálculo ha excedido el tiempo de espera. Puedes volver a intentarlo.' }), 75000);
      try { worker.postMessage({ id: 1, quarterly: true, input: quarterlySolverInput(data), allowPoetry }); } catch (error) {
        finish({ error: 'No se pudo enviar la programación al cálculo: ' + error.message });
        return;
      }
      render();
    });
  }

  function positionLabel(position) {
    const term = program.terms[position[0] - 1];
    return term.title + ' · ' + (position[2] ? 'Refuerzo' : term.blocks[position[1] - 1].title);
  }

  function setSelection(entries) {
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
      return positions.length ? [{ id, text, positions, search: fold(text.title + ' ' + text.latin + ' ' + text.source.author + ' ' + selectividadLabel(text)) }] : [];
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
        const label = data.annotations.get(id).PAU ? selectividadLabel(text) : originLabels[text.bankProvenance ?? bankProvenance(text)];
        row.append(element('summary', text.title + ' · ' + label), element('p', readingDifficulty(data, id)));
        const latin = element('p');
        latin.lang = 'la';
        const marks = [...(text.teacherDocx?.underlines ?? text.editorialUnderlines ?? []).map(mark => ({ ...mark, kind: 'morph-underline' })),
          ...(text.facsimileBold ?? []).map(mark => ({ ...mark, kind: 'facsimile-bold' }))];
        for (const run of markedLatinRuns(text.latin, marks)) {
          const node = run.bold ? element('strong', run.text) : run.text;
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

  function preview(finalScreen) {
    const data = compile();
    if (busy) {
      screen.append(button('Cancelar búsqueda', () => { cancelCalculation(); tell('Búsqueda cancelada.'); render(); }));
      return;
    }
    if (!solved) {
      screen.append(button('Buscar textos', calculate, true));
      return;
    }
    if (edit && !finalScreen) { selectionEditor(data); return; }
    const rescueReasons = quarterlyRescueReasons(data, selection);
    if (finalScreen) {
      review(data, solved, rescueReasons);
      return;
    }

    const actions = element('div', '', 'quarterly-actions quarterly-text-toolbar');
    actions.append(element('strong', textCount(selection.length) + ' en la selección'),
      button('Añadir ficha', () => { edit = { mode: 'add' }; candidateQuery = ''; render(); }));
    if (manualChanged) actions.append(button('Recalcular', calculate));
    screen.append(actions);
    if (!selection.length) screen.append(element('p', 'No hay textos que encajen con estos criterios. Puedes volver a Programación y revisarlos.'));
    const groups = new Map();
    for (const block of solved.blocks) {
      const position = block.position;
      const termIndex = position[0];
      const term = program.terms[termIndex - 1];
      if (!groups.has(termIndex)) {
        const detail = element('details', '', 'quarterly-card quarterly-text-term');
        detail.append(element('summary', term.title + ' · ' + textCount(solved.terms[termIndex - 1].count)));
        if (term.authors?.ids.length) {
          const prefix = term.authors.mode === 'only' ? 'Solo autores: ' : 'Autores excluidos: ';
          detail.append(element('p', prefix + term.authors.ids.map(id => authors.get(id)).join(', '), 'quarterly-muted'));
        }
        detail.open = Boolean(program.scope) || visibleTerms.has(termIndex);
        detail.addEventListener('toggle', () => {
          if (!detail.isConnected) return;
          if (detail.open) visibleTerms.add(termIndex);
          else visibleTerms.delete(termIndex);
        });
        groups.set(termIndex, detail);
        screen.append(detail);
      }
      const section = card(block.title);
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
        const extra = card('Refuerzo');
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
    const row = element('details', '', 'quarterly-selected');
    const label = element('summary');
    const source = item.pau ? selectividadLabel(text) : authors.get(data.readingAuthors.get(item.id));
    const level = data.readingDifficulty.get(item.id)?.level;
    label.append(element('strong', text.title), element('span', source + (level ? ' · Dificultad ' + level + '/5' : ''), 'quarterly-muted'));
    const latin = element('p', text.latin, 'quarterly-latin');
    latin.lang = 'la';
    row.append(label, latin, element('p', readingDifficulty(data, item.id)));
    const block = data.program.find(b => String(b.position) === String(item.position));
    const newContent = block?.ids.filter(id => data.annotations.get(item.id).featureStates[id]?.state === 'presencia_confirmada') ?? [];
    if (newContent.length) row.append(element('p', 'Introduce ' + newContent.map(id => catalogue.get(id).label).join(', ')));
    if (item.covers.length) row.append(element('p', 'Practica ' + item.covers.map(id => data.targets.find(goal => goal.id === id)?.label ?? id).join(', ')));
    const reasons = rescueReasons.get(item.id);
    if (reasons?.length) row.append(element('p', 'Rescate PAU por ' + reasons.join(', ')));
    const actions = element('div', '', 'quarterly-actions');
    actions.append(button('Sustituir', () => { edit = { mode: 'replace', id: item.id, position: item.position, fixed: true }; candidateQuery = ''; render(); }));
    if (!item.position[2]) actions.append(button('Mover', () => { edit = { mode: 'move', id: item.id, position: item.position }; render(); }));
    actions.append(button('Quitar', () => setSelection(selection.filter(entry => entry.id !== item.id))));
    row.append(actions);
    return row;
  }

  function review(data, report, rescueReasons) {
    const redundantRescue = [...rescueReasons.values()].some(reasons => !reasons.length);
    const partial = !report.complete || recoveryOmissions.length > 0;
    const name = element('section', '', 'quarterly-card');
    name.append(field('Título del cuaderno', inputText(notebookTitle, value => { notebookTitle = value; titleDirty = true; })));
    const list = element('ul', '', 'quarterly-final-counts');
    report.terms.forEach((term, i) => {
      if (program.scope && program.scope !== i + 1) return;
      list.append(element('li', program.terms[i].title + ' · ' + textCount(term.count) +
        (term.reinforcement ? ' y ' + term.reinforcement + ' de refuerzo' : '')));
    });
    name.append(list);
    if (program.difficultyProgression) {
      const levels = report.selected.filter(item => !item.position[2]).map(item => data.readingDifficulty.get(item.id)?.level).filter(Boolean);
      const declines = levels.slice(1).filter((value, i) => value < levels[i]).length;
      if (levels.length) name.append(element('p', 'Dificultad · ' + levels[0] + '/5 al empezar, ' + levels.at(-1) + '/5 al terminar' +
        (declines ? ' · ' + declines + (declines === 1 ? ' descenso' : ' descensos') : ''), 'quarterly-muted'));
    }
    screen.append(name);

    const createBook = button('Crear cuaderno', () => void persist(data, createBook), true);
    createBook.disabled = redundantRescue || (partial && !acceptedPartial);
    if (partial || redundantRescue) {
      const note = card('Antes de crear');
      note.classList.add('quarterly-review-note');
      if (partial) note.append(element('p', 'Puedes guardar esta selección como propuesta parcial.'));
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
      if (redundantRescue) gaps.append(element('li', 'Revisa en Textos las fichas PAU de rescate que ya no cubren una carencia.'));
      if (gaps.childElementCount) note.append(gaps);
      if (partial) note.append(field('Acepto guardar el cuaderno como propuesta parcial', checkbox(acceptedPartial, value => {
        acceptedPartial = value; createBook.disabled = saving || redundantRescue || !value;
      })));
      screen.append(note);
    }
    screen.append(reviewDetails(report), button('Descargar guía del cuaderno', () => downloadGuide(data, selection)));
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
      const id = await create(notebookTitle.trim(), entries, allowPoetry, JSON.stringify({...program, sequenceVersion: initialData.r29Scope ? 29 : 18, ...(initialData.r29Scope && {auditReleaseSha256:initialData.auditReleaseSha256}), acceptance: {recoveryOmissions: recoveryOmissions.length, partial: !report.complete || Boolean(recoveryOmissions.length), missingBlocks: report.missingBlocks, missingQuotas: report.missing, missingTexts: report.missingTexts, missingBlockPositions: report.blocks.filter(b=>b.introductionMissing).map(b=>b.position)}}));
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
