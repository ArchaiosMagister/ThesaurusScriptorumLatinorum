/** Bibliografía de una ficha: prevalece la atribución explícita del banco.
 * El documento de importación sólo completa campos realmente vacíos; jamás
 * inferimos autor u obra del título, la convocatoria o el texto latino. */
const nonBlank = value => typeof value === 'string' && value.trim() ? value.trim() : null;

export function bibliographyOfText(text) {
  const field = key => nonBlank(text?.source?.[key]) ?? nonBlank(text?.teacherDocx?.[key]);
  return { author: field('author'), work: field('work'), reference: field('reference') };
}
