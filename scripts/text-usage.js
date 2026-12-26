import { inspectTeacherRecords, localTeacherRecords, examPassages, notebookScope, sameCohort, levels, evaluations, examStatuses, examTypes, notebookStatuses } from '../../teacher-records.js';
import { openLocalDatabase } from '../../recovery-history.js';
import { assertExamArchiveRevision } from '../../exam-file-validation.js';
import { archiveNextExamVersion, examVersionsForRow, visibleExamVersionCount, completedExamIds, retireExamVersions, archiveExamDelivery, deliveredExamRevision } from '../../exam-versions-model.js';
import { withWorkspaceLock } from '../../dropbox-plan.js';
import { assertNoPendingRestore } from '../../workspace-restore-journal.js';
import { IndexedDbCorpusRepository } from '../cuaderno-integrado/storage/indexeddb-corpus-repository.js';
import { WorkspaceRepository } from '../cuaderno-integrado/storage/workspace-repository.js';
import { findPossibleDuplicates, normalizedLatinKey } from '../cuaderno-integrado/core/text-duplicates.js';
import { notebookTexts } from '../cuaderno-integrado/core/editor-operations.js';
import { authorityOfText } from '../cuaderno-integrado/core/bibliographic-authority.js';

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function examArchive(mode, operation) {
  const database = await openLocalDatabase('atl-v1:exam-archive',
    db => db.createObjectStore('exams', { keyPath: 'id' }),
    'Otra ventana bloquea el historial de exámenes. Ciérrala y vuelve a intentarlo.');
  try {
    const tx = database.transaction('exams', mode);
    const completion = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error ?? Error('No se pudo consultar o guardar el historial de exámenes.'));
    });
    const result = operation(tx.objectStore('exams'));
    const [value] = await Promise.all([result instanceof Promise ? result : requestResult(result), completion]);
    return value;
  } finally {
    database.close();
  }
}

const changes = new EventTarget();
const usageChannel = typeof window !== 'undefined' && typeof BroadcastChannel === 'function'
  ? new BroadcastChannel('atl-v1:usos') : null;
usageChannel?.addEventListener('message', () => changes.dispatchEvent(new Event('change')));

export function watchUsageChanges(listener) {
  changes.addEventListener('change', listener);
  return () => changes.removeEventListener('change', listener);
}

export function notifyUsageChange() {
  changes.dispatchEvent(new Event('change'));
  usageChannel?.postMessage('change');
}

export async function recordExam(id, title, snapshot) {
  const result = await examArchive('readwrite', store => store.put({ id, title, snapshot }));
  notifyUsageChange();
  return result;
}

// Match the exact ordered passages (including B and literature) and source
// revisions, not a normalized Latin string. A Dropbox reference can differ
// from the complete local document without either being wrong.
function usageSignature(snapshot) {
  return JSON.stringify([snapshot.documento ?? null, examPassages(snapshot).map(p =>
    [p.position ?? null, p.latin, p.sourceId ?? null, p.sourceVersion ?? null])]);
}
function archiveSignature(row) {
  const reference = row.usage ?? row.snapshot;
  return JSON.stringify([row.title, usageSignature(reference), reference.atlArchiveRevision ?? null]);
}
function matchingLocalArchive(row) {
  return !row.usageOnly &&
    (!row.usage?.atlArchiveRevision || row.usage.atlArchiveRevision === row.snapshot.atlArchiveRevision) &&
    usageSignature(row.snapshot) === usageSignature(row.usage ?? row.snapshot) &&
    (!row.snapshot.titulo || row.snapshot.titulo === row.title);
}

// Read and compare the current revision in the same IndexedDB readwrite
// transaction that performs the save. Concurrent writes cannot both win.
export async function recordExamRevision(id,title,snapshot,expectedRevision) {
  const savedAt=new Date().toISOString();
  const result=await examArchive('readwrite',store=>new Promise((resolve,reject)=>{
    const read=store.get(id);
    read.onerror=()=>reject(read.error);
    read.onsuccess=()=>{
      try{
        const existing=read.result;
        assertExamArchiveRevision(existing,id,snapshot,expectedRevision);
        if(existing&&!matchingLocalArchive(existing)){
          const error=Error('La referencia de Dropbox no coincide con esta copia local.');
          error.name='ExamArchiveConflict';throw error;
        }
        requestResult(store.put(archiveNextExamVersion(existing,id,title,snapshot,savedAt))).then(resolve,reject);
      }catch(error){reject(error);}
    };
  }));
  notifyUsageChange();
  return result;
}

// Opening an existing file is not an explicit save. Never replace a complete
// archive or reactivate a withdrawn reference just because it was imported.
export async function importArchivedExam(id, title, snapshot) {
  const result = await examArchive('readwrite', store => new Promise((resolve, reject) => {
    const read = store.get(id);
    read.onerror = () => reject(read.error);
    read.onsuccess = () => {
      try {
        const existing = read.result;
        if (!existing) {
          requestResult(store.add({ id, title, snapshot })).then(() => resolve('created'), reject);
        } else if (existing.usageOnly && !existing.syncSuppressed &&
            (!existing.snapshot.atlArchiveRevision || existing.snapshot.atlArchiveRevision === snapshot.atlArchiveRevision) &&
            existing.title === title && usageSignature(existing.usage ?? existing.snapshot) === usageSignature(snapshot)) {
          // Restore a complete local copy without changing the shared reference.
          requestResult(store.put({ ...existing, usageOnly: false, usage: existing.usage ?? existing.snapshot, snapshot }))
            .then(() => resolve('hydrated'), reject);
        } else {
          resolve('preserved');
        }
      } catch (error) { reject(error); }
    };
  }));
  if (result !== 'preserved') notifyUsageChange();
  return result;
}

export async function savedExam(id, expectedSignature) {
  const record = await examArchive('readonly', store => store.get(id));
  if (!record || record.usageOnly) return undefined;
  if (expectedSignature !== undefined && (record.syncSuppressed ||
      archiveSignature(record) !== expectedSignature || !matchingLocalArchive(record))) return undefined;
  return record.snapshot;
}

// Caller holds the workspace lock during validation and registration. Capture
// never replaces an existing complete working document or remote reference.
export async function captureExamDelivery(id,title,snapshot,savedAt) {
  return examArchive('readwrite',store=>new Promise((resolve,reject)=>{
    const read=store.get(id);
    read.onerror=()=>reject(read.error);
    read.onsuccess=()=>{
      try{
        const existing=read.result;
        const next=archiveExamDelivery(existing,id,title,snapshot,savedAt);
        requestResult(store.put(next)).then(()=>resolve({current:!existing||existing.usageOnly}),reject);
      }catch(error){reject(error);}
    };
  }));
}
export async function savedExamDelivery(id,revision) {
  return deliveredExamRevision(await examArchive('readonly',store=>store.get(id)),revision);
}

export async function savedExamVersions(id) {
  return examVersionsForRow(await examArchive('readonly',store=>store.get(id)));
}
export function loadExamVersionCatalogue() {
  // Browsing is non-authoritative; damaged academic records do not prevent
  // recovering unrelated documents or hide an unverified delivery.
  const completed=completedExamIds(inspectTeacherRecords().records);
  return projectArchive(row=>{
    const count=visibleExamVersionCount(row);
    return count?{id:row.id,title:row.snapshot.titulo||row.title,count,
      completed:completed.has(row.id),withdrawn:Boolean(row.syncSuppressed)}:null;
  });
}

// Only the version catalogue changes. The complete historical snapshot,
// reduced usage projection, teacher records and withdrawal ledger are intact.
export async function retireSavedExamVersions(id,expected,index=null) {
  const result=await withWorkspaceLock(async()=>{
    await assertNoPendingRestore();
    return examArchive('readwrite',store=>new Promise((resolve,reject)=>{
      const read=store.get(id);
      read.onerror=()=>reject(read.error);
      read.onsuccess=()=>{
        try{
          const next=retireExamVersions(read.result,expected,index);
          requestResult(store.put(next)).then(resolve,reject);
        }catch(error){reject(error);}
      };
    }));
  });
  notifyUsageChange();
  return result;
}

function archivedExamUsage(row) {
  if (!row || row.syncSuppressed) return null;
  const saved = row.usage ?? row.snapshot;
  const passages = examPassages(saved);
  return passages.length ? { id: row.id, title: row.title, mode: saved.documento,
    usageOnly: Boolean(row.usageOnly), passages } : null;
}

// The central history needs the complete archive, not the per-passage
// deduplicated index used to warn about reuse.
function projectArchive(project) {
  return examArchive('readonly', store => new Promise((resolve, reject) => {
    const output = [];
    const read = store.openCursor();
    read.onerror = () => reject(read.error);
    read.onsuccess = () => {
      const cursor = read.result;
      if (!cursor) { resolve(output); return; }
      try {
        const row = project(cursor.value);
        if (row) output.push(row);
        cursor.continue();
      } catch (error) { reject(error); }
    };
  }));
}

export function loadArchivedExamUsages() {
  return projectArchive(archivedExamUsage);
}

export function loadHistoryExamDocuments() {
  return projectArchive(row => {
    const archive = archivedExamUsage(row);
    if (!archive) return null;
    const local = matchingLocalArchive(row);
    const saved = local ? row.snapshot : row.usage ?? row.snapshot;
    const references = {
      'Texto A': saved, 'Texto B': saved.textoB, Literatura: saved.literatura
    };
    const bibliography = archive.passages.map(({ position }) => {
      const source = position ? references[position] : saved;
      return { title: source?.atlBankSource?.title || (position === 'Texto B' && source?.titulo),
        author: source?.refAutor || source?.autor, work: source?.refObra || source?.obra,
        reference: source?.refCita || source?.cita };
    });
    return { archive, bibliography, font: local ? saved.fuente : '',
      related: local ? { id: row.id, type: 'examen', archiveSignature: archiveSignature(row) } : null };
  });
}

function examUseReference(row) {
  if (row.syncSuppressed) return null;
  const { id, title } = row;
  const saved = row.usage ?? row.snapshot;
  const localMatches = matchingLocalArchive(row);
  return {
    archive: { id, title, usageOnly: !localMatches, archiveSignature: archiveSignature(row),
      archiveMismatch: !row.usageOnly && !localMatches },
    mode: saved.documento, passages: examPassages(saved)
  };
}

// Withdraw the reference, not the local document. Dropbox already understands
// syncSuppressed; a remote-only row contains no complete local document.
export async function removeArchivedExamUsage(expected) {
  return examArchive('readwrite', store => new Promise((resolve, reject) => {
    const read = store.get(expected.id);
    read.onerror = () => reject(read.error);
    read.onsuccess = () => {
      try {
        const row = read.result;
        if (JSON.stringify(archivedExamUsage(row)) !== JSON.stringify(expected))
          throw Error('El archivo cambió o ya se retiró. Vuelve a abrir el historial.');
        // Schedule the write during the read event, while the IDB transaction
        // is active, including on WebKit.
        const write = store.put({ ...row, syncSuppressed: true });
        requestResult(write).then(resolve, reject);
      } catch (issue) { reject(issue); }
    };
  }));
}

export async function loadUsageSourceBibliography(ids) {
  const wanted = new Set(ids);
  if (!wanted.size) return new Map();
  const [historical, editorial] = await Promise.allSettled([
    new IndexedDbCorpusRepository().load(), new WorkspaceRepository().loadCorpus()
  ]);
  const sources = new Map();
  for (const result of [historical, editorial]) {
    if (result.status !== 'fulfilled') continue;
    for (const text of result.value.corpus.texts) {
      if (!wanted.has(text.id)) continue;
      const { author, work, reference } = authorityOfText(text);
      sources.set(text.id, { title: text.title, author: author.kind === 'uncredited' ? '' : author.label, work, reference });
    }
  }
  return sources;
}

export async function loadUsageIndex() {
  const [editions, historical, exams] = await Promise.all([
    new WorkspaceRepository().listEditions(),
    new IndexedDbCorpusRepository().load(),
    projectArchive(examUseReference)
  ]);
  const entries = [];
  const records = localTeacherRecords().sort((a, b) =>
    (b[1].recordedAt ?? '').localeCompare(a[1].recordedAt ?? ''));
  const notebookSnapshots = new Set();
  const capturedNotebooks = new Set();
  const liveNotebooks = new Set(editions.map(({ edition }) => edition.id));
  for (const [key, record] of records) {
    const kind = key.split(':')[2];
    if (kind !== 'exam' && kind !== 'notebook' && kind !== 'reservation') continue;
    if (kind === 'notebook' && record.editor !== 'examinator') {
      capturedNotebooks.add(record.documentId);
      const signature = JSON.stringify([record.documentId, record.year, record.level, record.evaluation, record.group, record.passages]);
      if (notebookSnapshots.has(signature)) continue;
      notebookSnapshots.add(signature);
    }
    const { passages, latin, sourceId, sourceVersion, ...metadata } = record;
    const document = { ...metadata, typeOfExam: record.type, key, id: record.documentId ?? key,
      usageOnly: kind !== 'notebook' || record.editor === 'examinator' || !liveNotebooks.has(record.documentId),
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
        status: capturedNotebooks.has(edition.id) ? 'draft' : edition.academicStatus,
        recordedAt: capturedNotebooks.has(edition.id) ? '' : edition.updatedAt }, placement.text.latin,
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
  const examPassageKey = (id, position, latin) => JSON.stringify([id, position ?? null, latin]);
  const recordedExams = new Set(entries.filter(entry => entry.document.type === 'examen' || entry.document.editor === 'examinator')
    .map(entry => examPassageKey(entry.document.id, entry.position, entry.latin)));
  for (const { archive, mode, passages } of exams) {
    const { id } = archive;
    const document = mode === 'repaso'
      ? { type: 'cuaderno', purpose: 'repaso', editor: 'examinator', status: 'draft', ...archive }
      : { type: 'examen', ...archive };
    for (const item of passages) {
      if (!recordedExams.has(examPassageKey(id, item.position, item.latin)))
        push(document, item.latin, item.sourceId, item.position, null, item.sourceVersion);
    }
  }
  return entries;
}

// Banded word edit distance for short editorial changes. The secure detector
// still owns orthographic equality and significant contiguous excerpts.
export function possibleTextVariant(first, second) {
  const a = first.split(' '), b = second.split(' ');
  const length = Math.min(a.length, b.length);
  const limit = Math.min(3, Math.floor(length / 6));
  if (length < 10 || Math.abs(a.length - b.length) > limit) return false;
  let previous = new Map(Array.from({ length: limit + 1 }, (_, index) => [index, index]));
  for (let i = 1; i <= a.length; i++) {
    const current = new Map();
    for (let j = Math.max(0, i - limit); j <= Math.min(b.length, i + limit); j++) {
      const cost = Math.min((previous.get(j) ?? Infinity) + 1, (current.get(j - 1) ?? Infinity) + 1,
        (previous.get(j - 1) ?? Infinity) + Number(a[i - 1] !== b[j - 1]));
      if (cost <= limit) current.set(j, cost);
    }
    if (!current.size) return false;
    previous = current;
  }
  return (previous.get(b.length) ?? Infinity) <= limit;
}

export function findTextUses(entries, text, excludeExam, aliases = [], variants = true) {
  const sources = new Map([text, ...aliases].filter(item => item.id).map(item => [item.id,item]));
  const candidates = entries.filter(({document: doc}) => !excludeExam || doc.id !== excludeExam ||
    (doc.type !== 'examen' && doc.editor !== 'examinator') || doc.status === 'held' ||
    (doc.editor === 'examinator' && ['delivered', 'archived'].includes(doc.status)));
  const input = { latin: text.latin, author: null, work: null, reference: null };
  // No bibliographic fields are passed to the detector: a citation alone is not evidence of use.
  const hits = findPossibleDuplicates(candidates.map((entry, index) => ({
    id: String(index), title: entry.document.title, latin: entry.latin,
    source: { author: null, work: null, reference: null }
  })), input, undefined, candidates.length);
  const byIndex = new Map(hits.map(hit => [Number(hit.textId), hit]));
  const query = variants ? normalizedLatinKey(text.latin) : '';
  return candidates.flatMap((entry, index) => {
    const hit = byIndex.get(index);
    const linkedSource = sources.get(entry.sourceId);
    const linked = Boolean(linkedSource);
    const possible = !linked && !hit && variants && possibleTextVariant(query, normalizedLatinKey(entry.latin));
    if (!linked && !hit && !possible) return [];
    const kind = hit?.kind === 'identical' ? 'Coincidencia exacta'
      : hit?.kind === 'overlap' ? 'Coincidencia parcial' : possible ? 'Posible variante textual' : 'Misma ficha · versión distinta';
    const differentRevision = linked && Boolean(entry.sourceVersion && linkedSource.updatedAt && entry.sourceVersion !== linkedSource.updatedAt);
    return [{ ...entry, kind, possible, linked, differentRevision }];
  }).sort((a, b) => Number(b.linked) - Number(a.linked) ||
    Number(a.possible) - Number(b.possible) ||
    Number(b.kind === 'Coincidencia exacta') - Number(a.kind === 'Coincidencia exacta'));
}

// Eight-word windows are enough for secure partial matches. Three-word
// windows also retain candidates within the bounded variant edit distance.
export function indexTextUses(entries, { variants = true } = {}) {
  // A new installation has no history: do not normalize every PAU passage
  // and construct its word windows when there cannot be a match.
  if (!entries.length) return () => [];
  const width = variants ? 3 : 8;
  const sources = new Map(), exact = new Map(), windows = new Map();
  function add(map, key, entry) {
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(entry);
  }
  function shingles(key) {
    const words = key.split(' ');
    return new Set(words.slice(width - 1).map((_, index) => words.slice(index, index + width).join(' ')));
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
    return findTextUses([...candidates], text, undefined, aliases, variants);
  };
}

export function reservationMatcher() {
  const entries = localTeacherRecords().flatMap(([key, row]) => key.startsWith('atl-v1:docente:reservation:') && !row.endedAt
    ? [{ latin: row.latin, sourceId: row.sourceId, document: { type: 'reserva', title: row.title, key } }] : []);
  if (!entries.length) return () => false;
  const matches = indexTextUses(entries, { variants: false });
  return (text, aliases) => matches(text, aliases).length > 0;
}

export function isNotebookUse({ document }) {
  return document.type === 'cuaderno' || document.type === 'histórico';
}

export function isRecordedUse(match) {
  if (match.document.editor === 'examinator' && match.document.status === 'draft') return false;
  return !match.possible && (isNotebookUse(match) ||
    match.document.type === 'examen' && match.document.status === 'held');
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
    const label = match.kind + ' · ' + (doc.purpose === 'repaso' ? 'repaso' : doc.type) + ' «' + doc.title + '»' + version +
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
    if (doc.type !== 'reserva' && match.latin?.trim()) {
      const details = document.createElement('details');
      details.className = 'atl-usage-exact-text';
      const summary = document.createElement('summary');
      summary.textContent = 'Ver texto exacto';
      const latin = document.createElement('i');
      latin.textContent = match.latin;
      latin.style.cssText = 'display:block;white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--text-font,inherit)';
      details.append(summary, latin);
      row.append(details);
    }
    if (doc.usageOnly) {
      if (doc.archiveMismatch) row.append(' · La copia local no coincide con esta referencia histórica.');
      list.append(row);
      continue;
    }
    const button = document.createElement('button');
    button.className = 'tbtn';
    button.type = 'button';
    button.textContent = doc.type === 'histórico' ? 'Leer cuaderno histórico' : 'Abrir ' + (doc.purpose === 'repaso' && doc.editor === 'examinator' ? 'repaso' : doc.type);
    button.addEventListener('click', () => onOpen(doc, doc.type === 'histórico' ? position : match.placementId));
    row.append(' ', button);
    list.append(row);
  }
  body.append(list);
  return body;
}

// Store preferences only. Each picker keeps its own scope so that searching
// for previously used texts in the bank never narrows a new notebook.
export function academicFilter(select, scope, refresh) {
  const key = 'scrinium:academic-filter:v1:' + scope;
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  if (!select.options.length) select.append(new Option('Todos los textos', ''),
    new Option('Ocultar usados', 'unused'), new Option('Solo usados', 'used'));
  if ([...select.options].some(option => option.value === saved?.mode)) select.value = saved.mode;
  const group = document.createElement('div');
  group.style.cssText = 'grid-column:1/-1;min-width:0';
  const choices = document.createElement('div');
  choices.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px 16px';
  group.append(choices);
  const boxes = new Map();
  for (const [id, title] of [['exam','Exámenes'], ['notebook','Cuadernos'], ['review','Repaso y pruebas']]) {
    const label = document.createElement('label');
    label.style.cssText = 'display:flex;align-items:center;gap:6px;min-height:36px';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.style.cssText = 'width:1.1rem;height:1.1rem;min-height:0';
    box.checked = !Array.isArray(saved?.types) || saved.types.includes(id);
    boxes.set(id, box);
    label.append(box, title);
    choices.append(label);
    box.addEventListener('change', () => { sync(); refresh(); });
  }
  function sync() {
    group.hidden = !['used','unused'].includes(select.value);
    const types = [...boxes.keys()].filter(id => boxes.get(id).checked);
    if (!types.length) {
      for (const [id, box] of boxes) { box.checked = true; types.push(id); }
    }
    for (const box of boxes.values()) box.disabled = box.checked && types.length === 1;
    try { localStorage.setItem(key, JSON.stringify({mode:select.value, types})); } catch {}
  }
  select.addEventListener('change', sync);
  sync();
  function includes(doc) {
    if (group.hidden) return true;
    return boxes.get(doc.type === 'examen' ? 'exam' : doc.purpose === 'repaso' ? 'review' : 'notebook').checked;
  }
  return { group, sync, includes, matches: match => isRecordedUse(match) && includes(match.document) };
}
