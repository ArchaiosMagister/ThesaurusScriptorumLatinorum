import { quarterlySnapshot } from '../core/quarterly-snapshot.js';
import { loadRatifiedRelease } from './ratified-install.js';
import { compileQuarterlyProgram, auditedSourceId } from './quarterly-program.js';
import { assertQuarterlyEdition } from './quarterly-edition.js';

export async function assertPortableQuarterlyEditions(editions, targetData) {
  const programs = new Map(), checked = new Set();
  for (const edition of editions) {
    if (!edition) continue;
    const program = quarterlySnapshot(edition);
    if (!program) continue;
    const data = targetData ?? (await loadRatifiedRelease()).data;
    const { sequenceVersion, acceptance, auditedSources, ...configuration } = program;
    const key = JSON.stringify(configuration);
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
  const { data } = await loadRatifiedRelease();
  const sources = new Map(original.placements.map(p => [p.id, auditedSourceId(data.texts, p, program)]));
  return imported => {
    const auditedSources = Object.fromEntries(imported.placements.flatMap(p =>
      p.source.sourceId === sources.get(p.id) ? [] : [[p.id, sources.get(p.id)]]));
    if (!Object.keys(auditedSources).length) return imported;
    return { ...imported, curriculumProgram: JSON.stringify({ ...program, auditedSources }) };
  };
}
