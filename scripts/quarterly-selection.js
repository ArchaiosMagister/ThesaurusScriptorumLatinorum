import { present } from './ratified-data.js';
import { bankProvenance } from './ratified-bank.js';
import { permitsLiteraryForm, selectionConflict } from './ratified-plan.js';
import { creditedConcepts, positionOrder, quarterlyPositions, auditedSourceId, storedQuarterlyPosition } from './quarterly-program.js';
import { quarterlyAuthorAllowed, uncreditedAuthor } from './quarterly-readings.js';

function originAllowed(data, id, rescue) {
  const text = data.texts.get(id), annotation = data.annotations.get(id);
  if (annotation.PAU) return data.configuration.origins.selectividad === true || rescue === true;
  const origin = text.bankProvenance ?? bankProvenance(text);
  return data.configuration.origins[origin] === true;
}

// The worker solves only placement/coverage, never reads the Latin, editorial
// payload or evidentiary anchors. Keep those in the UI process.
export function quarterlySolverInput(data, used = () => false) {
  const { preferUnused, balanceReadings, authorVariety } = data.configuration;
  const readingCosts = new Map();
  if (preferUnused || balanceReadings) {
    const density = new Map();
    if (balanceReadings) {
      for (const [id, text] of data.texts) {
        const words = text.latin?.match(/[\p{L}\p{M}\p{N}]+/gu)?.length ?? 0;
        const concepts = data.annotations.get(id)?.candidateTagIds.length ?? 0;
        if (words && concepts) density.set(id, words / concepts);
      }
    }
    const ordered = [...density.values()].sort((a, b) => a - b);
    const median = ordered[Math.floor(ordered.length / 2)];
    for (const [id, text] of data.texts) {
      if (!data.placements.get(id)?.some(row => row.status === 'admitido_en_modelo')) continue;
      const ratio = density.get(id);
      const balance = !balanceReadings ? 0 : ratio ? Math.min(8, Math.round(4 * Math.abs(Math.log2(ratio / median)))) : 8;
      readingCosts.set(id, balance + (preferUnused && used(text) ? 16 : 0));
    }
  }
  // Eligibility is already resolved in placements. The objective only reads
  // confirmed presence for the current quota members and background concepts.
  const relevant = new Set([...data.background, ...data.targets.flatMap(goal => goal.members ?? [goal.id]), ...data.program.flatMap(block => block.ids)]);
  return {
    texts: new Map([...data.texts].map(([id, text]) => [id, { id, literaryForm: text.literaryForm,
      bankProvenance: text.bankProvenance ?? bankProvenance(text) }])),
    annotations: new Map([...data.annotations].map(([id, row]) => [id, {
      PAU: row.PAU, featureStates: Object.fromEntries(Object.entries(row.featureStates)
        .filter(([concept, feature]) => relevant.has(concept) && feature.state === present)
        .map(([concept]) => [concept, { state: present }]))
    }])),
    placements: new Map([...data.placements].map(([id, rows]) => [id, rows.filter(row => row.status === 'admitido_en_modelo').map(({ slot, status }) => ({ slot, status }))])),
    readingCosts, pairs: data.pairs, targets: data.targets, background: data.background,
    readingAuthors: data.readingAuthors, legacyReadingAuthors: data.legacyReadingAuthors,
    readingDifficulty: data.configuration.difficultyProgression && new Map([...data.readingDifficulty].map(([id, { level }]) => [id, { level }])),
    configuration: { origins: data.configuration.origins, rescue: data.configuration.rescue, scope: data.configuration.scope,
      difficultyProgression: data.configuration.difficultyProgression, authorVariety },
    program: data.program.map(({position,ids,title,count}) => ({position,ids,title,count})),
    termSettings: data.termSettings.map(({ count, reinforcement, authors, blocks }) => ({ count, reinforcement, authors,
      blocks: blocks.map(block => ({count: block.count ?? null})) }))
  };
}

export function quarterlyGuideSources(data, allowPoetry) {
  return [...data.texts].flatMap(([id, text]) => {
    if (!permitsLiteraryForm(text, allowPoetry) || !originAllowed(data, id, data.configuration.rescue)) return [];
    const position = quarterlyPositions(data, id)[0];
    return position ? [{ id, position }] : [];
  });
}

// Each eligible witness is counted once per term, including PAU in rescue mode.
export function quarterlyAuthorAvailability(data, allowPoetry) {
  const counts = data.termSettings.map(() => new Map());
  for (const [id, text] of data.texts) {
    if (!permitsLiteraryForm(text, allowPoetry) || !originAllowed(data, id, data.configuration.rescue)) continue;
    const terms = new Set(quarterlyPositions(data, id).map(([term]) => term));
    const author = data.readingAuthors.get(id);
    for (const term of terms) {
      const row = counts[term - 1];
      row.set(author, (row.get(author) ?? 0) + 1);
    }
  }
  return counts;
}

export function quarterlyAvailability(data, allowPoetry) {
  const goals = Object.fromEntries(data.targets.map(goal => [goal.id, { own: 0, pau: 0, reinforcement: 0, reinforcementPAU: 0 }]));
  const terms = data.termSettings.map(() => ({ own: 0, pau: 0, reinforcement: 0, reinforcementPAU: 0 }));
  for (const [id, annotation] of data.annotations) {
    if (!permitsLiteraryForm(data.texts.get(id), allowPoetry) || !originAllowed(data, id, true)) continue;
    const ordinary = new Set(), reinforcement = new Set(), counted = new Set();
    for (const position of quarterlyPositions(data, id)) {
      const [term, , extra] = position;
      const key = String([term, extra]);
      if (!counted.has(key)) {
        terms[term - 1][extra ? (annotation.PAU ? 'reinforcementPAU' : 'reinforcement') : (annotation.PAU ? 'pau' : 'own')]++;
        counted.add(key);
      }
      const credits = extra ? reinforcement : ordinary;
      for (const concept of creditedConcepts(data, id, position)) credits.add(concept);
    }
    for (const id of ordinary) goals[id][annotation.PAU ? 'pau' : 'own']++;
    for (const id of reinforcement) goals[id][annotation.PAU ? 'reinforcementPAU' : 'reinforcement']++;
  }
  return { goals, terms };
}

function activeBlocks(data) {
  return data.program.filter(block => !data.configuration.scope || block.position[0] === data.configuration.scope);
}
export function introduces(data, id, position) {
  if (position[2]) return false;
  const block = data.program.find(b => String(b.position) === String(position));
  return Boolean(block?.ids.some(concept => data.annotations.get(id)?.featureStates[concept]?.state === present));
}
const difficultyLevel = (data, id) => data.readingDifficulty?.get(id)?.level;

export function summarizeQuarterly(data, entries) {
  const selected = entries.map(({ id, position }) => ({ id, position, covers: creditedConcepts(data, id, position),
    pau: data.annotations.get(id).PAU === true })).sort((a, b) =>
    positionOrder(a.position) - positionOrder(b.position) || Number(introduces(data,b.id,b.position)) - Number(introduces(data,a.id,a.position)) ||
    (data.configuration.difficultyProgression ? (difficultyLevel(data, a.id) ?? 6) - (difficultyLevel(data, b.id) ?? 6) : 0) || a.id.localeCompare(b.id));
  const achieved = new Map(), reinforcementCoverage = new Map();
  for (const item of selected) for (const id of item.covers) {
    const counts = item.position[2] ? reinforcementCoverage : achieved;
    if (!counts.has(id)) counts.set(id, new Set());
    counts.get(id).add(item.id);
  }
  const goals = data.targets.map(goal => ({ id: goal.id, label: goal.label, required: goal.quota,
    achieved: achieved.get(goal.id)?.size ?? 0, reinforcement: reinforcementCoverage.get(goal.id)?.size ?? 0, term: goal.trimester }));
  const terms = data.termSettings.map((settings, index) => {
    const entries = selected.filter(item => item.position[0] === index + 1);
    const active = !data.configuration.scope || data.configuration.scope === index+1;
    const reinforcement = entries.filter(item => item.position[2] === 1).length;
    const count = entries.length - reinforcement;
    return { count, reinforcement, countMissing: active ? Math.max(0, (settings.count ?? 0) - count) : 0,
      reinforcementMissing: active ? settings.reinforcement - reinforcement : 0 };
  });
  const missing = goals.reduce((sum, goal) => sum + Math.max(0, goal.required - goal.achieved), 0);
  const blocks = activeBlocks(data).map(block => {
    const rows = selected.filter(item => String(item.position) === String(block.position));
    const introduction = rows.some(item => introduces(data, item.id, item.position));
    return { position: block.position, title: block.title, count: rows.length, requested: block.count ?? null,
      introduction, introductionMissing: Number(block.ids.length > 0 && !introduction),
      countMissing: Math.max(0,(block.count ?? 0)-rows.length) };
  });
  const missingBlocks = blocks.reduce((sum,b) => sum+b.introductionMissing,0);
  const missingBlockTexts = blocks.reduce((sum,b) => sum+b.countMissing,0);
  const missingTexts = terms.reduce((sum, term) => sum + term.countMissing + term.reinforcementMissing, 0) + missingBlockTexts;
  return { selected, goals, terms, blocks, missingBlocks, missingBlockTexts, missing, missingTexts,
    complete: !missing && !missingTexts && !missingBlocks,
    covered: goals.filter(goal => goal.achieved >= goal.required).length, target: goals.length,
    pau: selected.filter(item => item.pau).length,
    rescued: data.configuration.origins.selectividad ? 0 : selected.filter(item => item.pau).length };
}

export function quarterlySelectionConflict(data, entries, id, position, allowPoetry) {
  if (!data.annotations.has(id)) return 'Esta ficha carece de auditoría V1.';
  if (!originAllowed(data, id, data.configuration.rescue)) return 'La procedencia está excluida por la configuración.';
  if (!quarterlyAuthorAllowed(data, id, position[0])) return 'El autor está excluido en esta evaluación.';
  const conflict = selectionConflict(data, entries, id, position.slice(0, 2), allowPoetry);
  if (conflict) return conflict;
  if (!quarterlyPositions(data, id).some(slot => String(slot) === String(position))) return 'El destino no está habilitado.';
  const reinforcement = position[2] === 1;
  const settings = data.termSettings[position[0] - 1];
  const limit = reinforcement ? settings.reinforcement : settings.count;
  const blockLimit = settings.blocks[position[1]-1]?.count;
  if (!reinforcement && blockLimit != null && entries.filter(item => String(item.position) === String(position)).length >= blockLimit) return 'El bloque ya alcanzó esa cantidad de textos.';
  if (limit !== null && entries.filter(item => item.position[0] === position[0] &&
      Boolean(item.position[2]) === reinforcement).length >= limit) return 'La evaluación ya alcanzó esa cantidad de textos.';
}

// Trust only the selected identifiers and positions returned by the Worker.
// Derive the report from the authoritative UI runtime, rejecting malformed,
// duplicate, forbidden or over-quota placements before changing any state.
export function validatedQuarterlyReply(data, reply, allowPoetry) {
  if (reply?.id !== 1) throw Error('El motor devolvió una respuesta incompleta. Puedes volver a calcular.');
  function checked(report, baseline) {
    if (!Array.isArray(report?.selected) || report.selected.length > data.texts.size)
      throw Error('El motor devolvió una selección inválida. Puedes volver a calcular.');
    const entries = [];
    for (const item of report.selected) {
      const id = item?.id, position = item?.position;
      if (typeof id !== 'string' || !data.texts.has(id) || !data.annotations.has(id) ||
          !Array.isArray(position) || ![2, 3].includes(position.length) ||
          !position.every(Number.isInteger) || (position.length === 3 && position[2] !== 1) ||
          (baseline && !data.configuration.origins.selectividad && data.annotations.get(id).PAU) ||
          quarterlySelectionConflict(data, entries, id, position, allowPoetry)) {
        throw Error('El motor devolvió una ficha o ubicación incompatible. Puedes volver a calcular.');
      }
      entries.push({ id, position: [...position] });
    }
    return {...summarizeQuarterly(data, entries), solverStatus: report.solverStatus ?? 'desconocido'};
  }
  return { plan: checked(reply.result?.plan, false), baseline: checked(reply.result?.baseline, true) };
}

// Shared by the manual editor and the regression tests. Reinforcement does not fill ordinary quotas.
export function manualQuarterlyConflict(data, rest, id, position, allowPoetry, before = summarizeQuarterly(data, rest)) {
  const conflict = quarterlySelectionConflict(data, rest, id, position, allowPoetry);
  if (conflict) return conflict;
  if (!data.annotations.get(id).PAU || data.configuration.origins.selectividad) return;
  const term = before.terms[position[0] - 1];
  const block = before.blocks.find(b => String(b.position) === String(position));
  const fillsQuantity = position[2] ? term.reinforcementMissing : term.countMissing || block?.countMissing || (block?.introductionMissing && introduces(data,id,position));
  const credits = position[2] ? [] : creditedConcepts(data, id, position);
  if (!fillsQuantity && !before.goals.some(goal => credits.includes(goal.id) && goal.achieved < goal.required)) {
    return 'El rescate PAU debe resolver un déficit de cuota o de cantidad.';
  }
}

export function preserveManualQuarterlyChoices(data, automatic, choices, allowPoetry) {
  if (!choices.size) return { entries: automatic, rejected: [] };
  const entries = [];
  const rejected = [];
  for (const [id, position] of choices) {
    if (!position) continue;
    if (quarterlySelectionConflict(data, entries, id, position, allowPoetry)) rejected.push(id);
    else entries.push({ id, position });
  }
  const rejectedIds = new Set(rejected);
  for (const { id, position } of automatic) {
    if (choices.has(id) && !rejectedIds.has(id)) continue;
    if (!quarterlySelectionConflict(data, entries, id, position, allowPoetry)) entries.push({ id, position });
  }
  let redundant;
  while ((redundant = [...quarterlyRescueReasons(data, entries)].find(([, reasons]) => !reasons.length))) {
    const [id] = redundant;
    entries.splice(entries.findIndex(item => item.id === id), 1);
    if (choices.has(id) && !rejectedIds.has(id)) {
      rejected.push(id);
      rejectedIds.add(id);
    }
  }
  return { entries, rejected };
}

// Explain each exceptional rescue against the remaining selection, not merely its PAU origin.
export function quarterlyRescueReasons(data, entries) {
  const reasons = new Map();
  if (data.configuration.origins.selectividad) return reasons;
  const report = summarizeQuarterly(data, entries);
  // A valid selection contains each ID at most once. Removing a single
  // ordinary card reduces its credited goals by exactly one; reinforcement
  // only affects its own quantity. Avoid rebuilding the report for each PAU.
  const unique = new Set(report.selected.map(item => item.id)).size === report.selected.length;
  for (const item of report.selected.filter(item => item.pau)) {
    const termIndex = item.position[0] - 1;
    const term = report.terms[termIndex], settings = data.termSettings[termIndex];
    let labels;
    if (unique) {
      labels = item.position[2] ? [] : report.goals.filter(goal =>
        item.covers.includes(goal.id) && goal.achieved <= goal.required).map(goal => goal.label);
      if (!item.position[2] && settings.count !== null && term.count <= settings.count) labels.push('Cantidad de textos ordinarios');
      if (item.position[2]) labels.push('Cantidad de textos de refuerzo');
      const block = report.blocks.find(b => String(b.position) === String(item.position));
      if (block?.requested != null && block.count <= block.requested) labels.push('Cantidad del bloque');
      if (block && introduces(data,item.id,item.position) && !report.selected.some(other => other.id !== item.id && String(other.position) === String(item.position) && introduces(data,other.id,other.position))) labels.push('Introducción del bloque');
    } else {
      // Retain defensive behavior for callers passing a malformed selection.
      const without = summarizeQuarterly(data, entries.filter(entry => entry.id !== item.id));
      const previous = without.terms[termIndex];
      labels = report.goals.filter((goal, i) => Math.max(0, goal.required - goal.achieved) <
        Math.max(0, without.goals[i].required - without.goals[i].achieved)).map(goal => goal.label);
      if (previous.countMissing > term.countMissing) labels.push('Cantidad de textos ordinarios');
      if (previous.reinforcementMissing > term.reinforcementMissing) labels.push('Cantidad de textos de refuerzo');
      if (without.missingBlocks > report.missingBlocks) labels.push('Introducción del bloque');
      if (without.missingBlockTexts > report.missingBlockTexts) labels.push('Cantidad del bloque');
    }
    reasons.set(item.id, labels);
  }
  return reasons;
}

// Compute the recovery before mutating any open wizard state. Never overwrite the saved edition.
export function recoverQuarterlyNotebook(initialData, book, compileProgram) {
  const program = JSON.parse(book.curriculumProgram);
  const allowPoetry = book.allowPoetry === true;
  const data = compileProgram(initialData, program);
  const selection = [], omitted = [];
  for (const item of book.placements) {
    const id = auditedSourceId(initialData.texts, item, program) ?? item.source?.sourceId;
    const text = data.texts.get(id);
    const title = item.text?.title ?? text?.title ?? id ?? 'Ficha sin identificador';
    const position = storedQuarterlyPosition(item);
    let reason;
    if (data.reservedIds?.has(id)) reason = 'Ficha reservada para examen.';
    else if (!text || data.unavailable?.has(id)) reason = 'Ficha eliminada o con latín modificado en el banco actual.';
    else if (text.latin !== item.text?.latin) reason = 'El latín no coincide con el texto auditado.';
    else if (!position) reason = 'Ubicación curricular incompatible.';
    else {
      reason = quarterlySelectionConflict(data, selection, id, position, allowPoetry);
      if (!reason) selection.push({ id, position });
    }
    if (reason) omitted.push({ id, title, reason });
  }
  return { program, allowPoetry, data, selection, omitted };
}

function scenario(data, solve, rescue, allowPoetry) {
  const entries = [];
  const byText = new Map(), byAuthor = new Map(), byGoal = new Map(data.targets.map(goal => [goal.id, []]));
  const background = new Map(data.background.map(id => [id, []]));
  const reinforcementGoals = new Map(data.targets.map(goal => [goal.id, []]));
  const blockBuckets = new Map(activeBlocks(data).map(block => [String(block.position), {cap: block.count, required: block.ids.length > 0, variables: [], introductions: []}]));
  const buckets = new Map(), constraints = [], bounds = [], integers = [], binaries = [];
  data.termSettings.forEach((term, i) => {
    if (data.configuration.scope && data.configuration.scope !== i+1) return;
    buckets.set(String([i + 1, 0]), { cap: term.count, variables: [] });
    buckets.set(String([i + 1, 1]), { cap: term.reinforcement, variables: [] });
  });
  const desiredDifficulty = new Map(data.configuration.difficultyProgression ? data.program.map(({ position }, index) =>
    [String(position), data.program.length > 1 ? 4 + Math.round(16 * index / (data.program.length - 1)) : 12]) : []);
  function difficultyCost(id, position) {
    const target = desiredDifficulty.get(String(position));
    const level = difficultyLevel(data, id);
    return target && level ? Math.abs(4 * level - target) : 0;
  }
  for (const [id, annotation] of data.annotations) {
    if (!originAllowed(data, id, rescue) || !permitsLiteraryForm(data.texts.get(id), allowPoetry)) continue;
    const seen = new Set();
    const author = data.configuration.authorVariety ? data.readingAuthors.get(id) : undefined;
    const positions = quarterlyPositions(data, id);
    // Within each group of interchangeable placements, keep the lowest cost.
    if (desiredDifficulty.size) positions.sort((a, b) => difficultyCost(id, a) - difficultyCost(id, b));
    for (const position of positions) {
      const key = String([position[0], position[2] ?? 0]);
      const bucket = buckets.get(key);
      const blockBucket = position[2] ? undefined : blockBuckets.get(String(position));
      const credits = creditedConcepts(data, id, position);
      const intro = introduces(data, id, position);
      // Only collapse truly interchangeable practice placements. Never discard
      // introduction placements or positions with exact block counts.
      const equivalence = key + ':' + credits.join(',');
      if (!intro && blockBucket?.cap == null) {
        if (seen.has(equivalence)) continue;
        seen.add(equivalence);
      }
      if (!intro && !credits.length && bucket.cap === null && blockBucket?.cap == null) continue;
      const variable = 'x' + entries.length;
      entries.push({ id, position, variable, pau: annotation.PAU, difficulty: difficultyCost(id, position) });
      binaries.push(variable);
      bucket.variables.push(variable);
      if (blockBucket) { blockBucket.variables.push(variable); if (intro) blockBucket.introductions.push(variable); }
      if (!byText.has(id)) byText.set(id, []);
      byText.get(id).push(variable);
      if (author && author !== uncreditedAuthor) {
        if (!byAuthor.has(author)) byAuthor.set(author, []);
        byAuthor.get(author).push(variable);
      }
      const coverage = position[2] ? reinforcementGoals : byGoal;
      for (const goal of credits) coverage.get(goal).push(variable);
      for (const [concept, variables] of background) {
        if (annotation.featureStates[concept]?.state === present) variables.push(variable);
      }
    }
  }
  if (!entries.length) return {...summarizeQuarterly(data, []),solverStatus:'Optimal'};

  for (const variables of byText.values()) constraints.push(variables.join(' + ') + ' <= 1');
  for (const pair of data.pairs) {
    const variables = JSON.parse(pair).flatMap(id => byText.get(id) ?? []);
    if (variables.length > 1) constraints.push(variables.join(' + ') + ' <= 1');
  }
  const costs = [[], [], []]; // Cantidades, introducciones y cuotas.
  function deficit(variables, required, priority) {
    // With no candidates the deficit is constant and does not change the optimum.
    if (!variables.length) return;
    const variable = 'd' + integers.length;
    integers.push(variable);
    costs[priority].push({ variable, upper: required });
    constraints.push([...variables, variable].join(' + ') + ' >= ' + required);
    bounds.push('0 <= ' + variable + ' <= ' + required);
  }
  for (const target of data.targets) deficit(byGoal.get(target.id), target.quota, 2);
  for (const block of blockBuckets.values()) if (block.required) deficit(block.introductions, 1, 1);
  for (const { cap, variables } of [...buckets.values(), ...blockBuckets.values()]) {
    if (cap == null || cap === 0 || !variables.length) continue;
    constraints.push(variables.join(' + ') + ' <= ' + cap);
    deficit(variables, cap, 0);
  }
  const auxiliary = [];
  for (const variables of [...background.values(), ...reinforcementGoals.values()]) {
    if (!variables.length) continue;
    const variable = 'b' + binaries.length;
    binaries.push(variable);
    auxiliary.push(variable);
    constraints.push([...variables, variable].join(' + ') + ' >= 1');
  }
  const cardWeight = auxiliary.length + 1;
  const pauWeight = cardWeight * (data.texts.size + 1);
  const variety = [];
  for (const variables of byAuthor.values()) {
    const absent = 'a' + variety.length;
    binaries.push(absent);
    variety.push('8 ' + absent);
    constraints.push([...variables, absent].join(' + ') + ' >= 1');
  }
  const readingBudget = ((desiredDifficulty.size ? 16 : 0) + (data.readingCosts?.size ? 24 : 0)) * data.texts.size + 8 * variety.length;
  const scale = readingBudget + 1;
  const tail = entries.map(({ id, variable, pau, difficulty }) =>
    ((cardWeight + (pau && !data.configuration.origins.selectividad ? pauWeight : 0)) * scale +
      difficulty + (data.readingCosts?.get(id) ?? 0)) + ' ' + variable)
    .concat(scale === 1 ? auxiliary : auxiliary.map(variable => scale + ' ' + variable), variety);
  let upper = (data.texts.size * (cardWeight + pauWeight) + auxiliary.length) * scale + readingBudget;
  const weighted = [...tail];
  for (const group of costs.toReversed()) {
    const weight = upper + 1;
    for (const { variable } of group) weighted.push(weight + ' ' + variable);
    upper += weight * group.reduce((sum, item) => sum + item.upper, 0);
  }
  const deadline = performance.now() + 25000;
  function optimize(cost) {
    const timeLeft = (deadline - performance.now()) / 1000;
    const lp = ['Minimize', ' cost: ' + cost.join(' + '), 'Subject To',
      ...constraints.map((line, i) => ' c' + i + ': ' + line),
      ...(bounds.length ? ['Bounds', ...bounds, 'General', ...integers] : []),
      'Binary', ...binaries, 'End'].join('\n');
    const result = timeLeft > 0 ? solve(lp, { output_flag: false, time_limit: timeLeft, mip_rel_gap: 0, mip_abs_gap: 0 }) : { Status: 'Time limit' };
    if (result.Status !== 'Optimal') throw Error('HiGHS no pudo demostrar el óptimo (' + result.Status + '). Ajusta los criterios o vuelve a calcular.');
    return result;
  }
  // Large custom quantities can make the weighted objective lose integer
  // precision. Prove each higher-priority optimum before proceeding instead.
  let result;
  if (upper <= 1e12) result = optimize(weighted);
  else {
    for (const group of costs) {
      if (!group.length) continue;
      const variables = group.map(item => item.variable);
      const optimum = optimize(variables);
      const score = variables.reduce((sum, variable) => sum + Math.round(optimum.Columns[variable].Primal), 0);
      constraints.push(variables.join(' + ') + ' = ' + score);
    }
    result = optimize(tail);
  }
  const selected = entries.filter(item => result.Columns[item.variable]?.Primal > 0.5);
  for (const [i, entry] of selected.entries()) {
    const conflict = quarterlySelectionConflict(data, selected.slice(0, i), entry.id, entry.position, allowPoetry);
    if (conflict) throw Error(conflict);
  }
  return {...summarizeQuarterly(data, selected), solverStatus: result.Status};
}

export function solveQuarterly(data, solve, allowPoetry = false) {
  const baseline = scenario(data, solve, false, allowPoetry);
  if (!data.configuration.rescue || data.configuration.origins.selectividad || (!baseline.missing && !baseline.missingTexts && !baseline.missingBlocks)) return { baseline, plan: baseline };
  const alternative = scenario(data, solve, true, allowPoetry);
  const improved = alternative.missingTexts < baseline.missingTexts ||
    (alternative.missingTexts === baseline.missingTexts && (alternative.missingBlocks < baseline.missingBlocks || (alternative.missingBlocks === baseline.missingBlocks && alternative.missing < baseline.missing)));
  return { baseline, plan: improved ? alternative : baseline };
}
