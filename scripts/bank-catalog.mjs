import { latinPreview } from '../../../latin-preview.js';
export { latinPreview };
import { authorityOfText, bibliographyLabel } from '../core/bibliographic-authority.js';
import { markedLatinRuns } from '../core/atl-marked-latin.js';
import { bankTagIds } from './atl-bank-review.js';
import { bindLatinContext } from '../../shared/latin-context-menu.js';
import { bankTagAssignable, bankTagVisible, filterGrammarFamilies, grammarFacets, matchesFacet, facetCaption, matchesGrammarCriteria, grammarEvidence, linkedGrammarGroups, grammarSections, grammarSectionPicker, grammarFilterOptions, grammarSearchTerms, grammarSearchMatches, matchesRatifiedGrammarTag, infinitiveId, infinitiveTenses, infinitiveVoices, isInfinitiveTag, matchesInfinitive, selectividadLabel, selectividadMetadata, unedSelectividad, unknownSelectividad } from './atl-bank-curriculum.js';
import { communitySelect } from './atl-bank-pau-editor.js';
import { GRAMMAR_GROUP_IDS, matchesGrammarTag as matchesLegacyGrammarTag } from '../core/grammar-tags.js';
import { foldLatin } from '../core/library.js';
import { difficultyEvidence, difficultyText } from './atl-bank-difficulty.js';
import { sourceVocabulary } from './atl-bank-vocabulary.js';

// The list, facet counts and highlighted reading evidence use the same matcher.
export function matchesBankGrammarTag(tagId, filterId, catalogue) {
  if (filterId.startsWith('facet:')) return matchesFacet(tagId, filterId);
  return matchesRatifiedGrammarTag(tagId, filterId) || matchesLegacyGrammarTag(tagId, filterId, catalogue);
}
const matchesGrammarTag = matchesBankGrammarTag;

function element(tag, options = {}) {
  return Object.assign(document.createElement(tag), options);
}

export function renderCitation(node, text) {
  const {author, work, reference} = authorityOfText(text);
  const anonymousWork = author.kind === 'anonymous-work' && work &&
    author.label.localeCompare('Anónimo — ' + work, 'es', {sensitivity:'base'}) === 0;
  const name = anonymousWork ? 'Anónimo' : author.label;
  node.classList.add('bank-citation');
  node.replaceChildren();
  for (const [part, value] of [
    ['author', author.kind === 'uncredited' ? null : name],
    ['work', work], ['locator', reference]
  ]) {
    if (!value) continue;
    if (node.childElementCount) node.append(' · ');
    node.append(element(part === 'work' ? 'cite' : 'span', {
      className: 'citation-' + part, textContent: value
    }));
  }
}

export function bankGrammarChip(id, label, catalogue, filters) {
  const chip = element(filters ? 'button' : 'span', { className: 'grammar-chip', textContent: label });
  if (filters) {
    chip.type = 'button';
    chip.classList.add('study-tag');
    chip.setAttribute('aria-label','Filtrar por etiqueta «'+label+'»');
    chip.setAttribute('aria-pressed',String(filters.isActive(id)));
    chip.onclick = () => filters.toggleTag(id);
  }
  chip.dataset.group = GRAMMAR_GROUP_IDS.find(group => matchesGrammarTag(id, group, catalogue)) ?? 'custom';
  return chip;
}

export function createInfinitiveAssignment(setTag) {
  const group = element('fieldset', { className: 'atl-infinitive-filters' });
  group.append(element('legend', { textContent: 'Infinitivo' }));
  const select = (label, values) => {
    const control = element('select');
    control.setAttribute('aria-label', label);
    control.append(...values.map(value => new Option(value, value)));
    return control;
  };
  const tense = select('Tiempo del infinitivo', infinitiveTenses);
  const voice = select('Voz del infinitivo', infinitiveVoices);
  const add = element('button', { type: 'button', className: 'hbtn', textContent: 'Añadir infinitivo' });
  add.addEventListener('click', () => setTag('gram.inf.' + tense.value + '.' + voice.value, true));
  group.append(tense, voice, add);
  return group;
}

export function createBankFilters(texts, catalogue, state, onChange, { showPending = true, collapseFamilies = false,
  membersFor = text => [text] } = {}) {
  const work = element('select');
  work.setAttribute('aria-label', 'Filtrar textos por obra');
  const compare = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare;
  const works = [...new Set(texts.flatMap(text => membersFor(text).map(item => authorityOfText(item).work)).filter(Boolean))].sort(compare);
  work.append(new Option('Todas las obras', ''));
  for (const title of works) work.append(new Option(title, title));
  if (state.work && !works.includes(state.work)) work.append(new Option(state.work, state.work));
  work.value = state.work;
  work.addEventListener('change', onChange);
  const reference = element('input', { type: 'text', value: state.reference, placeholder: 'Libro, capítulo o cita' });
  reference.setAttribute('aria-label', 'Filtrar textos por referencia');
  reference.addEventListener('input', onChange);
  const origin = element('select');
  origin.setAttribute('aria-label', 'Filtrar textos por procedencia');
  origin.append(new Option('Todas', ''), new Option('Textos propios', 'own'),
    new Option('Biblioteca latina', 'library'), new Option('Sin procedencia registrada', 'unknown'));
  origin.value = state.origin;
  origin.addEventListener('change', onChange);
  const course = element('select');
  course.setAttribute('aria-label', 'Filtrar textos por curso');
  course.append(new Option('Todos los cursos', ''), new Option('1.º Bachillerato', '1bach'),
    new Option('2.º Bachillerato', '2bach'), new Option('Sin curso asignado', 'unassigned'));
  course.value = ['1bach', '2bach', 'unassigned'].includes(state.course) ? state.course : '';
  course.addEventListener('change', onChange);
  const usage = element('select');
  usage.setAttribute('aria-label', 'Filtrar textos por uso');
  usage.append(new Option('Cualquier uso', ''), new Option('Solo usados', 'used'), new Option('Ocultar usados', 'unused'));
  usage.value = state.usage;
  usage.addEventListener('change', onChange);

  const exam = element('input', { type: 'checkbox', checked: state.exam });
  const examLabel = element('label', { className: 'atl-tag-option' });
  examLabel.append(exam, ' Solo Selectividad');
  const excludeExam = element('input', { type: 'checkbox', checked: Boolean(state.excludeExam) && !state.exam });
  const excludeExamLabel = element('label', { className: 'atl-tag-option' });
  excludeExamLabel.append(excludeExam, ' Excluir Selectividad');
  const examYear = element('select');
  examYear.setAttribute('aria-label', 'Filtrar por año de Selectividad');
  const examsByPassage = texts.map(text => [text, ...membersFor(text)].map(selectividadMetadata).filter(Boolean));
  const exams = examsByPassage.flat();
  const years = [...new Set([...exams.map(exam => exam.year), Number(state.examYear)].filter(Boolean))].sort((a, b) => b - a);
  examYear.append(new Option('Todos los años', ''), ...years.map(year => new Option(String(year), String(year))));
  examYear.append(new Option('Año sin indicar', unknownSelectividad));
  examYear.value = state.examYear;
  const examSession = element('select');
  examSession.setAttribute('aria-label', 'Filtrar por convocatoria de Selectividad');
  examSession.append(new Option('Todas las convocatorias', ''), new Option('Ordinaria', 'Ordinaria'),
    new Option('Extraordinaria', 'Extraordinaria'), new Option('Convocatoria sin indicar', unknownSelectividad));
  examSession.value = state.examSession ?? '';
  const examModel = element('select');
  examModel.setAttribute('aria-label', 'Filtrar por modelo de Selectividad');
  examModel.append(new Option('Todos los modelos', ''), new Option('Examen oficial', 'Examen oficial'),
    new Option('Modelo sin indicar', unknownSelectividad));
  examModel.value = state.examModel ?? '';
  const examOption = element('select');
  const options = [...new Set(exams.map(exam => exam.option).filter(Boolean))].sort(compare);
  examOption.append(new Option('Todas las opciones', ''),
    ...options.map(option => new Option('Opción ' + option, option)));
  examOption.setAttribute('aria-label', 'Filtrar por opción de Selectividad');
  examOption.value = state.examOption ?? '';
  const examProgress = element('select');
  examProgress.setAttribute('aria-label', 'Filtrar por estado de Selectividad');
  examProgress.append(new Option('Todos los estados', ''), new Option('Hechos', 'done'), new Option('Por hacer', 'todo'));
  examProgress.value = state.examProgress ?? '';
  const examCommunity = communitySelect('Todas las comunidades');
  examCommunity.setAttribute('aria-label', 'Filtrar por comunidad autónoma');
  {
    const counts = new Map();
    for (const group of examsByPassage) {
      for (const key of new Set(group.map(exam => exam.community ?? unknownSelectividad)))
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    if (counts.has(unedSelectividad)) examCommunity.append(new Option(unedSelectividad, unedSelectividad));
    examCommunity.append(new Option('Comunidad sin indicar', unknownSelectividad));
    for (const option of [...examCommunity.options].slice(1)) {
      option.label = option.textContent + ' (' + (counts.get(option.value) ?? 0) + ')';
    }
  }
  examCommunity.value = state.examCommunity;
  function setExamMode(mode) {
    exam.checked = mode === 'only';
    excludeExam.checked = mode === 'exclude';
    // Year and community refer exclusively to PAU; excluding PAU clears them.
    if (excludeExam.checked) examYear.value = examCommunity.value = examProgress.value = examSession.value = examModel.value = examOption.value = '';
    onChange();
  }
  if (excludeExam.checked) examYear.value = examCommunity.value = examProgress.value = examSession.value = examModel.value = examOption.value = '';
  exam.addEventListener('change', () => setExamMode(exam.checked ? 'only' : 'all'));
  excludeExam.addEventListener('change', () => setExamMode(excludeExam.checked ? 'exclude' : 'all'));
  for (const control of [examYear, examCommunity, examProgress, examSession, examModel, examOption]) control.addEventListener('change', () => {
    if (control.value) excludeExam.checked = false;
    onChange();
  });

  const panel = element('section', { className: 'atl-grammar-filters' });
  const mode = element('select', { id: 'atl-grammar-match' });
  mode.append(new Option('Todas las etiquetas', 'all'), new Option('Todas en el texto', 'text'), new Option('Alguna etiqueta', 'any'));
  mode.value = state.mode;
  mode.addEventListener('change', onChange);
  const modeLabel = element('label', { htmlFor: mode.id, textContent: 'Coincidencia gramatical ' });
  modeLabel.append(mode);
  const pending = element('input', { type: 'checkbox', checked: state.includePending });
  pending.addEventListener('change', onChange);
  const pendingLabel = element('label', { className: 'atl-tag-option' });
  pendingLabel.append(pending, element('span', { textContent: 'Incluir propuestas pendientes de Collatinus' }));
  const tagQuery = element('input', { type: 'search', placeholder: 'Buscar etiquetas' });
  tagQuery.setAttribute('aria-label', 'Buscar etiquetas gramaticales');
  const list = element('div', { className: 'atl-tag-groups' });
  list.setAttribute('aria-label', 'Etiquetas gramaticales');
  const selections = new Map();
  const groups = new Map();
  const facets = new Map();
  const excluded = new Set(state.tags.filter(id => id.startsWith('exclude:')).map(id => id.slice(8)));
  state.grammarOpen ??= {};
  let beforeSearch = null;
  const { options: filterOptions, preferred: preferredFilterId } = grammarFilterOptions(catalogue);
  const byFamily = new Map(filterGrammarFamilies.map(([id]) => [id, []]));
  for (const tag of filterOptions) byFamily.get(tag.family).push(tag);
  const visibleFamilies = filterGrammarFamilies.filter(([id]) => byFamily.get(id).length || id === 'infinitive');
  for (const [id, label] of visibleFamilies) {
    const section = element('details', { className: 'atl-filter-family' });
    section.dataset.family = id;
    const heading = element('summary', { className: 'atl-filter-family-heading' });
    const name = element('span', { textContent: label });
    const counter = element('span', { className: 'atl-family-count' });
    heading.append(name, counter);
    const options = element('div', { className: 'atl-filter-family-options' });
    section.append(heading, options);
    const active = state.tags.some(tag => tag.startsWith('facet:' + id + ':')) ||
      byFamily.get(id).some(tag => excluded.has(tag.id) || state.tags.some(old => preferredFilterId(old) === tag.id)) ||
      id === 'infinitive' && state.tags.some(isInfinitiveTag);
    section.open = state.grammarOpen[id] ?? (!collapseFamilies && !matchMedia('(max-width: 550px)').matches || active);
    section.addEventListener('toggle', () => {
      if (!tagQuery.value.trim() && !beforeSearch) state.grammarOpen[id] = section.open;
    });
    groups.set(id, { section, options, counter });
    list.append(section);
  }
  const countTargets = new Map();
  function countTags(available, tagsFor, verifiedSpans) {
    const criteria = read();
    const cache = new Map();
    function matches(tag, filter) {
      if (!cache.has(filter)) cache.set(filter, new Map());
      const memo = cache.get(filter);
      if (!memo.has(tag)) memo.set(tag, matchesGrammarTag(tag, filter, catalogue));
      return memo.get(tag);
    }
    const active = criteria.tags.filter(id => !id.startsWith('exclude:'));
    const restrictions = criteria.mode === 'any' ? criteria.tags.filter(id => id.startsWith('exclude:')) : criteria.tags;
    const base = { ...criteria, tags: restrictions };
    const probes = new Map();
    const taggedTexts = new Map();
    const filters = [...selections.keys()];
    for (const text of available) {
      const ids = tagsFor(text);
      let evidence;
      const spans = () => evidence ??= verifiedSpans?.(text) ?? [];
      if (restrictions.length && !matchesGrammarCriteria(text, ids, base, matches, spans)) continue;
      const candidates = new Set();
      for (const id of ids) {
        let targets = countTargets.get(id);
        if (!targets) {
          targets = filters.filter(filter => matchesGrammarTag(id, filter, catalogue));
          countTargets.set(id, targets);
        }
        for (const target of targets) candidates.add(target);
      }
      if (matchesInfinitive(ids, criteria.infTime, criteria.infVoice)) candidates.add(infinitiveId);
      for (const target of candidates) {
        if (active.length && criteria.mode === 'all' && !active.includes(target)) {
          if (!probes.has(target)) {
            const probe = { ...criteria, tags: [...active, target] };
            probes.set(target, linkedGrammarGroups(probe).some(group =>
              [...group.values()].some(options => options.includes(target))) ? probe : null);
          }
          const probe = probes.get(target);
          if (probe && !matchesGrammarCriteria(text, ids, probe, matches, spans)) continue;
        }
        if (!taggedTexts.has(target)) taggedTexts.set(target, new Set());
        taggedTexts.get(target).add(text.id);
      }
    }
    return taggedTexts;
  }
  const subgroups = [];
  for (const [family, tags] of byFamily) {
    if (!groups.has(family)) continue;
    const finiteRank = id => {
      const match = /(?:infectum|perfectum)\.(?:indicativo|subjuntivo)\.(?:activa|pasiva)/u.exec(id);
      if (!match) return 99;
      const [theme, mood, voice] = match[0].split('.');
      return Number(theme === 'perfectum') * 4 + Number(mood === 'subjuntivo') * 2 + Number(voice === 'pasiva');
    };
    tags.sort((a,b) => (family === 'finite' ? finiteRank(a.id) - finiteRank(b.id) : 0) || compare(a.label,b.label));
    const sections = grammarSections(tags, family);
    const target = groups.get(family).options;
    const axes = grammarFacets(family, tags, state.tags, () => { findTags(); onChange(); });
    if (axes) {
      facets.set(family, axes);
      target.append(axes.panel);
    }
    const picker = !axes && grammarSectionPicker(sections, filterGrammarFamilies.find(([id]) => id === family)[1], () => findTags());
    if (picker && sections[0][0] !== 'Construcción') target.append(picker);
    for (const [title, members] of sections) {
      if (title) {
        const heading = element('strong', { textContent: title, className: 'atl-grammar-heading' });
        heading.style.gridColumn = '1 / -1';
        target.append(heading);
        subgroups.push({ heading, members });
      }
      for (const tag of members) {
        const check = element('input', { type: 'checkbox', value: tag.id, checked: state.tags.some(id => preferredFilterId(id) === tag.id) });
        const row = element('div', { className: 'atl-tag-option atl-filter-choice' });
        const exclude = element('button', { type: 'button', textContent: '−', className: 'atl-exclude-tag' });
        exclude.setAttribute('aria-label', 'Excluir ' + tag.label);
        exclude.title = 'Excluir ' + tag.label;
        function syncExclusion() {
          exclude.setAttribute('aria-pressed', String(excluded.has(tag.id)));
          row.dataset.excluded = String(excluded.has(tag.id));
        }
        syncExclusion();
        exclude.addEventListener('click', () => {
          check.checked = false;
          if (!excluded.delete(tag.id)) excluded.add(tag.id);
          syncExclusion();
          onChange();
        });
        const tally = element('span', { className: 'atl-tag-text-count' });
        tally.id = 'atl-tag-count-' + tag.id;
        check.setAttribute('aria-describedby', tally.id);
        check.setAttribute('aria-label', tag.label);
        check.id = 'atl-choose-' + tag.id;
        row.append(check, element('label', { htmlFor: check.id, textContent: tag.label }), tally, exclude);
        selections.set(tag.id, { check, row, tally, family, picker, title, axes, syncExclusion, terms: grammarSearchTerms([family === 'nominal' ? '' : title, tag.label, ...tag.aliases].join(' ')) });
        check.addEventListener('change', () => { excluded.delete(tag.id); syncExclusion(); onChange(); });
        target.append(row);
      }
      if (picker && title === 'Construcción') target.append(picker);
    }
  }
  const infinitive = element('input', { type: 'checkbox', checked: state.tags.includes(infinitiveId) });
  const infinitiveLabel = element('label', { className: 'atl-tag-option' });
  infinitiveLabel.append(infinitive, element('span', { textContent: 'Forma de infinitivo' }));
  const facet = (label, values, value) => {
    const control = element('select');
    control.setAttribute('aria-label', label);
    control.append(new Option('Cualquiera', ''), ...values.map(item => new Option(item, item)));
    control.value = value ?? '';
    control.addEventListener('change', onChange);
    return control;
  };
  const infTime = facet('Tiempo del infinitivo', infinitiveTenses, state.infTime);
  const infVoice = facet('Voz del infinitivo', infinitiveVoices, state.infVoice);
  const infGroup = element('fieldset', { className: 'atl-infinitive-filters' });
  const facetLabel = (text, control) => {
    const label = element('label', { className: 'atl-infinitive-facet' });
    label.append(element('span', { textContent: text }), control);
    return label;
  };
  infGroup.append(infinitiveLabel, facetLabel('Tiempo', infTime), facetLabel('Voz', infVoice));
  groups.get('infinitive').options.prepend(infGroup);
  const disclosures = [...groups.values()].map(({section}) => section);
  function updateInfinitive() {
    infTime.disabled = infVoice.disabled = !infinitive.checked;
    if (!infinitive.checked) infTime.value = infVoice.value = '';
  }
  infinitive.addEventListener('change', () => { updateInfinitive(); onChange(); });
  updateInfinitive();
  const noTags = element('p', { className: 'muted small', textContent: 'No hay etiquetas con esa búsqueda.', hidden: true });
  list.append(noTags);
  const findTags = () => {
    const query = grammarSearchTerms(tagQuery.value);
    if (query && !beforeSearch) beforeSearch = new Map(disclosures.map(section => [section, section.open]));
    const infTerms = grammarSearchTerms('forma de infinitivo tiempo voz ' + infinitiveTenses.join(' ') + ' ' + infinitiveVoices.join(' '));
    infGroup.hidden = !grammarSearchMatches(query, infTerms);
    let found = !infGroup.hidden;
    // Prefer actual matching labels. Only expand a complete family when its
    // own name matches and there are no more specific label matches.
    const direct = [...selections.values()].some(({terms}) => grammarSearchMatches(query, terms));
    const matchedFamilies = new Set(!query || direct || !infGroup.hidden ? [] :
      filterGrammarFamilies.filter(([,label]) => grammarSearchMatches(query, grammarSearchTerms(label))).map(([id])=>id));
    for (const axes of facets.values()) axes.panel.hidden = Boolean(query);
    for (const { check, row, terms, family, picker, title, axes } of selections.values()) {
      if (picker) picker.hidden = Boolean(query);
      row.hidden = query ? !grammarSearchMatches(query, terms) && !matchedFamilies.has(family) : axes ? !axes.visible(check.value) : Boolean(picker?.value && title !== 'Construcción' && picker.value !== title);
      found ||= !row.hidden;
    }
    for (const { heading, members } of subgroups)
      heading.hidden = members.every(tag => selections.get(tag.id).row.hidden);
    for (const section of disclosures) {
      section.hidden = ![...section.querySelectorAll('.atl-filter-family-options > .atl-tag-option, .atl-infinitive-filters')].some(item => !item.hidden);
      if (query && !section.hidden) section.open = true;
      else if (!query && beforeSearch) section.open = beforeSearch.get(section) ||
        Boolean(section.querySelector('input[type="checkbox"]:checked'));
    }
    if (!query) beforeSearch = null;
    noTags.hidden = found;
  };
  tagQuery.addEventListener('input', findTags);
  const toolbar = element('div', { className: 'atl-bank-tag-controls' });
  modeLabel.className = 'atl-grammar-match-field';
  const grammarActions = element('div', { className: 'atl-grammar-actions' });
  const selectedCount = element('span', { className: 'atl-grammar-count' });
  const expand = element('button', { type: 'button', className: 'hbtn', textContent: 'Desplegar todas' });
  const collapse = element('button', { type: 'button', className: 'hbtn', textContent: 'Plegar todas' });
  const clear = element('button', { type: 'button', className: 'hbtn', textContent: 'Limpiar etiquetas' });
  expand.addEventListener('click', () => { for (const section of disclosures) if (!section.hidden) section.open = true; });
  collapse.addEventListener('click', () => { for (const section of disclosures) section.open = false; });
  clear.addEventListener('click', () => {
    clearGrammar();
    findTags();
    infinitive.checked = false;
    updateInfinitive();
    onChange();
  });
  const activeTags = element('div', { className: 'atl-active-grammar' });
  const evidenceNote = element('p', { className: 'small muted', textContent:
    'Los rasgos combinados deben aparecer en la misma construcción verificada. Para incluir coincidencias separadas o sin fragmento confirmado, elige «Todas en el texto».' });
  function clearGrammar() {
    excluded.clear();
    for (const axes of facets.values()) axes.reset();
    for (const {check, syncExclusion} of selections.values()) { check.checked = false; syncExclusion(); }
  }
  function filterLabel(id) {
    if (id.startsWith('facet:')) return facetCaption(id);
    if (id.startsWith('exclude:')) return 'Sin ' + filterLabel(id.slice(8));
    if (id === infinitiveId) return ['Infinitivo', infTime.value, infVoice.value].filter(Boolean).join(' · ');
    return selections.get(id)?.check.getAttribute('aria-label') ?? id;
  }
  function refresh(available = texts, tagsFor = bankTagIds, verifiedSpans) {
    const taggedTexts = countTags(available, tagsFor, verifiedSpans);
    for (const [id, { tally }] of selections) {
      const count = taggedTexts.get(id)?.size ?? 0;
      tally.textContent = excluded.has(id) ? 'Sin' : String(count);
      tally.setAttribute('aria-label', count + ' textos disponibles');
    }
    const selected = read().tags.length;
    selectedCount.textContent = selected ? selected + (selected === 1 ? ' etiqueta activa' : ' etiquetas activas') : 'Ninguna etiqueta activa';
    evidenceNote.hidden = !linkedGrammarGroups(read()).length;
    clear.disabled = !selected;
    activeTags.replaceChildren();
    activeTags.hidden = !selected;
    for (const id of read().tags) {
      const label = filterLabel(id);
      const remove = element('button', { type: 'button', className: 'hbtn', textContent: label + ' ×' });
      remove.setAttribute('aria-label', 'Quitar filtro ' + label);
      remove.addEventListener('click', () => toggleTag(id));
      activeTags.append(remove);
    }
    for (const [id, {section, options, counter}] of groups) {
      const controls = [...options.querySelectorAll('input[type="checkbox"]')];
      const count = controls.filter(check => check.checked || excluded.has(check.value)).length +
        Number(Boolean(facets.get(id)?.value()));
      const availableIds = new Set();
      for (const [tag, option] of selections) if (option.family === id)
        for (const textId of taggedTexts.get(tag) ?? []) availableIds.add(textId);
      if (id === 'infinitive') for (const textId of taggedTexts.get(infinitiveId) ?? []) availableIds.add(textId);
      const passages = availableIds.size;
      counter.textContent = count ? count + ' activas · ' + passages + ' textos' : passages + ' textos';
      counter.dataset.selected = String(Boolean(count));
      section.dataset.selected = String(Boolean(count));
    }
  }
  grammarActions.append(selectedCount, expand, collapse, clear);
  toolbar.append(tagQuery, modeLabel);
  if (showPending) toolbar.append(pendingLabel);
  const hint = element('p', { className: 'small muted', textContent:
    'Usa − para excluir textos con esa etiqueta. Los recuentos se ajustan a los filtros activos.' });
  panel.append(toolbar, grammarActions, activeTags, evidenceNote, hint, list);
  refresh();
  findTags();
  function read() {
    const tags = [...selections.values()].flatMap(({ check }) => check.checked ? [check.value] : []);
    if (infinitive.checked) tags.push(infinitiveId);
    for (const axes of facets.values()) if (axes.value()) tags.push(axes.value());
    for (const id of excluded) tags.push('exclude:' + id);
    return { infTime: infTime.value, infVoice: infVoice.value, work: work.value, reference: reference.value, origin: origin.value,
      course: course.value, usage: usage.value, exam: exam.checked, excludeExam: excludeExam.checked, examYear: examYear.value, examCommunity: examCommunity.value, examProgress: examProgress.value, examSession: examSession.value, examModel: examModel.value, examOption: examOption.value, mode: mode.value, tags, includePending: pending.checked };
  }
  function reset() {
    work.value = '';
    reference.value = '';
    origin.value = '';
    usage.value = '';
    course.value = '';
    exam.checked = false;
    excludeExam.checked = false;
    examYear.value = '';
    examCommunity.value = '';
    examProgress.value = examSession.value = examModel.value = examOption.value = '';
    mode.value = 'all';
    pending.checked = false;
    infinitive.checked = false;
    updateInfinitive();
    tagQuery.value = '';
    clearGrammar();
    for (const picker of list.querySelectorAll('.atl-grammar-section-picker')) picker.value = '';
    findTags();

  }
  function toggleTag(id) {
    if (id.startsWith('facet:')) {
      facets.get(id.split(':')[1])?.reset();
      findTags();
      onChange();
      return;
    }
    if (id.startsWith('exclude:')) {
      excluded.delete(id.slice(8));
      selections.get(id.slice(8))?.syncExclusion();
      onChange();
      return;
    }
    if (isInfinitiveTag(id)) {
      const [, , first, second] = id.split('.');
      const tense = infinitiveTenses.includes(first) ? first : '';
      const voice = second || (infinitiveVoices.includes(first) ? first : '');
      infinitive.checked = id === infinitiveId ? !infinitive.checked :
        !isActive(id);
      infTime.value = tense;
      infVoice.value = voice;
      updateInfinitive();
      onChange();
      return;
    }
    const control = selections.get(preferredFilterId(id))?.check;
    if (!control) return;
    if (excluded.delete(control.value)) selections.get(control.value).syncExclusion();
    control.checked = !control.checked;
    onChange();
  }
  function isActive(id) {
    if (!isInfinitiveTag(id)) return selections.get(preferredFilterId(id))?.check.checked ?? false;
    const [, , first, second] = id.split('.');
    const tense = infinitiveTenses.includes(first) ? first : '';
    const voice = second || (infinitiveVoices.includes(first) ? first : '');
    return infinitive.checked && infTime.value === tense && infVoice.value === voice;
  }
  return { panel, work, reference, origin, course, usage, examLabel, excludeExamLabel, examYear, examCommunity, examProgress, examSession, examModel, examOption, setExamMode, read, reset, toggleTag, filterLabel, isActive, refresh };
}

export function appendDuplicateCards(target, pairs, sources, { kindLabel, sourceReference, referencedIn, passage, edit,
  isProtected = text => Boolean(selectividadMetadata(text)) }) {
  const names = {
    identical: 'Textos idénticos',
    overlap: 'Fragmentos compartidos',
    citation: 'Misma referencia bibliográfica'
  };
  const groups = new Map();
  for (const pair of pairs) {
    const first = sources.get(pair.firstId);
    const second = sources.get(pair.secondId);
    if (!first || !second) continue;
    if (!groups.has(pair.kind)) groups.set(pair.kind, new Map());
    const matches = groups.get(pair.kind);
    for (const [text, other] of [[first, second], [second, first]]) {
      if (!matches.has(text.id)) matches.set(text.id, []);
      matches.get(text.id).push({ other, pair });
    }
  }

  for (const [type, matches] of groups) {
    const section = element('details', { className: 'atl-duplicate-group', open: true });
    const summary = element('summary');
    summary.append(element('h3', { textContent: names[type] }));
    section.append(summary);
    const cards = new Map();
    const grid = element('div', { className: 'atl-duplicate-grid' });
    for (const [id, related] of matches) {
      const text = sources.get(id);
      const card = element('article', { className: 'atl-duplicate-card' });
      const details = element('details');
      const heading = element('summary');
      const excerpt = latinPreview(text.latin).replace(/\s+/gu, ' ').trim();
      heading.append(
        element('strong', { textContent: text.title }),
        element('span', { className: 'muted', textContent: sourceReference(text) }),
        element('i', { className: 'atl-duplicate-excerpt', lang: 'la', textContent: excerpt.length > 145 ? excerpt.slice(0, 145) + '…' : excerpt })
      );
      details.append(heading);
      cards.set(id, details);
      const navigation = element('div', { className: 'atl-duplicate-next' });
      for (const { other } of related) {
        const next = element('button', { type: 'button', className: 'hbtn', textContent: 'Siguiente · ' + other.title });
        next.addEventListener('click', () => {
          const destination = cards.get(other.id);
          details.open = false;
          destination.open = true;
          destination.querySelector('summary').focus();
        });
        navigation.append(next);
      }
      const opened = element('div', { className: 'atl-duplicate-opened' });
      opened.append(element('p', { className: 'cuaderno-duplicate-latin', lang: 'la', textContent: latinPreview(text.latin) }), navigation);
      details.append(opened);
      const comparisons = element('div', { className: 'atl-duplicate-comparisons' });
      for (const { other, pair } of related) {
        const comparison = element('details', { className: 'cuaderno-duplicate-result' });
        comparison.append(
          element('summary', { textContent: 'Comparar con «' + other.title + '»' }),
          element('p', { className: 'small muted', textContent: sourceReference(other) }),
          element('p', { className: 'small muted', textContent: pair.kind === 'citation' ? kindLabel[pair.kind] : pair.sharedWords + ' palabras compartidas' }),
          passage(text, pair.excerpt, pair.kind !== 'citation'),
          passage(other, pair.excerpt, pair.kind !== 'citation')
        );
        comparisons.append(comparison);
      }
      opened.append(comparisons);
      const button = element('button', { type: 'button', className: 'hbtn', textContent: isProtected(text) ? 'Consultar ficha' : 'Editar ficha' });
      button.setAttribute('aria-label', (isProtected(text) ? 'Consultar «' : 'Editar «') + text.title + '»');
      button.addEventListener('click', () => edit(text));
      const footer = element('div', { className: 'atl-duplicate-card-footer' });
      footer.append(element('span', { className: 'small muted', textContent: 'Cuadernos · ' + referencedIn(text.id) }), button);
      card.append(details, footer);
      grid.append(card);
    }
    section.append(grid);
    target.append(section);
  }
}

export function pauSessionsDisclosure(members, choose, chosen) {
  const details = element('details', { className: 'atl-pau-sessions' });
  details.append(element('summary', { textContent: 'Convocatorias (' + members.length + ')' }));
  const list = element('ul');
  for (const witness of members) {
    const item = element('li');
    const title = element('strong', { textContent: witness.title });
    const source = element('span', { textContent: selectividadLabel(witness) });
    if (choose) {
      const button = element('button', { type: 'button', className: 'hbtn' });
      button.dataset.sourceId = witness.id;
      if (chosen) button.setAttribute('aria-pressed', String(chosen.id === witness.id));
      button.append(title, source);
      button.addEventListener('click', () => choose(witness, button));
      item.append(button);
    } else item.append(title, source);
    list.append(item);
  }
  details.append(list);
  return details;
}

export function openBankReader(options) {
  const { texts, selected, catalogue, modal, edit, tag, remove, usage, readOnly = false, pendingTags, automaticFor = () => [], difficultyFor, isProtected, onClose, onError, consultLatin, useExam, useNotebook, membersFor = text => [text], constructions, teacherNote, verifiedSpans } = options;
  let index = texts.findIndex(text => text.id === selected.id);
  if (index < 0) return;
  const content = element('div', { className: 'atl-bank-reader' });
  const tools = element('nav', { className: 'atl-reader-nav' });
  tools.setAttribute('aria-label', 'Navegar por los resultados del banco');
  const position = element('span');
  const sessions = element('div');
  let witness = membersFor(texts[index])[0];
  position.setAttribute('role', 'status');
  const makeButton = (label, action) => {
    const button = element('button', { type: 'button', className: 'hbtn', textContent: label });
    button.addEventListener('click', action);
    return button;
  };
  const move = offset => {
    if (texts[index + offset]) {
      index += offset;
      witness = membersFor(texts[index])[0];
      render();
    }
  };
  const previous = makeButton('Anterior', () => move(-1));
  const next = makeButton('Siguiente', () => move(1));
  tools.append(previous, position, next);
  const title = element('h3');
  const reference = element('p', { className: 'muted' });
  const difficulty = element('p', { className: 'atl-reader-difficulty' });
  const exam = element('p', { className: 'atl-reader-exam' });
  const sourceLink = element('a', { textContent: 'Consultar el examen original', target: '_blank', rel: 'noopener noreferrer' });
  const latin = element('p', { className: 'atl-reader-latin', lang: 'la' });
  const tags = element('div', { className: 'grammar-chips atl-reader-tags' });
  const courses = element('div', { className: 'grammar-chips atl-reader-courses' });
  const tagSection = element('section', { className: 'atl-text-grammar' });
  tagSection.setAttribute('aria-label', 'Etiquetas gramaticales confirmadas');
  tagSection.append(element('h4', { textContent: 'Etiquetas gramaticales' }), tags);
  const automaticTags = element('div', { className: 'grammar-chips atl-reader-tags atl-reader-automatic' });
  const automaticSection = element('section', { className: 'atl-text-grammar' });
  automaticSection.append(element('h4', { textContent: 'Etiquetas automáticas' }), automaticTags);
  const pending = element('p', { className: 'muted' });
  const notes = element('p', { className: 'muted' });
  const privateNote = element('p', { className: 'atl-private-note' });
  const evidenceStatus = element('p', { className: 'muted small' });
  const glossary = element('details', { className: 'atl-source-vocabulary' });
  const dictionary = element('dl');
  glossary.append(element('summary', { textContent: 'Vocabulario de la ficha' }), dictionary);
  const actions = element('div', { className: 'atl-reader-actions' });
  const editCurrent = action => async () => {
    reader.close();
    try {
      await action(witness);
    } catch (error) {
      onError(error);
    }
  };
  const removeButton = makeButton('Quitar del banco', editCurrent(remove));
  const editButton = makeButton('Editar ficha', editCurrent(edit));
  const tagButton = makeButton('Etiquetar', editCurrent(tag));
  actions.append(editButton, tagButton, makeButton('Ver usos anteriores', editCurrent(usage)), removeButton);
  if (options.favoriteButton) actions.prepend(options.favoriteButton());
  if (options.useReview) actions.append(makeButton('Usar como ficha de repaso', editCurrent(options.useReview)));
  if (useExam) actions.append(makeButton('Usar como examen', editCurrent(useExam)));
  if (useNotebook) actions.append(makeButton('Usar para cuaderno', editCurrent(useNotebook)));
  if (!options.inline) content.append(tools, title, reference, exam, sessions, sourceLink, difficulty, latin, evidenceStatus, courses, tagSection, automaticSection, pending, notes, privateNote, glossary, actions);
  const {inline} = options;
  let ligatures, wordCount;
  if (inline) {
    ligatures = makeButton('Ligaduras æ/œ', () => {
      inline.preference.toggle();
      render(true);
    });
    wordCount = element('span', {className:'study-count'});
    const bar = element('div', {className:'study-bar'});
    bar.append(wordCount, courses, inline.favoriteButton(), ligatures, makeButton('Ficha completa',inline.openReader));
    const details = element('details',{className:'study-difficulty'});
    details.append(element('summary'),difficulty);
    const footer = element('div',{className:'study-bar study-uses'});
    footer.append(makeButton('Usos anteriores',editCurrent(usage)),
      makeButton('Usar en cuaderno',editCurrent(useNotebook)),makeButton('Usar en examen',editCurrent(useExam)));
    const extra = element('div',{className:'study-extra'});
    content.replaceChildren(reference,title,bar,latin,footer,tagSection,automaticSection,evidenceStatus,pending,extra);
    details.open = true;
    extra.append(details,exam,sessions,sourceLink,notes,privateNote,glossary);
    inline.body.replaceChildren(content);
  }
  const reader = inline ? {body:inline.body,close() {}} : modal('Lectura del texto', content, [{ label: 'Volver al listado' }],
    { width: 'min(760px, 96vw)', onClose });
  if (consultLatin) {
    latin.tabIndex = 0;
    bindLatinContext(latin, { longPress: Boolean(inline || options.longPress), text: () => latin.textContent, report: onError,
      academic: (range, point) => consultLatin(latin, range, point) });
  }
  const labels = new Map(catalogue.map(tag => [tag.id, tag.label]));
  function render(witnessChanged = false) {
    const text = witness;
    position.textContent = (index + 1) + ' de ' + texts.length;
    const focused = document.activeElement;
    previous.disabled = index === 0;
    next.disabled = index === texts.length - 1;
    if (focused === previous && previous.disabled) next.focus();
    if (focused === next && next.disabled) previous.focus();
    title.textContent = texts[index].title;
    if (inline) renderCitation(reference, text);
    else reference.textContent = bibliographyLabel(text);
    exam.textContent = selectividadLabel(text);
    exam.hidden = !exam.textContent;
    if (!witnessChanged) {
      const members = membersFor(texts[index]);
      sessions.replaceChildren();
      if (members.length > 1) sessions.append(pauSessionsDisclosure(members, (item, button) => {
        witness = item;
        sessions.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-pressed', 'true');
        render(true);
      }, witness));
    }
    const url = text.selectividad?.sourceUrl;
    sourceLink.hidden = typeof url !== 'string' || !/^https?:\/\//i.test(url);
    if (sourceLink.hidden) sourceLink.removeAttribute('href');
    else sourceLink.href = url;
    const assessment = difficultyFor(text);
    difficulty.textContent = (inline ? '' : 'Dificultad ' + difficultyText(assessment.level) + ' · ') +
      (assessment.manual ? 'Docente' : 'Estimada') + ' · ' + difficultyEvidence(assessment);
    if (inline) {
      title.textContent = text.title;
      reference.hidden = !reference.textContent || reference.textContent === title.textContent;
      ligatures.setAttribute('aria-pressed',String(inline.preference.ligatures));
      wordCount.textContent = inline.words + (inline.words === 1 ? ' palabra' : ' palabras');
      difficulty.previousElementSibling.textContent = 'Dificultad · ' + difficultyText(assessment.level);
    }
    const marks = [
      ...(text.editorialUnderlines?.length ? text.editorialUnderlines : text.teacherDocx?.underlines ?? [])
        .map(mark => ({ ...mark, kind: 'morph-underline' })),
      ...(text.facsimileBold ?? []).map(mark => ({ ...mark, kind: 'facsimile-bold' }))
    ];
    const evidence = constructions?.tags?.length ? grammarEvidence(text, constructions,
      (tag, id) => matchesGrammarTag(tag, id, catalogue), verifiedSpans).spans : [];
    marks.push(...evidence.map(span => ({ ...span, kind: 'verified-highlight' })));
    evidenceStatus.hidden = !constructions?.tags?.length;
    evidenceStatus.textContent = evidence.some(span => span.inferredPronoun)
      ? 'El resaltado incluye formas pronominales identificadas por reglas de forma y contexto.'
      : evidence.length ? 'Fragmentos verificados resaltados.' : 'La ficha carece de fragmentos verificados para estas construcciones.';
    latin.replaceChildren(...markedLatinRuns(text.latin, marks).map(run => {
      // Apply typography after resolving source offsets. The bank and exports retain the original.
      const display = inline?.preference.ligatures ?
        latinPreview(run.text) : run.text;
      if (!run.highlight && !run.underline && !run.roman && !run.bold) return document.createTextNode(display);
      const part = element(run.highlight ? 'mark' : run.bold ? 'strong' : run.underline ? 'u' : 'span', { textContent: display });
      if (run.roman) part.classList.add('edition-roman');
      if (run.underline && (run.bold || run.highlight)) part.style.textDecoration = 'underline';
      if (run.highlight && run.bold) part.style.fontWeight = 'bold';
      return part;
    }));
    tags.replaceChildren();
    courses.replaceChildren();
    automaticTags.replaceChildren();
    for (const course of text.courseIds ?? []) {
      const label = course === '1bach' ? '1.º Bachillerato' : '2.º Bachillerato';
      courses.append(element('span', { className: 'grammar-chip', textContent: label }));
    }
    for (const id of bankTagIds(text)) {
      if (!labels.has(id) || !bankTagAssignable(id)) continue;
      tags.append(bankGrammarChip(id, labels.get(id), catalogue, inline?.filters));
    }
    if (inline && tags.childElementCount) {
      const chips = Array.from(tags.children);
      for (const [group, caption] of Object.entries({
        'gram.oracion':'Oración', 'gram.formas':'Morfología',
        'gram.pronombres':'Pronombres', 'gram.funciones':'Funciones', custom:'Otras etiquetas'
      })) {
        const members = chips.filter(chip => chip.dataset.group === group);
        if (members.length) tags.append(element('strong',{className:'study-category',textContent:caption}), ...members);
      }
    }
    if (!tags.childElementCount) tags.append(element('span', { className: 'small muted', textContent: 'Sin etiquetas confirmadas' }));
    courses.hidden = !courses.childElementCount;
    for (const id of new Set(automaticFor(text.id))) {
      if (!bankTagIds(text).includes(id) && labels.has(id) && bankTagAssignable(id)) {
        automaticTags.append(bankGrammarChip(id, labels.get(id), catalogue));
      }
    }
    automaticSection.hidden = !automaticTags.childElementCount;
    const proposals = (pendingTags?.get(text.id) ?? []).filter(bankTagAssignable).map(id => labels.get(id)).filter(Boolean);
    pending.textContent = proposals.length ? 'Propuestas pendientes: ' + proposals.join(' · ') : '';
    pending.hidden = !proposals.length;
    notes.textContent = text.notes ?? '';
    notes.hidden = !text.notes;
    const annotation = teacherNote?.(text);
    privateNote.hidden = !annotation;
    privateNote.textContent = annotation ? 'Anotación privada · ' + annotation : '';
    const entries = sourceVocabulary(text);
    glossary.hidden = !entries.length;
    dictionary.replaceChildren(...entries.flatMap(entry => [
      element('dt', { textContent: entry.headword, lang: 'la' }),
      element('dd', { textContent: [entry.meaning, entry.note].filter(Boolean).join(' · ') })
    ]));
    editButton.hidden = tagButton.hidden = removeButton.hidden = readOnly || Boolean(selectividadMetadata(text));
    removeButton.disabled = Boolean(selectividadMetadata(text)) || isProtected(text);
    if (!witnessChanged) reader.body.scrollTop = 0;
  }
  if (inline) { render(); return; }
  reader.el.addEventListener('keydown', event => {
    if (sessions.contains(event.target) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  });
  render();
  (next.disabled ? (previous.disabled ? reader.el.querySelector('.xbtn') : previous) : next)?.focus();
}
