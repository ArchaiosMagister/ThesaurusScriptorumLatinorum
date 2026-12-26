import { authorities, contextualAuthors, works } from './authority-catalogue.js';
import { bibliographyOfText } from './pau-bibliography.js';

export const uncreditedAuthor = 'sin-autor';
const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLocaleLowerCase('es').replace(/æ/gu, 'ae').replace(/œ/gu, 'oe').replace(/\s+/gu, ' ').trim();

const byId = new Map(), byForm = new Map();
for (const [id, label, kind, forms] of authorities) {
  const author = { id, label, kind, forms };
  byId.set(id, author);
  for (const form of [label, ...forms].map(fold).filter(Boolean)) {
    if (!byForm.has(form)) byForm.set(form, new Set());
    byForm.get(form).add(id);
  }
}
const contexts = new Map(contextualAuthors.flatMap(([forms, rules]) => forms.map(form => [fold(form), rules])));
const anonymousWorks = new Map([
  ['historia augusta', 'obra-anonima-historia-augusta'],
  ['historia augusta, aurelianus', 'obra-anonima-historia-augusta'],
  ['rhetorica ad herennium', 'obra-anonima-rhetorica-ad-herennium'],
  ['de viris illustribus urbis romae', 'obra-anonima-de-viris-illustribus'],
  ['origo gentis romanae', 'obra-anonima-origo-gentis-romanae'],
  ['liber de origine gentis romanae', 'obra-anonima-origo-gentis-romanae']
]);
const compound = new Map([
  ['plin. h. n.', ['Plinio el Viejo', 'Naturalis historia']],
  ['plin. nat.', ['Plinio el Viejo', 'Naturalis historia']]
]);
const workForms = works.map(([label, forms, authorId]) =>
  ({ label, forms, authorId, keys: new Set([label, ...forms].map(fold)) }));

export function resolveBibliography(source) {
  const rawAuthor = source?.author?.trim() || null;
  const rawWork = source?.work?.trim() || null;
  const combined = compound.get(fold(rawAuthor));
  const authorKey = fold(combined?.[0] ?? rawAuthor);
  const workKey = fold(rawWork ?? combined?.[1]);
  const matches = byForm.get(authorKey);
  const context = contexts.get(authorKey) ?? (matches?.has('julio cesar') ? contexts.get('julio cesar') : undefined);
  const resolved = context?.find(([, forms]) => forms.some(form => fold(form) === workKey))?.[0];
  const uncertain = context && !resolved && !matches?.has('julio cesar');
  const anonymous = (!rawAuthor || ['anonimo','anon.','anonymus'].includes(authorKey)) && anonymousWorks.get(workKey);
  const authority = byId.get(resolved || anonymous || (!uncertain && matches?.size === 1 && [...matches][0]));
  const author = authority ?? (!rawAuthor ? { id: uncreditedAuthor, label: 'Sin autor indicado', kind: 'uncredited' } :
    ['anonimo','anon.','anonymus'].includes(authorKey) ? { id: 'anonimo', label: 'Anónimo', kind: 'anonymous' } :
    { id: (uncertain || matches?.size > 1 ? 'ambiguo:' : '') + authorKey,
      label: rawAuthor + (uncertain || matches?.size > 1 ? ' (atribución ambigua)' : ''),
      kind: uncertain || matches?.size > 1 ? 'ambiguous' : 'declared' });
  const work = workForms.find(row => row.authorId === author.id && row.keys.has(workKey)) ??
    workForms.find(row => !row.authorId && row.keys.has(workKey));
  return { author, work: work?.label ?? rawWork ?? combined?.[1] ?? null, reference: source?.reference ?? null,
    search: [rawAuthor, rawWork, author.label, ...(author.forms ?? []), work?.label, ...(work?.forms ?? []), source?.reference].filter(Boolean).join(' ') };
}

export const authorityOfText = text => resolveBibliography(bibliographyOfText(text));
export const bibliographySearch = text => authorityOfText(text).search;
export function displayBibliography(source) {
  const { author, work, reference } = resolveBibliography(source);
  return [author.kind === 'uncredited' ? null : author.label, work, reference].filter(Boolean).join(' · ');
}

export function exportBibliography(source) {
  const { author, work, reference } = resolveBibliography(source);
  const name = author.id === 'julio cesar' ? 'Julio César' : author.label;
  return { ...source, author: author.kind === 'uncredited' ? null : name, work, reference };
}

export const bibliographyLabel = text => displayBibliography(bibliographyOfText(text));
