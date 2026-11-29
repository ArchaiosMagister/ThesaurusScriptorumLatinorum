export const ratifiedTag = id => 'gram.ratified.' + id;

export function prepareLocalSeed(data, exchange) {
  return {
    schemaVersion: exchange.bank.payload.corpus.schemaVersion,
    notebooks: [],
    tags: [...data.concepts.values()].map(concept => ({
      id: ratifiedTag(concept.id), label: concept.label, kind: 'catalogue', parentId: null
    })),
    texts: [...data.texts.values()].map(({ pauArchiveSource, teacherDocx: doc, origin, ...text }) => {
      const source = { author: null, work: null, reference: null, ...text.source };
      const teacherDocx = doc && {
        lexical: { preverb: [], phonetics: [], prefix: [], latinism: [] },
        preverbBases: null, warnings: [], ...doc,
        author: doc.author || source.author, work: doc.work || source.work,
        reference: doc.reference || source.reference
      };
      const localOrigin = origin?.kind === 'library' ? { kind: 'library', urn: origin.urn } : { kind: 'own' };
      return { ...text, source, origin: localOrigin, ...(teacherDocx && { teacherDocx }),
        createdAt: text.createdAt ?? '2026-11-29T00:00:00.000Z',
        updatedAt: text.updatedAt ?? text.createdAt ?? '2026-11-29T00:00:00.000Z',
        tagIds: data.annotations.get(text.id).candidateTagIds.map(ratifiedTag) };
    })
  };
}

export function planLocalSeed(current, historical, seed) {
  const existing = new Map([...current.texts, ...historical.texts].map(text => [text.id, text]));
  const knownTags = new Set([...current.tags, ...historical.tags].map(tag => tag.id));
  const conflicts = seed.texts.filter(text => existing.has(text.id) && existing.get(text.id).latin !== text.latin)
    .map(text => text.id);
  const additions = seed.texts.filter(text => !existing.has(text.id));
  // A matching ID in an older bank is kept even when only its metadata was edited.
  const retained = seed.texts.length - additions.length;
  // The editorial corpus must be independently valid. Copy canonical tag
  // definitions absent from this store without changing historical definitions.
  const editorialTags = new Set(current.tags.map(tag => tag.id));
  const tags = seed.tags.filter(tag => !editorialTags.has(tag.id));
  const definitions = new Map([...current.tags, ...historical.tags].map(tag => [tag.id, tag]));
  const collisionTags = seed.tags.filter(tag => knownTags.has(tag.id) && JSON.stringify(definitions.get(tag.id)) !== JSON.stringify(tag));
  if (collisionTags.length) throw Error('Hay etiquetas locales que usan identificadores reservados de la programación.');
  return { conflicts, retained, additions, tags, corpus: {
    ...current, texts: [...current.texts, ...additions], tags: [...current.tags, ...tags]
  } };
}

export function rollbackLocalSeed(corpus, journal, editions) {
  const placements = editions.flatMap(edition => edition.placements);
  const usedTexts = new Set([...placements.map(item => item.source.sourceId),
    ...corpus.notebooks.flatMap(notebook => notebook.textIds)]);
  const removable = new Map(journal.additions.map(text => [text.id, JSON.stringify(text)]));
  const texts = corpus.texts.filter(text => usedTexts.has(text.id) || removable.get(text.id) !== JSON.stringify(text));
  const addedTags = new Map(journal.tags.map(tag => [tag.id, JSON.stringify(tag)]));
  const usedTags = new Set([...texts.flatMap(text => text.tagIds), ...corpus.tags.map(tag => tag.parentId),
    ...(corpus.textRevisions ?? []).flatMap(revision => revision.text.tagIds),
    ...placements.flatMap(item => item.grammaticalTagIds ?? [])]);
  const tags = corpus.tags.filter(tag => usedTags.has(tag.id) || addedTags.get(tag.id) !== JSON.stringify(tag));
  return { ...corpus, texts, tags };
}
