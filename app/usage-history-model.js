import { academicYear, examStatuses, levels, evaluations, localDate, notebookStatuses, yearKey } from './teacher-records.js';

// Compare the actual ordered text of each position, not the mutable bank
// revision, orthographic normalization or the document's current title.
export const passageSignature = passages => JSON.stringify(passages.map(p => [p.position ?? null, p.latin]));
export const documentPassageSignature = passages => JSON.stringify(passages.map(p =>
  [p.position ?? null, p.latin, p.sourceId ?? null, p.sourceVersion ?? null]));
export const useMode = (key, record) => key.startsWith('atl-v1:docente:exam:')
  ? record.type === 'final' ? 'final' : 'partial' : record.purpose === 'repaso' ? 'review' : 'notebook';
export const historyKinds = [['partial', 'Examen parcial'], ['final', 'Examen final'], ['review', 'Ficha de repaso'], ['notebook', 'Cuaderno']];
export const historyStates = [['held', 'Realizado'], ['prepared', 'Preparado'], ['delivered', 'Entregado'],
  ['archived', 'Archivado'], ['unregistered', 'Sin registro docente']];
export const statesForMode = mode => ['review', 'notebook'].includes(mode) ? notebookStatuses.slice(1) : examStatuses;
export const labelOf = (choices, id) => choices.find(([key]) => key === id)?.[1] ?? '';
export const historyKindLabel = row => row.mode === 'unknown' ? 'Examen (tipo sin registrar)' : labelOf(historyKinds, row.mode);

export function historyRows(records, archives) {
  const archiveById = new Map(archives.map(row => [row.id, row]));
  const rows = records.flatMap(([key, record]) => {
    if (!key.startsWith('atl-v1:docente:exam:') &&
        !(key.startsWith('atl-v1:docente:notebook:') && (record.purpose === 'repaso' || record.passages.length))) return [];
    const mode = useMode(key, record);
    return [{ key, record, mode, status: record.status,
      title: record.title, passages: record.passages, year: record.year, level: record.level,
      evaluation: record.evaluation, date: record.date, recordedAt: record.recordedAt,
      documentId: record.documentId, archive: mode === 'notebook' ? undefined : archiveById.get(record.documentId) }];
  });
  const captured = new Set(rows.filter(row => row.mode !== 'notebook').map(row =>
    JSON.stringify([row.documentId, passageSignature(row.passages)])));
  for (const archive of archives) {
    if (captured.has(JSON.stringify([archive.id, passageSignature(archive.passages)]))) continue;
    rows.push({ archive, documentId: archive.id, title: archive.title, passages: archive.passages,
      mode: archive.mode === 'repaso' ? 'review' : archive.mode === 'final' ? 'final' :
        archive.mode === 'parcial' ? 'partial' : 'unknown',
      status: 'unregistered' });
  }
  return rows;
}

const fold = value => String(value ?? '').toLowerCase().replace(/æ/g, 'ae').replace(/œ/g, 'oe')
  .normalize('NFD').replace(/\p{M}/gu, '');
const titleCollator = new Intl.Collator('es', { sensitivity: 'base' });
const historySearchText = (row, titles) => fold([row.title, historyKindLabel(row), labelOf(historyStates, row.status),
  row.year, labelOf(levels, row.level), labelOf(evaluations, row.evaluation), row.date,
  ...row.passages.flatMap((p, index) => [p.latin, p.sourceId, titles.get(p.sourceId),
    p.bibliography?.title, p.bibliography?.author, row.bibliography?.[index]?.title, row.bibliography?.[index]?.author])].join(' '));

export function filterHistoryRows(rows, filters = {}, titles = new Map()) {
  return filterRows(rows, filters, row => historySearchText(row, titles));
}

export function createHistoryFilter(rows, titles = new Map()) {
  // Keep the index local to one loaded snapshot and bound the retained text.
  const index = new WeakMap();
  let remaining = 4 * 1024 * 1024;
  return (filters = {}) => filterRows(rows, filters, row => {
    const indexed = index.get(row);
    if (indexed !== undefined) return indexed;
    const value = historySearchText(row, titles);
    if (value.length <= remaining) {
      index.set(row, value);
      remaining -= value.length;
    }
    return value;
  });
}

function filterRows(rows, filters, searchText) {
  const terms = fold(filters.query).trim().split(/\s+/u).filter(Boolean);
  return rows.filter(row => {
    if (filters.mode && !(filters.mode === 'exam' ? ['partial', 'final', 'unknown'].includes(row.mode) : row.mode === filters.mode)) return false;
    if (filters.status && row.status !== filters.status) return false;
    for (const field of ['year', 'level', 'evaluation']) if (filters[field] &&
        (filters[field] === 'unknown' ? Boolean(row[field]) : row[field] !== filters[field])) return false;
    if (!terms.length) return true;
    const search = searchText(row);
    return terms.every(term => search.includes(term));
  }).sort((a, b) => {
    if (filters.order === 'title') return titleCollator.compare(a.title, b.title);
    const dateA = historyDay(a), dateB = historyDay(b);
    // Records with unknown dates are never guessed; keep them at the end.
    if (!dateA || !dateB) return Number(!dateA) - Number(!dateB);
    const chronology = dateA.localeCompare(dateB) || (a.recordedAt ?? '').localeCompare(b.recordedAt ?? '');
    return filters.order === 'oldest' ? chronology : -chronology;
  });
}

export const historyDay = row => row.date || (row.recordedAt ? localDate(new Date(row.recordedAt)) : '');

export function groupHistoryMonths(rows, order) {
  const months = new Map();
  for (const row of rows) {
    const month = historyDay(row).slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(row);
  }
  return [...months].sort(([a], [b]) => Number(!a) - Number(!b) ||
    (order === 'oldest' ? a.localeCompare(b) : b.localeCompare(a)));
}

export function historyUseCounts(rows, keyOf) {
  const counts = new Map();
  for (const row of rows) {
    if (!['held', 'delivered', 'archived'].includes(row.status)) continue;
    for (const key of new Set(row.passages.map(keyOf))) {
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

export function historyRecord(row, fields, recordedAt = new Date().toISOString()) {
  if (!historyKinds.some(([mode]) => mode === fields.mode) ||
      (row.mode === 'notebook') !== (fields.mode === 'notebook')) throw Error('Tipo de uso inválido.');
  const title = fields.title.trim();
  if (!title) throw Error('Indica un título para el registro.');
  const { type: oldType, purpose: oldPurpose, editor: oldEditor, ...original } = row.record ?? {};
  const base = { ...original, title, year: yearKey(fields.year), level: fields.level, evaluation: fields.evaluation,
    documentId: row.documentId, recordedAt: row.record?.recordedAt ?? recordedAt,
    passages: structuredClone(row.passages), status: fields.status, date: fields.date };
  if (fields.mode === 'review' || fields.mode === 'notebook') {
    return { kind: 'notebook', record: { ...base, ...(fields.mode === 'review' && { purpose: 'repaso',
      ...(row.archive || row.record?.editor === 'examinator' ? { editor: 'examinator' } : {}) }) } };
  }
  return { kind: 'exam', record: { ...base, type: fields.mode,
    ...(row.archive || oldEditor === 'examinator' ? { editor: 'examinator' } : {}) } };
}

export function historyDefaults(row) {
  const mode = row.mode === 'unknown' ? 'partial' : row.mode;
  return { mode, title: row.title, year: row.year ?? academicYear(), level: row.level ?? '',
    evaluation: row.evaluation ?? '', date: row.date ?? '',
    status: row.status === 'unregistered' ? mode === 'review' ? 'delivered' : 'prepared' : row.status };
}
