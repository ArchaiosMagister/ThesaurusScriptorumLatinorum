import { academicYear, levels, putTeacherRecord, readTeacherRecord,
  sameCohort, searchCriteria, searchFields, teacherKey, teacherRecordsOf } from '../../../teacher-records.js';
import { choiceField, editUsage, inputField, lastExamOptions } from '../../shared/teacher-forms.js';
import { indexTextUses, usageList } from '../../shared/text-usage.js';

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
  const highlight = checkField('Resaltar construcciones verificadas en la lectura', state.highlight);
  const prepare = checkField('Preparar examen', state.prepare);
  const prepareYear = inputField('Curso académico', state.prepareYear || academicYear());
  prepareYear.input.placeholder = 'AAAA-AAAA';
  const prepareLevel = choiceField('Nivel educativo', levels, state.prepareLevel || lastExamOptions().level, 'Selecciona un nivel');
  const excludeNotebooks = checkField('Excluir textos de cuadernos', state.excludeNotebooks);
  const excludeExams = checkField('Excluir textos de exámenes', state.excludeExams);
  const controls = { minWords, maxWords, favorites, highlight, prepare, prepareYear, prepareLevel, excludeNotebooks, excludeExams };
  const scope = node('div');
  scope.className = 'atl-bank-more-fields';
  scope.append(prepareYear.label, prepareLevel.label, excludeNotebooks.label, excludeExams.label);
  const preparation = node('div');
  preparation.className = 'atl-exam-preparation';
  preparation.append(prepare.label, scope);
  function refresh() { scope.hidden = !prepare.input.checked; }
  for (const { input } of Object.values(controls)) input.addEventListener('change', () => { refresh(); update(); });
  refresh();
  return {
    main: [minWords.label, maxWords.label, favorites.label],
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
      localStorage.removeItem(select.value);
      refresh();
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
export function excludeForExam(matches, scope, notebooks, exams) {
  return matches.some(({ document }) => sameCohort(scope, document) &&
    (document.type === 'cuaderno' && notebooks || document.type === 'examen' && exams));
}
export function compareLastUse(first, second) {
  const last = uses => uses.reduce((latest, { document }) => {
    if (document.status === 'draft' || document.status === 'prepared') return latest;
    const date = document.date || document.recordedAt || '';
    return latest === null || date > latest ? date : latest;
  }, null);
  const a = last(first), b = last(second);
  return Number(a !== null) - Number(b !== null) || (b ?? '').localeCompare(a ?? '');
}

export function showTeacherHistory({ text, matches, modal, open, updated, report }) {
  const panel = node('div');
  panel.className = 'atl-teacher-history';
  const profile = profileFor(text);
  const note = node('textarea');
  note.rows = 3;
  note.maxLength = 20000;
  note.value = profile.note;
  const noteLabel = node('label', 'Anotación privada');
  noteLabel.append(note);
  panel.append(noteLabel, button('Guardar anotación', () => {
    try {
      putTeacherRecord(teacherKey('profile', text.id), { ...profileFor(text), title: text.title, note: note.value });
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
        localStorage.removeItem(doc.key);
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
  panel.append(list);
  if (!matches.some(({ document }) => document.type === 'reserva' && !document.endedAt)) {
    panel.append(button('Reservar para examen', () => {
      try {
        putTeacherRecord(teacherKey('reservation'), { title: text.title, latin: text.latin, sourceId: text.id,
          sourceVersion: text.updatedAt, recordedAt: new Date().toISOString() });
        reader.close();
        updated(true);
      } catch (error) { report(error.message); }
    }));
  }
  const reader = modal('Usos de «' + text.title + '»', panel, [{ label: 'Cerrar' }]);
}

export function registerBankExam(text, modal, saved) {
  const key = teacherKey('exam');
  editUsage({ modal, key, onSaved: saved, record: { ...lastExamOptions(), year: academicYear(), title: text.title,
    documentId: crypto.randomUUID(), recordedAt: new Date().toISOString(), status: 'held',
    passages: [{ latin: text.latin, sourceId: text.id, sourceVersion: text.updatedAt }] } });
}

export function teacherUsageIndex(entries) {
  return indexTextUses(entries.filter(({ document }) => document.type !== 'reserva'));
}
