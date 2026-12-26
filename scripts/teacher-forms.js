import { withWorkspaceLock } from '../../dropbox-plan.js';
import { academicYear, evaluations, examStatuses, examTypes, levels, notebookStatuses,
  assertTeacherRecord, putTeacherRecord, readTeacherRecord, withdrawTeacherRecord, yearKey } from '../../teacher-records.js';

export function choiceField(label, choices, current = '', empty = 'Sin especificar') {
  const select = document.createElement('select');
  if (empty) select.add(new Option(empty, ''));
  for (const [value, name] of choices) select.add(new Option(name, value));
  select.value = current;
  return field(label, select);
}
export function inputField(label, value, type = 'text') {
  const input = document.createElement('input');
  input.type = type;
  input.value = value ?? '';
  return field(label, input);
}
function field(name, input) {
  const label = document.createElement('label');
  label.append(document.createElement('span'), input);
  label.firstChild.textContent = name;
  return { label, input };
}

const lastExamKey = 'atl-v1:exam-academic-options';
export function lastExamOptions() {
  try { return JSON.parse(localStorage.getItem(lastExamKey)) ?? {}; }
  catch { return {}; }
}

export function rememberExamOptions(scope, type) {
  try { localStorage.setItem(lastExamKey, JSON.stringify({ ...scope, type })); }
  catch { /* The academic record has already been saved. */ }
}

export function editUsage({ modal, key, record, onSaved, canSave, exam = true, remove = false, warning, fixedType = false }) {
  const original = remove ? record : readTeacherRecord(key);
  const form = document.createElement('div');
  form.className = 'atl-notebook-metadata-form atl-teacher-usage-form';
  const title = inputField('Título del registro', record.title);
  title.input.maxLength = 500;
  const group = inputField('Grupo (opcional)',record.group || '');
  group.input.maxLength=40;
  const year = inputField('Curso académico', record.year ?? academicYear());
  year.input.maxLength = 20;
  const level = choiceField('Nivel educativo', levels, record.level);
  const evaluation = choiceField('Evaluación', evaluations, record.evaluation);
  const type = choiceField('Tipo de examen', examTypes, record.type ?? 'partial', '');
  const status = choiceField('Estado', exam ? examStatuses : notebookStatuses.slice(1), record.status, '');
  const review = !exam && record.purpose === 'repaso';
  const date = inputField(exam ? 'Fecha del examen (opcional)' : 'Fecha del repaso (opcional)', record.date, 'date');
  const error = document.createElement('p');
  error.setAttribute('role', 'alert');
  form.append(title.label, year.label, level.label, group.label, evaluation.label, status.label);
  if (exam) {
    status.input.disabled = true;
    type.input.disabled = fixedType;
    form.append(type.label, date.label);
  } else if (review) form.append(date.label);
  if (warning) form.append(warning);
  form.append(error);
  const actions = [{ label: 'Cancelar' }];
  if (remove) actions.push({ label: 'Eliminar registro', onclick: async () => {
    if (!window.confirm('¿Eliminar este registro del historial académico?')) return false;
    try {
      await withWorkspaceLock(() => withdrawTeacherRecord(key, original));
      onSaved?.();
      return true;
    } catch (issue) { error.textContent = issue.message; return false; }
  } });
  actions.push({ label: 'Guardar registro', primary: true, onclick: async () => {
    const scope = { year: yearKey(year.input.value), level: level.input.value, evaluation: evaluation.input.value };
    try {
      await withWorkspaceLock(() => {
        canSave?.();
        assertTeacherRecord(key, original);
        if (!title.input.value.trim()) throw Error('Indica un título para el registro.');
        putTeacherRecord(key, { ...record, ...scope, group:group.input.value.trim(), title: title.input.value.trim(), status: status.input.value,
          ...(exam && { type: type.input.value }), ...((exam || review) && { date: date.input.value }) });
        if (exam) rememberExamOptions(scope, type.input.value);
      });
      await onSaved?.();
      return true;
    } catch (issue) {
      error.textContent = issue.message;
      return false;
    }
  } });
  return modal(exam ? 'Registro académico de examen' : record.purpose === 'repaso' ? 'Registro académico de repaso' : 'Registro académico de cuaderno', form, actions);
}
