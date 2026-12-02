export function quarterlySnapshot(edition) {
  let program;
  try { program = JSON.parse(edition?.curriculumProgram ?? 'null'); }
  catch { return null; }
  if ([16, 17, 18].includes(program?.sequenceVersion) && !Object.hasOwn(program,'auditReleaseSha256')) return program;
  if (program?.sequenceVersion === 29 && typeof program.auditReleaseSha256==='string' && /^[a-f0-9]{64}$/u.test(program.auditReleaseSha256)) return program;
  if (program && (Object.hasOwn(program, 'sequenceVersion') || Object.hasOwn(program, 'acceptance')))
    throw Error('La versión de la secuencia del cuaderno es incompatible.');
  return null;
}

export const quarterlyLockedMessage = 'La secuencia está protegida. Recupera el cuaderno en Crear cuaderno por trimestres para cambiar textos o su orden.';

export function assertQuarterlyStructure(before, after) {
  if (!quarterlySnapshot(before)) return;
  const signature = edition => JSON.stringify([edition.curriculumProgram, edition.allowPoetry,
    edition.placements.map(p => [p.id, p.source.kind, p.source.sourceId, p.period, p.curriculumBlock, p.literaryForm, p.text.latin])]);
  if (signature(before) !== signature(after)) throw Error(quarterlyLockedMessage);
}

export function quarterlyNotice(edition) {
  const program = quarterlySnapshot(edition);
  const acceptance = program?.acceptance;
  if (!acceptance?.partial) return '';
  const blocks = acceptance.missingBlockPositions?.map(([term, block]) =>
    term + '.' + block + ' ' + program.terms[term - 1].blocks[block - 1].title) ?? [];
  const missing = blocks.length ? ' Introducciones pendientes en ' + blocks.join(', ') + '.' : '';
  const quotas = acceptance.missingQuotas ? ' Cuotas pendientes: ' + acceptance.missingQuotas + '.' : '';
  const counts = acceptance.missingTexts ? ' Desviaciones de cantidad: ' + acceptance.missingTexts + '.' : '';
  const omissions = acceptance.recoveryOmissions ? ' Fichas sin recuperar: ' + acceptance.recoveryOmissions + '.' : '';
  return 'Propuesta parcial.' + missing + quotas + counts + omissions;
}
