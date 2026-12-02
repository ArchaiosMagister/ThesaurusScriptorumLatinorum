import { quarterlyAuthor } from './quarterly-readings.js';

const supplements = new Set([
  'supplement.sall.cat.50.5', 'supplement.nep.alc.2.1', 'supplement.cic.deorat.3.41', 'supplement.sall.iug.85.24'
]);

export function bankProvenance(text, auditedPau = false) {
  if (auditedPau || text.selectividad || text.pauCv || text.teacherDocx?.pauCv ||
      text.teacherDocx?.nationalPau || text.bankProvenance === 'selectividad') return 'selectividad';
  if (supplements.has(text.id) || text.bankProvenance === 'supplement' ||
      text.origin?.provenance === 'supplement-D25') return 'supplement';
  return text.origin?.kind === 'library' ? 'library' : 'personal';
}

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
      return { ...text, source, origin: localOrigin,
        bankProvenance: bankProvenance(text, data.annotations.get(text.id).PAU), ...(teacherDocx && { teacherDocx }),
        createdAt: text.createdAt ?? '2026-11-29T00:00:00.000Z',
        updatedAt: text.updatedAt ?? text.createdAt ?? '2026-11-29T00:00:00.000Z',
        tagIds: data.annotations.get(text.id).candidateTagIds.map(ratifiedTag) };
    })
  };
}

// The frozen audit decides eligibility; matching live rows supply the editorial content.
// A different Latin string or a deleted row can never reuse the certified evidence.
function bindEditorialText(data, canonical, current) {
  if (!canonical || !current || current.latin !== canonical.latin) return undefined;
  return { ...structuredClone(current), literaryForm: canonical.literaryForm,
    ...(data.annotations.get(canonical.id)?.PAU && canonical.selectividad && { selectividad: { ...structuredClone(canonical.selectividad), ...structuredClone(current.selectividad ?? {}) } }),
    bankProvenance: canonical.bankProvenance ?? bankProvenance(canonical, data.annotations.get(canonical.id)?.PAU) };
}

// The audited catalogue is a read-only projection of an exact Latin witness.
 // Preserve editorial and historical tags in the stored corpus; they cannot
 // override R29's confirmed grammatical labels or transfer them to edited Latin.
export function projectAuditedTags(text, canonical) {
  if (!canonical || canonical.latin !== text.latin) return {...text,
    tagIds:(text.tagIds ?? []).filter(id=>!id.startsWith('gram.ratified.'))};
  return {...text,tagIds:[...new Set([
    ...(text.tagIds ?? []).filter(id=>!id.startsWith('gram.')),
    ...canonical.tagIds])]};
}

export function bindLocalRatifiedTexts(data, liveTexts) {
  const live = new Map(liveTexts.map(text => [text.id, text]));
  const unavailable = new Set(data.unavailable ?? []);
  const texts = new Map([...data.texts].map(([id, canonical]) => {
    const current = bindEditorialText(data, canonical, live.get(id));
    if (!current) unavailable.add(id);
    return [id, current ?? canonical];
  }));
  const auditedAuthors = data.auditedAuthors ?? new Map([...data.texts].map(([id, text]) => [id, quarterlyAuthor(text)]));
  return { ...data, texts, unavailable, auditedAuthors };
}

// Compare only selected live rows using the same editorial normalization.
export function assertQuarterlySourceCurrent(data, liveTexts, plan) {
  const live = new Map(liveTexts.map(text => [text.id, text]));
  for (const { text } of plan) {
    const current = bindEditorialText(data, data.texts.get(text.id), live.get(text.id));
    if (data.unavailable?.has(text.id) || !current || JSON.stringify(current) !== JSON.stringify(text)) {
      throw Error('El banco cambió desde la previsualización: ' + text.title + '. Cierra el creador y vuelve a abrirlo para actualizar las fichas.');
    }
  }
}

// An active journal belongs to one exact release. Treat a new release as
// a migration requiring its own verified plan, never as an already installed bank.
export function assertRatifiedJournalCompatibility(previous, nextSha256) {
  if (previous?.active && previous.releaseSha256 !== nextSha256)
    throw Error('Hay una versión distinta del banco activa. Se requiere una migración verificada; tus datos no se han modificado.');
}

export function planLocalSeed(current, historical, seed, append = true) {
  const existing = new Map([...current.texts, ...historical.texts].map(text => [text.id, text]));
  const knownTags = new Set([...current.tags, ...historical.tags].map(tag => tag.id));
  const conflicts = seed.texts.filter(text => existing.has(text.id) && existing.get(text.id).latin !== text.latin)
    .map(text => text.id);
  const additions = append ? seed.texts.filter(text => !existing.has(text.id) && (!(append instanceof Set) || append.has(text.id))) : [];
  // A matching ID in an older bank is kept even when only its metadata was edited.
  const retained = seed.texts.filter(text => existing.has(text.id)).length;
  // The editorial corpus must be independently valid. Copy canonical tag
  // definitions absent from this store without changing historical definitions.
  const editorialTags = new Set(current.tags.map(tag => tag.id));
  const tags = seed.tags.filter(tag => !editorialTags.has(tag.id));
  const definitions = new Map([...current.tags, ...historical.tags].map(tag => [tag.id, tag]));
  const collisionTags = seed.tags.filter(tag => knownTags.has(tag.id) && JSON.stringify(definitions.get(tag.id)) !== JSON.stringify(tag));
  if (collisionTags.length) throw Error('Hay etiquetas locales que usan identificadores reservados de la programación.');
  const provenance = new Map(seed.texts.map(text => [text.id, text.bankProvenance]));
  const classified = current.texts.filter(text => !text.bankProvenance && provenance.has(text.id))
    .map(text => [text.id, provenance.get(text.id)]);
  const labels = new Map(classified);
  return { conflicts, retained, additions, tags, classified, corpus: {
    ...current, texts: [...current.texts.map(text => labels.has(text.id) ? { ...text, bankProvenance: labels.get(text.id) } : text),
      ...additions], tags: [...current.tags, ...tags]
  } };
}

export function assertOfficialWitnesses(plan,seed) {
  const official = new Set(seed.texts.filter(text => bankProvenance(text) === 'selectividad').map(text => text.id));
  const disputed = plan.conflicts.filter(id => official.has(id));
  if (disputed.length) throw Error('Hay fichas oficiales con latín distinto que requieren conciliación: ' + disputed.join(', '));
}

// Preserve the historical journal entries: rollback must not confuse prior
// installations or teacher edits with rows introduced by the new release.
export function planRatifiedUpgrade(current, historical, seed, previous, knownSeedIds) {
  if (!previous?.active) throw Error('No hay una incorporación anterior activa.');
  const known = knownSeedIds && new Set(knownSeedIds);
  const append = known ? new Set(seed.texts.filter(t=>!known.has(t.id)).map(t=>t.id)) : true;
  const plan = planLocalSeed(current, historical, seed, append);
  assertOfficialWitnesses(plan,seed);
  const priorAdditions = new Set(previous.additions.map(text => text.id));
  // An old journal may name a locally removed row. Never overwrite its
  // rollback baseline or silently resurrect a teacher's deletion.
  if (plan.additions.some(text => priorAdditions.has(text.id)))
    throw Error('Hay fichas retiradas de la versión anterior; se requiere revisión antes de reintroducirlas.');
  const priorTags = new Set(previous.tags.map(tag => tag.id));
  if (plan.tags.some(tag => priorTags.has(tag.id)))
    throw Error('Hay etiquetas retiradas de la versión anterior; se requiere revisión.');
  return plan;
}

export function rollbackLocalSeed(corpus, journal, editions) {
  const placements = editions.flatMap(edition => edition.placements);
  const usedTexts = new Set([...placements.map(item => item.source.sourceId),
    ...corpus.notebooks.flatMap(notebook => notebook.textIds)]);
  const removable = new Map(journal.additions.map(text => [text.id, JSON.stringify(text)]));
  const classifications = new Map(journal.classified ?? []);
  const texts = corpus.texts.filter(text => usedTexts.has(text.id) || removable.get(text.id) !== JSON.stringify(text))
    .map(text => {
      if (!classifications.has(text.id) || classifications.get(text.id) !== text.bankProvenance) return text;
      const { bankProvenance, ...original } = text;
      return original;
    });
  const addedTags = new Map(journal.tags.map(tag => [tag.id, JSON.stringify(tag)]));
  const usedTags = new Set([...texts.flatMap(text => text.tagIds), ...corpus.tags.map(tag => tag.parentId),
    ...(corpus.textRevisions ?? []).flatMap(revision => revision.text.tagIds),
    ...placements.flatMap(item => item.grammaticalTagIds ?? [])]);
  const tags = corpus.tags.filter(tag => usedTags.has(tag.id) || addedTags.get(tag.id) !== JSON.stringify(tag));
  return { ...corpus, texts, tags };
}
