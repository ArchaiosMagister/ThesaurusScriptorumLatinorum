import * as releaseConfig from './ratified-release-config.js';
const { releaseSha256: bundledSha256 } = releaseConfig;
import { WorkspaceRepository } from '../storage/workspace-repository.js';
import { sha256, validateRatifiedPackage, r29ProjectionHashes, r30SealFormat, r30EditorialFormat, teachingSealFormat } from './ratified-data.js';
import { prepareLocalSeed, planLocalSeed, rollbackLocalSeed, assertRatifiedJournalCompatibility, planRatifiedUpgrade, mergeRatifiedTagJournal, assertOfficialWitnesses, verifiedR29FactoryVariants } from './ratified-bank.js';
import { validateCorpus } from '../core/validation.js';
import { emptyCorpus } from '../core/model.js';
import { ratifiedJournalKey, r30JournalSchema, ratifiedJournalLimit, validateRatifiedJournal } from '../../../ratified-journal.js';

let load;
const privateSha = r29ProjectionHashes.local;
export const legacyAuditSha = '59162cc768ab0c1e8e1cc5cef292a2a894bd48bb553fe074982c67c72e8f5bfe';
export const immutablePublicBank = [r30SealFormat, r30EditorialFormat, teachingSealFormat].includes(releaseConfig.productionSeal?.format);
const teachingBank = releaseConfig.productionSeal?.format === teachingSealFormat;
export const supportsHistoricalAudit = !teachingBank && (Boolean(releaseConfig.r29Scope) || immutablePublicBank);
const privateCacheName = 'scrinium-private-audit-r29:' + new URL('../../../',import.meta.url).href;
const auditRequest = digest => new Request(new URL('./local-audit-'+digest+'.json',import.meta.url));
export const supportsPrivateAudit = !teachingBank && (releaseConfig.r29Scope === 'public-pau' || immutablePublicBank);

async function decodeRelease(bytes, releaseSha256, scope, seal) {
  if (await sha256(bytes) !== releaseSha256) throw Error('La huella del banco ratificado no coincide.');
  const bundle = JSON.parse(new TextDecoder().decode(bytes));
  if (seal && seal.packageSha256 !== releaseSha256) throw Error('El sello no corresponde a esta versión.');
  if (scope && (bundle.r29Projection?.scope !== scope || r29ProjectionHashes[scope] !== releaseSha256))
    throw Error('Alcance R29 incompatible.');
  const data = await validateRatifiedPackage(bundle, seal);
  const seed = validateCorpus(prepareLocalSeed(data, bundle.exchange));
  const commonOptions = data.r30Scope ? bundle.commonOptions : undefined;
  return { data: { ...data, auditReleaseSha256:releaseSha256, texts:new Map(seed.texts.map(t=>[t.id,t])) },
    seed, releaseSha256, scope: data.r30Scope ?? scope, ...(commonOptions && { commonOptions, journalVersion: 30 }) };
}
// CacheStorage is local to this origin. The immutable audit archive is never
// requested from the network and never included in the public build.
const archivedLoads = new Map();
function archiveScope(digest) {
  if(digest===privateSha) return 'local';
  if(digest===r29ProjectionHashes['public-pau']) return 'public-pau';
  if(digest===legacyAuditSha) return undefined;
  throw Error('Huella de auditoría desconocida.');
}
async function readArchive(digest) {
  const scope=archiveScope(digest);
  if(!archivedLoads.has(digest)) archivedLoads.set(digest,(async()=>{
    const cache=await caches.open(privateCacheName);
    const response=await cache.match(auditRequest(digest));
    if(!response) throw Error('Falta el archivo de auditoría '+(digest===legacyAuditSha?'histórico R16':scope==='local'?'privado R29':'público R29')+'. Impórtalo desde Administración; tus datos se conservan.');
    return decodeRelease(await response.arrayBuffer(),digest,scope);
  })().catch(error=>{archivedLoads.delete(digest);throw error;}));
  return archivedLoads.get(digest);
}
async function cacheAudit(file, allowed) {
  if (!file || file.size > 30_000_000) throw Error('Selecciona el JSON de auditoría, no el ZIP.');
  const bytes=await file.arrayBuffer(), digest=await sha256(bytes);
  if(!allowed.includes(digest)) throw Error('El archivo no coincide con una auditoría autorizada.');
  const result=await decodeRelease(bytes,digest,archiveScope(digest));
  const cache=await caches.open(privateCacheName);
  await cache.put(auditRequest(digest),new Response(bytes,{headers:{'Content-Type':'application/json'}}));
  archivedLoads.delete(digest);
  return result;
}
export async function stagePrivateAudit(file) {
  if (!supportsPrivateAudit) throw Error('Esta compilación no admite la ampliación privada.');
  return cacheAudit(file,[privateSha]);
}
export async function stageHistoricalAudit(file) {
  if (!supportsHistoricalAudit) throw Error('Esta compilación no admite archivos de auditoría históricos.');
  return cacheAudit(file,[legacyAuditSha,r29ProjectionHashes['public-pau']]);
}
export async function loadRatifiedReleaseForSha(digest) {
  if(digest===bundledSha256) return loadBundledRelease();
  if(!supportsHistoricalAudit) throw Error('No se admite esta versión histórica de la auditoría.');
  return readArchive(digest);
}
export async function loadRatifiedRelease() {
  if (supportsPrivateAudit && !immutablePublicBank) {
    const journal=await new WorkspaceRepository().readRatifiedSeed();
    if(journal?.releaseSha256===privateSha) return readArchive(privateSha);
  }
  return loadBundledRelease();
}
async function loadBundledRelease() {
  return load ??= (async () => {
    const releaseSha256=bundledSha256;
    let bytes;
    if (typeof releaseConfig.embeddedRelease === 'string') {
      bytes = new TextEncoder().encode(releaseConfig.embeddedRelease);
    } else {
      const url = new URL('./ratified-release-' + releaseSha256 + '.json', import.meta.url);
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const response = await fetch(url);
          if (!response.ok) throw Error('HTTP ' + response.status);
          bytes = await response.arrayBuffer();
          break;
        } catch (error) {
          if (!(error instanceof TypeError) || attempt === 2)
            throw Error('Lectura del archivo del banco: ' + error.message, { cause: error });
          // WebKit can interrupt a large fetch when the first worker takes control.
          await new Promise(resolve => setTimeout(resolve, 300));
        }
      }
    }
    return decodeRelease(bytes,releaseSha256,releaseConfig.r29Scope,releaseConfig.productionSeal);
  })().catch(error => { load = undefined; throw error; });
}

export async function installRatifiedSeed(workspace, historical, seed, reactivate = false, { protect, release } = {}) {
  const releaseSha256=release?.releaseSha256 ?? bundledSha256;
  const scope=release?.scope ?? releaseConfig.r29Scope;
  const schema = scope ? (release?.journalVersion === 30 ? r30JournalSchema : 2) : 1;
  for (let attempt = 0; attempt < 3; attempt++) {
    const previous = await workspace.readRatifiedSeed();
    const upgrading = previous?.active && previous.releaseSha256 !== releaseSha256;
    if (!upgrading || !(releaseConfig.productionSeal || scope)) assertRatifiedJournalCompatibility(previous, releaseSha256);
    if (previous?.active && !upgrading && [1, 2, r30JournalSchema].includes(previous.provenanceSchema)) return previous;
    if (supportsPrivateAudit && !immutablePublicBank && previous?.releaseSha256===privateSha && releaseSha256!==privateSha) throw Error('El banco privado está activo o reservado. Reimporta su auditoría antes de continuar.');
    if (previous && !previous.active && !reactivate && !immutablePublicBank) return previous;
    let knownSeedIds;
    const fromLegacy = previous?.fromLegacy === true || previous?.releaseSha256 === releaseConfig.legacyReleaseSha256 && Boolean(releaseConfig.legacyReleaseSha256);
    if (upgrading && scope) {
      knownSeedIds = [2, r30JournalSchema].includes(previous.provenanceSchema) ? previous.seedIds :
        previous.releaseSha256 === releaseConfig.legacyReleaseSha256 ?
          [...new Set([...releaseConfig.legacySeedIds, ...previous.additions.map(t=>t.id)])] : undefined;
      // Every R29 private witness belongs to R16. A public-only R16 migration
      // must not cause these old personal withdrawals to be reintroduced.
      if (scope==='local' && fromLegacy && Array.isArray(knownSeedIds))
        knownSeedIds=[...new Set([...knownSeedIds,...seed.texts.filter(t=>t.bankProvenance!=='selectividad').map(t=>t.id)])];
      if (!Array.isArray(knownSeedIds) || knownSeedIds.length > ratifiedJournalLimit(previous) ||
          new Set(knownSeedIds).size !== knownSeedIds.length ||
          knownSeedIds.some(id=>typeof id!=='string'||!id.trim()))
        throw Error('No se puede identificar de forma segura el censo anterior; se conservan tus datos.');
    }
    const snapshot = upgrading || scope ? await workspace.snapshot() : undefined;
    const current = snapshot ? (snapshot.corpus ?? { corpus: emptyCorpus(), revision: 0 }) : await workspace.loadCorpus();
    const knownVariants=scope ? await verifiedR29FactoryVariants(current.corpus,historical,seed) : undefined;
    const plan = upgrading ? planRatifiedUpgrade(current.corpus, historical, seed, previous, knownSeedIds, knownVariants,
      { restoreOfficialTags: teachingBank && releaseSha256 === bundledSha256 && release?.data?.teachingBank === true }) :
      planLocalSeed(current.corpus, historical, seed, !previous?.active);
    if (scope) assertOfficialWitnesses(plan,seed,knownVariants);
    if (upgrading || (scope && (current.corpus.texts.length || historical.texts.length || snapshot.editions.length))) {
      if (typeof protect !== 'function') throw Error('La migración requiere una copia de recuperación verificada.');
      const { assertPortableQuarterlyEditions } = await import('./quarterly-portability.js');
      await assertPortableQuarterlyEditions([...snapshot.editions.map(row => row.edition),
        ...snapshot.history.flatMap(event => [event.before, event.after]).filter(Boolean)],release?.data);
      await protect('Antes de actualizar el banco ratificado');
    }
    const normalized = validateCorpus(plan.corpus);
    const addedIds = new Set(plan.additions.map(text => text.id));
    const addedTags = new Set(plan.tags.map(tag => tag.id));
    const priorAdditions = new Map((previous?.active ? previous.additions : []).map(text => [text.id, text]));
    const classified = new Map(plan.classified);
    const journal = { active: true, releaseSha256, provenanceSchema: schema,
      ...(scope && {fromLegacy,seedIds:[...new Set([...(knownSeedIds ?? []), ...seed.texts.map(t=>t.id)])]}),
      ...(schema === r30JournalSchema && { factoryPauIds: seed.texts.filter(t => t.bankProvenance === 'selectividad').map(t => t.id) }),
      ...(release?.data?.teachingBank && { teachingBank:true }),
      retained: plan.retained,
      conflicts: plan.conflicts.filter(id=>!knownVariants?.has(id)),
      classified: [...new Map([...(previous?.active ? previous.classified ?? [] : []),
        ...plan.classified.filter(([id]) => !priorAdditions.has(id))])],
      additions: [...normalized.texts.filter(text => addedIds.has(text.id)),
        ...[...priorAdditions.values()].map(text => {
          const bankProvenance = classified.get(text.id);
          if (!bankProvenance) return text;
          // Place the new field where validateCorpus emits it so the
          // byte-for-byte rollback comparison stays canonical.
          return validateCorpus({ schemaVersion: normalized.schemaVersion, tags: normalized.tags, notebooks: [],
            texts: [{ ...text, bankProvenance }] }).texts[0];
        })],
      tags: mergeRatifiedTagJournal(previous?.active ? previous.tags : [], normalized.tags.filter(tag => addedTags.has(tag.id))) };
    if (schema === r30JournalSchema) validateRatifiedJournal({ key: ratifiedJournalKey, value: journal });
    try {
      await workspace.saveCorpus(normalized, current.revision, { previous, journal,
        ...(snapshot && { expectedWorkspaceRevision: snapshot.workspaceRevision }) });
      return journal;
    } catch (error) {
      if (error.name !== 'WorkspaceConflictError' || attempt === 2) throw error;
    }
  }
}

export async function deactivateRatifiedSeed(workspace, historical) {
  if (immutablePublicBank) throw Error('El banco PAU de R30 permanece activo.');
  const previous = await workspace.readRatifiedSeed();
  if (!previous?.active) return previous;
  const snapshot = await workspace.snapshot();
  const current = snapshot.corpus ?? { corpus: emptyCorpus(), revision: 0 };
  const editions = [...snapshot.editions.map(item => item.edition),
    ...snapshot.history.flatMap(event => [event.before, event.after]).filter(item => Array.isArray(item?.placements))];
  const historicalBooks = { placements: historical.notebooks.flatMap(book =>
    book.textIds.map(sourceId => ({ source: { sourceId } }))) };
  const rollback = rollbackLocalSeed(current.corpus, previous, [...editions, historicalBooks]);
  const journal = { active: false, releaseSha256: previous.releaseSha256,
    ...(previous.provenanceSchema === r30JournalSchema && { provenanceSchema: r30JournalSchema }) };
  await workspace.saveCorpus(rollback, current.revision, { previous, journal,
    expectedWorkspaceRevision: snapshot.workspaceRevision });
  return journal;
}
