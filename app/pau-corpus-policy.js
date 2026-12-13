import { ratifiedJournalKey, r30JournalSchema, scopedRatifiedJournal, factoryPauIdsOf, compatibleTeachingJournal } from './ratified-journal.js';

// Shipped PAU records have reserved IDs; locally imported official records
// have doc.* or pau.national.<digest> IDs and are portable, read-only sources.
export const isBundledPau = text => typeof text?.id === 'string' &&
  (text.id.startsWith('pau.cv.') || text.id.startsWith('pau.national.seed.') || text.id.startsWith('pau.national.ampliacion.'));
const extremaduraModelIds = new Set([
  'pau.national.seed.extremadura-2025-ordinaria.texto',
  'pau.national.seed.extremadura-2026-ordinaria.texto',
]);
export const isPauModel = text => text?.selectividad?.model === 'Modelo orientativo' ||
  extremaduraModelIds.has(text?.id);

// Documentary provenance is independent of storage layout, availability of
// complete call metadata, and the factory release's additional ID census.
export const isPauSource = text => Boolean(isBundledPau(text) || isPauModel(text) ||
  text?.selectividad || text?.pauCv || text?.teacherDocx?.pauCv ||
  text?.teacherDocx?.nationalPau || text?.bankProvenance === 'selectividad');
export const isOfficialPauSource = text => isPauSource(text) && !isPauModel(text);

const versions = ['pauCvSeedVersion', 'pauNationalSeedVersion'];

// A validated legacy backup can serialize these four fields in any order.
// Tag identity is semantic, not the insertion order of its JSON properties.
// Do not accept changes of label, kind or parent as a compatible definition.
const sameTagDefinition = (a, b) => a.id === b.id && a.label === b.label &&
  a.kind === b.kind && a.parentId === b.parentId;

function collectTagIds(text) {
  return [...(text.tagIds ?? []), ...(text.grammaticalSpans ?? []).flatMap(span => span.tagIds ?? [])];
}

// Archive historical dependencies, but do not distribute active factory rows.
// Linked sources are retained as a snapshot in the historical corpus only.
export function projectPauCorpus(corpus, factoryPauIds = new Set()) {
  const result = structuredClone(corpus);
  const required = new Set((result.notebooks ?? []).flatMap(book => {
    const retained = new Set((book.retainedTexts ?? []).map(item => item.textId));
    return book.textIds.filter(id => !retained.has(id));
  }));
  const removed = result.texts.filter(text => (isBundledPau(text) || factoryPauIds.has(text.id) || isPauModel(text)) && !required.has(text.id));
  const removedIds = new Set(removed.map(text => text.id));
  result.texts = result.texts.filter(text => !removedIds.has(text.id));
  const originalTags = new Map(result.tags.map(tag => [tag.id, tag]));
  const candidate = new Set();
  const needed = new Set();
  function include(set, id) {
    if (!id || set.has(id)) return;
    set.add(id);
    include(set, originalTags.get(id)?.parentId);
  }
  for (const text of removed) for (const id of collectTagIds(text)) include(candidate, id);
  for (const text of [...result.texts, ...(result.textRevisions ?? []).map(row => row.text)])
    for (const id of collectTagIds(text)) include(needed, id);
  // Preserve deliberately configured/custom definitions, including ancestors.
  for (const tag of result.tags) if (tag.kind !== 'catalogue' || !candidate.has(tag.id)) include(needed, tag.id);
  result.tags = result.tags.filter(tag => !candidate.has(tag.id) || needed.has(tag.id));
  for (const key of versions) delete result[key];
  return result;
}

const ratifiedJournalRow=stores=>stores?.meta?.find(([key])=>key===ratifiedJournalKey)?.[1];
export function projectPauEditor(editor) {
  const projected = structuredClone(editor);
  for (const stores of Object.values(projected)) {
    const row = stores.corpus?.[0]?.[1];
    const journal=ratifiedJournalRow(stores)?.value;
    const factoryPauIds = factoryPauIdsOf(journal);
    if (row) row.corpus = projectPauCorpus(row.corpus, factoryPauIds);
    // R29's installation journal is local rollback metadata, not a second
    // route for distributing the official corpus through Dropbox.
    if (scopedRatifiedJournal(journal))
      journal.additions=journal.additions.filter(text=>!isBundledPau(text) && !factoryPauIds.has(text.id));
  }
  return projected;
}

// Historical release identities are the ones recognized by ratified-install.js
// and ratified-data.js. They identify old local migration metadata, not trusted
// sources of official PAU texts. In particular R29's private census includes
// personal IDs that a fresh public installation has never seen.
const legacyDropboxReleases = new Map([
  ['59162cc768ab0c1e8e1cc5cef292a2a894bd48bb553fe074982c67c72e8f5bfe', 1],
  ['1957edaaf1ad18564b59d6063b7aed080030e057dbe4f7adef157b01ea408097', 2],
  ['e1ea4b91770d416377c7c3bd98e4a812ef35481e54941ccf9288d06f530a3275', 2]
]);

function compatibleLegacyDropboxJournal(remote, installed) {
  const schema = remote.provenanceSchema ?? 1;
  const knownSchema = legacyDropboxReleases.get(remote.releaseSha256);
  if (knownSchema === schema || (remote.active === false && knownSchema !== undefined)) return true;
  // A prior scoped journal from a migration on this device is also safe:
  // every former seed must be in the installed journal's accumulated census.
  if (remote.active !== true || schema !== 2 || !remote.seedIds?.length) return false;
  const knownIds = new Set(installed.seedIds);
  return remote.seedIds.every(id => knownIds.has(id));
}

// A Dropbox snapshot does not install or roll back the bundled teaching bank.
// The local installation is the authority for its migration journal. Older
// R30 snapshots may have a different release digest but a compatible census;
// snapshots predating the journal can also restore their personal data.
export function keepsInstalledTeachingJournal(incoming, local) {
  const remote = ratifiedJournalRow(incoming)?.value;
  const installed = ratifiedJournalRow(local)?.value;
  if (installed?.active !== true || installed.teachingBank !== true ||
      installed.provenanceSchema !== r30JournalSchema) return false;
  return !remote ||
    (remote.releaseSha256 === installed.releaseSha256 &&
      (remote.active === false || compatibleTeachingJournal(remote, installed))) ||
    (remote.releaseSha256 !== installed.releaseSha256 &&
      (compatibleTeachingJournal(remote, installed) ||
        compatibleLegacyDropboxJournal(remote, installed)));
}

// Used only when applying a scoped Dropbox snapshot, never by full backups.
// Preserve the exact local rollback baseline for factory additions.
export function restorePauJournal(incoming,local) {
  const remote=ratifiedJournalRow(incoming)?.value;
  const previous=ratifiedJournalRow(local)?.value;
  if (keepsInstalledTeachingJournal(incoming, local)) {
    const next=structuredClone(incoming);
    const meta=new Map(next.meta ?? []);
    meta.set(ratifiedJournalKey,structuredClone(ratifiedJournalRow(local)));
    next.meta=[...meta].sort(([a],[b]) => a.localeCompare(b,'en'));
    return next;
  }
  if (!scopedRatifiedJournal(remote)) return incoming;
  if (!scopedRatifiedJournal(previous) || previous.provenanceSchema !== remote.provenanceSchema || previous.releaseSha256!==remote.releaseSha256)
    throw Error('Incorpora primero la misma versión del banco ratificado antes de recuperar la copia de Dropbox. Tus datos se conservan.');
  const next=structuredClone(incoming);
  const target=ratifiedJournalRow(next).value;
  const factoryPauIds = factoryPauIdsOf(previous);
  const factory = text => isBundledPau(text) || factoryPauIds.has(text.id);
  if (previous.provenanceSchema === r30JournalSchema) target.factoryPauIds = [...factoryPauIds];
  const portable=new Map(target.additions.filter(text=>!factory(text)).map(text=>[text.id,text]));
  const additions=[];
  for(const text of previous.additions) {
    if(factory(text)) additions.push(structuredClone(text));
    else if(portable.has(text.id)) {
      additions.push(portable.get(text.id));
      portable.delete(text.id);
    }
  }
  target.additions=[...additions,...portable.values()];
  return next;
}

// Reattach the installed factory records to a personal snapshot. A source
// imported by a teacher has no factory equivalent and cannot be overwritten.
export function restorePauRows(incoming, local, { validate, retainImported = false, preserveHistory, equal = (a,b) => JSON.stringify(a) === JSON.stringify(b) }) {
  const next = structuredClone(incoming);
  const installed = local.corpus?.[0]?.[1];
  if (!installed) return next;
  const source = installed.corpus;
  const factoryPauIds = factoryPauIdsOf(ratifiedJournalRow(local)?.value);
  const factory = text => isBundledPau(text) || factoryPauIds.has(text.id);
  const official = source.texts.filter(text => isPauSource(text) || factory(text));
  if (!official.length && !versions.some(key => source[key])) return next;
  let row = next.corpus?.[0]?.[1];
  if (!row) {
    if (!official.length) return next;
    row = { ...installed, corpus: { schemaVersion: source.schemaVersion, texts: [], tags: [], notebooks: [] } };
    next.corpus = [['current', row]];
  }
  let remote = row.corpus;
  // A verified full backup may contain edited factory rows from old releases.
  // Reconcile those against installed sources without throwing away the
  // original text or any notebook that refers to it.
  if (preserveHistory) {
    const canonicalSources = official.filter(text => factory(text) && !isPauModel(text));
    const definitions = new Map(source.tags.map(tag=>[tag.id,tag]));
    const needed = new Set();
    function include(id) {
      if (!id || needed.has(id)) return;
      needed.add(id);
      include(definitions.get(id)?.parentId);
    }
    for (const text of canonicalSources) for (const id of collectTagIds(text)) include(id);
    remote = preserveHistory(remote, {schemaVersion:source.schemaVersion,
      texts:canonicalSources, tags:source.tags.filter(tag=>needed.has(tag.id)), notebooks:[]}, validate).corpus;
  }
  const textMap = new Map(remote.texts.map(text => [text.id, text]));
  const tags = new Map(remote.tags.map(tag => [tag.id, tag]));
  const localTags = new Map(source.tags.map(tag => [tag.id, tag]));
  function register(id) {
    const definition = localTags.get(id);
    if (!definition) {
      if (!tags.has(id)) throw Error('Falta una etiqueta de una ficha PAU protegida.');
      return;
    }
    const previous = tags.get(id);
    if (previous && !sameTagDefinition(previous, definition)) throw Error('Definición incompatible de etiqueta PAU: ' + id);
    if (!previous) tags.set(id, definition);
    if (definition.parentId) register(definition.parentId);
  }
  const withoutProgress = text => {
    const copy = structuredClone(text);
    if (copy.selectividad) delete copy.selectividad.hecho;
    return copy;
  };
  for (const text of official) {
    const saved = textMap.get(text.id);
    const canonical = withoutProgress(text);
    // Historical model dependencies are only available if the incoming
    // notebook still needs them; ordinary new uses are blocked by the bank.
    if (isPauModel(text) && !saved) continue;
    if (!factory(text) && !isPauModel(text)) {
      if (!saved && !retainImported) throw Error('La copia no contiene una ficha PAU importada y protegida: ' + text.title);
      if (saved && !equal(canonical, withoutProgress(saved)))
        throw Error('La copia intenta modificar una ficha PAU importada y protegida: ' + text.title);
    }
    // A linked historical source can carry a distinct snapshot. Do not silently
    // change a notebook that depends on that source without a retained version.
    if (saved && !equal(canonical, withoutProgress(saved)) && (remote.notebooks ?? []).some(book =>
        book.textIds.includes(text.id) && !(book.retainedTexts ?? []).some(item => item.textId === text.id)))
      throw Error('Hay un cuaderno histórico con una versión distinta de una ficha PAU: ' + text.title);
    for (const id of collectTagIds(canonical)) register(id);
    textMap.set(text.id, canonical);
  }
  const corpus = {...remote, texts:[...textMap.values()], tags:[...tags.values()]};
  for (const key of versions) {
    if (source[key] !== undefined) corpus[key] = source[key];
    else delete corpus[key];
  }
  row.corpus = validate(corpus);
  if (next.meta) {
    const meta = new Map(next.meta);
    const current = meta.get('workspace-revision');
    if ((current?.value ?? 0) < row.revision) {
      meta.set('workspace-revision', {key:'workspace-revision', value:row.revision});
      next.meta = [...meta].sort(([a],[b]) => a.localeCompare(b,'en'));
    }
  }
  return next;
}
