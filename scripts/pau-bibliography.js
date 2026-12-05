/** Bibliografía de una ficha: prevalece la atribución explícita del banco.
 * El documento de importación sólo completa campos realmente vacíos; jamás
 * inferimos autor u obra del título, la convocatoria o el texto latino. */
const nonBlank = value => typeof value === 'string' && value.trim() ? value.trim() : null;

export function bibliographyOfText(text) {
  const field = key => nonBlank(text?.source?.[key]) ?? nonBlank(text?.teacherDocx?.[key]);
  return { author: field('author'), work: field('work'), reference: field('reference') };
}

// Solo se completan campos vacíos de apariciones vinculadas al mismo testimonio.
// Las ediciones del docente, las marcas, el programa y sus fuentes no cambian.
export function recoverNotebookBibliography(edition, texts) {
  const sources = new Map(texts.map(text => [text.id, text]));
  let count = 0;
  const placements = edition.placements.map(placement => {
    const source = placement.source.kind === 'corpus' && sources.get(placement.source.sourceId);
    if (!source || source.latin !== placement.text.latin) return placement;
    const fields = Object.fromEntries(Object.entries(bibliographyOfText(source))
      .filter(([key, value]) => value !== null && nonBlank(placement.text[key]) === null));
    if (!Object.keys(fields).length) return placement;
    count++;
    return { ...placement, text: { ...placement.text, ...fields } };
  });
  return { placements, count };
}
