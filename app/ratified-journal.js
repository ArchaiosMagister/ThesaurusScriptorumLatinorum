export const ratifiedJournalKey = 'migration-ratified-v1';
export const legacyJournalLimit = 968;
// R30 can retain 1,219 PAU witnesses, 142 other R29 witnesses and references
// to the twelve orientative models withdrawn from the active bank.
export const r30JournalLimit = 1219 + 142 + 12;
export const r30JournalSchema = 3;

export const validRatifiedId = id => typeof id === 'string' && /^[\w.:-]{1,250}$/u.test(id);
export const ratifiedJournalLimit = journal => journal?.provenanceSchema === r30JournalSchema
  ? (journal.teachingBank === true ? 10000 + 154 : r30JournalLimit) : legacyJournalLimit;

export function scopedRatifiedJournal(journal) {
  return journal?.active === true && [2, r30JournalSchema].includes(journal.provenanceSchema);
}

export const factoryPauIdsOf = journal => new Set(journal?.active && journal.provenanceSchema === r30JournalSchema
  ? journal.factoryPauIds : []);

export function validateRatifiedJournal(row) {
  const journal = row?.value;
  if (row?.key !== ratifiedJournalKey || typeof journal?.active !== 'boolean' ||
      !/^[a-f0-9]{64}$/u.test(journal.releaseSha256)) throw invalidJournal();
  if (!journal.active) return journal;

  const schema = journal.provenanceSchema;
  if (journal.teachingBank !== undefined && (journal.teachingBank !== true || schema !== r30JournalSchema)) throw invalidJournal();
  const limit = ratifiedJournalLimit(journal);
  const validList = (rows, getId) => Array.isArray(rows) && rows.length <= limit &&
    rows.every(item => validRatifiedId(getId(item))) && new Set(rows.map(getId)).size === rows.length;
  const { retained, seedIds, fromLegacy, conflicts, additions, tags, classified } = journal;
  if (!Number.isInteger(retained) || retained < 0 || retained > limit ||
      ![undefined, 1, 2, r30JournalSchema].includes(schema) ||
      (scopedRatifiedJournal(journal) && (!validList(seedIds, id => id) ||
        (fromLegacy !== undefined && typeof fromLegacy !== 'boolean'))) ||
      !validList(conflicts, id => id) || !validList(additions, item => item?.id) ||
      !additions.every(item => typeof item.latin === 'string' && Array.isArray(item.tagIds)) ||
      !validList(tags, tag => tag?.id) || !tags.every(tag => typeof tag.label === 'string') ||
      (classified !== undefined && (!validList(classified, item => item?.[0]) ||
        !classified.every(item => Array.isArray(item) && item.length === 2 &&
          ['personal', 'selectividad', 'supplement', 'library'].includes(item[1]))))) throw invalidJournal();

  if (schema === r30JournalSchema) {
    const known = new Set(seedIds);
    if (!validList(journal.factoryPauIds, id => id) || [...journal.factoryPauIds, ...conflicts,
      ...additions.map(item => item.id), ...(classified ?? []).map(([id]) => id)].some(id => !known.has(id)))
      throw Error('El diario R30 hace referencia a fichas ajenas a la migración.');
  }
  return journal;
}

function invalidJournal() {
  return Error('Registro de migración ratificada inválido.');
}

// A full backup carries a diary, not the trust needed to install a release.
 // The installed teaching source, never the incoming diary, authorizes a
 // migration. A previous PAU census may be restored only as a subset.
export function compatibleTeachingJournal(incoming, installed) {
  if (installed?.teachingBank !== true || installed.provenanceSchema !== r30JournalSchema ||
      installed.active !== true || incoming?.active !== true ||
      incoming.provenanceSchema !== r30JournalSchema ||
      !Array.isArray(incoming.factoryPauIds) || !Array.isArray(installed.factoryPauIds)) return false;
  const ids = new Set(installed.factoryPauIds);
  return incoming.factoryPauIds.length > 0 && incoming.factoryPauIds.every(id=>ids.has(id));
}
export function assertR30RestoreCompatible(incoming, installed) {
  if (incoming?.provenanceSchema !== r30JournalSchema || compatibleTeachingJournal(incoming, installed)) return;
  if (installed?.provenanceSchema !== r30JournalSchema || incoming.releaseSha256 !== installed.releaseSha256 ||
      (incoming.active && !installed.active)) {
    throw Error('La restauración requiere el banco ratificado R30 de la misma versión. Los datos locales se conservan.');
  }
}
