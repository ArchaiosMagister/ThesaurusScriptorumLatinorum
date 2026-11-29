export const present = 'presencia_confirmada';
export const absent = 'ausencia_confirmada';
export const uncertain = 'indeterminado';
export const unaudited = 'no_auditado';
const allowedStates = new Set([present, absent, uncertain, unaudited]);
const appliedDispositions = new Set(['destinos_confirmados_independientemente', 'subtipo_confirmado_anclado']);

function requireValid(condition, message) {
  if (!condition) throw Error(message);
}

function index(items, key) {
  const result = new Map();
  for (const item of items) {
    const id = key(item);
    requireValid(typeof id === 'string' && id && !result.has(id), 'Identificador vacío o repetido: ' + id);
    result.set(id, item);
  }
  return result;
}

export async function sha256(bytes) {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), b => b.toString(16).padStart(2, '0')).join('');
}

function placementOrder(position) {
  return position[0] * 100 + position[1];
}

export function evaluatePlacement(annotation, concepts, slot) {
  const verdict = { slot, confirmedBlockers: [], uncertainBlockers: [], unreviewedBlockers: [], otherBlockers: [] };
  if (annotation?.profile?.imperativeD26 !== absent) verdict.otherBlockers.push('D26');
  for (const concept of concepts) {
    if (concept.role !== 'excluido' &&
        (!concept.introducedAt || placementOrder(concept.introducedAt) <= placementOrder(slot))) continue;
    const state = annotation?.featureStates?.[concept.id]?.state;
    if (state === present) verdict.confirmedBlockers.push(concept.id);
    else if (state === uncertain) verdict.uncertainBlockers.push(concept.id);
    else if (state !== absent) verdict.unreviewedBlockers.push(concept.id);
  }
  for (const key of ['confirmedBlockers', 'uncertainBlockers', 'unreviewedBlockers']) verdict[key].sort();
  verdict.status = verdict.confirmedBlockers.length || verdict.otherBlockers.length ? 'bloqueado'
    : verdict.uncertainBlockers.length ? 'indeterminado'
    : verdict.unreviewedBlockers.length ? 'no_certificable_sin_revision'
    : 'admitido_en_modelo';
  return verdict;
}

export async function validateRatifiedPackage(data) {
  requireValid(data.format === 'thesaurus-ratified-test-v1' && data.productionCertified === false,
    'Se requiere una entrega ratificada de pruebas.');
  const { exchange, catalogue, evidence, migration, matrix, duplicates } = data;
  requireValid(exchange.format === 'thesaurus-philological-exchange-draft' && exchange.version === 5, 'Versión de intercambio incompatible.');
  const texts = index(exchange.bank.payload.corpus.texts, x => x.id);
  const annotations = index(exchange.annotations, x => x.id);
  const concepts = index(catalogue.concepts, x => x.id);
  const records = index(evidence.records, x => x.evidenceId);
  const rows = index(matrix.rows, x => x.id);
  const mapping = index(migration.mapping, x => x.legacyId);
  const assignments = index(migration.assignments, x => JSON.stringify([x.id, x.legacyId]));
  requireValid(texts.size === 350 && annotations.size === texts.size && rows.size === texts.size &&
    concepts.size === 87 && records.size === 9293 && assignments.size === 2252 && mapping.size === 60, 'Recuentos del cierre interno incompatibles.');

  const program = [1, 2, 3].flatMap(term => matrix.program['T' + term].map((ids, i) => ({
    position: [term, i + 1], ids
  })));
  const targets = catalogue.concepts.filter(c => c.diagnosticRequired);
  const programmed = index(program.flatMap(({ position, ids }) => ids.map(id => ({ position, id }))), x => x.id);
  requireValid(program.length === 19 && targets.length === 57 && program.every(block => block.ids.length) &&
    [...programmed.values()].every(({ id, position }) => String(concepts.get(id)?.introducedAt) === String(position)) &&
    catalogue.concepts.every(c => !c.introducedAt || programmed.has(c.id)), 'Programación ratificada inválida.');
  requireValid(['rel.subjuntivo', 'rel.caracterizacion', 'rel.final', 'rel.consecutiva']
    .every(id => concepts.get(id)?.introducedAt?.[0] === 3) && concepts.get('numeral')?.role === 'fondo' &&
    catalogue.pendingPolicy?.imperativo_presente?.id === 'D26' && !catalogue.pendingPolicy.imperativo_presente.approved,
  'D24, D26 o gramática de fondo incompatible.');
  for (const link of catalogue.relationships) {
    requireValid(concepts.has(link.from) && concepts.has(link.to) && link.condition, 'Relación condicionada inválida.');
  }

  const hashes = new Map(await Promise.all([...texts].map(async ([id, text]) => [id, await sha256(text.latin)])));
  function checkAnchor(anchor) {
    const { id, latinSha256, startUtf16: start, endUtf16: end, exact } = anchor;
    const text = texts.get(id);
    requireValid(text && hashes.get(id) === latinSha256 && Number.isInteger(start) && Number.isInteger(end) &&
      start >= 0 && start < end && end <= text.latin.length && text.latin.slice(start, end) === exact,
    'Ancla UTF-16 incompatible: ' + id + ' ' + start);
  }

  for (const record of records.values()) {
    checkAnchor(record.anchor);
    for (const concept of record.features) {
      requireValid(concepts.has(concept), 'Concepto de evidencia desconocido: ' + concept);
    }
  }

  const totals = Object.fromEntries([...allowedStates].map(state => [state, 0]));
  const placements = new Map();
  const migrated = new Map();
  let blockedD26 = 0;
  let legacyTags = 0;
  for (const [id, text] of texts) {
    const annotation = annotations.get(id);
    const row = rows.get(id);
    requireValid(annotation?.latinSha256 === hashes.get(id) && row && annotation.profile.productionCertified === false,
      'La ficha no corresponde al SHA-256 de la auditoría: ' + id);
    if (annotation.profile.imperativeD26 !== absent) blockedD26++;
    requireValid(Object.keys(annotation.featureStates).length === concepts.size, 'Matriz de estados incompleta: ' + id);
    const confirmed = [];
    for (const [concept, value] of Object.entries(annotation.featureStates)) {
      requireValid(concepts.has(concept) && allowedStates.has(value.state), 'Estado inválido: ' + id + ' ' + concept);
      totals[value.state]++;
      if (value.state === absent) requireValid(value.reviewRef, 'Ausencia sin revisión: ' + id + ' ' + concept);
      for (const [state, references] of Object.entries(value.evidence ?? {})) {
        for (const eid of references) {
          const record = records.get(eid);
          requireValid(record?.anchor.id === id && record.state === state && record.features.includes(concept),
            'Referencia de evidencia incompatible: ' + eid + ' ' + concept);
        }
      }
      if (value.state === present) {
        requireValid(value.evidence?.[present]?.length, 'Presencia sin ancla: ' + id + ' ' + concept);
        confirmed.push(concept);
      }
    }
    requireValid(String(confirmed.sort()) === String([...annotation.candidateTagIds].sort()) &&
      String([...(text.tagIds ?? [])].sort()) === String([...annotation.historicalTagIds].sort()), 'Etiquetas inconsistentes: ' + id);

    const active = new Set();
    for (const legacy of text.tagIds ?? []) {
      legacyTags++;
      const disposition = assignments.get(JSON.stringify([id, legacy]));
      requireValid(disposition?.historicalPreserved === true && mapping.has(legacy), 'Disposición histórica ausente: ' + id + ' ' + legacy);
      if (!appliedDispositions.has(disposition.status)) {
        requireValid(!disposition.confirmedConcepts.length, 'Disposición histórica con destinos activos: ' + id);
        continue;
      }
      for (const eid of disposition.specificEvidenceIds ?? []) {
        const record = records.get(eid);
        requireValid(record?.anchor.id === id && record.state === present, 'Migración sin ancla específica: ' + eid);
      }
      for (const concept of disposition.confirmedConcepts) {
        requireValid(confirmed.includes(concept), 'Migración con estado sin confirmar: ' + id + ' ' + concept);
        active.add(concept);
      }
    }
    migrated.set(id, [...active].sort());
    const slots = program.map(({ position }) => evaluatePlacement(annotation, catalogue.concepts, position));
    requireValid(row.slots.length === slots.length && slots.every((slot, i) => Object.keys(slot)
      .every(key => String(slot[key]) === String(row.slots[i]?.[key]))), 'La colocación recalculada difiere de la matriz: ' + id);
    placements.set(id, slots);
  }
  if (data.activeMigrationByText) {
    requireValid(Object.keys(data.activeMigrationByText).length === migrated.size && [...migrated].every(([id, values]) =>
      JSON.stringify(values) === JSON.stringify(data.activeMigrationByText[id])), 'La proyección de migración no coincide con la evidencia.');
  }
  requireValid(legacyTags === assignments.size && blockedD26 === 6 && totals[uncertain] === 332 && totals[unaudited] === 0,
    'Recuentos de migración, D26 o indeterminación incompatibles.');

  const pairs = new Set();
  for (const pair of duplicates.pairs) {
    const [a, b] = [...pair.ids].sort();
    const key = JSON.stringify([a, b]);
    requireValid(pair.ids.length === 2 && a !== b && texts.has(a) && texts.has(b) && pair.blockSameWorkbook && !pairs.has(key),
      'Par de pasajes coincidentes inválido.');
    pairs.add(key);
  }
  requireValid(pairs.size === 67, 'Inventario de pasajes coincidentes incompleto.');
  return { texts, annotations, concepts, program, targets, placements, pairs, records, migrated, hashes,
    tips: data.tips, totals, blockedD26, productionCertified: false };
}
