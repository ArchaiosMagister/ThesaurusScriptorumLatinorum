import { localTemplates, templatePrefix, validateTemplate } from '../../../curriculum-templates.js';
import { communities, infinitiveId, isInfinitiveTag, isRetiredTag, periods, planCurriculum, plannerFiniteFeatures, plannerTagTree } from './atl-bank-curriculum.js';
import { findPossibleDuplicates, normalizedLatinKey } from '../core/text-duplicates.js';
import { assessBankDifficulty, difficultyText } from './atl-bank-difficulty.js';

function node(tag, text) {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  return result;
}

function field(label, input) {
  const wrapper = node('label');
  wrapper.className = 'field';
  wrapper.append(node('span', label), input);
  return wrapper;
}

export function communitySelect(empty) {
  const select = node('select');
  select.append(new Option(empty, ''));
  for (const name of communities) select.append(new Option(name, name));
  return select;
}

export function selectividadEditor(value, { national = false, imported = false } = {}) {
  const container = node('fieldset');
  container.className = 'atl-selectividad';
  const enabled = node('input');
  enabled.type = 'checkbox';
  enabled.checked = Boolean(value) || imported;
  enabled.disabled = imported;
  const year = node('input');
  year.type = 'number';
  year.min = '1900';
  year.max = '2099';
  year.step = '1';
  year.value = value?.year ?? '';
  const community = communitySelect('Sin indicar');
  community.value = value?.community ?? '';
  const details = node('div');
  details.className = 'atl-selectividad-fields';
  const done = node('input');
  done.type = 'checkbox';
  done.checked = value?.hecho === true;
  const doneLabel = node('label', '');
  doneLabel.className = 'atl-pau-done';
  doneLabel.append(done, node('span', 'Hecho'));
  details.append(field('Año de Selectividad', year), field('Comunidad autónoma', community), doneLabel);
  const session = node('select'), model = node('select'), option = node('input'), series = node('input');
  if (national && value?.community !== 'Comunidad Valenciana')
    community.querySelector('option[value="Comunidad Valenciana"]')?.remove();
  if (national || value?.session || value?.model || value?.option || value?.series) {
    for (const item of ['', 'Ordinaria', 'Extraordinaria']) session.append(new Option(item||'Sin indicar',item));
    for (const item of ['', 'Examen oficial', 'Modelo orientativo']) model.append(new Option(item||'Sin indicar',item));
    session.value=value?.session??'';
    if (value?.model && ![...model.options].some(item => item.value === value.model))
      model.append(new Option(value.model, value.model));
    model.value=value?.model??'';
    option.value=value?.option??'';
    series.value=value?.series??'';
    details.append(field('Convocatoria',session),field('Tipo de examen',model),field('Opción',option));
    if (value?.series) details.append(field('Serie', series));
  }
  const update = () => { details.hidden = !enabled.checked; };
  if (value?.sourceUrl) {
    const original = node('a', 'Consultar el examen original');
    Object.assign(original, { href: value.sourceUrl, target: '_blank', rel: 'noopener noreferrer' });
    details.append(original);
  }
  enabled.addEventListener('change', update);
  update();
  container.append(node('legend', 'Procedencia de examen'), field('Selectividad', enabled), details);
  return {
    container,
    read() {
      if (!enabled.checked) return null;
      if (!year.validity.valid) throw Error('Introduce un año entero entre 1900 y 2099.');
      const exam={session:session.value,model:model.value,option:option.value.trim(),series:series.value.trim(),sourceUrl:value?.sourceUrl};
      const next = { ...Object.fromEntries(Object.entries(exam).filter(([, entry]) => entry)),
        ...(year.value && { year: Number(year.value) }), ...(community.value && { community: community.value }),
        ...(done.checked && { hecho: true }) };
      return imported && !value && !Object.keys(next).length ? null : next;
    }
  };
}

function action(label, run, primary = false) {
  const button = node('button', label);
  button.type = 'button';
  button.className = primary ? 'hbtn primary' : 'hbtn';
  button.addEventListener('click', run);
  return button;
}

function options(choices) {
  const select = node('select');
  for (const [value, label] of choices) select.append(new Option(label, value));
  return select;
}

function countInput(initial) {
  const input = node('input');
  Object.assign(input, { type: 'number', min: '0', max: '100', step: '1', required: true, value: String(initial) });
  return input;
}

function move(items, from, to) {
  [items[from], items[to]] = [items[to], items[from]];
}

function checkState(check, ids, selected) {
  const total = ids.filter(id => selected.has(id)).length;
  check.checked = ids.length > 0 && total === ids.length;
  check.indeterminate = total > 0 && total < ids.length;
  check.disabled = !ids.length;
  return total;
}

const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');

function pickerCaption(label, family, form) {
  const suffix = form && ' de ' + form.mood + ' ' + form.voice;
  if (suffix && family.toLowerCase().includes(form.mood) && label.endsWith(suffix)) {
    const tense = label.slice(0, -suffix.length);
    return form.mood === 'imperativo' ? tense + ' ' + form.voice : tense;
  }
  const infinitive = /^Infinitivo de (presente|perfecto|futuro) (activo|pasivo|deponente)$/u.exec(label);
  if (infinitive && family === 'Formas · ' + infinitive[1]) {
    const voice = infinitive[2];
    return voice[0].toUpperCase() + voice.slice(1);
  }
  return label;
}

function tagPicker(label, tags, setTags) {
  const picker = node('div');
  picker.className = 'atl-planner-picker';
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Selección de etiquetas para ' + label.toLowerCase());
  const search = node('input');
  search.type = 'search';
  search.placeholder = 'Buscar etiqueta';
  search.setAttribute('aria-label', 'Buscar etiquetas para ' + label.toLowerCase());
  const groups = node('div');
  groups.className = 'atl-planner-tag-groups';
  const message = node('p', 'Cargando etiquetas…');
  const controls = node('div');
  controls.className = 'atl-bank-action-group atl-picker-tools';
  const expand = action('Expandir todo', () => setExpanded(true));
  const collapse = action('Plegar todo', () => setExpanded(false));
  const clear = action('Limpiar etiquetas', () => {
    setTags([...tags], false);
    search.focus();
  });
  controls.append(expand, collapse, clear);

  const quick = node('details');
  quick.className = 'atl-picker-quick';
  const criteria = node('div');
  criteria.className = 'atl-planner-counts';
  const theme = options([['', 'Todos'], ['Infectum', 'Infectum'], ['Perfectum', 'Perfectum']]);
  const mood = options([['', 'Todos'], ['indicativo', 'Indicativo'], ['subjuntivo', 'Subjuntivo'], ['imperativo', 'Imperativo']]);
  const voice = options([['', 'Todas'], ['activo', 'Activa'], ['pasivo', 'Pasiva'], ['deponente', 'Deponente']]);
  criteria.append(field('Tema', theme), field('Modo', mood), field('Voz o deponentes', voice));
  const quickCheck = node('input');
  quickCheck.type = 'checkbox';
  const quickLabel = node('span');
  const quickField = node('label');
  quickField.className = 'field';
  quickField.append(quickCheck, quickLabel);
  quick.append(node('summary', 'Selección rápida de formas personales'), criteria, quickField);
  const toolbar = node('div');
  toolbar.className = 'atl-picker-bar';
  toolbar.append(search, controls);
  picker.append(toolbar, quick, groups, message);

  let source, branches = [], finite = [], quickIds = [], beforeSearch;
  function disclosures() {
    return [...branches, ...branches.flatMap(branch => branch.children)].filter(branch => branch.details);
  }
  function setExpanded(open) {
    for (const branch of disclosures()) branch.details.open = open && !branch.row.hidden;
    if (beforeSearch) beforeSearch = new Map(disclosures().map(branch => [branch.path, open]));
  }

  function renderBranch(section, ancestors = '') {
    const { label: name, historical, children, tags: members } = section;
    const row = node('div');
    row.className = ancestors ? 'atl-picker-family' : 'atl-picker-section';
    if (historical) row.classList.add('atl-picker-history');
    const collapsible = !ancestors || historical;
    const details = collapsible ? node('details') : null;
    if (details) {
      details.className = 'atl-picker-disclosure';
      details.dataset.group = name;
    }
    const header = node(collapsible ? 'summary' : 'div');
    header.className = 'atl-picker-group-heading';
    header.append(node('span', name), ' ');
    const counter = node('span');
    counter.className = 'atl-picker-count';
    header.append(counter);
    const path = ancestors + ' ' + name;
    const branch = { row, details, counter, path, shown: [], children: [], leaves: [], historical };
    if (!historical && (members.length || children.some(child => !child.historical))) {
      const bulk = node('input');
      bulk.type = 'checkbox';
      const category = ancestors ? name + ' en ' + ancestors.trim() : name;
      bulk.setAttribute('aria-label', 'Seleccionar ' + category + ' para ' + label.toLowerCase());
      bulk.addEventListener('change', () => setTags(branch.shown, bulk.checked));
      const bulkLabel = node('label');
      bulkLabel.className = 'atl-picker-bulk';
      bulkLabel.append(bulk, node('span', 'Todas'));
      row.classList.add('atl-picker-has-bulk');
      branch.bulk = bulk;
      branch.bulkLabel = bulkLabel;
    }
    const body = node('div');
    body.className = 'atl-picker-branch-body';
    if (historical) body.append(node('small', 'Estos filtros se seleccionan de uno en uno.'));
    if (!members.length && !children.length) body.append(node('small', 'No hay etiquetas disponibles.'));
    if (members.length) {
      const chips = node('div');
      chips.className = 'atl-picker-chips';
      for (const tag of members) {
        const form = tag.kind === 'custom' ? null : plannerFiniteFeatures(tag.id);
        const chip = action(pickerCaption(tag.label, name, form), () => setTags([tag.id], !tags.includes(tag.id)));
        chip.className = 'atl-picker-chip';
        chip.dataset.tagId = tag.id;
        chip.setAttribute('aria-label', tag.label);
        chips.append(chip);
        branch.leaves.push({ id: tag.id, chip, searchable: normalize(path + ' ' + tag.label + ' ' + tag.id) });
        if (form) finite.push({ id: tag.id, ...form });
      }
      body.append(chips);
    }
    branch.children = children.map(child => renderBranch(child, path));
    if (branch.children.length) {
      const families = node('div');
      families.className = 'atl-picker-families';
      families.append(...branch.children.map(child => child.row));
      body.append(families);
    }
    if (details) {
      details.append(header, body);
      if (branch.bulk) row.append(branch.bulkLabel);
      row.append(details);
    } else {
      const familyHeader = node('div');
      familyHeader.className = 'atl-picker-family-header';
      familyHeader.append(header);
      if (branch.bulk) familyHeader.append(branch.bulkLabel);
      row.append(familyHeader, body);
    }
    return branch;
  }

  function updateBranch(branch, selected, query) {
    const visible = [];
    for (const leaf of branch.leaves) {
      leaf.chip.hidden = Boolean(query && !leaf.searchable.includes(query));
      leaf.chip.setAttribute('aria-pressed', String(selected.has(leaf.id)));
      if (!leaf.chip.hidden) visible.push(leaf.id);
    }
    for (const child of branch.children) {
      updateBranch(child, selected, query);
      if (!child.historical) visible.push(...child.shown);
    }
    branch.shown = visible;
    branch.row.hidden = Boolean(query && !visible.length && branch.children.every(child => child.row.hidden));
    const total = branch.bulk ? checkState(branch.bulk, visible, selected) : visible.filter(id => selected.has(id)).length;
    branch.counter.textContent = visible.length ? total + '/' + visible.length : '';
    if (branch.bulk) branch.bulkLabel.hidden = Boolean(query && !visible.length);
  }

  function updateQuick(selected) {
    quickIds = finite.filter(form => (!theme.value || form.theme === theme.value) &&
      (!mood.value || form.mood === mood.value) && (!voice.value || form.voice === voice.value)).map(form => form.id);
    const total = checkState(quickCheck, quickIds, selected);
    quickLabel.textContent = quickIds.length
      ? 'Seleccionar formas coincidentes (' + total + '/' + quickIds.length + ')'
      : 'No hay formas coincidentes';
  }

  function update() {
    const selected = new Set(tags);
    const query = normalize(search.value.trim());
    for (const branch of branches) updateBranch(branch, selected, query);
    clear.disabled = !tags.length;
    expand.disabled = collapse.disabled = !branches.some(branch => !branch.row.hidden);
    quick.hidden = !finite.length;
    updateQuick(selected);
    message.hidden = !expand.disabled;
    message.textContent = source ? 'No hay etiquetas que coincidan.' : 'Cargando etiquetas…';
  }
  for (const select of [theme, mood, voice]) select.addEventListener('change', () => updateQuick(new Set(tags)));
  quickCheck.addEventListener('change', () => setTags(quickIds, quickCheck.checked));
  search.addEventListener('input', () => {
    const query = search.value.trim();
    const items = disclosures();
    if (query) {
      beforeSearch ??= new Map(items.map(branch => [branch.path, branch.details.open]));
      update();
      for (const branch of items) branch.details.open = !branch.row.hidden;
    } else {
      if (beforeSearch) for (const branch of items) branch.details.open = beforeSearch.get(branch.path) ?? false;
      beforeSearch = undefined;
      update();
    }
  });

  update();
  return {
    picker, search,
    render(tree) {
      if (tree !== source) {
        source = tree;
        const expanded = beforeSearch ?? new Map(disclosures().map(branch => [branch.path, branch.details.open]));
        finite = [];
        branches = tree.map(section => renderBranch(section));
        groups.replaceChildren(...branches.map(branch => branch.row));
        if (search.value.trim()) {
          beforeSearch = expanded;
          update();
          for (const branch of disclosures()) branch.details.open = !branch.row.hidden;
        } else {
          for (const branch of disclosures()) branch.details.open = expanded.get(branch.path) ?? false;
        }
      }
      update();
    }
  };
}

export function showBankPlanner({ read, match, create, modal, returnFocus }) {
  const panel = node('div');
  panel.className = 'atl-bank-planner';
  const title = node('input');
  title.value = 'Lecturas por trimestres';
  title.maxLength = 250;
  const progression = options([['cumulative', 'Acumulativa'], ['specific', 'Específica']]);
  const exam = options([['exclude', 'Excluir textos de Selectividad'], ['all', 'Todos los textos'], ['only', 'Solo textos de Selectividad']]);
  const filtered = node('input');
  filtered.type = 'checkbox';
  const courses = node('fieldset');
  courses.append(node('legend', 'Excluir cursos'));
  const exclusions = [['1bach', '1.º de Bachillerato'], ['2bach', '2.º de Bachillerato'], ['unassigned', 'Sin curso asignado']].map(([id, label]) => {
    const check = node('input');
    check.type = 'checkbox';
    check.value = id;
    courses.append(field(label, check));
    return check;
  });
  courses.append(node('small', 'Basta con que uno de los cursos asignados esté excluido para descartar el texto.'));
  const status = node('p');
  status.setAttribute('role', 'status');
  const preview = node('div');
  preview.className = 'atl-planner-preview-list';
  const partial = node('input');
  partial.type = 'checkbox';
  const partialField = field('Aceptar advertencias y crear el cuaderno con esta selección', partial);
  const createButton = action('Crear cuaderno', confirm, true);
  const refresh = action('Actualizar previsualización', generate);
  const termControls = [];
  let sourceCatalogue, catalogue = [], tree = [], plan, sequence = 0, saving = false, hasWarnings = false;
  const tagLabels = ids => ids.map(id => id === infinitiveId ? 'Cualquier infinitivo' :
    id === 'gram.part.forma' ? 'Cualquier participio' : sourceCatalogue?.find(tag => tag.id === id)?.label ?? id).join(', ');
  const settings = node('div');
  settings.className = 'atl-planner-counts';
  settings.append(field('Progresión gramatical', progression), field('Selectividad', exam));
  const templates = node('details');
  const templateSelect = options([]);
  const templateName = node('input');
  templateName.maxLength = 150;
  const templateActions = node('div');
  templateActions.className = 'atl-bank-action-group';
  let loadedTemplate = null;
  const templateStatus = node('p');
  templateStatus.setAttribute('aria-live', 'polite');
  function templateAction(label, perform) {
    return action(label, () => {
      try { perform(); templateStatus.textContent = ''; }
      catch (error) { templateStatus.textContent = error.message; }
    });
  }
  function listTemplates(selected = '') {
    templateSelect.replaceChildren(new Option('Elegir plantilla…', ''));
    for (const [key, template] of localTemplates().sort(([, a], [, b]) => a.name.localeCompare(b.name, 'es'))) {
      templateSelect.append(new Option(template.name, key));
    }
    templateSelect.value = selected;
    for (const button of [loadTemplate, updateTemplate, duplicateTemplate, deleteTemplate]) {
      button.disabled = !templateSelect.value;
    }
  }
  function readTemplate() {
    const key = templateSelect.value;
    const raw = localStorage.getItem(key);
    if (!raw) throw Error('La plantilla ya no está disponible.');
    return { key, raw, value: validateTemplate(JSON.parse(raw)) };
  }
  function saveTemplate(key, value) {
    localStorage.setItem(key, JSON.stringify(validateTemplate(value)));
    listTemplates(key);
    loadedTemplate = readTemplate();
    templateName.value = loadedTemplate.value.name;
  }
  const loadTemplate = templateAction('Cargar', () => {
    loadedTemplate = readTemplate();
    const value = loadedTemplate.value;
    const config = value.settings;
    templateName.value = value.name;
    progression.value = config.progression;
    exam.value = config.exam;
    filtered.checked = config.filtered;
    for (const check of exclusions) check.checked = config.excludedCourses.includes(check.value);
    termControls.forEach(({ count, review, tags, render }, index) => {
      const term = config.terms[index];
      count.value = term.count;
      review.value = term.review;
      tags.splice(0, tags.length, ...term.tags);
      render();
    });
    void generate();
  });
  const newTemplate = templateAction('Guardar nueva', () => saveTemplate(templatePrefix + crypto.randomUUID(),
    { name: templateName.value, settings: readSettings() }));
  const updateTemplate = templateAction('Guardar cambios', () => {
    const current = readTemplate();
    if (loadedTemplate?.key !== current.key || loadedTemplate.raw !== current.raw)
      throw Error('Carga la plantilla actual antes de guardar cambios.');
    saveTemplate(current.key, { name: templateName.value, settings: readSettings() });
  });
  const duplicateTemplate = templateAction('Duplicar', () => {
    const { value } = readTemplate();
    saveTemplate(templatePrefix + crypto.randomUUID(), { ...value, name: value.name.slice(0, 143) + ' (copia)' });
  });
  const deleteTemplate = templateAction('Eliminar', () => {
    const { key, raw, value } = readTemplate();
    if (!window.confirm('¿Eliminar la plantilla «' + value.name + '»?')) return;
    if (localStorage.getItem(key) !== raw) throw Error('La plantilla cambió en otra pestaña.');
    localStorage.removeItem(key);
    loadedTemplate = null;
    templateName.value = '';
    listTemplates();
  });
  templateSelect.addEventListener('change', () => listTemplates(templateSelect.value));
  templateActions.append(loadTemplate, newTemplate, updateTemplate, duplicateTemplate, deleteTemplate);
  templates.append(node('summary', 'Plantillas de programación'), field('Plantilla', templateSelect),
    field('Nombre de la plantilla', templateName), templateActions, templateStatus);
  try { listTemplates(); } catch (error) { templateStatus.textContent = error.message; }
  const filters = node('details');
  filters.append(node('summary', 'Filtros de selección'), settings, courses,
    field('Usar los resultados filtrados del Banco', filtered));
  const terms = node('section');
  terms.className = 'atl-planner-terms';
  terms.append(node('h3', 'Distribución por trimestres'));
  panel.append(field('Título del nuevo cuaderno', title), templates, filters, terms);
  periods.slice(0, 3).forEach(([, label], index) => {
    const section = node('details');
    section.className = 'atl-planner-term';
    section.open = index === 0;
    const count = countInput(15);
    const review = countInput(index === 0 ? 2 : index === 1 ? 2 : 1);
    const tags = [];
    const summary = node('summary', label);
    const list = node('ol');
    const selectedDetails = node('details');
    selectedDetails.className = 'atl-planner-selected';
    const selectedSummary = node('summary', 'Orden de las etiquetas seleccionadas');
    selectedDetails.append(selectedSummary, list);
    const selector = tagPicker(label, tags, (ids, checked) => {
      const changed = new Set(ids);
      const next = checked ? [...new Set([...tags, ...ids])] : tags.filter(id => !changed.has(id));
      tags.splice(0, tags.length, ...next);
      render();
      void generate();
    });
    const counts = node('div');
    counts.className = 'atl-planner-counts';
    counts.append(field('Textos ordinarios', count), field('Textos de refuerzo', review));
    const render = () => {
      list.replaceChildren();
      tags.forEach((id, position) => {
        const row = node('li');
        row.append(node('span', tagLabels([id])));
        const controls = node('span');
        controls.className = 'atl-bank-action-group';
        for (const [name, direction] of [['Subir', -1], ['Bajar', 1]]) {
          const control = action(name, () => {
            move(tags, position, position + direction);
            render();
            const buttons = list.children[position + direction].querySelectorAll('button');
            const same = buttons[direction < 0 ? 0 : 1];
            (same.disabled ? buttons[direction < 0 ? 1 : 0] : same).focus();
            void generate();
          });
          control.setAttribute('aria-label', name + ' ' + tagLabels([id]));
          control.disabled = !tags[position + direction];
          controls.append(control);
        }
        const remove = action('Quitar', () => {
          tags.splice(position, 1);
          render();
          const next = list.children[Math.min(position, tags.length - 1)];
          (next?.querySelector('button:last-child') ?? selector.search).focus();
          void generate();
        });
        remove.setAttribute('aria-label', 'Quitar ' + tagLabels([id]));
        controls.append(remove);
        row.append(controls);
        list.append(row);
      });
      selectedSummary.textContent = 'Orden de las etiquetas seleccionadas (' + tags.length + ')';
      selectedDetails.hidden = !tags.length;
      selector.render(tree);
      summary.textContent = label + (tags.length ? ' · ' + tags.length + (tags.length === 1 ? ' etiqueta' : ' etiquetas') : '');
    };
    for (const input of [count, review]) {
      input.addEventListener('input', () => {
        sequence++;
        plan = undefined;
        updateButton();
      });
      input.addEventListener('change', generate);
    }
    termControls.push({ count, review, tags, render });
    section.append(summary, counts, selector.picker, selectedDetails);
    terms.append(section);
    render();
  });
  const results = node('section');
  results.className = 'atl-planner-preview';
  results.append(node('h3', 'Previsualización'), status, preview, partialField);
  panel.append(results);

  function updateButton() {
    partialField.hidden = !hasWarnings;
    createButton.textContent = saving ? 'Creando cuaderno…' : 'Crear cuaderno';
    refresh.disabled = saving;
    partial.disabled = saving;
    createButton.disabled = saving || !title.value.trim() || !plan?.groups.some(group => group.entries.length) ||
      (hasWarnings && !partial.checked);
  }

  function renderPreview(open = new Set()) {
    preview.replaceChildren();
    hasWarnings = false;
    for (const group of plan.groups) {
      if (!group.size) continue;
      const info = plan.coverage(group);
      const details = node('details');
      details.open = open.has(group.period);
      details.dataset.period = group.period;
      const list = node('ol');
      for (const [index, row] of group.entries.entries()) {
        const item = node('li');
        item.append(node('span', [row.text.title, row.text.source.author || 'Autor sin indicar', difficultyText(row.level)].filter(Boolean).join(' · ')));
        if (row.tags.length) item.append(node('p', tagLabels(row.tags)));
        const controls = node('span');
        controls.className = 'atl-bank-action-group';
        const replace = action('Sustituir', () => {
          if (plan.replace(group, index)) redraw(group.period, index);
          else status.textContent = 'No quedan alternativas compatibles para «' + row.text.title + '».';
        });
        replace.setAttribute('aria-label', 'Sustituir «' + row.text.title + '»');
        controls.append(replace);
        for (const [name, direction] of [['Subir', -1], ['Bajar', 1]]) {
          const button = action(name, () => {
            move(group.entries, index, index + direction);
            redraw(group.period, index + direction, direction < 0 ? 1 : 2);
          });
          button.setAttribute('aria-label', name + ' «' + row.text.title + '»');
          button.disabled = !group.entries[index + direction];
          controls.append(button);
        }
        item.append(controls);
        list.append(item);
      }
      details.append(node('summary', group.label + ' · ' + group.entries.length + '/' + group.size +
        ' · ' + info.candidates + ' candidatos'));
      if (info.covered.length) details.append(node('p', 'Cubiertas: ' + tagLabels(info.covered)));
      if (info.uncovered.length) details.append(node('p', 'Cobertura insuficiente: ' + tagLabels(info.uncovered)));
      if (info.later.length) details.append(node('p', 'Etiquetas de trimestres posteriores: ' + tagLabels(info.later)));
      if (group.entries.length < group.size) details.append(node('p', 'Faltan textos compatibles.'));
      if (info.uncovered.length || info.later.length || group.entries.length < group.size) {
        hasWarnings = true;
        details.classList.add('atl-planner-warning');
        details.open = true;
      }
      details.append(list);
      preview.append(details);
    }
    updateButton();
  }

  function redraw(period, index, control = 0) {
    partial.checked = false;
    renderPreview(new Set([...preview.querySelectorAll('details[open]')].map(section => section.dataset.period)));
    const group = [...preview.children].find(section => section.dataset.period === period);
    const buttons = group?.querySelector('ol')?.children[index]?.querySelectorAll('button');
    const target = buttons?.[control]?.disabled ? buttons[0] : buttons?.[control];
    target?.focus();
  }

  function readSettings() {
    return {
      terms: termControls.map(({ count, review, tags }) => ({ count: count.valueAsNumber, review: review.valueAsNumber, tags: [...tags] })),
      progression: progression.value, exam: exam.value, filtered: filtered.checked,
      excludedCourses: exclusions.filter(check => check.checked).map(check => check.value)
    };
  }

  async function generate() {
    if (saving) return;
    const ticket = ++sequence;
    const open = new Set([...preview.querySelectorAll('details[open]')].map(section => section.dataset.period));
    const settings = readSettings();
    plan = undefined;
    partial.checked = false;
    hasWarnings = false;
    preview.replaceChildren();
    updateButton();
    const total = settings.terms.reduce((sum, term) => sum + term.count + term.review, 0);
    if (termControls.some(({ count, review }) => !count.validity.valid || !review.validity.valid) || total < 1 || total > 100) {
      status.textContent = 'Indica un total entre 1 y 100 textos.';
      return;
    }
    status.textContent = 'Comprobando disponibilidad…';
    try {
      const result = await read(settings.filtered);
      if (ticket !== sequence || !panel.isConnected) return;
      if (result.catalogue !== sourceCatalogue) {
        sourceCatalogue = result.catalogue;
        catalogue = sourceCatalogue.filter(tag => !isRetiredTag(tag.id));
        tree = plannerTagTree(sourceCatalogue);
        termControls.forEach(control => control.render());
      }
      const requested = [...new Set(settings.terms.flatMap(term => term.tags))];
      const unavailable = requested.filter(id => !catalogue.some(tag => tag.id === id));
      const aliases = new Map();
      const rows = result.texts.map(text => {
        const ids = [...new Set([...text.tagIds, ...(result.automatic.get(text.id) ?? [])])].filter(id => !isRetiredTag(id));
        const tags = new Set(ids);
        for (const id of ids) {
          if (!aliases.has(id)) aliases.set(id, requested.filter(tag => tag === infinitiveId ? isInfinitiveTag(id) : match(id, tag, catalogue)));
          for (const tag of aliases.get(id)) tags.add(tag);
        }
        return { text, tags: [...tags], placementTags: ids, level: assessBankDifficulty(text, result.automatic.get(text.id)).level };
      });
      const latinKeys = new Map(rows.map(({ text }) => [text.id, normalizedLatinKey(text.latin)]));
      const windows = new Map([...latinKeys].map(([id, key]) => {
        const words = key.split(' ');
        return [id, new Set(words.slice(7).map((_, index) => words.slice(index, index + 8).join(' ')))];
      }));
      const comparisons = new Map();
      plan = planCurriculum(rows, settings, (a, b) => {
        const keys = comparisons.get(a.id) ?? new Map();
        if (!keys.has(b.id)) {
          const exact = latinKeys.get(a.id) === latinKeys.get(b.id);
          const shared = !exact && [...windows.get(a.id)].some(key => windows.get(b.id).has(key));
          const duplicate = exact || shared && findPossibleDuplicates([a], { latin: b.latin, ...b.source }, undefined, 1)
            .some(item => item.kind === 'identical' || item.kind === 'overlap');
          keys.set(b.id, duplicate);
          comparisons.set(a.id, keys);
        }
        return keys.get(b.id);
      });
      const count = plan.groups.reduce((sum, group) => sum + group.entries.length, 0);
      status.textContent = count + ' de ' + total + ' textos previstos.' +
        (result.pendingAnalyses ? ' Hay fichas pendientes de análisis.' : '') +
        (unavailable.length ? ' Etiquetas que ya no están en el catálogo: ' + unavailable.join(', ') + '.' : '');
      renderPreview(open);
    } catch (error) {
      status.textContent = error.message || String(error);
    }
  }

  async function confirm() {
    if (createButton.disabled) return;
    const entries = plan.groups.flatMap(({ entries, period }) => entries.map(row => ({ ...row, period })));
    saving = true;
    updateButton();
    try {
      const id = await create(title.value.trim(), entries);
      saving = false;
      dialog.close();
      await window.parent.atlOpenRelated({ type: 'edición', id });
    } catch (error) {
      status.textContent = error.message || String(error);
    } finally {
      saving = false;
      updateButton();
    }
  }
  for (const input of [progression, exam, filtered, ...exclusions]) input.addEventListener('change', generate);
  partial.addEventListener('change', updateButton);
  title.addEventListener('input', updateButton);
  const dialog = modal('Crear cuaderno por trimestres', panel, [{ label: 'Cerrar' }], {
    width: 'min(68rem, 96vw)', beforeClose: () => !saving, onClose: returnFocus
  });
  dialog.el.classList.add('atl-planner-modal');
  dialog.el.setAttribute('role', 'dialog');
  dialog.el.setAttribute('aria-labelledby', 'atl-planner-title');
  dialog.el.querySelector('.mh h2').id = 'atl-planner-title';
  dialog.el.querySelector('.mf').append(refresh, createButton);
  void generate();
}
