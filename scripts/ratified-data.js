export const stagedBankSha256 = '2b0a704524ad22d6b38f23cb5f3241accef7acf2c19bc49358870cb093aa69ee';
export const present = 'presencia_confirmada';
export const absent = 'ausencia_confirmada';
export const uncertain = 'indeterminado';
export const unaudited = 'no_auditado';
const allowedStates = new Set([present, absent, uncertain, unaudited]);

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
  const { exchange, catalogue, evidence, matrix, duplicates } = data;
  requireValid(exchange.format === 'thesaurus-philological-exchange-draft' && exchange.version === 5, 'Versión de intercambio incompatible.');
  const texts = index(exchange.bank.payload.corpus.texts, x => x.id);
  const annotations = index(exchange.annotations, x => x.id);
  const concepts = index(catalogue.concepts, x => x.id);
  const records = index(evidence.records, x => x.evidenceId);
  const rows = index(matrix.rows, x => x.id);
  requireValid(texts.size === 401 && annotations.size === texts.size && rows.size === texts.size &&
    concepts.size === 87 && records.size === 10503, 'Recuentos de la V1 incompatibles.');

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
  let blockedD26 = 0;
  let pau = 0;
  let prose = 0;
  let poetry = 0;
  for (const [id, text] of texts) {
    const annotation = annotations.get(id);
    const row = rows.get(id);
    requireValid(annotation?.latinSha256 === hashes.get(id) && exchange.bank.payload.latinHashes[id] === hashes.get(id) && row && annotation.profile.productionCertified === false,
      'La ficha no corresponde al SHA-256 de la auditoría: ' + id);
    requireValid(typeof annotation.PAU === 'boolean' && (!annotation.PAU || text.selectividad),
      'Procedencia PAU inválida: ' + id);
    for (const underline of text.teacherDocx?.underlines ?? []) {
      checkAnchor({ ...underline, id, latinSha256: annotation.latinSha256,
        exact: underline.exact ?? text.latin.slice(underline.startUtf16, underline.endUtf16) });
    }
    pau += Number(annotation.PAU);
    prose += Number(text.literaryForm === 'prose');
    poetry += Number(text.literaryForm === 'poetry');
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
          requireValid(record?.anchor.id === id && record.state === state && record.features.includes(concept) &&
            !record.supersededForConcepts?.some(item => item.id === id && item.concept === concept),
            'Referencia de evidencia incompatible: ' + eid + ' ' + concept);
        }
      }
      if (value.state === present || value.state === uncertain) {
        requireValid(value.evidence?.[value.state]?.length, 'Estado sin ancla: ' + id + ' ' + concept);
      }
      if (value.state === present) confirmed.push(concept);
    }
    requireValid(String(confirmed.sort()) === String([...annotation.candidateTagIds].sort()) &&
      String([...(text.tagIds ?? [])].sort()) === String([...annotation.historicalTagIds].sort()), 'Etiquetas inconsistentes: ' + id);

    const slots = program.map(({ position }) => evaluatePlacement(annotation, catalogue.concepts, position));
    requireValid(row.slots.length === slots.length && slots.every((slot, i) => Object.keys(slot)
      .every(key => String(slot[key]) === String(row.slots[i]?.[key]))), 'La colocación recalculada difiere de la matriz: ' + id);
    placements.set(id, slots);
  }
  requireValid(pau === 259 && prose === 374 && poetry === 27 && blockedD26 === 7 &&
    totals[present] === 4497 && totals[absent] === 30029 && totals[uncertain] === 361 && totals[unaudited] === 0,
    'Recuentos de la V1 incompatibles.');

  const pairs = new Set();
  const warnings = new Map();
  for (const pair of duplicates.pairs) {
    const [a, b] = [...pair.ids].sort();
    const key = JSON.stringify([a, b]);
    requireValid(pair.ids.length === 2 && a !== b && texts.has(a) && texts.has(b) && pair.blockSameWorkbook && !pairs.has(key),
      'Par de pasajes coincidentes inválido.');
    pairs.add(key);
    if (pair.warnOwnMatch) {
      for (const [id, other] of [[a, b], [b, a]]) {
        if (!warnings.has(id)) warnings.set(id, []);
        warnings.get(id).push(other);
      }
    }
  }
  requireValid(pairs.size === 114, 'Inventario de pasajes coincidentes incompleto.');
  return { texts, annotations, concepts, program, targets, placements, pairs, warnings, records, hashes,
    relationships: catalogue.relationships, tips: data.tips, totals, blockedD26, productionCertified: false };
}
