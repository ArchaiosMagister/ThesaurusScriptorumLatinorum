import { localTeacherRecords, notebookScope, sameCohort, levels, evaluations, examStatuses, examTypes, notebookStatuses } from '../../teacher-records.js';
import { IndexedDbCorpusRepository } from '../cuaderno-integrado/storage/indexeddb-corpus-repository.js';
import { WorkspaceRepository } from '../cuaderno-integrado/storage/workspace-repository.js';
import { findPossibleDuplicates, normalizedLatinKey } from '../cuaderno-integrado/core/text-duplicates.js';
import { notebookTexts } from '../cuaderno-integrado/core/editor-operations.js';

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function examArchive(mode, operation) {
  const request = indexedDB.open('atl-v1:exam-archive', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('exams', { keyPath: 'id' });
  const database = await requestResult(request);
  try {
    const tx = database.transaction('exams', mode);
    const completion = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    const result = requestResult(operation(tx.objectStore('exams')));
    const [value] = await Promise.all([result, completion]);
    return value;
  } finally {
    database.close();
  }
}

export function recordExam(id, title, snapshot) {
  return examArchive('readwrite', store => store.put({ id, title, snapshot }));
}

export async function savedExam(id) {
  const record = await examArchive('readonly', store => store.get(id));
  return record?.usageOnly ? undefined : record?.snapshot;
}

export async function loadUsageIndex() {
  const [editions, historical, exams] = await Promise.all([
    new WorkspaceRepository().listEditions(),
    new IndexedDbCorpusRepository().load(),
    examArchive('readonly', store => store.getAll())
  ]);
  const entries = [];
  const records = localTeacherRecords();
  const liveNotebooks = new Set(editions.map(({ edition }) => edition.id));
  const explicitExams = new Set();
  for (const [key, record] of records) {
    const kind = key.split(':')[2];
    if (kind !== 'exam' && kind !== 'notebook' && kind !== 'reservation') continue;
    if (kind === 'exam') explicitExams.add(record.documentId);
    const { passages, latin, sourceId, sourceVersion, ...metadata } = record;
    const document = { ...metadata, typeOfExam: record.type, key, id: record.documentId ?? key,
      usageOnly: kind !== 'notebook' || !liveNotebooks.has(record.documentId),
      type: kind === 'exam' ? 'examen' : kind === 'notebook' ? 'cuaderno' : 'reserva' };
    for (const item of kind === 'reservation' ? [{ latin, sourceId, sourceVersion }] : passages)
      push(document, item.latin, item.sourceId, item.position, null, item.sourceVersion);
  }
  const captured = new Set(entries.filter(entry => entry.document.type === 'cuaderno').map(entry =>
    JSON.stringify([entry.document.id, entry.sourceId, entry.latin])));
  function push(document, latin, sourceId, position, placementId, sourceVersion) {
    if (!latin?.trim()) return;
    entries.push({ document, sourceId, position, placementId, latin, sourceVersion });
  }
  for (const { edition } of editions) {
    if (edition.id === 'ed.seleccion-textos') continue;
    for (const [index, placement] of edition.placements.entries()) {
      if (captured.has(JSON.stringify([edition.id, placement.source.sourceId || undefined, placement.text.latin]))) continue;
      push({ type: 'cuaderno', id: edition.id, title: edition.title, ...notebookScope(edition),
        status: edition.academicStatus, recordedAt: edition.academicStatus ? edition.updatedAt : '' }, placement.text.latin,
        placement.source.sourceId, index + 1, placement.id);
    }
  }
  const converted = new Set(editions.map(item => item.edition.legacyNotebookId));
  for (const book of historical.corpus.notebooks) {
    if (converted.has(book.id)) continue;
    for (const [index, text] of notebookTexts(historical.corpus, book).entries()) {
      push({ type: 'histórico', id: book.id, title: book.title }, text?.latin, text?.id, index + 1, null, text?.updatedAt);
    }
  }
  for (const { id, title, snapshot: saved, usage, usageOnly, syncSuppressed } of exams) {
    if (syncSuppressed || explicitExams.has(id)) continue;
    const snapshot = usage ?? saved;
    const document = { type: 'examen', id, title, usageOnly };
    push(document, snapshot.texto, snapshot.atlBankSource?.id, null, null,
      snapshot.atlBankSource?.updatedAt);
    if (snapshot.literatura?.texto) {
      push(document, snapshot.literatura.texto, null, 'Literatura', null);
    }
  }
  return entries;
}

export function findTextUses(entries, text, excludeExam, aliases = []) {
  const sources = new Map([text, ...aliases].filter(item => item.id).map(item => [item.id,item]));
  const candidates = entries.filter(entry => !excludeExam || entry.document.type !== 'examen' ||
    entry.document.id !== excludeExam || entry.document.status === 'held');
  const input = { latin: text.latin, author: null, work: null, reference: null };
  // No bibliographic fields are passed to the detector: a citation alone is not evidence of use.
  const hits = findPossibleDuplicates(candidates.map((entry, index) => ({
    id: String(index), title: entry.document.title, latin: entry.latin,
    source: { author: null, work: null, reference: null }
  })), input, undefined, candidates.length);
  const byIndex = new Map(hits.map(hit => [Number(hit.textId), hit]));
  return candidates.flatMap((entry, index) => {
    const hit = byIndex.get(index);
    const linkedSource = sources.get(entry.sourceId);
    const linked = Boolean(linkedSource);
    if (!linked && !hit) return [];
    const kind = hit?.kind === 'identical' ? 'Coincidencia exacta'
      : hit?.kind === 'overlap' ? 'Coincidencia parcial' : 'Misma ficha · versión distinta';
    const differentRevision = linked && Boolean(entry.sourceVersion && linkedSource.updatedAt && entry.sourceVersion !== linkedSource.updatedAt);
    return [{ ...entry, kind, linked, differentRevision }];
  }).sort((a, b) => Number(b.linked) - Number(a.linked) ||
    Number(b.kind === 'Coincidencia exacta') - Number(a.kind === 'Coincidencia exacta'));
}

// A significant overlap always contains a shared window of eight words.
export function indexTextUses(entries) {
  const sources = new Map(), exact = new Map(), windows = new Map();
  function add(map, key, entry) {
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(entry);
  }
  function shingles(key) {
    const words = key.split(' ');
    return new Set(words.slice(7).map((_, index) => words.slice(index, index + 8).join(' ')));
  }
  for (const entry of entries) {
    const key = normalizedLatinKey(entry.latin);
    add(exact, key, entry);
    add(sources, entry.sourceId, entry);
    for (const window of shingles(key)) add(windows, window, entry);
  }
  return (text, aliases = []) => {
    const key = normalizedLatinKey(text.latin);
    const candidates = new Set(exact.get(key));
    for (const item of [text, ...aliases])
      for (const entry of sources.get(item.id) ?? []) candidates.add(entry);
    for (const window of shingles(key))
      for (const entry of windows.get(window) ?? []) candidates.add(entry);
    return findTextUses([...candidates], text, undefined, aliases);
  };
}

export function reservationMatcher() {
  const entries = localTeacherRecords().flatMap(([key, row]) => key.startsWith('atl-v1:docente:reservation:') && !row.endedAt
    ? [{ latin: row.latin, sourceId: row.sourceId, document: { type: 'reserva', title: row.title, key } }] : []);
  if (!entries.length) return () => false;
  const matches = indexTextUses(entries);
  return (text, aliases) => matches(text, aliases).length > 0;
}

export function sortUsage(matches, scope) {
  const rank = ({ document: doc }) => Number(sameCohort(scope, doc)) * (doc.type === 'cuaderno' ? 2 : 1);
  return [...matches].sort((a, b) => rank(b) - rank(a));
}

const labelFor = (choices, id) => choices.find(([key]) => key === id)?.[1];
export function usageDetails(doc) {
  if (doc.type === 'reserva') return doc.endedAt ? 'Reserva finalizada' : 'Reserva activa';
  const exam = doc.type === 'examen';
  return [labelFor(exam ? examStatuses : notebookStatuses, doc.status) ??
    (exam ? 'Realización sin registrar' : 'Estado sin especificar'),
    doc.year, labelFor(levels, doc.level),
    doc.evaluation && labelFor(evaluations, doc.evaluation) + ' evaluación',
    exam && labelFor(examTypes, doc.typeOfExam),
    doc.date].filter(Boolean).join(' · ');
}

export function recordedSourceIds(texts, entries) {
  const matches = indexTextUses(entries.filter(entry => entry.document.type !== 'reserva'));
  return new Set(texts.filter(text => matches(text).length).map(text => text.id));
}

export function usageList(matches, onOpen, { scope, manage } = {}) {
  const body = document.createElement('div');
  if (!matches.length) {
    body.textContent = 'No se han encontrado coincidencias en los documentos guardados en esta aplicación.';
    return body;
  }
  const list = document.createElement('ul');
  for (const match of sortUsage(matches, scope)) {
    const row = document.createElement('li');
    const { document: doc, position } = match;
    const version = match.differentRevision && match.kind !== 'Misma ficha · versión distinta' ? ' · revisión anterior de la ficha' : '';
    const label = match.kind + ' · ' + doc.type + ' «' + doc.title + '»' + version +
      (typeof position === 'number' ? ' · texto ' + position : position ? ' · ' + position : '');
    const cohort = sameCohort(scope, doc) && doc.type !== 'examen' ? ' · Mismo curso académico y nivel' : '';
    row.append(label + ' · ' + usageDetails(doc) + cohort);
    if (doc.key && manage) {
      const action = document.createElement('button');
      action.className = 'tbtn';
      action.type = 'button';
      action.textContent = doc.type === 'reserva' && !doc.endedAt ? 'Finalizar reserva' : 'Gestionar registro';
      action.addEventListener('click', () => manage(doc));
      row.append(' ', action);
    }
    if (doc.usageOnly) {
      list.append(row);
      continue;
    }
    const button = document.createElement('button');
    button.className = 'tbtn';
    button.type = 'button';
    button.textContent = doc.type === 'histórico' ? 'Leer cuaderno histórico' : 'Abrir ' + doc.type;
    button.addEventListener('click', () => onOpen(doc, doc.type === 'histórico' ? position : match.placementId));
    row.append(' ', button);
    list.append(row);
  }
  body.append(list);
  return body;
}
