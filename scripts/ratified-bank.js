import { completePauMetadata } from './pau-metadata.js';
import { pauPronounSpans } from './pau-pronouns.js';
import { quarterlyAuthor, legacyQuarterlyAuthor } from './quarterly-readings.js';
import { present, sha256 } from './ratified-data.js';
import { applyR29DocumentaryCorrection, assertR29DocumentaryCoverage } from './r29-documentary.js';
import { withPauPassageConflicts } from './pau-national-storage.js';

export function bankProvenance(text, auditedPau = false) {
  if (auditedPau || text.selectividad || text.pauCv || text.teacherDocx?.pauCv ||
      text.teacherDocx?.nationalPau || text.bankProvenance === 'selectividad') return 'selectividad';
  if (text.bankProvenance === 'supplement' || text.origin?.provenance === 'supplement-D25') return 'supplement';
  return text.origin?.kind === 'library' ? 'library' : 'personal';
}

export const ratifiedTag = id => 'gram.ratified.' + id;

export function prepareLocalSeed(data, exchange) {
  assertR29DocumentaryCoverage(data);
  const seed = {
    schemaVersion: exchange.bank.payload.corpus.schemaVersion,
    notebooks: [],
    tags: [...data.concepts.values()].map(concept => ({
      id: ratifiedTag(concept.id), label: concept.label, kind: 'catalogue', parentId: null
    })),
    texts: [...data.texts.values()].map(raw => {
      const corrected = applyR29DocumentaryCorrection(data, raw);
      const { pauArchiveSource, teacherDocx: doc, origin, ...text } = corrected;
      const source = { author: null, work: null, reference: null, ...text.source };
      const teacherDocx = doc && {
        lexical: { preverb: [], phonetics: [], prefix: [], latinism: [] },
        preverbBases: null, warnings: [], ...doc,
        author: doc.author || source.author, work: doc.work || source.work,
        reference: doc.reference || source.reference
      };
      const localOrigin = origin?.kind === 'library' ? { kind: 'library', urn: origin.urn } : { kind: 'own' };
      return { ...text, source, origin: localOrigin,
        bankProvenance: bankProvenance(corrected, data.annotations.get(text.id).PAU), ...(teacherDocx && { teacherDocx }),
        createdAt: text.createdAt ?? '2026-11-29T00:00:00.000Z',
        updatedAt: text.updatedAt ?? text.createdAt ?? '2026-11-29T00:00:00.000Z',
        tagIds: data.annotations.get(text.id).candidateTagIds.map(ratifiedTag) };
    })
  };
  if (data.teachingBank) completePauMetadata(seed.texts, exchange.bank.payload.latinHashes);
  return seed;
}

// The frozen audit decides eligibility; matching live rows supply the editorial content.
// A different Latin string or a deleted row can never reuse the certified evidence.
function bindEditorialText(data, canonical, current) {
  if (!canonical || !current || current.latin !== canonical.latin) return undefined;
  return { ...structuredClone(current), literaryForm: canonical.literaryForm,
    ...(data.annotations.get(canonical.id)?.PAU && canonical.selectividad && { selectividad: { ...structuredClone(canonical.selectividad), ...structuredClone(current.selectividad ?? {}) } }),
    bankProvenance: canonical.bankProvenance ?? bankProvenance(canonical, data.annotations.get(canonical.id)?.PAU) };
}

// These consular dating formulas supplement the frozen R29 catalogue in the bank view.
const r29ConsularDates = new Map([
  ['pau.cv.2023.julio.b', 'C. Duillio et Cn. Cornelio Asina consulibus'],
  ['pau.national.archive.castilla-la-mancha-2008-extraordinaria.a', 'M. Messalā M. Pisone consulibus'],
  ['pau.national.archive.baleares-2018-ordinaria.a', 'M. Aemilio Paulo et Ser. Fuluio Nobiliore consulibus'],
  ['pau.national.ampliacion.667b584978313986d454-p01-l017', 'Marco Messala et Marco Pisone consulibus'],
  ['pau.national.ampliacion.dd1a68c91ee9d9f7d7ec-p01-l033', 'P. Claudiō Pulchrō L. Iuniō consulibus'],
  ['pau.national.ampliacion.3d9346c7617123966ad2-p01-l015', 'M. Tullio Cicerone oratore et C. Antonio consulibus'],
  ['pau.national.ampliacion.05c8f2a20b5793b67bdc-p01-l015', 'C. Duillio et Cn. Cornelio Asina consulibus'],
]);

// The audited catalogue is a read-only projection of an exact Latin witness.
 // Preserve editorial and historical tags in the stored corpus; they cannot
 // override R29's confirmed grammatical labels or transfer them to edited Latin.
export function isExactAuditedWitness(data,text) {
  const canonical=data?.texts.get(text.id);
  return Boolean(canonical && canonical.latin===text.latin);
}
// Search and reading use the same exact witness, without altering the audit.
export function auditedReadingSpans(data, text) {
  if (!isExactAuditedWitness(data, text)) return [];
  const annotation = data.annotations.get(text.id);
  const audited = Object.entries(annotation?.featureStates ?? {}).flatMap(([concept, feature]) => {
    if (feature.state !== present) return [];
    return (feature.evidence?.[feature.state] ?? []).flatMap(id => {
      const row = data.records.get(id);
      if (row?.anchor.id !== text.id || row.state !== feature.state || !row.features.includes(concept)) return [];
      const { startUtf16, endUtf16, exact } = row.anchor;
      if (text.latin.slice(startUtf16, endUtf16) !== exact) return [];
      return [{ startUtf16, endUtf16, exact, tagIds: [ratifiedTag(concept)] }];
    });
  });
  return audited.concat(pauPronounSpans(data, text));
}

export function projectAuditedTags(text, canonical) {
  const exact=Boolean(canonical && canonical.latin===text.latin);
  const date = r29ConsularDates.get(text.id);
  const dated = exact && canonical.id === text.id && date &&
    bankProvenance(canonical) === 'selectividad' && text.latin.includes(date);
  const retain=id=>!id.startsWith(exact?'gram.':'gram.ratified.');
  // Retain original spans in storage; historical grammar cannot override R29.
  const spans=text.grammaticalSpans?.map(span=>({...span,tagIds:span.tagIds.filter(retain)}))
    .filter(span=>span.tagIds.length);
  return {...text,tagIds:[...new Set([
    ...(text.tagIds ?? []).filter(retain),...(exact?canonical.tagIds:[]),
    ...(dated ? ['gram.ablativo.absoluto.datacion'] : [])])],
    ...(spans && {grammaticalSpans:spans})};
}

export async function projectActiveBankTexts(texts, release) {
    return Promise.all(texts.map(async stored => {
        const canonical = release.data.texts.get(stored.id);
        if (!canonical) return stored;
        const text = (release.data.r30Scope || release.data.r29Scope) ? await projectR29OfficialWitness(stored,canonical) : stored;
        const audited = (release.data.r30Scope || release.data.r29Scope) ? projectAuditedTags(text, canonical) : text;
        if (canonical.latin !== text.latin) return { ...audited, bankProvenance: canonical.bankProvenance };
        const pronouns = pauPronounSpans(release.data, text);
        return { ...audited, bankProvenance: canonical.bankProvenance,
            ...(pronouns.length ? { tagIds: [...new Set([...audited.tagIds, ...pronouns.flatMap(span => span.tagIds)])] } : {}),
            literaryForm: (release.data.r30Scope || release.data.r29Scope) ? canonical.literaryForm : text.literaryForm ?? canonical.literaryForm,
            ...(canonical.facsimileBold && !text.facsimileBold ? { facsimileBold: canonical.facsimileBold } : {}) };
    }));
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
  const legacyAuditedAuthors = data.legacyAuditedAuthors ?? new Map([...data.texts].map(([id, text]) => [id, legacyQuarterlyAuthor(text)]));
  const pairs = withPauPassageConflicts(data.pairs, [...texts.values()].filter(text => !unavailable.has(text.id)));
  return { ...data, texts, unavailable, pairs, auditedAuthors, legacyAuditedAuthors };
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

const sameRatifiedTag = (a,b) => a.id === b.id && a.label === b.label &&
  a.kind === b.kind && a.parentId === b.parentId;

export function planLocalSeed(current, historical, seed, append = true) {
  const existing = new Map([...current.texts, ...historical.texts].map(text => [text.id, text]));
  const conflicts = seed.texts.filter(text => existing.has(text.id) && existing.get(text.id).latin !== text.latin)
    .map(text => text.id);
  const additions = append ? seed.texts.filter(text => !existing.has(text.id) && (!(append instanceof Set) || append.has(text.id))) : [];
  // A matching ID in an older bank is kept even when only its metadata was edited.
  const retained = seed.texts.filter(text => existing.has(text.id)).length;
  // The editorial corpus must be independently valid. Copy canonical tag
  // definitions absent from this store without changing historical definitions.
  const editorialTags = new Set(current.tags.map(tag => tag.id));
  const tags = seed.tags.filter(tag => !editorialTags.has(tag.id));
  const definitions = [current, historical].map(corpus => new Map(corpus.tags.map(tag => [tag.id, tag])));
  // Compare the validated semantic fields in BOTH stores. JSON property
  // order is not a change of meaning, but real catalogue collisions remain
  // blocked rather than silently relabelling a historical notebook.
  const collisionTags = seed.tags.filter(tag => definitions.some(rows => {
    const old = rows.get(tag.id);
    return old && !sameRatifiedTag(old, tag);
  }));
  if (collisionTags.length) throw Error('Hay etiquetas locales que usan identificadores reservados de la programación: ' +
    collisionTags.slice(0,8).map(tag=>tag.id).join(', ') + (collisionTags.length>8?'…':''));
  const provenance = new Map(seed.texts.map(text => [text.id, text.bankProvenance]));
  const classified = current.texts.filter(text => !text.bankProvenance && provenance.has(text.id))
    .map(text => [text.id, provenance.get(text.id)]);
  const labels = new Map(classified);
  return { conflicts, retained, additions, tags, classified, corpus: {
    ...current, texts: [...current.texts.map(text => labels.has(text.id) ? { ...text, bankProvenance: labels.get(text.id) } : text),
      ...additions], tags: [...current.tags, ...tags]
  } };
}

// Exact before/after hashes of the 11 published factory witnesses that
// differ from R29 (nine ligature conversions and two ratified readings).
const r29FactoryVariants = new Map([["pau.cv.2006.septiembre.a","891193e45c7a17638c85d11d7f9d4b659e8fb43c91b3929e9f8ac9a8f3cc62d2","803a01936417e84accdcb70dd89cb43cb4dfd87b0dcc83b8fcd1a9b96b464fac"],["pau.cv.2008.junio.a","b59959510550e1e79c4dfa7d9411c78114ce96c7a99153ede67e57f5c91eb716","9b810fe36aa1c87dfb1d1a3169ca8ac212b3e5e4535c0a4697434f863f27414d"],["pau.cv.2008.septiembre.a","776624cbd6dd143c32c63c26099cdc926c72418427f39cb835a2d7eb7b3de639","18064ba220b0e64a027369d24ce02cdd06cd9b3cb844f013271cbbd7aa5fb736"],["pau.cv.2017.julio.a","63d266a09d8a4c972d2c9dd68f32082f58aa9af8d81ab2e70de152f3d332cc82","dd0c47d33096875d45fa4f9e385f85cbe38cdc3e33357ad42c01ea5c0c03d772"],["pau.cv.2018.junio.a","70df97eda9491e313b1bffeb16d5e833bea2ac5cb5ad1b84eba5b5d589535956","485f60289c007f7ccb71338c38292b9ef570999d8cc4853b0d8aa180c82e7cdd"],["pau.cv.2019.julio.a","9b2f11d0c0ddf4294c8c42eeb7326b17de20f16d64c7c517fe7f883c52152456","9120d00aa7489844b5fff9ad211b248a64207d122a2cc95090bbbbdbe8ec528d"],["pau.cv.2021.julio.a","dc938bc1901af5879cfe66f47c4e90c8ebb04b008101b3ea0f361fde108099ee","8ea51a25c65b4e384ae6bec0cdc4434aba323ddb98306ce512cb2acb24c7afbe"],["pau.cv.2025.julio.reserva.a","abce1635951ec3772e807fade7b31a7196840485c82f2c86cff848454c944684","59a44675651cd2fc1c6e6fb3c952c02dd48f36e16b8181a16a4b33653b36c5a5"],["pau.cv.2026.extraordinaria.a","61c2bf2cc80c2f7b1ec4bbad4e159ae979cfb5dff679de2ae1e67d36c8266816","b8a787398353e5a7475bc9434bcf00270192e49308fcb8e24f477952104ac25b"],["pau.national.seed.canarias-2026-ordinaria.b","2412506ae0539d2bbd718140347713e5e64d9e723b76619b91b900691ed6f7ec","213c698ac488384da62e1e1e79b5151d7af400cb0ad5128083d9498b4bf8b08e"],["pau.national.seed.pais-vasco-2025-extraordinaria.a-1","4f44e55912239c533940e69a5994875deb2eff412166771017fbfbd7b1f5aebe","1814fefa19920846a4c85c80c24613aae6ae95355c44839d93b7795e1235db89"]].map(([id,before,after])=>[id,{before,after}]));
export async function isKnownR29FactoryVariant(text,canonical) {
  const match=r29FactoryVariants.get(text?.id);
  if(!match || canonical?.id!==text.id || bankProvenance(canonical)!=='selectividad' ||
      typeof text.latin!=='string' || typeof canonical.latin!=='string') return false;
  return await sha256(text.latin)===match.before && await sha256(canonical.latin)===match.after;
}
export async function verifiedR29FactoryVariants(current,historical,seed) {
  const stored=new Map([...current.texts,...historical.texts].map(t=>[t.id,t]));
  const known=new Set();
  for(const canonical of seed.texts) {
    if(await isKnownR29FactoryVariant(stored.get(canonical.id),canonical)) known.add(canonical.id);
  }
  return known;
}
export async function projectR29OfficialWitness(text,canonical) {
  if(await isKnownR29FactoryVariant(text,canonical)) {
    // The active bank uses the exact audited witness and its own anchors.
    // Both original stores and historical notebook snapshots remain intact.
    return {...structuredClone(canonical),...(text.selectividad?.hecho===true&&
      {selectividad:{...canonical.selectividad,hecho:true}})};
  }
  if (canonical?.id===text.id && canonical.latin===text.latin && bankProvenance(canonical)==='selectividad') {
    // Official metadata comes from R29; original editorial fields stay stored.
    const selectividad={...canonical.selectividad,...(text.selectividad?.hecho===true&&{hecho:true})};
    return {...text,title:canonical.title,source:{...canonical.source},selectividad,
      ...(canonical.pauCv&&{pauCv:canonical.pauCv}),
      ...(canonical.facsimileBold&&{facsimileBold:structuredClone(canonical.facsimileBold)}),
      ...(canonical.editorialUnderlines&&{editorialUnderlines:structuredClone(canonical.editorialUnderlines)}),
      ...(canonical.teacherDocx&&{teacherDocx:{...(text.teacherDocx??canonical.teacherDocx),
        underlines:structuredClone(canonical.teacherDocx.underlines??[]),
        title:canonical.teacherDocx.title, author:canonical.teacherDocx.author, work:canonical.teacherDocx.work,
        reference:canonical.teacherDocx.reference,
        warnings:[...new Set([...(text.teacherDocx?.warnings??[]),...(canonical.teacherDocx.warnings??[])])]}})};
  }
  return text;
}

export function assertOfficialWitnesses(plan,seed,known=new Set()) {
  const official = new Set(seed.texts.filter(text => bankProvenance(text) === 'selectividad').map(text => text.id));
  const disputed = plan.conflicts.filter(id => official.has(id) && !known.has(id));
  if (disputed.length) throw Error('Hay fichas oficiales con latín distinto que requieren conciliación: ' + disputed.join(', '));
}

// Preserve the historical journal entries: rollback must not confuse prior
// installations or teacher edits with rows introduced by the new release.
export function planRatifiedUpgrade(current, historical, seed, previous, knownSeedIds, knownVariants,
  { restoreOfficialTags = false } = {}) {
  if (!previous?.active) throw Error('No hay una incorporación anterior activa.');
  const known = knownSeedIds && new Set(knownSeedIds);
  const append = known ? new Set(seed.texts.filter(t=>!known.has(t.id)).map(t=>t.id)) : true;
  const plan = planLocalSeed(current, historical, seed, append);
  assertOfficialWitnesses(plan,seed,knownVariants);
  const priorAdditions = new Set(previous.additions.map(text => text.id));
  // An old journal may name a locally removed row. Never overwrite its
  // rollback baseline or silently resurrect a teacher's deletion.
  if (plan.additions.some(text => priorAdditions.has(text.id)))
    throw Error('Hay fichas retiradas de la versión anterior; se requiere revisión antes de reintroducirlas.');
  const priorTags = new Map(previous.tags.map(tag => [tag.id, tag]));
  const blocked = plan.tags.filter(tag => {
    const old = priorTags.get(tag.id);
    if (!old) return false;
    // Portable Dropbox snapshots omit unused factory catalogue definitions
    // but keep their historical migration journal. Only the locally verified
    // teaching release may rehydrate matching official definitions.
    return !(restoreOfficialTags && tag.id.startsWith('gram.ratified.') &&
      tag.kind === 'catalogue' && tag.parentId === null && sameRatifiedTag(old, tag));
  });
  if (blocked.length)
    throw Error('Hay etiquetas retiradas de la versión anterior; se requiere revisión: ' +
      blocked.slice(0,8).map(tag=>tag.id).join(', ') + (blocked.length>8?'…':'') + '.');
  return plan;
}

// Keep one rollback baseline per ID; normalise a recovered definition to
// the current validated object so comparisons ignore old JSON key order.
export function mergeRatifiedTagJournal(previous, additions) {
  const tags = new Map(previous.map(tag => [tag.id,tag]));
  if (tags.size !== previous.length) throw Error('El diario anterior contiene etiquetas duplicadas.');
  for (const tag of additions) {
    const old = tags.get(tag.id);
    if (old && !sameRatifiedTag(old,tag))
      throw Error('Definición incompatible en el diario de etiquetas: ' + tag.id);
    tags.set(tag.id,tag);
  }
  return [...tags.values()];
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
