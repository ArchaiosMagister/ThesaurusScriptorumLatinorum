import { evaluatePlacement, present, degreeConceptIds } from './ratified-data.js';
import { maxQuarterlyTexts, quarterlyAuthor, legacyQuarterlyAuthor, quarterlyAuthorAllowed, quarterlyAuthors, quarterlyDifficulty, validateQuarterlyReadingPreferences } from './quarterly-readings.js';

export const maxBlocks = 40;
export const maxTexts = maxQuarterlyTexts;
// Shared format limit with the root backup validator; allow maximal Unicode titles.
export const maxQuarterlyFileBytes = 256 * 1024;
const byteLength = value => new TextEncoder().encode(value).length;

export function serializeQuarterlyProgram(program, catalogue) {
  program = checkQuarterlyProgram(program, catalogue, false);
  const compact = JSON.stringify(program);
  if (byteLength(compact) > maxQuarterlyFileBytes - 128) throw Error('La programación supera el tamaño permitido.');
  const pretty = JSON.stringify(program, null, 2);
  return byteLength(pretty) <= maxQuarterlyFileBytes ? pretty : compact;
}
export const relativeSubjunctive = new Set(['rel.subjuntivo', 'rel.caracterizacion', 'rel.final', 'rel.consecutiva']);
export const roles = ['fondo', 'progresivo', 'excluido', 'interno'];
export const positionOrder = ([term, block, reinforcement = 0]) => term * 100 + block + reinforcement / 2;

export function permittedRoles(concept) {
  if (relativeSubjunctive.has(concept.id)) return ['progresivo', 'excluido'];
  return roles;
}

const blockNames = [
  ['Indicativo, deponentes e infinitivo CD', 'Relativo con indicativo', 'Participio concertado', 'Causales y temporales con indicativo', 'Ablativo absoluto', 'Dativos y acusativos especiales', 'Oración de infinitivo (ACI)', 'Otras construcciones de infinitivo e impersonales'],
  ['Infectum de subjuntivo', 'Construcciones de ut con subjuntivo', 'Perfectum de subjuntivo', 'Cum histórico', 'Temporales', 'Relativo de enlace', 'Relativa sustantivada'],
  ['Construcciones de ne', 'Condicionales', 'Otras subordinadas y relativas con subjuntivo', 'Verbos irregulares']
];
export function defaultQuarterlyProgram(data) {
  return {
    version: 1, title: 'Latín II · Programación anual', scope: 0,
    roles: Object.fromEntries([...data.concepts].map(([id, concept]) => [id, concept.role])),
    terms: [1, 2, 3].map(term => ({
      title: 'Evaluación ' + term, count: null, reinforcement: 0,
      blocks: data.program.filter(({ position }) => position[0] === term).map(({ position, ids }) => ({
        title: ids.map(id => data.concepts.get(id).label).join(' · ').length <= 85 ? ids.map(id => data.concepts.get(id).label).join(' · ') : (blockNames[term - 1][position[1] - 1] ?? 'Bloque ' + position[1]),
        goals: ids.map(id => ({ id, quota: Number(data.concepts.get(id).diagnosticRequired === true) }))
      }))
    })),
    origins: { personal: true, supplement: true, library: true, selectividad: (data.r30Scope ?? data.r29Scope) === 'public-pau' }, rescue: false
  };
}

// Only the exact former catalogue can be upgraded automatically; never
// silently repair unrelated missing or unknown concepts. Keep saved editions immutable.
export function migrateDegreeRoles(program, catalogue) {
  const old = program?.roles;
  if (!old || catalogue.size !== 89 || Object.keys(old).length !== 87 ||
      !degreeConceptIds.every(id => catalogue.has(id) && !Object.hasOwn(old,id)) ||
      [...catalogue.keys()].some(id => !degreeConceptIds.includes(id) && !Object.hasOwn(old,id))) return program;
  return { ...program, roles: { ...old, ...Object.fromEntries(degreeConceptIds.map(id=>[id,'fondo'])) } };
}

export function checkQuarterlyProgram(program, catalogue, complete = true) {
  program = migrateDegreeRoles(program,catalogue);
  const fail = message => { throw Error(message); };
  const number = value => Number.isInteger(value) && value >= 0 && value <= maxTexts;
  const title = value => typeof value === 'string' && value.trim() && value.length <= 140;
  if (program?.version !== 1 || !title(program.title) || !Array.isArray(program.terms) || program.terms.length !== 3 ||
      !program.roles || Object.keys(program.roles).length !== catalogue.size ||
      !['personal', 'supplement', 'library'].every(origin => typeof program.origins?.[origin] === 'boolean') ||
      (program.origins?.selectividad !== undefined && typeof program.origins.selectividad !== 'boolean') ||
      typeof program.rescue !== 'boolean' || (program.scope !== undefined && ![0,1,2,3].includes(program.scope))) fail('La programación tiene una configuración general incompleta.');
  for (const [id, concept] of catalogue) {
    if (!permittedRoles(concept).includes(program.roles[id])) fail('Papel incompatible con el criterio ratificado: ' + concept.label);
  }
  validateQuarterlyReadingPreferences(program);
  const assigned = new Set();
  for (const [index, term] of program.terms.entries()) {
    if (!title(term?.title) || !(term.count === null || number(term.count)) || !number(term.reinforcement) ||
        !Array.isArray(term.blocks) || term.blocks.length > maxBlocks) fail('Revisa las cantidades y los bloques de la evaluación ' + (index + 1) + '.');
    if (complete && (!program.scope || program.scope === index + 1) && term.authors?.mode === 'only' && !term.authors.ids.length)
      fail('Elige al menos un autor para ' + term.title + ' o selecciona Todos los autores.');
    if (complete && !term.blocks.length && (term.count > 0 || term.reinforcement > 0)) {
      fail('La evaluación ' + (index + 1) + ' necesita un bloque para asignar textos.');
    }
    for (const block of term.blocks) {
      if (!title(block?.title) || !Array.isArray(block.goals) || (block.count != null && !number(block.count)) ||
          (block.joint && (!number(block.joint.quota) || !['any', 'all'].includes(block.joint.mode)))) {
        fail('Hay un bloque con datos incompletos.');
      }
      if (complete && block.joint?.quota && block.goals.length < 2) fail('Una cuota conjunta necesita dos conceptos en ' + block.title + '.');
      for (const goal of block.goals) {
        const { id, quota } = goal ?? {};
        if (assigned.has(id) || !catalogue.has(id) || program.roles[id] !== 'progresivo' || !number(quota) ||
            (relativeSubjunctive.has(id) && index !== 2)) fail('Ubicación o cuota incompatible: ' + (catalogue.get(id)?.label ?? id));
        assigned.add(id);
      }
    }
  }
  const introductions = new Map(program.terms.flatMap((term, index) =>
    term.blocks.flatMap(block => block.goals.map(goal => [goal.id, index]))));
  for (const [index, term] of program.terms.entries()) {
    const reviews = term.reviews ?? [];
    if (!Array.isArray(reviews) || new Set(reviews.map(goal => goal?.id)).size !== reviews.length) {
      fail('Hay cuotas de repaso repetidas o incompletas.');
    }
    for (const goal of reviews) {
      const { id, quota } = goal ?? {};
      if (!catalogue.has(id) || !number(quota) || (complete &&
          (!term.blocks.length || !(introductions.get(id) < index)))) {
        fail('El repaso debe situarse después de la evaluación que introdujo el concepto: ' + (catalogue.get(id)?.label ?? id));
      }
    }
  }
  if (complete) {
    const pending = [...catalogue].filter(([id]) => program.roles[id] === 'progresivo' && !assigned.has(id));
    if (pending.length) fail('Asigna un bloque a: ' + pending.map(([, item]) => item.label).join(', ') + '.');
  }
  return program;
}

export function excludeQuarterlyReservations(data, reserved) {
  const unavailable = new Set(data.unavailable);
  const reservedIds = new Set();
  for (const [id, text] of data.texts) {
    if (unavailable.has(id) || !reserved(text)) continue;
    reservedIds.add(id);
    unavailable.add(id);
  }
  return { ...data, unavailable, reservedIds };
}

export function compileQuarterlyProgram(data, program) {
  program = checkQuarterlyProgram(program, data.concepts);
  validateQuarterlyReadingPreferences(program, quarterlyAuthors(data), quarterlyAuthors(data, true));
  const readingAuthors = new Map([...data.texts].map(([id, text]) => [id, (data.auditedAuthors?.get(id) ?? quarterlyAuthor(text)).id]));
  const legacyReadingAuthors = new Map([...data.texts].map(([id, text]) => [id, (data.legacyAuditedAuthors?.get(id) ?? legacyQuarterlyAuthor(text)).id]));
  const readingDifficulty = new Map([...data.texts].map(([id, text]) => [id, quarterlyDifficulty(text, data.annotations.get(id))]));
  const blocks = program.terms.flatMap((term, i) => term.blocks.map((block, j) => ({
    position: [i + 1, j + 1], title: block.title, ids: block.goals.map(goal => goal.id), goals: block.goals, joint: block.joint, count: block.count ?? null
  })));
  const goals = new Map(blocks.flatMap(block => block.goals.map(goal => [goal.id, { ...goal, at: block.position }])));
  const concepts = new Map([...data.concepts].map(([id, concept]) => {
    const role = program.roles[id], goal = goals.get(id);
    return [id, { ...concept, role, introducedAt: goal?.at ?? null, trimester: goal?.at[0] ?? null, quota: goal?.quota ?? 0 }];
  }));
  const rules = [...concepts.values()];
  const jointTargets = blocks.filter(block => block.joint?.quota > 0).map(block => ({
    id: 'joint.' + block.position.join('.'), label: block.title + ' (cuota conjunta)',
    trimester: block.position[0], introducedAt: block.position, quota: block.joint.quota,
    members: block.ids, jointMode: block.joint.mode
  }));
  const reviewTargets = program.terms.flatMap((term, index) => (term.reviews ?? []).filter(goal => goal.quota > 0)
    .map(goal => ({ id: 'review.' + (index + 1) + '.' + goal.id, label: concepts.get(goal.id).label + ' (repaso)',
      trimester: index + 1, introducedAt: [index + 1, 1], quota: goal.quota, members: [goal.id], jointMode: 'all' })));
  const placements = new Map([...data.annotations].map(([id, annotation]) => [
    id, (data.unavailable?.has(id) ? [] : blocks).map(({ position }) => evaluatePlacement(annotation, rules, position))
  ]));
  return {
    ...data, concepts, placements, program: blocks, readingAuthors, legacyReadingAuthors, readingDifficulty,
    targets: [...rules.filter(concept => concept.role === 'progresivo' && concept.quota > 0), ...jointTargets, ...reviewTargets].filter(goal => !program.scope || goal.trimester === program.scope),
    background: rules.filter(concept => concept.role === 'fondo').map(concept => concept.id),
    termSettings: program.terms, configuration: program
  };
}

export function creditedConcepts(data, id, [term, block]) {
  const states = data.annotations.get(id).featureStates;
  return data.targets.filter(concept => {
    if (concept.trimester !== term || concept.introducedAt[1] > block) return false;
    const confirmed = id => states[id]?.state === present;
    if (!concept.members) return confirmed(concept.id);
    return concept.jointMode === 'all' ? concept.members.every(confirmed) : concept.members.some(confirmed);
  }).map(concept => concept.id);
}

export function quarterlyPositions(data, id) {
  return data.placements.get(id).flatMap(({ slot, status }) => {
    if (status !== 'admitido_en_modelo') return [];
    if (data.configuration.scope && data.configuration.scope !== slot[0]) return [];
    if (!quarterlyAuthorAllowed(data, id, slot[0])) return [];
    const settings = data.termSettings[slot[0] - 1];
    const isLast = slot[1] === settings.blocks.length;
    return [...(settings.count === 0 || settings.blocks[slot[1]-1]?.count === 0 ? [] : [slot]),
      ...(isLast && settings.reinforcement ? [[...slot, 1]] : [])];
  });
}

export function quarterlyGuide(data, selection, generateGuide) {
  const guide = generateGuide(data, selection);
  guide.title = data.configuration.title;
  for (const [index, block] of data.program.entries()) {
    guide.sections[index + 1].title = data.termSettings[block.position[0] - 1].title + ' · ' + block.title;
  }
  if (data.configuration.scope) guide.sections = guide.sections.filter((section,i)=>i===0 || data.program[i-1]?.position[0] === data.configuration.scope);
  guide.reviews = data.termSettings.flatMap((term, index) => (data.configuration.scope && data.configuration.scope !== index+1 ? [] : term.reviews ?? []).filter(goal => goal.quota > 0)
    .map(goal => ({ term: term.title, concept: data.concepts.get(goal.id).label, quota: goal.quota,
      anchored: new Set((selection ?? []).filter(item => item.position[0] === index + 1 && !item.position[2] &&
        creditedConcepts(data, item.id, item.position).includes('review.' + (index + 1) + '.' + goal.id)).map(item => item.id)).size })));
  return guide;
}

function canonicalProgram(program) {
  const sort = value => Array.isArray(value) ? value.map(sort) :
    value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sort(value[key])])) : value;
  return JSON.stringify(sort(program));
}

export function loadQuarterlyPrograms(storage, catalogue) {
  const prefix = 'atl-v1:programacion:';
  const validId = id => typeof id === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u.test(id);
  function decode(raw) {
    if (typeof raw !== 'string' || byteLength(raw) > maxQuarterlyFileBytes) throw Error('La programación supera el tamaño permitido.');
    const record = JSON.parse(raw);
    if (!Number.isSafeInteger(record?.revision) || record.revision < 1) throw Error('Revisión de programación inválida.');
    return { revision: record.revision, program: checkQuarterlyProgram(record.program, catalogue, false) };
  }
  function records() {
    return Object.keys(storage).filter(key => key.startsWith(prefix) && validId(key.slice(prefix.length))).map(key => {
      const id = key.slice(prefix.length), raw = storage.getItem(key);
      try { return { ...decode(raw), id }; }
      catch (error) {
        let title = id;
        try {
          const label = JSON.parse(raw)?.program?.title;
          if (typeof label === 'string' && label.trim()) title = label.slice(0, 140);
        } catch { /* Use the stable identifier if the JSON is unreadable. */ }
        return { id, title, error: error.message };
      }
    });
  }
  return {
    list() {
      return records().filter(record => !record.error).sort((a, b) => a.program.title.localeCompare(b.program.title, 'es'));
    },
    incompatible() { return records().filter(record => record.error); },
    save(program, old, createId) {
      program = checkQuarterlyProgram(program, catalogue, false);
      serializeQuarterlyProgram(program, catalogue);
      const id = old?.id ?? createId();
      if (!validId(id)) throw Error('Identificador de programación inválido.');
      const current = storage.getItem(prefix + id);
      const existing = current === null ? null : decode(current);
      // A restored backup may contain a different branch at the same revision.
      // Compare content too, ignoring object property order but not array order.
      if ((existing?.revision ?? 0) !== (old?.revision ?? 0) ||
          (existing && old && canonicalProgram(existing.program) !== canonicalProgram(old.program))) {
        throw Error('Otra pestaña o una restauración modificó esta programación. Recupérala o guarda una copia.');
      }
      const revision = (old?.revision ?? 0) + 1;
      if (!Number.isSafeInteger(revision)) throw Error('Revisión de programación inválida.');
      const record = { revision, program: structuredClone(program) };
      const serialized = JSON.stringify(record);
      if (byteLength(serialized) > maxQuarterlyFileBytes) throw Error('La programación supera el tamaño permitido.');
      storage.setItem(prefix + id, serialized);
      return { id, ...record };
    }
  };
}

export function auditedSourceId(texts, item, program) {
  if (item.source?.kind !== 'corpus') return undefined;
  const linkedId = item.source.sourceId;
  const recordedId = program?.auditedSources?.[item.id];
  const knownId = texts.has(linkedId) ? linkedId : recordedId;
  if (knownId) return texts.get(knownId)?.latin === item.text?.latin ? knownId : undefined;
  // Older independent imports could fork the source ID. Require unique Latin.
  const matches = [...texts.values()].filter(text => text.latin === item.text?.latin);
  return matches.length === 1 ? matches[0].id : undefined;
}

export function storedQuarterlyPosition(item) {
  const period = /^(trimestre|refuerzo)-([1-3])$/u.exec(item.period ?? '');
  if (!period || !Number.isInteger(item.curriculumBlock) || item.curriculumBlock < 1) return undefined;
  return [Number(period[2]), item.curriculumBlock, ...(period[1] === 'refuerzo' ? [1] : [])];
}
