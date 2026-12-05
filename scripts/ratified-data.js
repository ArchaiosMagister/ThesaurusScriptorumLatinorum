export const stagedBankSha256 = '2b0a704524ad22d6b38f23cb5f3241accef7acf2c19bc49358870cb093aa69ee';
export const r29SourceSha256 = '988ca7b182cfed0409d96c604fda4a4c2b1e2ebe270468a4d2f5f0277a9fa50e';
export const r29ProjectionHashes = Object.freeze({
  local: 'e1ea4b91770d416377c7c3bd98e4a812ef35481e54941ccf9288d06f530a3275',
  'public-pau': '1957edaaf1ad18564b59d6063b7aed080030e057dbe4f7adef157b01ea408097'
});
export const teachingSealFormat = 'scrinium-teaching-bank-v1';
export const r30SealFormat = 'scrinium-production-seal-r30-v1';
export const r30EditorialFormat = 'scrinium-editorial-release-r30-v1';
export const r30PhysicalCount = 1219;
export const r30VisibleCount = 1194;
export const r10MatrixSha256 = 'ae31e1b799ea8de45b3fdbc766694c2683636df2030e24e8d96fef3762761fc1';
const r30EditorialPackageSha256 = 'c7c1faefde60d3ac273c476ffbaa529289ca75ec45c79c956ce8df704b3bff2b';
const r30WitnessesSha256 = 'b2c59569189cd5d5b43e2fd43bbec552f584a34acc0bdf4baa0e289802198927';
const r30LegacyIdsSha256 = 'be96cc94cce223fb7641602008f12141f849e23a96ff7a7482e47dfdb108095e';
const r30CurriculumSha256 = '71cfefd716176b89ae3745fbbb5bdb735334763a1493cb0b28c166db696dc9e2';
const r30PendingNavarraSha256 = 'd0aae3ed2146198a3637eeb917cfd09a205cd3e6946c948e748ee875a72ede92';
const r30AliasesSha256 = '8b8515feaad692669bd069626a5fb6ba231b1ab79fc179bdd9883939caf1abdd';
export const present = 'presencia_confirmada';
export const absent = 'ausencia_confirmada';
export const uncertain = 'indeterminado';
export const unaudited = 'no_auditado';
const allowedStates = new Set([present, absent, uncertain, unaudited]);

// Additive teaching catalogue only. Historical signed releases keep their 87 definitions.
export const degreeConcepts = Object.freeze([
  {
    "id": "grado.comparativo",
    "label": "Comparativo",
    "dimension": "morfologia",
    "role": "fondo",
    "trimester": null,
    "definition": "Grado comparativo de adjetivos y adverbios, incluidas formas sustantivadas, irregulares y comparativos analíticos con magis o minus; excluye los homógrafos no comparativos y la comparativa oracional sin forma de grado.",
    "visibility": "secundaria",
    "examples": [],
    "diagnosticRequired": false,
    "mandatoryQuota": null,
    "introducedAtProposal": null,
    "coverageRule": "no cuota independiente",
    "introducedAt": null,
    "coverageDeadline": null
  },
  {
    "id": "grado.superlativo",
    "label": "Superlativo",
    "dimension": "morfologia",
    "role": "fondo",
    "trimester": null,
    "definition": "Grado superlativo de adjetivos y adverbios, relativo o absoluto, incluidas formas irregulares y superlativos analíticos con maxime; excluye los nombres propios personales, los sustantivos homógrafos y las locuciones lexicalizadas sin valor de grado.",
    "visibility": "secundaria",
    "examples": [],
    "diagnosticRequired": false,
    "mandatoryQuota": null,
    "introducedAtProposal": null,
    "coverageRule": "no cuota independiente",
    "introducedAt": null,
    "coverageDeadline": null
  }
].map(Object.freeze));
export const degreeConceptIds = Object.freeze(degreeConcepts.map(c => c.id));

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

function orderedKeys(value) {
  if (Array.isArray(value)) return value.map(orderedKeys);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, orderedKeys(value[key])]));
}

function placementOrder(position) {
  return position[0] * 100 + position[1];
}

export function evaluatePlacement(annotation, concepts, slot) {
  const verdict = { slot, confirmedBlockers: [], uncertainBlockers: [], unreviewedBlockers: [], otherBlockers: [] };
  if (annotation?.profile?.imperativeD26 !== absent) verdict.otherBlockers.push('D26');
  if (annotation?.profile?.precautionaryBlockers?.includes('VETO_PREVENTIVO_FUTURO')) verdict.otherBlockers.push('VETO_PREVENTIVO_FUTURO');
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

// The original private acceptance fixture remains pinned to its original counts.
// Production is a distinct, opt-in contract supplied by an independently verified seal.
const legacyCounts = Object.freeze({ texts:401, evidence:10503, pau:259, prose:374, poetry:27,
  blockedD26:7, pairs:114, states: Object.freeze({[present]:4497,[absent]:30029,[uncertain]:361,[unaudited]:0}) });

const r29Counts = Object.freeze({
  source: {texts:968,evidence:22161,pau:826,prose:818,poetry:150,blockedD26:24,pairs:354,states:{[present]:11071,[absent]:73145,[uncertain]:0,[unaudited]:0}},
  local: {texts:956,evidence:21847,pau:814,prose:807,poetry:149,blockedD26:24,pairs:337,states:{[present]:10946,[absent]:72226,[uncertain]:0,[unaudited]:0}},
  'public-pau': {texts:814,evidence:17788,pau:814,prose:665,poetry:149,blockedD26:24,pairs:252,states:{[present]:9198,[absent]:61620,[uncertain]:0,[unaudited]:0}}
});
const precautionIds = new Set(['pau.national.ampliacion.732ead733c9995b4f12e-p02-l019',
  'pau.national.ampliacion.e52604318ade29c525db-p02-l015','pau.national.ampliacion.c044239d61461d521ddd-p02-l014']);

export async function validateRatifiedPackage(data, productionSeal) {
  const editorial = productionSeal?.format === r30EditorialFormat;
  requireValid(!editorial || productionSeal.packageSha256 === r30EditorialPackageSha256,
    'La entrega editorial no coincide con los bytes aprobados para R30.');
  const teaching = productionSeal?.format === teachingSealFormat;
  const production = productionSeal !== undefined && !editorial && !teaching;
  const degreeDefinitions = (data.catalogue?.concepts ?? []).filter(c => degreeConceptIds.includes(c.id));
  const degreeCount = degreeDefinitions.length;
  requireValid(degreeCount === 0 || (teaching && degreeCount === 2 &&
    degreeConcepts.every(def => degreeDefinitions.some(c =>
      c.id === def.id && JSON.stringify(orderedKeys(c)) === JSON.stringify(orderedKeys(def))))),
    'Ampliación de los grados incompatible.');
  const conceptCount = 87 + degreeCount;
  const r30 = teaching || editorial || productionSeal?.format === r30SealFormat;
  const r29 = data.expansion?.version === 'R29-ratificada-1' ? 'source' : data.r29Projection?.scope;
  requireValid(!r29 || Object.hasOwn(r29Counts, r29), 'Proyección R29 desconocida.');
  requireValid(!r29 || !production, 'R29 sigue sin certificación de producción.');
  if (r29 === 'source') {
    requireValid(data.expansion.baseSha256 === stagedBankSha256 && data.expansion.baseTextCount === 401 &&
      data.expansion.productionCertified === false && data.expansion.newTextIds?.length === 567 &&
      String(data.exchange.bank.payload.corpus.texts.slice(401).map(t=>t.id)) === String(data.expansion.newTextIds),
      'Ampliación R29 incompatible.');
  } else if (r29) {
    requireValid(data.r29Projection.sourceSha256 === r29SourceSha256 && !data.expansion &&
      data.exchange.bank.payload.corpus.notebooks?.length === 0 &&
      !(data.exchange.bank.payload.corpus.textRevisions?.length), 'Proyección R29 incompatible.');
  }
  const expected = productionSeal ? productionSeal.counts : r29 ? r29Counts[r29] : legacyCounts;
  if (productionSeal) {
    requireValid((r30 || productionSeal.format === 'scrinium-production-seal-v1') &&
      ['local','public-pau'].includes(productionSeal.scope) &&
      /^[a-f0-9]{64}$/u.test(productionSeal.manifestSha256) &&
      data.manifestSha256 === productionSeal.manifestSha256 &&
      data.format === (teaching ? 'scrinium-teaching-package-v1' : editorial ? 'thesaurus-editorial-r30-v1' : r30 ? 'thesaurus-ratified-production-r30-v1' : 'thesaurus-ratified-production-v1') && data.productionCertified === production,
      'Falta una certificación de producción compatible.');
    requireValid(expected && ['texts','evidence','pau','prose','poetry','blockedD26','pairs'].every(key =>
      Number.isSafeInteger(expected[key]) && expected[key] >= 0) &&
      expected.texts > 0 && expected.texts <= (teaching ? 10000 : r30 ? r30PhysicalCount : 968) && expected.pau <= expected.texts &&
      (editorial ? expected.prose + expected.poetry <= expected.texts : expected.prose + expected.poetry === expected.texts) && expected.blockedD26 <= expected.texts &&
      [...allowedStates].every(key => Number.isSafeInteger(expected.states?.[key]) && expected.states[key] >= 0) &&
      (r30 || expected.states[uncertain] === 0) && (editorial || expected.states[unaudited] === 0) &&
      expected.states[present] + expected.states[absent] + expected.states[uncertain] + expected.states[unaudited] === expected.texts * conceptCount &&
      (productionSeal.scope !== 'public-pau' || expected.pau === expected.texts),
      'El sello no acredita un censo completo sin indeterminaciones.');
    requireValid(Array.isArray(data.exchange?.bank?.payload?.corpus?.notebooks) &&
      data.exchange.bank.payload.corpus.notebooks.length === 0 &&
      !(data.exchange.bank.payload.corpus.textRevisions?.length),
      'Una entrega de fuentes no debe contener cuadernos ni revisiones privadas.');
    if (teaching) {
      requireValid(productionSeal.scope === 'public-pau' && expected.pau === expected.texts &&
        expected.states[uncertain] === 0 && expected.states[unaudited] === 0 &&
        productionSeal.visible === expected.texts - data.commonOptions?.length &&
        productionSeal.matrixSha256 === await sha256(JSON.stringify(data.matrix)) &&
        /^[a-f0-9]{64}$/u.test(data.legacyMigration?.releaseSha256) &&
        Array.isArray(data.legacyMigration?.seedIds), 'Fuente docente PAU incompleta.');
    } else if (r30) {
      requireValid(productionSeal.scope === 'public-pau' && expected.texts === r30PhysicalCount &&
        expected.pau === r30PhysicalCount && productionSeal.visible === r30VisibleCount &&
        productionSeal.r10MatrixSha256 === r10MatrixSha256 &&
        /^[a-f0-9]{64}$/u.test(editorial ? productionSeal.editorialApprovalSha256 : productionSeal.independentReviewSha256) &&
        productionSeal.matrixSha256 === await sha256(JSON.stringify(data.matrix)),
        'El sello R30 no cubre la matriz revisada ni el censo público.');
      const legacy = data.legacyMigration;
      requireValid(legacy?.releaseSha256 === '59162cc768ab0c1e8e1cc5cef292a2a894bd48bb553fe074982c67c72e8f5bfe' &&
        Array.isArray(legacy.seedIds) && await sha256(JSON.stringify([...legacy.seedIds].sort())) === r30LegacyIdsSha256,
        'Censo histórico de migración R30 incompatible.');
      const options = data.commonOptions;
      requireValid(Array.isArray(options) && options.length === r30PhysicalCount - r30VisibleCount &&
        await sha256(JSON.stringify(options.map(({ canonicalId, aliasId, latinSha256 }) => [canonicalId, aliasId, latinSha256])
          .sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) === r30AliasesSha256,
        'Inventario de alias históricos R30 incompatible.');
    }
  } else {
    requireValid(data.format === 'thesaurus-ratified-test-v1' && data.productionCertified === false,
      'Se requiere una entrega ratificada de pruebas.');
  }
  const { exchange, catalogue, evidence, matrix, duplicates } = data;
  requireValid(exchange.format === 'thesaurus-philological-exchange-draft' && exchange.version === 5, 'Versión de intercambio incompatible.');
  const texts = index(exchange.bank.payload.corpus.texts, x => x.id);
  const annotations = index(exchange.annotations, x => x.id);
  const concepts = index(catalogue.concepts, x => x.id);
  const records = index(evidence.records, x => x.evidenceId);
  const rows = index(matrix.rows, x => x.id);
  requireValid(texts.size === expected.texts && annotations.size === texts.size && rows.size === texts.size &&
    concepts.size === conceptCount && records.size === expected.evidence, 'Recuentos de la V1 incompatibles.');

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
  if (r30) {
    const syllabus = catalogue.concepts.filter(c => !degreeConceptIds.includes(c.id)).map(({ examples, ...definition }) => definition)
      .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    requireValid(await sha256(JSON.stringify(orderedKeys([syllabus, catalogue.relationships,
      [matrix.program.T1, matrix.program.T2, matrix.program.T3], catalogue.pendingPolicy]))) === r30CurriculumSha256,
      'La entrega altera el programa o las definiciones ratificadas.');
    if (!teaching) {
    const pending = [...texts.values()].filter(text => text.selectividad?.community === 'Navarra' &&
      text.selectividad.model === 'pendiente de comprobación').map(text => text.id).sort();
    requireValid(await sha256(JSON.stringify(pending)) === r30PendingNavarraSha256,
      'No se conservan los metadatos pendientes de Navarra.');
    const witnesses = [...hashes].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
    requireValid(await sha256(JSON.stringify(witnesses)) === r30WitnessesSha256,
      'La entrega no contiene los testimonios PAU exactos de R30.');
    }
    for (const [id, concept, state] of [
      ['pau.r30.madrid.2017.extraordinaria.b', 'irr.sum', present],
      ['R30-doc-07-p04-B', 'irr.sum', absent],
      ['pau.national.r30.murcia-2013-ordinaria.a', 'aa', absent],
      ['pau.national.ampliacion.15b9944d7939015ba2a6-p01-l019', 'aa', absent],
      ['pau.national.ampliacion.638807319a35e731b7a1-p01-l037', 'aa', absent]
    ]) requireValid(annotations.get(id)?.featureStates?.[concept]?.state === state,
      'Falta una decisión docente ratificada en ' + id + ': ' + concept);
  }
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
    requireValid(annotation?.latinSha256 === hashes.get(id) && exchange.bank.payload.latinHashes[id] === hashes.get(id) && row && annotation.profile.productionCertified === production,
      'La ficha no corresponde al SHA-256 de la auditoría: ' + id);
    requireValid(typeof annotation.PAU === 'boolean' && (!annotation.PAU || text.selectividad),
      'Procedencia PAU inválida: ' + id);
    if (r29) {
      requireValid(String(annotation.profile.precautionaryBlockers ?? []) === (precautionIds.has(id) ? 'VETO_PREVENTIVO_FUTURO' : ''),
        'Veto preventivo ratificado incompatible: ' + id);
      requireValid([present, absent].includes(annotation.profile.imperativeD26) && annotation.profile.imperativeReviewRef,
        'D26 sin revisión explícita: ' + id);
      requireValid(r29 === 'source' || text.selectividad?.model !== 'Modelo orientativo',
        'Modelo orientativo en la proyección: ' + id);
      if (r29 === 'public-pau') requireValid(annotation.PAU && !text.notes && !text.selectividad?.hecho &&
        (!text.bankProvenance || text.bankProvenance === 'selectividad'), 'Información privada en proyección PAU: ' + id);
      for (const mark of [...(text.editorialUnderlines ?? []), ...(text.facsimileBold ?? [])])
        checkAnchor({ ...mark, id, latinSha256: annotation.latinSha256 });
    }
    if (productionSeal) {
      if (r30) {
        requireValid(String(annotation.profile.precautionaryBlockers ?? []) === (precautionIds.has(id) ? 'VETO_PREVENTIVO_FUTURO' : ''),
          'Veto preventivo ratificado incompatible: ' + id);
        requireValid(text.origin?.kind === 'own' && Object.keys(text.origin).length === 1 &&
          !text.notes && !text.selectividad?.hecho && !text.pauArchiveSource,
          'Información privada en la entrega R30: ' + id);
      }
      requireValid(![text.selectividad?.model, text.teacherDocx?.selectividad?.model].includes('Modelo orientativo') &&
        (productionSeal.scope !== 'public-pau' || (annotation.PAU && text.selectividad &&
          (!text.bankProvenance || text.bankProvenance === 'selectividad'))),
        'Fuente no autorizada para esta entrega: ' + id);
      requireValid((editorial ? [present, absent, unaudited] : [present, absent]).includes(annotation.profile.imperativeD26) &&
        typeof annotation.profile.imperativeReviewRef === 'string' && annotation.profile.imperativeReviewRef.trim(),
        'D26 sin revisión explícita: ' + id);
      for (const mark of [...(text.editorialUnderlines ?? []), ...(text.facsimileBold ?? [])])
        checkAnchor({ ...mark, id, latinSha256: annotation.latinSha256,
          exact: mark.exact ?? text.latin.slice(mark.startUtf16, mark.endUtf16) });
    }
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
      requireValid(teaching ? [present, absent].includes(value.state) : !production || (r30 ? value.state !== unaudited : [present, absent].includes(value.state)), 'Estado no cerrado: ' + id + ' ' + concept);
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
  requireValid(pau === expected.pau && prose === expected.prose && poetry === expected.poetry && blockedD26 === expected.blockedD26 &&
    [...allowedStates].every(state => totals[state] === expected.states[state]),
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
  requireValid(pairs.size === expected.pairs, 'Inventario de pasajes coincidentes incompleto.');
  return { texts, annotations, concepts, program, targets, placements, pairs, warnings, records, hashes,
    relationships: catalogue.relationships, tips: data.tips, totals, blockedD26, productionCertified: production, ...(r29 && {r29Scope:r29}), ...(r30 && {r30Scope:'public-pau'}), ...(teaching && {teachingBank:true}) };
}
