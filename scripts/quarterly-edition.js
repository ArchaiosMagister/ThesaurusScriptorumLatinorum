import { compileQuarterlyProgram, positionOrder, auditedSourceId, storedQuarterlyPosition, checkQuarterlyProgram } from './quarterly-program.js';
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

// Older editions are saved content, not authority to change the current bank.
// Validate their structural data, not a curriculum verdict that would require
// an obsolete audit. Reuse in the wizard always recompiles the current program.
export function assertHistoricalQuarterlySnapshot(data, edition, program) {
  const fail=reason=>{throw Error('Cuaderno histórico «'+edition.title+'»: '+reason);};
  checkQuarterlyProgram(program,data.concepts,false);
  const a=program.acceptance;
  if (!a || typeof a.partial!=='boolean' ||
      !['missingBlocks','missingQuotas','missingTexts'].every(k=>Number.isSafeInteger(a[k])&&a[k]>=0) ||
      (a.recoveryOmissions!==undefined&&(!Number.isSafeInteger(a.recoveryOmissions)||a.recoveryOmissions<0)) ||
      !Array.isArray(a.missingBlockPositions) ||
      a.missingBlockPositions.some(p=>!Array.isArray(p)||p.length!==2||!Number.isInteger(p[0])||!Number.isInteger(p[1])||
        p[0]<1||p[0]>3||p[1]<1||!program.terms[p[0]-1].blocks[p[1]-1]))
    fail('registro de carencias inválido.');
  const ids=new Set();
  let order=0;
  if (!Array.isArray(edition.placements)||!edition.placements.length) fail('no contiene textos.');
  for(const item of edition.placements) {
    const p=storedQuarterlyPosition(item);
    if (!p || !program.terms[p[0]-1]?.blocks[p[1]-1] ||
        !item.id || ids.has(item.id) || item.source?.kind!=='corpus' ||
        typeof item.source.sourceId!=='string' || typeof item.text?.latin!=='string' || !item.text.latin.trim() ||
        !['prose','poetry'].includes(item.literaryForm) || (item.literaryForm==='poetry'&&edition.allowPoetry!==true))
      fail('ficha o ubicación inválida.');
    const next=positionOrder(p);
    if(next<order)fail('orden curricular inválido.');
    order=next;
    ids.add(item.id);
  }
  return true;
}
