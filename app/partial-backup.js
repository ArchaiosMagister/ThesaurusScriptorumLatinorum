import { isTemplateKey, validateTemplate } from './curriculum-templates.js';
import { emptyCorpus } from './modulos/cuaderno-integrado/core/model.js';
import { validateCorpus } from './modulos/cuaderno-integrado/core/validation.js';
import { allGrammarTags } from './modulos/cuaderno-integrado/core/grammar-tags.js';
import { isRetiredTag, compactGrammarTags } from './modulos/cuaderno-integrado/ui/atl-bank-curriculum.js';
import { bankReviewKey, readBankReview } from './modulos/cuaderno-integrado/ui/atl-bank-review.js';
import { findPossibleDuplicates, normalizedLatinKey } from './modulos/cuaderno-integrado/core/text-duplicates.js';

export const partialFormat = 'administrator-textorum-latinorum-partial';
export const partialTypes = ['bank', 'notebooks', 'templates', 'tag-exchange'];
const ids = items => new Set(items.map(item => item.id));
const sameSet = (a, b) => a.length === b.length && a.every(id => b.includes(id));
const idPattern = /^[\w.:-]{1,120}$/u;

// The validator normalizes property order, whereas contextual catalogue entries
// may have been constructed in another order. Compare semantic fields only.
export function sameGrammarTag(a, b) {
  return a.id === b.id && a.label === b.label && a.kind === b.kind && a.parentId === b.parentId;
}

export function subsetCorpus(corpus, texts, extraTags = []) {
  const catalogue = new Map(allGrammarTags(corpus).map(tag => [tag.id, tag]));
  const tags = new Map();
  function include(id) {
    if (tags.has(id)) return;
    const tag = catalogue.get(id);
    if (!tag) throw Error('Falta la definición de la etiqueta ' + id + '.');
    tags.set(id, tag);
    if (tag.parentId) include(tag.parentId);
  }
  for (const id of [...texts.flatMap(text => [...text.tagIds, ...(text.grammaticalSpans ?? []).flatMap(span => span.tagIds)]), ...extraTags]) include(id);
  return validateCorpus({ ...emptyCorpus(), texts, tags: [...tags.values()] });
}

// An overlap must contain at least eight consecutive normalized words. The
// index is only a candidate filter; the existing detector decides every match.
function passageWindows(key) {
  const words = key.split(' ');
  const windows = new Set();
  for (let i = 0; i + 8 <= words.length; i++) windows.add(words.slice(i, i + 8).join(' '));
  return windows;
}

export function mergeBank(local, deposits, incoming, equal, catalogue = allGrammarTags(local), { allowPassageMatches = false } = {}) {
  const added = [];
  const conflicts = [];
  const passageMatches = [];
  const indexed = new Map(deposits.map(text => [text.id, text]));
  const keys = new Set();
  const passages = new Map();
  const register = (text, key) => {
    keys.add(key);
    for (const window of passageWindows(key)) {
      const rows = passages.get(window);
      if (rows) rows.push(text);
      else passages.set(window, [text]);
    }
  };
  for (const text of deposits) register(text, normalizedLatinKey(text.latin));
  for (const text of incoming.texts) {
    if (text.selectividad?.model === 'Modelo orientativo') continue;
    const old = indexed.get(text.id);
    if (old && equal(old, text)) continue;
    const key = normalizedLatinKey(text.latin);
    const passageMatch = keys.has(key) ||
        findPossibleDuplicates([...new Set([...passageWindows(key)].flatMap(window => passages.get(window) ?? []))],
          { latin: text.latin, ...text.source }).some(item => item.kind === 'overlap');
    if (passageMatch && !old) passageMatches.push(text.id);
    if (old || (passageMatch && !allowPassageMatches)) {
      conflicts.push(text.title + ' · identificador o pasaje coincidente');
      continue;
    }
    added.push(text);
    register(text, key);
    indexed.set(text.id, text);
  }
  const needed = subsetCorpus(incoming, added);
  const known = new Map(catalogue.map(tag => [tag.id, tag]));
  const tags = new Map(local.tags.map(tag => [tag.id, tag]));
  for (const tag of needed.tags) {
    if (known.has(tag.id) && !sameGrammarTag(known.get(tag.id), tag))
      conflicts.push(tag.label + ' · definición de etiqueta incompatible');
    else tags.set(tag.id, tag);
  }
  if (conflicts.length) return { conflicts, added, passageMatches, corpus: local };
  return { conflicts, added, passageMatches, corpus: validateCorpus({ ...local, tags: [...tags.values()], texts: [...local.texts, ...added] }) };
}

export function parseProposals(proposals, baseline) {
  if (!Array.isArray(proposals) || proposals.length !== baseline.length) throw Error('Propuestas incompletas.');
  const valid = ids(baseline);
  const rows = new Map();
  for (const item of proposals) {
    if (!item || !valid.has(item.id) || rows.has(item.id) || !Array.isArray(item.tagIds) ||
        item.tagIds.length > 1000 || new Set(item.tagIds).size !== item.tagIds.length ||
        item.tagIds.some(id => typeof id !== 'string' || !idPattern.test(id))) {
      throw Error('Identificador o lista de etiquetas no válidos en las propuestas.');
    }
    rows.set(item.id, item.tagIds);
  }
  return rows;
}

export async function tagChanges(incoming, local, proposals, storage, removeCustom) {
  const byId = new Map(local.texts.map(text => [text.id, text]));
  const catalogue = new Map(allGrammarTags(local).map(tag => [tag.id, tag]));
  const originalTags = new Map(incoming.tags.map(tag => [tag.id, tag]));
  const result = [];
  for (const text of incoming.texts) {
    const current = byId.get(text.id);
    const proposed = proposals.get(text.id);
    const original = current?.tagIds ?? text.tagIds;
    const kept = removeCustom ? [] : original.filter(id => catalogue.get(id)?.kind === 'custom');
    const next = compactGrammarTags([...proposed, ...kept]);
    const added = next.filter(id => !original.includes(id));
    const removed = original.filter(id => !next.includes(id));
    const row = { id: text.id, title: current?.title ?? text.title, added, removed,
      kept: original.filter(id => next.includes(id)), next, issue: '' };
    if (current?.selectividad) row.issue = 'La ficha de Selectividad es de solo lectura';
    else if (!current) row.issue = 'Identificador desconocido o texto eliminado';
    else if (text.latin !== current.latin) row.issue = 'El texto latino ha cambiado';
    else if (!sameSet(text.tagIds, current.tagIds)) row.issue = 'Las etiquetas han cambiado desde la exportación';
    else {
      const incompatible = next.filter(id => {
        const tag = catalogue.get(id);
        const old = originalTags.get(id);
        return !tag || (isRetiredTag(id) && !original.includes(id)) ||
          (old && !sameGrammarTag(old, tag));
      });
      if (incompatible.length) row.issue = 'Etiquetas desconocidas o incompatibles: ' + incompatible.join(', ');
      else if (added.length || removed.length) {
        const key = await bankReviewKey(current);
        const review = readBankReview(key, current.latin, storage);
        row.reviewKey = key;
        row.localReview = storage.getItem(key);
        if (review.rejected.some(key => added.includes(key.split(':').slice(2).join(':'))) ||
            review.corrected.some(([, id]) => removed.includes(id)))
          row.issue = 'Conflicto con una decisión de revisión del docente';
      }
    }
    result.push(row);
  }
  return result;
}

export function validateTemplateRows(rows) {
  if (!Array.isArray(rows) || rows.length > 10000 || rows.some(row =>
    !Array.isArray(row) || row.length !== 2 || !isTemplateKey(row[0])) ||
    new Set(rows.map(([key]) => key)).size !== rows.length) throw Error('La lista de plantillas no es válida.');
  return rows.map(([key, value]) => [key, validateTemplate(value)]);
}
