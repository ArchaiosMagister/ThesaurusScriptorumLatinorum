import { releaseSha256 } from './ratified-release-config.js';
import { sha256, validateRatifiedPackage } from './ratified-data.js';
import { prepareLocalSeed, planLocalSeed, rollbackLocalSeed } from './ratified-bank.js';
import { validateCorpus } from '../core/validation.js';
import { emptyCorpus } from '../core/model.js';

let load;
export function loadRatifiedRelease() {
  return load ??= (async () => {
    const response = await fetch(new URL('./ratified-release-' + releaseSha256 + '.json', import.meta.url));
    if (!response.ok) throw Error('El banco ratificado no está disponible.');
    const bytes = await response.arrayBuffer();
    if (await sha256(bytes) !== releaseSha256) throw Error('La huella del banco ratificado no coincide.');
    const bundle = JSON.parse(new TextDecoder().decode(bytes));
    const data = await validateRatifiedPackage(bundle);
    const seed = validateCorpus(prepareLocalSeed(data, bundle.exchange));
    return { data: { ...data, texts: new Map(seed.texts.map(text => [text.id, text])) }, seed };
  })().catch(error => { load = undefined; throw error; });
}

export async function installRatifiedSeed(workspace, historical, seed, reactivate = false) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const previous = await workspace.readRatifiedSeed();
    if (previous?.active || (previous && !reactivate)) return previous;
    const current = await workspace.loadCorpus();
    const plan = planLocalSeed(current.corpus, historical, seed);
    const normalized = validateCorpus(plan.corpus);
    const addedIds = new Set(plan.additions.map(text => text.id));
    const addedTags = new Set(plan.tags.map(tag => tag.id));
    const journal = { active: true, releaseSha256, retained: plan.retained, conflicts: plan.conflicts,
      additions: normalized.texts.filter(text => addedIds.has(text.id)),
      tags: normalized.tags.filter(tag => addedTags.has(tag.id)) };
    try {
      await workspace.saveCorpus(normalized, current.revision, { previous, journal });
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
  const journal = { active: false, releaseSha256 };
  await workspace.saveCorpus(rollback, current.revision, { previous, journal,
    expectedWorkspaceRevision: snapshot.workspaceRevision });
  return journal;
}
