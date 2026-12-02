import { compileQuarterlyProgram, positionOrder, auditedSourceId, storedQuarterlyPosition } from './quarterly-program.js';
import { introduces, quarterlyRescueReasons, quarterlySelectionConflict, summarizeQuarterly } from './quarterly-selection.js';

// Imported snapshots are checked against the sealed release, independently of
// local removals or editorial changes. The wizard checks the live bank on reuse.
export function assertQuarterlyEdition(data, edition, program, compiled = compileQuarterlyProgram(data, program)) {
  const fail = reason => { throw Error('Cuaderno «' + edition.title + '»: ' + reason); };
  const entries = [];
  let previousOrder = 0, previousIntroduces = false;
  for (const item of edition.placements) {
    const id = auditedSourceId(data.texts, item, program);
    const position = storedQuarterlyPosition(item);
    if (!id || !position || data.texts.get(id).literaryForm !== item.literaryForm)
      fail('una ficha o su ubicación no coincide con la secuencia auditada.');
    const conflict = quarterlySelectionConflict(compiled, entries, id, position, edition.allowPoetry === true);
    if (conflict) fail(conflict);
    const intro = introduces(compiled, id, position);
    const order = positionOrder(position);
    if (order < previousOrder || (order === previousOrder && intro && !previousIntroduces))
      fail('el orden de las fichas altera la progresión de los bloques.');
    previousOrder = order;
    previousIntroduces = intro;
    entries.push({ id, position });
  }
  if ([...quarterlyRescueReasons(compiled, entries).values()].some(reasons => !reasons.length))
    fail('hay rescates PAU que no cubren carencias.');
  const report = summarizeQuarterly(compiled, entries);
  const acceptance = program.acceptance;
  const omissions = acceptance?.recoveryOmissions ?? 0;
  if (!entries.length || (!report.complete && acceptance?.partial !== true) || !acceptance ||
      (acceptance.partial !== true && acceptance.partial !== false) || !Number.isSafeInteger(omissions) || omissions < 0 ||
      acceptance.missingBlocks !== report.missingBlocks || acceptance.missingQuotas !== report.missing ||
      acceptance.missingTexts !== report.missingTexts ||
      JSON.stringify(acceptance.missingBlockPositions) !== JSON.stringify(report.blocks.filter(block => block.introductionMissing).map(block => block.position)) ||
      (program.sequenceVersion >= 17 && acceptance.partial !== (!report.complete || omissions > 0)))
    fail('el registro de carencias no corresponde a las fichas de la copia.');
  return entries;
}
