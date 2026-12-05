import { quarterlySnapshot } from '../core/quarterly-snapshot.js';
import { loadRatifiedRelease, loadRatifiedReleaseForSha, legacyAuditSha } from './ratified-install.js';
import { r29ProjectionHashes } from './ratified-data.js';
import { compileQuarterlyProgram, auditedSourceId } from './quarterly-program.js';
import { assertQuarterlyEdition, assertHistoricalQuarterlySnapshot } from './quarterly-edition.js';

async function editionAudit(program, targetData) {
  const active=targetData ?? (await loadRatifiedRelease()).data;
  // R16–R18 snapshots predate an explicit release digest. In an R29 runtime
  // validate those against the retained R16 audit, never the new matrix.
  const digest=program.sequenceVersion===29 ? program.auditReleaseSha256 : ((active.r30Scope || active.r29Scope) ? legacyAuditSha : active.auditReleaseSha256);
  if (active.teachingBank && digest!==active.auditReleaseSha256) return { ...active, historicalSnapshot:true };
  if(program.sequenceVersion===29 && digest !== active.auditReleaseSha256 && !Object.values(r29ProjectionHashes).includes(digest)) throw Error('La versión de auditoría R29 del cuaderno no es reconocida.');
  if(!digest || digest===active.auditReleaseSha256) return active;
  return (await loadRatifiedReleaseForSha(digest)).data;
}
export async function assertPortableQuarterlyEditions(editions, targetData) {
  const programs = new Map(), checked = new Set();
  for (const edition of editions) {
    if (!edition) continue;
    const program = quarterlySnapshot(edition);
    if (!program) continue;
    const data = await editionAudit(program,targetData);
    if (data.historicalSnapshot) {
      assertHistoricalQuarterlySnapshot(data, edition, program);
      continue;
    }
    const { sequenceVersion, acceptance, auditedSources, auditReleaseSha256, ...configuration } = program;
    const key = JSON.stringify([data.auditReleaseSha256,configuration]);
    if (!programs.has(key)) programs.set(key, compileQuarterlyProgram(data, configuration));
    const structure = JSON.stringify([edition.curriculumProgram, edition.allowPoetry, edition.placements.map(p =>
      [p.id, p.source.kind, p.source.sourceId, p.period, p.curriculumBlock, p.literaryForm, p.text.latin])]);
    if (checked.has(structure)) continue;
    assertQuarterlyEdition(data, edition, program, programs.get(key));
    checked.add(structure);
  }
}

export async function preserveQuarterlyAuditReferences(original) {
  const program = quarterlySnapshot(original);
  if (!program) return imported => imported;
  const data = await editionAudit(program);
  if (data.historicalSnapshot) assertHistoricalQuarterlySnapshot(data, original, program);
  const sources = new Map(original.placements.map(p => [p.id, auditedSourceId(data.texts, p, program) ??
    (data.historicalSnapshot ? program.auditedSources?.[p.id] ?? p.source.sourceId : undefined)]));
  return imported => {
    const auditedSources = Object.fromEntries(imported.placements.flatMap(p =>
      p.source.sourceId === sources.get(p.id) ? [] : [[p.id, sources.get(p.id)]]));
    if (!Object.keys(auditedSources).length) return imported;
    return { ...imported, curriculumProgram: JSON.stringify({ ...program, auditedSources }) };
  };
}
