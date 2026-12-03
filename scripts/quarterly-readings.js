import { assessBankDifficulty } from './bank-difficulty.js';

// Capacity of the expanded corpus, not evidence that the bank is certified.
export const maxQuarterlyTexts = 968;

const uncreditedAuthor = 'sin-autor';
const aliases = new Map([
  ['cesar', 'Julio César'], ['caesar', 'Julio César'],
  ['eutropi', 'Eutropio'], ['nepote', 'Cornelio Nepote'], ['gelio', 'Aulo Gelio']
]);
const fold = label => label.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');

export function quarterlyAuthor(text) {
  const original = text?.source?.author?.trim().replace(/\s+/gu, ' ');
  if (!original) return { id: uncreditedAuthor, label: 'Sin autor indicado' };
  // Bracketed attributions have their own entries in the audited bank.
  const label = aliases.get(fold(original)) ?? original;
  return { id: fold(label), label };
}

export function quarterlyAuthors(data) {
  const authors = new Map();
  for (const [id, text] of data.texts) {
    const author = data.auditedAuthors?.get(id) ?? quarterlyAuthor(text);
    authors.set(author.id, author.label);
  }
  return new Map([...authors].sort(([a, x], [b, y]) =>
    Number(a === uncreditedAuthor) - Number(b === uncreditedAuthor) || x.localeCompare(y, 'es')));
}

export function validateQuarterlyReadingPreferences(program, authors) {
  if (program.difficultyProgression !== undefined && typeof program.difficultyProgression !== 'boolean')
    throw Error('La preferencia de dificultad no es válida.');
  for (const [index, term] of program.terms.entries()) {
    const rule = term?.authors;
    if (rule === undefined) continue;
    if (!rule || !['only', 'exclude'].includes(rule.mode) || !Array.isArray(rule.ids) || rule.ids.length > maxQuarterlyTexts ||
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
