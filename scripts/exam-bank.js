import { authorityOfText, bibliographyLabel, bibliographySearch, exportBibliography } from '../cuaderno-integrado/core/bibliographic-authority.js';
import * as latinContext from './js/atl-exam-context.js';
import { IndexedDbCorpusRepository } from '../cuaderno-integrado/storage/indexeddb-corpus-repository.js';
import { foldLatin } from '../cuaderno-integrado/core/library.js';
import { normalizedLatinKey } from '../cuaderno-integrado/core/text-duplicates.js';
import { WorkspaceRepository } from '../cuaderno-integrado/storage/workspace-repository.js';
import { combineNotebookCorpora } from '../cuaderno-integrado/storage/workspace-backup.js';
import { validateCorpus } from '../cuaderno-integrado/core/validation.js';
import { allGrammarTags } from '../cuaderno-integrado/core/grammar-tags.js';
import { infinitiveId, matchesInfinitive, selectividadLabel, selectividadMetadata } from '../cuaderno-integrado/ui/atl-bank-curriculum.js';
import { createBankFilters, matchesBankGrammarTag } from '../cuaderno-integrado/ui/atl-bank-catalog.js';
import { bankTagIds } from '../cuaderno-integrado/ui/atl-bank-review.js';
import { registerBankExam, registerBankReview, showTeacherHistory } from '../cuaderno-integrado/ui/atl-teacher-bank.js';
import { installPauCvSeed, pauCvIdentity } from '../cuaderno-integrado/ui/atl-pau-cv-seed.js';
import { installNationalSeed } from '../cuaderno-integrado/ui/pau-national-seed.js';
import { isPauModel, groupPauDuplicates } from '../cuaderno-integrado/ui/pau-national-storage.js';
import nationalSeedSignatures from '../cuaderno-integrado/ui/atl-pau-national-signatures.js';
import { findTextUses, indexTextUses, isRecordedUse, loadUsageIndex, notifyUsageChange, recordExamRevision, importArchivedExam, savedExam, usageList } from '../shared/text-usage.js';

import { academicYear, examPassages, levelKey, localDate, searchFields, teacherKey, teacherRecordsOf } from '../../teacher-records.js';
import { editUsage, lastExamOptions } from '../shared/teacher-forms.js';

const exam = window.M;
const editPassage = () => exam.editPassage();
exam.atlExportBibliography = exportBibliography;
let reviewing = false;
const unreviewed = new Map();
const passageState = current => JSON.stringify(examPassages(current));
function dirtyField() {
  for (const [field, current] of unreviewed) {
    if (!field.isConnected || current !== exam.S) unreviewed.delete(field);
    else return field;
  }
}
exam.atlReusePending = () => reviewing || Boolean(dirtyField());
exam.atlRequireReviewed = () => {
  if (!exam.atlReusePending()) return true;
  if (!reviewing) checkManualChange(dirtyField());
  exam.toast('Revisa los usos anteriores del pasaje antes de guardar, exportar o registrar el examen.', 6500);
  return false;
};
const examRecords = id => id ? teacherRecordsOf('exam').filter(([, row]) => row.documentId === id)
  .sort((a, b) => b[1].recordedAt.localeCompare(a[1].recordedAt)) : [];
function examScope(current) {
  const records = examRecords(current.atlArchiveId);
  return (records.find(([, row]) => row.status === 'prepared') ?? records[0])?.[1];
}

function registerExam(direct = false) {
  const current = exam.S;
  if (!current || !exam.atlRequireReviewed()) return;
  if (current.textoB && (!current.texto?.trim() || !current.textoB.texto?.trim())) {
    exam.toast('Completa los textos A y B antes de registrar su uso.');
    return;
  }
  const passages = examPassages(current);
  if (!passages.length) { exam.toast('Añade un texto antes de registrar su uso.'); return; }
  const review = current.documento === 'repaso';
  const originalId = current.atlArchiveId;
  const documentId = originalId ?? crypto.randomUUID();
  const preparation = !review && examRecords(originalId).find(([, row]) => row.status === 'prepared');
  const preparedKey = preparation?.[0] ?? teacherKey('exam');
  const previous = preparation?.[1];
  const options = lastExamOptions();
  const defaults = { ...options, year: academicYear(), level: levelKey(current.asig) || options.level || '',
    evaluation: review ? options.evaluation || '' : String(current.trimestre || options.evaluation || ''),
    type: current.documento === 'final' ? 'final' : 'partial',
    ...(previous && { year: previous.year, level: previous.level, evaluation: previous.evaluation }) };
  const version = passageState(current);
  const mode = current.documento;
  const title = current.titulo || (review ? 'Ficha de repaso sin título' : 'Examen sin título');
  const record = { ...defaults, title, documentId, passages, date: '', recordedAt: new Date().toISOString() };
  const canSave = () => {
    if (exam.S !== current || current.atlArchiveId !== originalId || current.documento !== mode ||
        passageState(current) !== version || !exam.atlRequireReviewed())
      throw Error('El documento cambió. Vuelve a abrir el registro académico.');
  };
  const onSaved = async () => {
    current.atlArchiveId = documentId;
    notifyUsageChange();
    const persisted = await exam.persistNow();
    exam.toast(persisted === false ? 'Uso registrado. No se pudo guardar el editor activo.' :
      review ? 'Uso en repaso registrado.' : 'Registro docente guardado.');
  };
  const warning = document.createElement('p');
  warning.textContent = current.textoB
    ? 'Se registrarán juntos los textos A y B en su versión actual.'
    : 'Se registrará el texto en su versión actual.';
  if (review) {
    const { type, ...reviewRecord } = record;
    return editUsage({ modal: exam.modal, key: teacherKey('notebook'), exam: false,
      record: { ...reviewRecord, editor: 'examinator', purpose: 'repaso', status: 'delivered', date: localDate() },
      canSave, onSaved, warning });
  }
  const edit = (key, status) => editUsage({ modal: exam.modal, key,
    record: { ...record, status, date: status === 'prepared' ? previous?.date ?? '' : localDate() },
    canSave, onSaved, warning });
  if (direct) return edit(teacherKey('exam'), 'held');
  const info = document.createElement('p');
  info.textContent = 'Puedes guardar la preparación o registrar cada realización de este examen.';
  exam.modal('Historial académico', info, [
    { label: 'Cancelar' },
    { label: 'Guardar preparación', onclick: () => { queueMicrotask(() => edit(preparedKey, 'prepared')); } },
    { label: 'Registrar realización', primary: true, onclick: () => { queueMicrotask(() => edit(teacherKey('exam'), 'held')); } }
  ]);
}
document.getElementById('btnAcademicHistory')?.addEventListener('click', () => registerExam());
exam.atlMarkUsage = () => registerExam(true);
exam.atlLatinContext = latinContext;
exam.atlRecordExam = recordExamRevision;
exam.atlImportArchivedExam = importArchivedExam;
window.atlOpenRelated = async (id, placementId, type, archiveSignature) => {
  if (!exam.atlRequireReviewed()) return;
  const current = exam.S;
  const snapshot = await savedExam(id, archiveSignature);
  if (!snapshot) throw new Error('La copia local no está disponible o ya no coincide con la referencia histórica.');
  if (exam.S !== current || !exam.atlRequireReviewed()) return;
  if (current?.texto && !window.confirm('¿Abrir el examen guardado? Sustituirá el examen que estás editando.')) return;
  exam.atlRestoreExam(snapshot);
};

async function loadBank() {
  const repo = new IndexedDbCorpusRepository();
  const workspace = new WorkspaceRepository();
  const loadCombinedCorpus = async () => {
    const [historical, editorial] = await Promise.all([repo.load(), workspace.loadCorpus()]);
    return combineNotebookCorpora(editorial.corpus, historical.corpus);
  };
  const options = {repo, loadCombinedCorpus, validateCorpus, grammarCatalogue:allGrammarTags,
    protect: async reason => (await import('../../backup-store.js')).protectLocal(reason)};
  for (const install of [installPauCvSeed, installNationalSeed]) {
    try { await install({...options, signatures:nationalSeedSignatures}); }
    catch (error) {
      console.warn('Banco inicial de Selectividad:', error);
      exam.toast('No se ha podido cargar el banco inicial de Selectividad.', 7000);
    }
  }
  const corpus = await loadCombinedCorpus();
  return { ...corpus, texts: corpus.texts.filter(text => !isPauModel(text)) };
}

function sourceData(text) {
  const bib = authorityOfText(text);
  return {
    urn: '', text: text.latin, author: bib.author.kind === 'uncredited' ? '' : bib.author.label,
    obra: bib.work ?? '', cita: bib.reference ?? '',
    bank: { id: text.id, updatedAt: text.updatedAt, title: text.title,
      underlines: text.teacherDocx?.pauCv ? [] : text.editorialUnderlines ?? text.teacherDocx?.underlines ?? [],
      ...(text.teacherDocx?.pauCv ? { pau: text.teacherDocx } : {}),
      ...(text.teacherDocx?.nationalPau ? { national: text.teacherDocx } : {}),
      ...(text.teacherDocx?.textTemplate ? { textTemplate: text.teacherDocx } : {}) }
  };
}

// The editor receives a detached copy, never a writable bank record.
window.atlUseBankText = async (text, options) => {
  const current = exam.S;
  if (isPauModel(text)) throw Error('Los modelos orientativos no pertenecen al banco oficial.');
  if (!current) throw Error('Examinator aún no está preparado.');
  const passage = editPassage();
  const canApply = () => editPassage() === passage && (options?.canApply?.() ?? true);
  if (!(await confirmUses([text], current, { ...options, canApply }))) return false;
  if (passage.texto && !window.confirm('¿Usar este texto en lugar del pasaje actual del examen?')) return false;
  if (exam.S !== current || !canApply()) return false;
  exam.setTextFromLibrary(sourceData(structuredClone(text)));
  return true;
};

async function refreshFromBank() {
  const owner = exam.S;
  const current = editPassage();
  const link = current.atlBankSource;
  if (typeof link?.id !== 'string' || !link.id) return;
  const original = [current.texto, current.refAutor, current.refObra, current.refCita];
  const corpus = await loadBank();
  if (editPassage() !== current || current.atlBankSource !== link ||
      [current.texto, current.refAutor, current.refObra, current.refCita].some((value, index) => value !== original[index])) {
    throw new Error('El examen cambió mientras se consultaba la ficha. Vuelve a intentarlo.');
  }
  const text = corpus.texts.find(item => item.id === link.id);
  if (!text) throw new Error('La ficha ya no está en el banco. El examen conserva su copia.');
  const data = sourceData(text);
  const changes = [data.text, data.author, data.obra, data.cita].some((value, index) => value !== original[index]);
  if (!changes) {
    exam.toast('El latín y la referencia del examen coinciden con el banco.');
    return;
  }
  const question = data.text === current.texto
    ? '¿Copiar la referencia actual del banco?'
    : '¿Copiar el latín y la referencia del banco? El latín se volverá a analizar. Revisa el vocabulario y los subrayados después del cambio.';
  if (!window.confirm(question)) return;
  if (data.text !== current.texto && !await confirmUses([text], owner, { canApply: () => editPassage() === current })) return;
  if (editPassage() !== current || current.atlBankSource !== link || current.texto !== original[0]) return;
  exam.refreshFromBank(data);
  exam.toast('Copia actualizada desde el banco.');
}

async function confirmUses(texts, current, options) {
  if (reviewing) {
    exam.toast('Termina la comprobación de reutilización en curso.', 6500);
    return false;
  }
  reviewing = true;
  try { return await inspectUses(texts, current, options); }
  finally { reviewing = false; }
}

async function inspectUses(texts, current, { excludeId = current?.atlArchiveId, aliases = [], canApply = () => true,
  closePicker = () => {}, scope, reopening = false, beforeWarning = () => {} } = {}) {
  const live = () => exam.S === current && canApply();
  if (!texts.some(text => text.latin?.trim())) return live();
  let matches;
  try {
    const index = await loadUsageIndex();
    matches = texts.flatMap(text => findTextUses(index, text, excludeId, aliases))
      .filter(match => match.document.type !== 'reserva' && (!reopening || match.document.id !== excludeId));
  } catch {
    if (!live()) return false;
    beforeWarning();
    exam.toast('No se pudo consultar el historial académico. Vuelve a intentar la incorporación.', 6500);
    return false;
  }
  if (!live() || !matches.length) return live();
  beforeWarning();
  return new Promise(resolve => {
    let accepted = false;
    const list = usageList(matches, (document, placement) => {
      review.close();
      closePicker();
      window.parent.atlOpenRelated(document, placement).catch(error => exam.toast(error.message, 6500));
    }, { scope: scope ?? examScope(current) });
    const review = exam.modal('Usos anteriores del pasaje', list, [
      { label: 'Volver' }, { label: 'Usar de todos modos', primary: true, onclick: () => { accepted = true; } }
    ], { onClose: () => resolve(accepted && live()) });
  });
}
exam.atlReviewImportedExam = (loaded, current) => confirmUses(
  examPassages(loaded).map(item => ({ latin: item.latin, id: item.sourceId })), current, { excludeId: loaded.atlArchiveId, reopening: true });
exam.atlReviewLibraryUse = async (passage, apply) => {
  const target = editPassage();
  if (await confirmUses([{ latin: passage.text }], exam.S, {
    canApply: () => editPassage() === target && !document.getElementById('lib').classList.contains('hidden'),
    closePicker: () => document.querySelector('#lib [data-act="close"]')?.click()
  })) apply();
};

const latinField = 'textarea[data-k="texto"], textarea[data-lit="texto"]';
const beforeEdit = new WeakMap();
document.addEventListener('focusin', ({ target }) => {
  if (target.matches(latinField) && !unreviewed.has(target)) beforeEdit.set(target, target.value);
});
function applyManual(field, value) {
  field.value = value;
  beforeEdit.set(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
function detachManualSource(field, current, original, value) {
  if (field.dataset.k !== 'texto' || !current.atlBankSource) return;
  // A deliberate short excerpt still belongs to the source even when it is below
  // the general duplicate detector's eight-word overlap threshold.
  const excerpt = normalizedLatinKey(value), source = normalizedLatinKey(original);
  if (excerpt && (' ' + source + ' ').includes(' ' + excerpt + ' ')) return;
  if (findTextUses([{ latin: original, document: { type: 'examen', title: current.titulo } }], { latin: value }).length) return;
  delete current.atlBankSource;
  document.querySelector('[data-act="atlBankRefresh"]')?.classList.add('hidden');
}
async function reviewManual(field, value, original = field.value, alreadyEdited = false) {
  const current = exam.S;
  let expected = alreadyEdited ? value : original;
  const canApply = () => field.isConnected && field.value === expected;
  const beforeWarning = () => {
    if (!alreadyEdited) return;
    expected = original;
    applyManual(field, original);
  };
  const accepted = await confirmUses([{ latin: value }], current, { canApply, beforeWarning });
  if (!accepted) {
    if (alreadyEdited && canApply() && exam.S === current) applyManual(field, original);
    return;
  }
  detachManualSource(field, editPassage(), original, value);
  if (expected === value) { beforeEdit.set(field, value); unreviewed.delete(field); }
  else applyManual(field, value);
}
for (const type of ['paste', 'drop']) {
  document.addEventListener(type, event => {
    const field = event.target;
    if (!field.matches(latinField)) return;
    const content = (event.clipboardData ?? event.dataTransfer)?.getData('text/plain');
    if (!content) return;
    event.preventDefault();
    const value = field.value.slice(0, field.selectionStart) + content + field.value.slice(field.selectionEnd);
    void reviewManual(field, value).catch(error => exam.toast(error.message, 6500));
  });
}
document.addEventListener('input', ({ target }) => {
  if (!target.matches(latinField) || !beforeEdit.has(target)) return;
  const original = beforeEdit.get(target);
  if (target.value !== original && target.value.trim()) unreviewed.set(target, exam.S);
  else unreviewed.delete(target);
});
function checkManualChange(field) {
  if (!field?.isConnected || !field.matches(latinField) || !beforeEdit.has(field) || reviewing) return;
  const original = beforeEdit.get(field), value = field.value;
  if (value === original || !value.trim()) return;
  const current = exam.S;
  void reviewManual(field, value, original, true)
    .catch(error => {
      if (field.isConnected && field.value === value && exam.S === current) applyManual(field, original);
      exam.toast(error.message, 6500);
    })
    .finally(() => {
      if (exam.S !== current) return;
      if (!field.isConnected) unreviewed.delete(field);
      if (unreviewed.get(field) === current) checkManualChange(field);
      else exam.persist();
    });
}
document.addEventListener('change', ({ target }) => checkManualChange(target));

document.addEventListener('click', async event => {
  const trigger = event.target.closest('[data-act="atlBank"], [data-act="atlBankRefresh"]');
  if (!trigger || trigger.disabled) return;
  trigger.disabled = true;
  try {
    if (trigger.dataset.act === 'atlBankRefresh') {
      await refreshFromBank();
      return;
    }
    const corpus = await loadBank();
    const panel = document.createElement('div');
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Título, autor, latín o datos de Selectividad';
    search.setAttribute('aria-label', 'Buscar en el banco de textos');
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const list = document.createElement('div');
    list.className = 'atl-exam-bank-list';
    panel.className = 'atl-exam-bank-picker';
    panel.append(search);
    const picker = exam.modal('Banco de textos', panel, [{ label: 'Cerrar' }]);
    const compare = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare;
    const groups = corpus.groups ?? groupPauDuplicates(corpus.texts, pauCvIdentity);
    const entries = groups.active.map(text => ({
      text,
      key: foldLatin((groups.membersById.get(text.id) ?? [text]).flatMap(item =>
        [item.title, item.latin, bibliographySearch(item), selectividadLabel(item)]).join(' '))
    })).sort((a, b) => compare(authorityOfText(a.text).author.label, authorityOfText(b.text).author.label) || compare(a.text.title, b.text.title));
    let limit = 50;
    const catalogue = allGrammarTags(corpus);
    const grammar = document.createElement('details');
    grammar.className = 'atl-exam-bank-grammar';
    const grammarTitle = document.createElement('summary');
    grammarTitle.textContent = 'Gramática';
    const filters = createBankFilters(entries.map(entry => entry.text), catalogue,
      { ...searchFields, grammarOpen: {} }, resetResults, { showPending: false, collapseFamilies: true });
    grammar.append(grammarTitle, filters.panel);
    panel.append(filters.examLabel, grammar, status, list);

    const grammarMatches = new Map();
    function matchesCached(tag, filter) {
      let cache = grammarMatches.get(filter);
      if (!cache) grammarMatches.set(filter, cache = new Map());
      if (!cache.has(tag)) cache.set(tag, matchesBankGrammarTag(tag, filter, catalogue));
      return cache.get(tag);
    }
    const aliasesFor = text => groups.membersById.get(text.id) ?? [];
    const tagsFor = text => bankTagIds(text);
    const usageBadges = new Map();
    let usageLookup, usageFailed = false, usageRequest = 0;
    function paintUsage(text, badge) {
      if (!usageLookup) {
        badge.textContent = usageFailed ? 'Historial no disponible' : '';
        return;
      }
      const uses = usageLookup(text, aliasesFor(text)).filter(isRecordedUse);
      badge.textContent = [
        uses.some(({document}) => document.type === 'examen') && 'Usado en examen',
        uses.some(({document}) => document.purpose === 'repaso') && 'Usado en repaso',
        uses.some(({document}) => document.type === 'cuaderno' && document.purpose !== 'repaso' || document.type === 'histórico') && 'Usado en cuaderno'
      ].filter(Boolean).join(' · ');
    }
    async function refreshUsage() {
      const request = ++usageRequest;
      try {
        const lookup = indexTextUses(await loadUsageIndex(), { variants: false });
        if (request !== usageRequest || !panel.isConnected) return;
        usageLookup = lookup;
        usageFailed = false;
      } catch {
        if (request !== usageRequest || !panel.isConnected) return;
        usageLookup = undefined;
        usageFailed = true;
      }
      for (const [text, badge] of usageBadges) paintUsage(text, badge);
    }
    const report = message => exam.toast(message, 6000);
    const modal = (...args) => panel.isConnected ? exam.modal(...args) : undefined;
    function saved() {
      notifyUsageChange();
      void refreshUsage();
    }
    function register(text, review = false) {
      return review ? registerBankReview(text, modal, saved, report)
        : registerBankExam(text, aliasesFor(text), modal, saved, report);
    }
    async function showHistory(text) {
      try {
        const matches = findTextUses(await loadUsageIndex(), text, undefined, aliasesFor(text));
        if (!panel.isConnected) return;
        showTeacherHistory({ text, matches, modal,
          open: (related, placement) => {
            picker.close();
            window.parent.atlOpenRelated(related, placement).catch(error => report(error.message));
          },
          updated: reopen => { saved(); if (reopen) void showHistory(text); },
          report, register: () => register(text), registerReview: () => register(text, true) });
      } catch (error) { report(error.message); }
    }
    function action(label, handler) {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'tbtn';
      control.textContent = label;
      control.addEventListener('click', async () => {
        control.disabled = true;
        try { await handler(); }
        catch (error) { report(error.message); }
        finally { control.disabled = false; }
      });
      return control;
    }
    function resetResults() { limit = 50; showResults(); }

    function showResults() {
      const query = foldLatin(search.value.trim());
      const criteria = filters.read();
      const available = entries.filter(entry => entry.key.includes(query) &&
        (!criteria.exam || selectividadMetadata(entry.text)));
      const matching = available.filter(({text}) => {
        const ids = tagsFor(text);
        const matches = id => id === infinitiveId ? matchesInfinitive(ids, criteria.infTime, criteria.infVoice)
          : ids.some(tag => matchesCached(tag, id));
        return !criteria.tags.length || (criteria.mode === 'any' ? criteria.tags.some(matches) : criteria.tags.every(matches));
      });
      if (grammar.open) filters.refresh(available.map(entry => entry.text), tagsFor);
      grammarTitle.textContent = criteria.tags.length ? 'Gramática (' + criteria.tags.length + ')' : 'Gramática';
      status.textContent = matching.length ? matching.length + ' textos' : 'No hay textos que coincidan.';
      list.replaceChildren();
      usageBadges.clear();
      for (const { text } of matching.slice(0, limit)) {
        const row = document.createElement('button');
        row.className = 'hbtn atl-exam-bank-text';
        row.type = 'button';
        const title = document.createElement('strong');
        title.textContent = text.title;
        const reference = document.createElement('span');
        reference.textContent = bibliographyLabel(text);
        const excerpt = document.createElement('i');
        excerpt.textContent = text.latin.length > 160 ? text.latin.slice(0, 160) + '…' : text.latin;
        row.append(title);
        if (reference.textContent) row.append(reference);
        if (text.selectividad) {
          const examSource = document.createElement('span');
          examSource.textContent = selectividadLabel(text);
          row.append(examSource);
        }
        row.append(excerpt);
        row.addEventListener('click', async () => {
          const current = exam.S, passage = editPassage();
          const useText = () => {
            if (exam.S !== current || editPassage() !== passage) throw new Error('El examen activo cambió. Abre de nuevo el banco.');
            if (passage.texto && !window.confirm('¿Usar este texto en lugar del pasaje actual del examen?')) return;
            exam.setTextFromLibrary(sourceData(text));
            picker.close();
          };
          row.disabled = true;
          try {
            if (await confirmUses([text], current, { canApply: () => row.isConnected && editPassage() === passage,
              closePicker: picker.close, aliases: groups.membersById.get(text.id) ?? [] })) useText();
          } catch (error) {
            exam.toast(error.message, 6500);
          } finally {
            row.disabled = false;
          }
        });
        const card = document.createElement('div');
        card.className = 'atl-exam-bank-result';
        card.dataset.sourceId = text.id;
        card.setAttribute('role', 'group');
        card.setAttribute('aria-label', text.title);
        const actions = document.createElement('div');
        actions.className = 'atl-exam-bank-actions';
        const badge = document.createElement('span');
        badge.className = 'small muted atl-exam-bank-use';
        usageBadges.set(text, badge);
        paintUsage(text, badge);
        actions.append(action('Marcar usado en examen', () => register(text)),
          action('Marcar usado en repaso', () => register(text, true)),
          action('Historial', () => showHistory(text)));
        const preview = document.createElement('details');
        preview.className = 'atl-exam-bank-preview';
        const summary = document.createElement('summary');
        summary.textContent = 'Previsualizar texto completo';
        const full = document.createElement('i');
        full.textContent = text.latin;
        full.style.cssText = 'display:block;white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--text-font,inherit)';
        preview.append(summary, full);
        card.append(row, preview, badge, actions);
        list.append(card);
      }
      if (matching.length > limit) {
        const more = document.createElement('button');
        more.className = 'hbtn';
        more.type = 'button';
        more.textContent = 'Mostrar más textos';
        more.addEventListener('click', () => { limit += 50; showResults(); });
        list.append(more);
      }
    }
    search.addEventListener('input', resetResults);
    grammar.addEventListener('toggle', () => { if (grammar.open) showResults(); });
    showResults();
    void refreshUsage();
  } catch (error) {
    exam.toast(error.message || String(error), 7000);
  } finally {
    trigger.disabled = false;
  }
});
