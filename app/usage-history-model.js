import { academicYear, examStatuses, levels, evaluations, localDate, notebookStatuses, yearKey, examPassages } from './teacher-records.js';

// Compare the actual ordered text of each position, not the mutable bank
// revision, orthographic normalization or the document's current title.
export const passageSignature = passages => JSON.stringify(passages.map(p => [p.position ?? null, p.latin]));
export const documentPassageSignature = passages => JSON.stringify(passages.map(p =>
  [p.position ?? null, p.latin, p.sourceId ?? null, p.sourceVersion ?? null]));
// Select the precise passages recorded by the teacher, including literature
// when present. A standalone primary text has no position in legacy records.
export function examRegistrationChoices(passages) {
  const hasA=passages.some(p=>!p.position||p.position==='Texto A');
  const hasB=passages.some(p=>p.position==='Texto B');
  const hasLiterature=passages.some(p=>p.position==='Literatura');
  if(passages.length<=1)return [['both',passages[0]?.position||'Texto']];
  return [['both',hasLiterature?'Todos los pasajes':'Textos A y B'],
    ...(hasA?[['a','Solo texto A']]:[]),...(hasB?[['b','Solo texto B']]:[]),
    ...(hasLiterature?[['literature','Solo literatura']]:[])];
}
export function examRegistrationPassages(passages,selection) {
  if(!examRegistrationChoices(passages).some(([id])=>id===selection))
    throw Error('Selecciona los pasajes que realmente has utilizado.');
  return selection==='both'?passages.slice():passages.filter(p=>selection==='a'?
    !p.position||p.position==='Texto A':selection==='b'?p.position==='Texto B':p.position==='Literatura');
}
// Only exact passage and provenance evidence from the same document can
// determine a state. Neither a saved file nor a realization of B implies A.
export function examPassageStates(passages,records,documentId) {
  const states=new Map();
  // The unlabelled single text in a legacy exam is its primary A, not B.
  const stateKey=p=>documentPassageSignature([{...p,position:p.position||'Texto A'}]);
  if(documentId)for(const [key,row] of records) {
    if(row.documentId!==documentId)continue;
    const exam=key.startsWith('atl-v1:docente:exam:');
    const review=key.startsWith('atl-v1:docente:notebook:')&&row.editor==='examinator';
    const rank=exam&&row.status==='held'||review&&['delivered','archived'].includes(row.status)?2:
      exam&&row.status==='prepared'?1:0;
    if(rank)for(const p of row.passages) {
      const signature=stateKey(p);
      states.set(signature,Math.max(rank,states.get(signature)||0));
    }
  }
  return passages.map(p=>({position:p.position||'Texto A',
    status:['unregistered','prepared','used'][states.get(stateKey(p))||0]}));
}
// A delivery must match the selected, ordered academic passages exactly.
// It may contain additional options that were not declared used.
export function matchesExamDelivery(snapshot,record) {
  if(!snapshot||!record?.deliveryRevision||snapshot.atlArchiveId!==record.documentId||
    snapshot.atlArchiveRevision!==record.deliveryRevision||!record.passages?.length)return false;
  const signatures=examPassages(snapshot).map(p=>documentPassageSignature([p]));
  let last=-1;
  for(const p of record.passages){
    last=signatures.indexOf(documentPassageSignature([p]),last+1);
    if(last===-1)return false;
  }
  return true;
}
export const useMode = (key, record) => key.startsWith('atl-v1:docente:exam:')
  ? record.type === 'final' ? 'final' : 'partial' : record.purpose === 'repaso' ? 'review' : 'notebook';
export const historyKinds = [['partial', 'Examen parcial'], ['final', 'Examen final'], ['review', 'Ficha de repaso'], ['notebook', 'Cuaderno']];
export const historyStates = [['held', 'Realizado'], ['prepared', 'Preparado'], ['delivered', 'Entregado'],
  ['archived', 'Archivado'], ['unregistered', 'Sin registro docente']];
export const historyStatusFilters = [['pending', 'Pendientes'], ['used', 'Utilizados'], ...historyStates];
export const isHistoryUse = row => ['held', 'delivered', 'archived'].includes(row.status);
export const isHistoryPending = row => row.status==='unregistered'||row.status==='prepared'&&!row.fulfilledPreparation;
// Preparation is fulfilled only by later explicit realizations in the same
// document, academic scope and examination type. Preserve the preparation
// record itself; do not infer fulfillment from a title, an archive or a use
// in another course. A/B can be fulfilled independently.
const preparationScope = row => JSON.stringify([row.documentId,row.type,row.year,row.level,row.evaluation,row.group||'']);
const preparationPassage = p => documentPassageSignature([{...p,position:p.position||'Texto A'}]);
export function fulfilledPreparationKeys(records) {
  const realizations=new Map(),fulfilled=new Set();
  for(const [key,row] of records) {
    if(!key.startsWith('atl-v1:docente:exam:')||row.status!=='held'||!row.documentId)continue;
    const scope=preparationScope(row);
    if(!realizations.has(scope))realizations.set(scope,[]);
    realizations.get(scope).push(row);
  }
  for(const [key,row] of records) {
    if(!key.startsWith('atl-v1:docente:exam:')||row.status!=='prepared'||!row.documentId||!row.passages.length)continue;
    const covered=new Set();
    for(const held of realizations.get(preparationScope(row))??[]) {
      if(Date.parse(held.recordedAt)<Date.parse(row.recordedAt))continue;
      if(row.date&&held.date&&held.date<row.date)continue;
      for(const passage of held.passages)covered.add(preparationPassage(passage));
    }
    if(row.passages.every(passage=>covered.has(preparationPassage(passage))))fulfilled.add(key);
  }
  return fulfilled;
}
export const statesForMode = mode => ['review', 'notebook'].includes(mode) ? notebookStatuses.slice(1) : examStatuses;
export const labelOf = (choices, id) => choices.find(([key]) => key === id)?.[1] ?? '';
export const historyKindLabel = row => row.mode === 'unknown' ? 'Examen (tipo sin registrar)' : labelOf(historyKinds, row.mode);

// Ephemeral view state only. It never grants authority to modify a record.
export const historySessionKey = 'atl-v1:history-session';
export function normalizeHistorySession(input) {
  const value = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const filters = value.filters && typeof value.filters === 'object' ? value.filters : {};
  const choice = (key, values, fallback = '') => values.includes(filters[key]) ? filters[key] : fallback;
  const text = (value, max) => typeof value === 'string' ? value.slice(0,max) : '';
  const position = value.position && typeof value.position === 'object' ? value.position : {};
  const finite = (value,min,max) => Number.isFinite(value) ? Math.min(max,Math.max(min,value)) : 0;
  const identity = text(position.identity,1024);
  return {
    filters:{
      query:text(filters.query,1000),
      mode:choice('mode',['','exam',...historyKinds.map(([id])=>id)]),
      status:choice('status',['',...historyStatusFilters.map(([id])=>id)]),
      year:text(filters.year,20),
      ...(text(filters.group,40) && {group:text(filters.group,40)}),
      level:choice('level',['','unknown',...levels.map(([id])=>id)]),
      evaluation:choice('evaluation',['','unknown',...evaluations.map(([id])=>id)]),
      order:choice('order',['newest','oldest','title'],'newest')
    },
    view:['list','records'].includes(value.view) ? value.view : 'cards',
    advanced:value.advanced === true,
    // Preserve explicitly expanded pages within a bounded initial render.
    limit:Number.isSafeInteger(value.limit) ? Math.max(40,Math.min(1000,value.limit)) : 40,
    opened:Array.isArray(value.opened) ? [...new Set(value.opened.filter(id=>typeof id==='string' && id.length<=1024))].slice(0,256) : [],
    position:{scroll:finite(position.scroll,0,100000000), identity, offset:finite(position.offset,-10000000,10000000)}
  };
}

export function historyRows(records, archives) {
  const archiveById = new Map(archives.map(row => [row.id, row]));
  const fulfilled=fulfilledPreparationKeys(records);
  const rows = records.flatMap(([key, record]) => {
    if (!key.startsWith('atl-v1:docente:exam:') &&
        !(key.startsWith('atl-v1:docente:notebook:') && (record.purpose === 'repaso' || record.passages.length))) return [];
    const mode = useMode(key, record);
    return [{ key, record, mode, status: record.status,
      ...(fulfilled.has(key)&&{fulfilledPreparation:true}),
      group:record.group || '', title: record.title, passages: record.passages, year: record.year, level: record.level,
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
    if (filters.group && row.group !== filters.group) return false;
    if (filters.mode && !(filters.mode === 'exam' ? ['partial', 'final', 'unknown'].includes(row.mode) : row.mode === filters.mode)) return false;
    if (filters.status && !(filters.status === 'pending' ? isHistoryPending(row) :
      filters.status === 'used' ? isHistoryUse(row) : row.status === filters.status)) return false;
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

// A document is a view over the exact stored records, not a new academic
// record. Never group by a title, Latin text, or a guessed relationship.
// Legacy reviews with a local exam archive belong to that same document;
// independent Cuadernos retain their own namespace and cards.
export function groupHistoryDocuments(rows) {
  const groups = new Map();
  for (const row of rows) {
    const isExamDocument = row.mode !== 'notebook' &&
      (row.mode !== 'review' || row.archive || row.record?.editor === 'examinator');
    const key = isExamDocument && row.documentId
      ? JSON.stringify(['examinator',row.documentId])
      : JSON.stringify(['record',row.key ?? row.documentId]);
    if (!groups.has(key)) groups.set(key,{...row,documentKey:key,members:[]});
    groups.get(key).members.push(row);
  }
  return [...groups.values()];
}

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
  if (fields.group !== undefined) {
    if (fields.group.trim()) base.group = fields.group.trim();
    else delete base.group;
  }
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

export function teachingSummary(rows, sourceFor) {
  const groups = new Map();
  for (const row of rows.filter(isHistoryUse)) {
    const name = [row.year || 'Sin curso', labelOf(levels,row.level)||'Sin nivel', row.group || 'Sin grupo'].join(' · ');
    if (!groups.has(name)) groups.set(name,new Map());
    const authors = groups.get(name);
    row.passages.forEach((passage,index)=>{
      const {author,title}=sourceFor(row,passage,index);
      if(!authors.has(author))authors.set(author,new Set());
      authors.get(author).add(title || passage.latin.slice(0,75));
    });
  }
  return groups;
}
