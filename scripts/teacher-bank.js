import { academicYear, levels, localDate, putTeacherRecord, readTeacherRecord,
  sameCohort, searchCriteria, searchFields, teacherKey, teacherRecordsOf, withdrawTeacherRecord } from '../../../teacher-records.js';
import { choiceField, editUsage, inputField, lastExamOptions } from '../../shared/teacher-forms.js';
import { findTextUses, indexTextUses, isNotebookUse, loadUsageIndex, usageList } from '../../shared/text-usage.js';

const sessionKey = 'atl-v1:bank-session';
export function restoreBankSession() {
  try { return JSON.parse(sessionStorage.getItem(sessionKey)) ?? {}; }
  catch { return {}; }
}
export function saveBankSession(states, positions, section) {
  try {
    sessionStorage.setItem(sessionKey, JSON.stringify({
      section,
      states: Object.fromEntries(Object.entries(states).map(([id, value]) => [id, {
        ...searchCriteria(value), view: value.view, visible: [...value.visible]
      }])),
      positions: [...positions]
    }));
  } catch { /* The in-memory navigation state remains available. */ }
}

const node = (type, text) => Object.assign(document.createElement(type), text ? { textContent: text } : {});
const button = (text, click) => {
  const item = node('button', text);
  item.type = 'button';
  item.className = 'hbtn';
  item.addEventListener('click', click);
  return item;
};
function checkField(text, checked) {
  const input = node('input');
  input.type = 'checkbox';
  input.checked = checked;
  const label = node('label');
  label.className = 'atl-tag-option atl-teacher-check';
  label.append(input, node('span', text));
  return { label, input };
}

export function teacherFilters(state, update) {
  const minWords = inputField('Mínimo de palabras', state.minWords, 'number');
  const maxWords = inputField('Máximo de palabras', state.maxWords, 'number');
  for (const { input } of [minWords, maxWords]) { input.min = '0'; input.step = '1'; }
  const favorites = checkField('Solo favoritos', state.favorites);
  const reservedOnly = checkField('Solo reservas activas', state.reservedOnly);
  const highlight = checkField('Resaltar construcciones verificadas en la lectura', state.highlight);
  const prepare = checkField('Preparar examen', state.prepare);
  const prepareYear = inputField('Curso académico', state.prepareYear || academicYear());
  prepareYear.input.placeholder = 'AAAA-AAAA';
  const prepareLevel = choiceField('Nivel educativo', levels, state.prepareLevel || lastExamOptions().level, 'Selecciona un nivel');
  const excludeNotebooks = checkField('Excluir textos de cuadernos', state.excludeNotebooks);
  const excludeExams = checkField('Excluir textos de exámenes', state.excludeExams);
  const excludeUnknown = checkField('Excluir también usos con datos académicos desconocidos', state.excludeUnknown);
  const controls = { minWords, maxWords, favorites, reservedOnly, highlight, prepare, prepareYear, prepareLevel,
    excludeNotebooks, excludeExams, excludeUnknown };
  const scope = node('div');
  scope.className = 'atl-bank-more-fields';
  scope.append(prepareYear.label, prepareLevel.label, excludeNotebooks.label, excludeExams.label, excludeUnknown.label);
  const preparation = node('div');
  preparation.className = 'atl-exam-preparation';
  preparation.append(prepare.label, scope);
  function refresh() { scope.hidden = !prepare.input.checked; }
  for (const { input } of Object.values(controls)) input.addEventListener('change', () => { refresh(); update(); });
  refresh();
  return {
    main: [minWords.label, maxWords.label, favorites.label, reservedOnly.label],
    highlight: highlight.label,
    exam: preparation,
    controls,
    read: () => Object.fromEntries(Object.entries(controls).map(([key, { input }]) =>
      [key, input.type === 'checkbox' ? input.checked : input.value])),
    reset() {
      for (const [key, { input }] of Object.entries(controls)) {
        if (input.type === 'checkbox') input.checked = searchFields[key];
        else input.value = searchFields[key];
      }
      prepareYear.input.value = academicYear();
      refresh();
    }
  };
}

export function savedSearches({ section, state, load, report }) {
  const panel = node('details');
  panel.className = 'atl-advanced-section';
  panel.append(node('summary', 'Búsquedas guardadas'));
  const content = node('div');
  content.className = 'atl-bank-more-fields';
  const select = node('select');
  select.setAttribute('aria-label', 'Búsqueda guardada');
  const use = button('Recuperar', () => {
    const row = readTeacherRecord(select.value);
    if (row) load(row.criteria);
  });
  const remove = button('Eliminar búsqueda', () => {
    const row = readTeacherRecord(select.value);
    if (row && window.confirm('¿Eliminar la búsqueda «' + row.title + '»?')) {
      try {
        withdrawTeacherRecord(select.value, row);
        refresh();
      } catch (error) { report(error.message); }
    }
  });
  function toggle() { use.disabled = remove.disabled = !select.value; }
  function refresh(selected = '') {
    select.replaceChildren(new Option('Selecciona una búsqueda', ''), ...teacherRecordsOf('search')
      .filter(([, row]) => row.section === section).sort((a, b) => a[1].title.localeCompare(b[1].title, 'es'))
      .map(([key, row]) => new Option(row.title, key)));
    select.value = selected;
    toggle();
  }
  select.addEventListener('change', toggle);
  const title = inputField('Nombre de la búsqueda', '');
  title.input.maxLength = 100;
  const save = button('Guardar esta búsqueda', () => {
    const name = title.input.value.trim();
    if (!name) { title.input.focus(); return; }
    try {
      const match = teacherRecordsOf('search').find(([, row]) => row.section === section && row.title === name);
      if (match && !window.confirm('¿Actualizar la búsqueda «' + name + '»?')) return;
      const key = match?.[0] ?? teacherKey('search');
      putTeacherRecord(key, { title: name, section, criteria: searchCriteria(state()) });
      refresh(key);
      title.input.value = '';
      report('Búsqueda guardada.');
    } catch (error) { report(error.message); }
  });
  content.append(select, use, remove, title.label, save);
  panel.append(content);
  refresh();
  return panel;
}

export const profileFor = text => readTeacherRecord(teacherKey('profile', text.id)) ??
  { title: text.title, favorite: false, note: '' };
export function toggleFavorite(text) {
  const profile = profileFor(text);
  putTeacherRecord(teacherKey('profile', text.id), { ...profile, title: text.title, favorite: !profile.favorite });
}
export function wordCount(latin) {
  return latin.match(/[\p{L}\p{M}\p{N}]+/gu)?.length ?? 0;
}
export function effectiveUsage({ document, possible }) {
  return !possible && (document.type === 'histórico' || document.type === 'cuaderno' && document.status !== 'draft' ||
    document.type === 'examen' && document.status === 'held');
}

export function excludeForExam(matches, scope, notebooks, exams, excludeUnknown = true) {
  return matches.some(({ document }) => {
    const eligible = document.type === 'examen' ? exams && (document.status === 'held' || !document.status && excludeUnknown)
      : notebooks && (document.type === 'histórico' || document.type === 'cuaderno' && document.status !== 'draft');
    if (!eligible) return false;
    if (sameCohort(scope, document)) return true;
    return excludeUnknown && (!document.year || !document.level) &&
      (!document.year || document.year === scope.year) && (!document.level || document.level === scope.level);
  });
}

export function activeReservationIndex() {
  const entries = teacherRecordsOf('reservation').filter(([, row]) => !row.endedAt)
    .map(([key, row]) => ({ ...row, document: { key, title: row.title, type: 'reserva' } }));
  return indexTextUses(entries, { variants: false });
}

export function changeReservation(text, reservations) {
  if (!reservations.length) {
    putTeacherRecord(teacherKey('reservation'), { title: text.title, latin: text.latin, sourceId: text.id,
      sourceVersion: text.updatedAt, recordedAt: new Date().toISOString() });
    return;
  }
  if (reservations.length > 1) throw Error('Hay varias reservas coincidentes. Finalízalas individualmente desde el historial.');
  const key = reservations[0].document.key;
  const row = readTeacherRecord(key);
  if (row && !row.endedAt) putTeacherRecord(key, { ...row, endedAt: new Date().toISOString() });
}

export function usageIndicators(text, matches, reservations, open) {
  const documents = new Set(), realizations = new Set(), reviews = new Set();
  for (const { document: doc, possible } of matches) {
    if (possible || doc.editor === 'examinator' && doc.status === 'draft') continue;
    if (isNotebookUse({ document: doc })) {
      (doc.purpose === 'repaso' ? reviews : documents).add(JSON.stringify([doc.type, doc.purpose === 'repaso' ? doc.key ?? doc.id : doc.id]));
    } else if (doc.type === 'examen' && doc.status === 'held') realizations.add(doc.key ?? doc.id);
  }
  const favorite = profileFor(text).favorite;
  return [
    favorite && ['★', 'Favorito'],
    reservations.length > 0 && ['⚑', 'Reserva activa'],
    documents.size > 0 && [documents.size + ' C', documents.size + (documents.size === 1 ? ' cuaderno' : ' cuadernos')],
    reviews.size > 0 && [reviews.size + ' R', reviews.size === 1 ? '1 texto de repaso' : reviews.size + ' textos de repaso'],
    realizations.size > 0 && [realizations.size + ' E', realizations.size === 1 ? '1 examen realizado' : realizations.size + ' exámenes realizados']
  ].filter(Boolean).map(([compact, label]) => {
    const indicator = button(compact, open);
    indicator.className = 'tbtn sm atl-usage-indicator';
    indicator.title = label;
    indicator.setAttribute('aria-label', label + ' · Ver historial');
    return indicator;
  });
}

export function compareLastUse(first, second) {
  const last = uses => uses.filter(effectiveUsage).reduce((latest, { document }) => {
    const date = document.date || document.recordedAt || '';
    return latest === null || date > latest ? date : latest;
  }, null);
  const a = last(first), b = last(second);
  return Number(a !== null) - Number(b !== null) || (b ?? '').localeCompare(a ?? '');
}

export function showTeacherHistory({ text, matches, modal, open, updated, report, register, registerReview }) {
  const panel = node('div');
  panel.className = 'atl-teacher-history';
  const profile = profileFor(text);
  const note = node('textarea');
  note.rows = 3;
  note.maxLength = 20000;
  note.value = profile.note;
  let originalNote = profile.note;
  const noteLabel = node('label', 'Anotación privada');
  noteLabel.append(note);
  panel.append(noteLabel, button('Guardar anotación', () => {
    try {
      const current = profileFor(text);
      if (current.note !== originalNote && current.note !== note.value)
        throw Error('La anotación cambió en otra pestaña. Abre de nuevo el historial para revisar los cambios.');
      putTeacherRecord(teacherKey('profile', text.id), { ...current, title: text.title, note: note.value });
      originalNote = note.value;
      updated();
      report('Anotación guardada.');
    } catch (error) { report(error.message); }
  }));
  function manage(doc) {
    const previous = readTeacherRecord(doc.key);
    if (!previous) { report('El registro ya no está disponible.'); return; }
    if (doc.type === 'reserva') {
      if (!previous.endedAt) {
        if (!window.confirm('¿Finalizar esta reserva para volver a ofrecer el pasaje en los cuadernos?')) return;
        putTeacherRecord(doc.key, { ...previous, endedAt: new Date().toISOString() });
      } else {
        if (!window.confirm('¿Eliminar esta reserva del historial?')) return;
        try { withdrawTeacherRecord(doc.key, previous); }
        catch (error) { report(error.message); return; }
      }
      reader.close();
      updated(true);
      return;
    }
    reader.close();
    editUsage({ modal, key: doc.key, record: previous, exam: doc.type === 'examen', remove: true,
      onSaved: () => updated(true) });
  }
  const list = usageList(matches, (document, placement) => {
    reader.close();
    open(document, placement);
  }, { manage });
  panel.append(list, button('Registrar uso en examen', () => { reader.close(); register(); }));
  if (registerReview) panel.append(button('Registrar uso en repaso', () => { reader.close(); registerReview(); }));
  if (!matches.some(({ document }) => document.type === 'reserva' && !document.endedAt)) {
    panel.append(button('Reservar para examen', () => {
      try {
        changeReservation(text, activeReservationIndex()(text));
        reader.close();
        updated(true);
      } catch (error) { report(error.message); }
    }));
  }
  const reader = modal('Usos de «' + text.title + '»', panel, [{ label: 'Cerrar' }]);
}

export async function registerBankExam(text, aliases, modal, saved, report) {
  try {
    const matches = findTextUses(await loadUsageIndex(), text, undefined, aliases).filter(isNotebookUse);
    let warning;
    if (matches.length) {
      warning = node('div');
      warning.setAttribute('role', 'status');
      warning.append(node('p', 'Este pasaje coincide con textos de cuadernos. Revisa las coincidencias antes de guardar.'));
      const list = node('ul');
      for (const { document, kind, position } of matches)
        list.append(node('li', kind + ' · ' + document.title + (position ? ' · texto ' + position : '')));
      warning.append(list);
    }
    const key = teacherKey('exam');
    editUsage({ modal, key, warning, onSaved: () => { saved(); report('Registro docente guardado.'); },
      record: { ...lastExamOptions(), year: academicYear(), title: text.title,
        documentId: crypto.randomUUID(), recordedAt: new Date().toISOString(), status: 'held', date: localDate(),
        passages: [{ latin: text.latin, sourceId: text.id, sourceVersion: text.updatedAt }] } });
  } catch (error) { report('No se pudo consultar el historial académico. ' + error.message); }
}

// A review is an actual study use, not an examination or a created notebook.
export function registerBankReview(text, modal, saved, report) {
  const { level = '', evaluation = '' } = lastExamOptions();
  return editUsage({ modal, key: teacherKey('notebook'), exam: false,
    onSaved: () => { saved(); report('Uso en repaso registrado.'); },
    record: { year: academicYear(), level, evaluation, title: text.title, purpose: 'repaso',
      documentId: crypto.randomUUID(), recordedAt: new Date().toISOString(), status: 'delivered', date: localDate(),
      passages: [{ latin: text.latin, sourceId: text.id, sourceVersion: text.updatedAt }] } });
}

export function teacherUsageIndex(entries) {
  return indexTextUses(entries.filter(({ document }) => document.type !== 'reserva'));
}
