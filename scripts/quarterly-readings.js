import { assessBankDifficulty } from './bank-difficulty.js';

const uncreditedAuthor = 'sin-autor';
const aliases = new Map([
  ['cesar', 'Julio César'], ['caesar', 'Julio César'],
  ['eutropi', 'Eutropio'], ['nepote', 'Cornelio Nepote'], ['gelio', 'Aulo Gelio']
]);
const fold = label => label.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');

const caesarVariants = new Set(['caes.', 'caes', '[caes.]', '[julio cesar]', '[cesar]', '[caesar]']);
const caesar = { id: 'julio cesar', label: 'Julio César' };

function groupedAuthor(author) {
  return caesarVariants.has(author.id) ? caesar : author;
}

export function quarterlyAuthor(text, unified = true) {
  const original = text?.source?.author?.trim().replace(/\s+/gu, ' ');
  if (!original) return { id: uncreditedAuthor, label: 'Sin autor indicado' };
  const label = aliases.get(fold(original)) ?? original;
  const author = { id: fold(label), label };
  return unified ? groupedAuthor(author) : author;
}

export function authorForReading(data, id, unified) {
  const author = data.auditedAuthors?.get(id) ?? quarterlyAuthor(data.texts.get(id), false);
  return unified ? groupedAuthor(author) : author;
}

export function unifyQuarterlyAuthorFilters(program) {
  return { ...program, unifiedAuthors: true, terms: program.terms.map(term => {
    if (!term.authors) return term;
    const ids = [...new Set(term.authors.ids.map(id => groupedAuthor({ id }).id))];
    return { ...term, authors: { ...term.authors, ids } };
  }) };
}

export function quarterlyAuthors(data, unified = true) {
  const authors = new Map();
  for (const id of data.texts.keys()) {
    const author = authorForReading(data, id, unified);
    authors.set(author.id, author.label);
  }
  return new Map([...authors].sort(([a, x], [b, y]) =>
    Number(a === uncreditedAuthor) - Number(b === uncreditedAuthor) || x.localeCompare(y, 'es')));
}

export function validateQuarterlyReadingPreferences(program, authors) {
  if (program.unifiedAuthors !== undefined && typeof program.unifiedAuthors !== 'boolean')
    throw Error('La agrupación de autores no es válida.');
  if (program.difficultyProgression !== undefined && typeof program.difficultyProgression !== 'boolean')
    throw Error('La preferencia de dificultad no es válida.');
  for (const [index, term] of program.terms.entries()) {
    const rule = term?.authors;
    if (rule === undefined) continue;
    if (!rule || !['only', 'exclude'].includes(rule.mode) || !Array.isArray(rule.ids) || rule.ids.length > 401 ||
        new Set(rule.ids).size !== rule.ids.length || rule.ids.some(id => typeof id !== 'string' || !id.trim() ||
          id.length > 250 || (authors && !authors.has(id))))
      throw Error('Revisa la lista de autores de la evaluación ' + (index + 1) + '.');
  }
}

export function quarterlyAuthorAllowed(data, id, term) {
  const rule = data.termSettings[term - 1]?.authors;
  if (!rule) return true;
  const included = rule.ids.includes(data.readingAuthors?.get(id));
  return rule.mode === 'only' ? included : !included;
}

export function quarterlyDifficulty(text, annotation) {
  if (typeof text.latin !== 'string') return { level: text.difficulty ?? null, manual: text.difficulty !== undefined };
  return assessBankDifficulty(text, (annotation?.candidateTagIds ?? []).map(id => 'gram.ratified.' + id));
}
