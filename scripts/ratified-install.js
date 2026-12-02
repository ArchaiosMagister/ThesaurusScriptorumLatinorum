import * as releaseConfig from './ratified-release-config.js';
const { releaseSha256: bundledSha256 } = releaseConfig;
import { WorkspaceRepository } from '../storage/workspace-repository.js';
import { sha256, validateRatifiedPackage, r29ProjectionHashes } from './ratified-data.js';
import { prepareLocalSeed, planLocalSeed, rollbackLocalSeed, assertRatifiedJournalCompatibility, planRatifiedUpgrade, assertOfficialWitnesses } from './ratified-bank.js';
import { validateCorpus } from '../core/validation.js';
import { emptyCorpus } from '../core/model.js';

let load;
const privateSha = r29ProjectionHashes.local;
const privateCacheName = 'scrinium-private-audit-r29:' + new URL('../../../',import.meta.url).href;
const privateRequest = () => new Request(new URL('./local-audit-'+privateSha+'.json',import.meta.url));
export const supportsPrivateAudit = releaseConfig.r29Scope === 'public-pau';

async function decodeRelease(bytes, releaseSha256, scope, seal) {
  if (await sha256(bytes) !== releaseSha256) throw Error('La huella del banco ratificado no coincide.');
  const bundle = JSON.parse(new TextDecoder().decode(bytes));
  if (seal && seal.packageSha256 !== releaseSha256) throw Error('El sello no corresponde a esta versión.');
  if (scope && (bundle.r29Projection?.scope !== scope || r29ProjectionHashes[scope] !== releaseSha256))
    throw Error('Alcance R29 incompatible.');
  const data = await validateRatifiedPackage(bundle, seal);
  const seed = validateCorpus(prepareLocalSeed(data, bundle.exchange));
  return { data: {...data,texts:new Map(seed.texts.map(t=>[t.id,t]))},seed,releaseSha256,scope };
}
let privateLoad;
async function readPrivateAudit() {
  return privateLoad ??= (async()=>{
    const cache=await caches.open(privateCacheName);
    const response=await cache.match(privateRequest());
    if(!response) throw Error('Falta el archivo de auditoría privado R29. Vuelve a importarlo desde Administración; tus datos se conservan.');
    return decodeRelease(await response.arrayBuffer(),privateSha,'local');
  })().catch(error=>{privateLoad=undefined;throw error;});
}
export async function stagePrivateAudit(file) {
  if (!supportsPrivateAudit) throw Error('Esta compilación no admite la ampliación privada.');
  if (!file || file.size > 30_000_000) throw Error('Selecciona el JSON privado R29, no el ZIP.');
  const bytes=await file.arrayBuffer();
  const result=await decodeRelease(bytes,privateSha,'local');
  const cache=await caches.open(privateCacheName);
  await cache.put(privateRequest(),new Response(bytes,{headers:{'Content-Type':'application/json'}}));
  privateLoad=undefined;
  return result;
}
export async function loadRatifiedRelease() {
  if (supportsPrivateAudit) {
    const journal=await new WorkspaceRepository().readRatifiedSeed();
    if(journal?.releaseSha256===privateSha) return readPrivateAudit();
  }
  return load ??= (async () => {
    const releaseSha256=bundledSha256;
    let bytes;
    if (typeof releaseConfig.embeddedRelease === 'string') {
      bytes = new TextEncoder().encode(releaseConfig.embeddedRelease);
    } else {
      try {
        const response = await fetch(new URL('./ratified-release-' + releaseSha256 + '.json', import.meta.url));
        if (!response.ok) throw Error('HTTP ' + response.status);
        bytes = await response.arrayBuffer();
      } catch (error) {
        throw Error('Lectura del archivo del banco: ' + error.message, { cause: error });
      }
    }
    return decodeRelease(bytes,releaseSha256,releaseConfig.r29Scope,releaseConfig.productionSeal);
  })().catch(error => { load = undefined; throw error; });
}

export async function installRatifiedSeed(workspace, historical, seed, reactivate = false, { protect, release } = {}) {
  const releaseSha256=release?.releaseSha256 ?? bundledSha256;
  const scope=release?.scope ?? releaseConfig.r29Scope;
  for (let attempt = 0; attempt < 3; attempt++) {
    const previous = await workspace.readRatifiedSeed();
    const upgrading = previous?.active && previous.releaseSha256 !== releaseSha256;
    if (!upgrading || !(releaseConfig.productionSeal || scope)) assertRatifiedJournalCompatibility(previous, releaseSha256);
    if (previous?.active && !upgrading && [1,2].includes(previous.provenanceSchema)) return previous;
    if (supportsPrivateAudit && previous?.releaseSha256===privateSha && releaseSha256!==privateSha) throw Error('El banco privado está activo o reservado. Reimporta su auditoría antes de continuar.');
    if (previous && !previous.active && !reactivate) return previous;
    let knownSeedIds;
    const fromLegacy = previous?.fromLegacy === true || previous?.releaseSha256 === releaseConfig.legacyReleaseSha256 && Boolean(releaseConfig.legacyReleaseSha256);
    if (upgrading && scope) {
      knownSeedIds = previous.provenanceSchema === 2 ? previous.seedIds :
        previous.releaseSha256 === releaseConfig.legacyReleaseSha256 ?
          [...new Set([...releaseConfig.legacySeedIds, ...previous.additions.map(t=>t.id)])] : undefined;
      // Every R29 private witness belongs to R16. A public-only R16 migration
      // must not cause these old personal withdrawals to be reintroduced.
      if (scope==='local' && fromLegacy && Array.isArray(knownSeedIds))
        knownSeedIds=[...new Set([...knownSeedIds,...seed.texts.filter(t=>t.bankProvenance!=='selectividad').map(t=>t.id)])];
      if (!Array.isArray(knownSeedIds) || knownSeedIds.length > 968 ||
          new Set(knownSeedIds).size !== knownSeedIds.length ||
          knownSeedIds.some(id=>typeof id!=='string'||!id.trim()))
        throw Error('No se puede identificar de forma segura el censo anterior; se conservan tus datos.');
    }
    const snapshot = upgrading || scope ? await workspace.snapshot() : undefined;
    const current = snapshot ? (snapshot.corpus ?? { corpus: emptyCorpus(), revision: 0 }) : await workspace.loadCorpus();
    const plan = upgrading ? planRatifiedUpgrade(current.corpus, historical, seed, previous, knownSeedIds) :
      planLocalSeed(current.corpus, historical, seed, !previous?.active);
    if (scope) assertOfficialWitnesses(plan,seed);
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
    const journal = { active: true, releaseSha256, provenanceSchema: scope ? 2 : 1,
      ...(scope && {fromLegacy,seedIds:[...new Set([...(knownSeedIds ?? []), ...seed.texts.map(t=>t.id)])]}), retained: plan.retained,
      conflicts: plan.conflicts,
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
      tags: [...(previous?.active ? previous.tags : []), ...normalized.tags.filter(tag => addedTags.has(tag.id))] };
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
  const previous = await workspace.readRatifiedSeed();
  if (!previous?.active) return previous;
  const snapshot = await workspace.snapshot();
  const current = snapshot.corpus ?? { corpus: emptyCorpus(), revision: 0 };
  const editions = [...snapshot.editions.map(item => item.edition),
    ...snapshot.history.flatMap(event => [event.before, event.after]).filter(item => Array.isArray(item?.placements))];
  const historicalBooks = { placements: historical.notebooks.flatMap(book =>
    book.textIds.map(sourceId => ({ source: { sourceId } }))) };
  const rollback = rollbackLocalSeed(current.corpus, previous, [...editions, historicalBooks]);
  const journal = { active: false, releaseSha256: previous.releaseSha256 };
  await workspace.saveCorpus(rollback, current.revision, { previous, journal,
    expectedWorkspaceRevision: snapshot.workspaceRevision });
  return journal;
}
