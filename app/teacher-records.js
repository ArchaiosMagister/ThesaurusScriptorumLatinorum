import { extractNotebookLexicalUses, portableLexicalUses, validateLexicalUses } from './lexical-history-model.js';
import { validateExamFormatProfile } from './exam-format-model.js';
import { isBankCollectionKey, validateBankCollection } from './bank-collections-model.js';

export const levels = [
  ['latin-4eso', 'Latín 4.º ESO'],
  ['latin-i', 'Latín I'],
  ['latin-ii', 'Latín II']
];
export const evaluations = [['1', 'Primera'], ['2', 'Segunda'], ['3', 'Tercera']];
export const notebookStatuses = [['draft', 'En preparación'], ['delivered', 'Entregado'], ['archived', 'Archivado']];
export const examStatuses = [['prepared', 'Preparado'], ['held', 'Realizado']];
export const examTypes = [['partial', 'Parcial'], ['final', 'Final']];
export const academicYear = (date = new Date()) => {
  const start = date.getFullYear() - Number(date.getMonth() < 8);
  return start + '-' + (start + 1);
};
// Calendar day in the teacher's local timezone, not UTC.
export const localDate = (date = new Date()) => [date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
export const yearKey = value => String(value ?? '').trim().replace(/\s*[-–/]\s*/u, '-');
export function levelKey(value) {
  const key = String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const aliases = {
    'latin-4eso': 'latin-4eso', 'latin 4.º eso': 'latin-4eso',
    'latin-i': 'latin-i', 'latin i': 'latin-i', '1bach': 'latin-i', '1.º de bachillerato': 'latin-i',
    'latin-ii': 'latin-ii', 'latin ii': 'latin-ii', '2bach': 'latin-ii', '2.º de bachillerato': 'latin-ii'
  };
  return Object.hasOwn(aliases, key) ? aliases[key] : '';
}
export const validYear = value => typeof value === 'string' && /^\d{4}-\d{4}$/u.test(value) && Number(value.slice(5)) === Number(value.slice(0, 4)) + 1;
export const sameCohort = (left, right) => Boolean(left?.year && left?.level &&
  yearKey(left.year) === yearKey(right?.year) && left.level === right?.level);

const prefix = 'atl-v1:docente:';
export const isTeacherKey = key => typeof key === 'string' &&
  /^atl-v1:docente:(?:profile|reservation|exam|notebook|search|format|collection):[^\s]{1,400}$/u.test(key);
const bounded = (value, limit) => typeof value === 'string' && value.length <= limit;
const has = (choices, value) => choices.some(([id]) => id === value);
const date = value => bounded(value, 10) && /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const passage = row => bounded(row?.latin, 250000) && Boolean(row.latin.trim()) &&
  (row.sourceId === undefined || bounded(row.sourceId, 400)) &&
  (row.sourceVersion === undefined || bounded(row.sourceVersion, 100)) &&
  (row.bibliography === undefined || row.bibliography && typeof row.bibliography === 'object' && !Array.isArray(row.bibliography) &&
    ['title', 'author', 'work', 'reference'].every(field => row.bibliography[field] === undefined || bounded(row.bibliography[field], 500))) &&
  (row.position === undefined || ['Texto A', 'Texto B', 'Literatura'].includes(row.position) || Number.isSafeInteger(row.position));
const snapshot = row => Array.isArray(row.passages) && row.passages.length <= 2048 && row.passages.every(passage);
export const searchFields = {
  query: '', author: 'all', sort: 'author-asc', difficulty: '', work: '', reference: '', origin: '', course: '',
  usage: '', exam: false, excludeExam: false, examYear: '', examCommunity: '', examProgress: '', examSession: '',
  examModel: '', examOption: '', mode: 'all', tags: [], includePending: false, infTime: '', infVoice: '',
  literaryForm: '', minWords: '', maxWords: '', favorites: false, collection: '', highlight: false, prepare: false,
  prepareYear: '', prepareLevel: '', excludeNotebooks: true, excludeExams: true,
  excludeUnknown: true, reservedOnly: false
};
export const searchCriteria = state => Object.fromEntries(Object.keys(searchFields).map(key => {
  const value = state[key] ?? searchFields[key];
  return [key, typeof value === 'string' ? value.slice(0, 1000) : value];
}));
export function validateTeacherRow(key, row) {
  if (!isTeacherKey(key) || !row || typeof row !== 'object' || Array.isArray(row) || !bounded(row.title, 500)) throw Error('Registro docente inválido.');
  const kind = key.split(':')[2];
  if(row.lexicalUses!==undefined&&(!['exam','notebook'].includes(kind)||!validateLexicalUses(row.lexicalUses)))throw Error('Registro léxico inválido.');
  // Optional link to a complete local revision. The academic passages
  // themselves remain portable even when this local copy is unavailable.
  if(row.deliveryRevision!==undefined&&(
      !(kind==='exam'||kind==='notebook'&&row.editor==='examinator')||
      typeof row.deliveryRevision!=='string'||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(row.deliveryRevision)))
    throw Error('Referencia de entrega de examen inválida.');
  const stamp = bounded(row.recordedAt, 30) && Number.isFinite(Date.parse(row.recordedAt));
  const scope = (row.group === undefined || bounded(row.group,40)) && (row.year === '' || validYear(row.year)) && (row.level === '' || has(levels, row.level)) &&
    (row.evaluation === '' || has(evaluations, row.evaluation));
  const valid = {
    profile: () => typeof row.favorite === 'boolean' && bounded(row.note, 20000),
    format: () => Boolean(validateExamFormatProfile(row)),
    collection: () => Boolean(validateBankCollection(row)),
    reservation: () => stamp && passage(row) && (row.endedAt === undefined ||
      (bounded(row.endedAt, 30) && Number.isFinite(Date.parse(row.endedAt)))),
    exam: () => stamp && scope && validYear(row.year) && has(levels, row.level) && has(evaluations, row.evaluation) &&
      has(examStatuses, row.status) && has(examTypes, row.type) && (row.date === '' || date(row.date)) &&
      bounded(row.documentId, 400) && snapshot(row) && row.passages.length > 0,
    notebook: () => stamp && scope && has(notebookStatuses.slice(1), row.status) &&
      (row.purpose === undefined || row.purpose === 'repaso') &&
      (row.date === undefined || row.date === '' || date(row.date)) &&
      (row.editor === undefined || row.purpose === 'repaso' && row.editor === 'examinator') &&
      bounded(row.documentId, 400) && snapshot(row),
    search: () => row.title.trim() && ['general', 'exams', 'supplements'].includes(row.section) &&
      row.criteria && typeof row.criteria === 'object' && !Array.isArray(row.criteria) && Object.entries(row.criteria).every(([name, value]) => Object.hasOwn(searchFields, name) &&
        (Array.isArray(searchFields[name]) ? Array.isArray(value) && value.length <= 1000 && value.every(id => bounded(id, 400))
          : name === 'collection' ? value === '' || isBankCollectionKey(value)
          : typeof searchFields[name] === 'string' ? bounded(value, 1000) : typeof value === 'boolean'))
  }[kind]();
  if (!valid) throw Error('Registro docente inválido: ' + row.title);
  return row;
}
// Browsing can continue with the valid records, while synchronization and
// duplicate checks retain the strict reader. Do not silently drop damaged
// bytes from an authoritative Dropbox snapshot.
export function inspectTeacherRecords(storage = localStorage) {
  const records = [], invalid = [];
  for (const key of Object.keys(storage).filter(isTeacherKey).sort()) {
    const raw = storage.getItem(key);
    if (raw === null) continue;
    try { records.push([key, validateTeacherRow(key, JSON.parse(raw))]); }
    catch (error) { invalid.push({ key, raw, message: error.message }); }
  }
  return { records, invalid };
}
// Explicit repair: preserve the exact bytes before replacing a damaged row.
export async function repairTeacherRecord(damaged, replacement, preserve, storage = localStorage) {
  const { key, raw } = damaged;
  if (!isTeacherKey(key) || typeof raw !== 'string' || typeof replacement !== 'string')
    throw Error('Datos de recuperación inválidos.');
  const checked = JSON.stringify(validateTeacherRow(key, JSON.parse(replacement)));
  const assertCurrent = () => {
    if (storage.getItem(key) !== raw)
      throw Error('El registro cambió en otra ventana. Vuelve a abrir el historial.');
  };
  assertCurrent();
  let damagedStill = false;
  try { validateTeacherRow(key, JSON.parse(raw)); } catch { damagedStill = true; }
  if (!damagedStill) throw Error('El registro ya es válido; utiliza la edición habitual.');
  const recovery = await preserve({ key, raw });
  if (typeof recovery !== 'string' || !recovery) throw Error('No se pudo verificar el original de recuperación.');
  assertCurrent();
  storage.setItem(key, checked);
  if (storage.getItem(key) !== checked)
    throw Error('El registro volvió a cambiar. El original se conserva en recuperación (' + recovery + ').');
  return recovery;
}
export function localTeacherRecords(storage = localStorage) {
  const { records, invalid } = inspectTeacherRecords(storage);
  if (invalid.length) throw Error('Hay ' + invalid.length +
    ' registros docentes dañados. Consulta Historial y descarga sus datos antes de resolverlos. No se ha modificado ningún registro.');
  return records;
}
export function teacherKey(kind, id = crypto.randomUUID()) {
  return prefix + kind + ':' + encodeURIComponent(id);
}
export function assertTeacherRecord(key, expected) {
  if (JSON.stringify(readTeacherRecord(key)) !== JSON.stringify(expected))
    throw Error('El registro cambió en otra pestaña. Vuelve a abrirlo antes de guardar.');
}
export const teacherWithdrawalPrefix = 'atl-v1:docente-retirado:';
export const isTeacherWithdrawalKey = key => typeof key === 'string' && key.startsWith(teacherWithdrawalPrefix) &&
  isTeacherKey(key.slice(teacherWithdrawalPrefix.length));

export function withdrawTeacherRecord(key, expected, storage = localStorage) {
  const marker = teacherWithdrawalPrefix + key;
  if (!isTeacherKey(key) || !expected) throw Error('No se puede identificar el registro que se quiere retirar.');
  const raw = storage.getItem(key);
  if (!raw || JSON.stringify(validateTeacherRow(key, JSON.parse(raw))) !== JSON.stringify(expected))
    throw Error('El registro cambió en otra ventana. Vuelve a abrir el historial.');
  storage.setItem(marker, raw);
  if (storage.getItem(key) !== raw) {
    if (storage.getItem(marker) === raw) storage.removeItem(marker);
    throw Error('El registro cambió en otra ventana. Vuelve a abrir el historial.');
  }
  storage.removeItem(key);
}

export function pendingTeacherWithdrawals(storage = localStorage) {
  return Object.keys(storage).filter(key => key.startsWith(teacherWithdrawalPrefix)).flatMap(marker => {
    const key = marker.slice(teacherWithdrawalPrefix.length);
    const raw = storage.getItem(marker);
    return raw !== null && storage.getItem(key) === null ? [[key, validateTeacherRow(key, JSON.parse(raw))]] : [];
  });
}

export function clearTeacherWithdrawals(published, storage = localStorage) {
  for (const id of published) storage.removeItem(teacherWithdrawalPrefix + id);
}

export function putTeacherRecord(key, row) {
  const value = JSON.stringify(validateTeacherRow(key, row));
  try { localStorage.setItem(key, value); }
  catch (error) {
    if (error.name !== 'QuotaExceededError') throw error;
    throw new Error('No hay espacio para guardar el registro docente. Los registros anteriores se conservan.', { cause: error });
  }
}
export function readTeacherRecord(key) {
  const value = localStorage.getItem(key);
  return value === null ? null : validateTeacherRow(key, JSON.parse(value));
}
export const teacherRecordsOf = kind => Object.keys(localStorage)
  .filter(key => key.startsWith(prefix + kind + ':') && isTeacherKey(key)).sort()
  .flatMap(key => { const row = readTeacherRecord(key); return row ? [[key, row]] : []; });
export function notebookScope(edition) {
  const year = yearKey(edition.academicYear);
  return { year: validYear(year) ? year : '', level: levelKey(edition.notebookCourse), evaluation: edition.academicEvaluation ?? '' };
}
export function notebookPassages(edition) {
  return edition.placements.flatMap((placement, index) => placement.text.latin.trim()
    ? [{ latin: placement.text.latin, ...(placement.source.sourceId && { sourceId: placement.source.sourceId }), position: index + 1 }]
    : []);
}
export function examPassages(exam) {
  return [
    ...[exam, exam.textoB].flatMap((passage, index) => passage?.texto?.trim() ? [{
      latin: passage.texto,
      ...(exam.textoB && { position: index ? 'Texto B' : 'Texto A' }),
      ...(passage.atlBankSource?.id && { sourceId: passage.atlBankSource.id }),
      ...(passage.atlBankSource?.updatedAt && { sourceVersion: passage.atlBankSource.updatedAt })
    }] : []),
    ...(exam.literatura?.texto?.trim() ? [{ latin: exam.literatura.texto, position: 'Literatura' }] : [])
  ];
}

// Keep the passages of a delivery immutable when correcting its metadata.
export function planNotebookDelivery(next, records, newDelivery, timestamp, group) {
  if (!['delivered', 'archived'].includes(next.academicStatus)) return null;
  const previous = records.filter(([, row]) => row.documentId === next.id)
    .sort((a, b) => b[1].recordedAt.localeCompare(a[1].recordedAt) || a[0].localeCompare(b[0]))[0];
  const metadata = { ...notebookScope(next), ...(group && {group}), status: next.academicStatus, title: next.title };
  const passages = notebookPassages(next);
  const lexicalUses = portableLexicalUses(extractNotebookLexicalUses(next));
  const differentDelivery = previous && (group && group !== previous[1].group || JSON.stringify(passages) !== JSON.stringify(previous[1].passages) ||
    JSON.stringify(lexicalUses) !== JSON.stringify(previous[1].lexicalUses) ||
    ['year', 'level', 'evaluation'].some(field => metadata[field] !== previous[1][field]));
  if (!previous || newDelivery && differentDelivery) {
    return [teacherKey('notebook'), {
      ...metadata, documentId: next.id, recordedAt: timestamp, passages, ...(lexicalUses!==undefined&&{lexicalUses})
    }];
  }
  const [key, record] = previous;
  const corrected = { ...record, ...metadata };
  return JSON.stringify(corrected) === JSON.stringify(record) ? null : [key, corrected];
}
