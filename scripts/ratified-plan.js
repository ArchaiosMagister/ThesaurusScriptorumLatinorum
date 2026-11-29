import { present } from './ratified-data.js';

function solveScenario(data, solve, allowPau) {
  const candidates = [];
  const byText = new Map();
  const byTarget = new Map(data.targets.map(concept => [concept.id, []]));
  const constraints = [];
  for (const [id, annotation] of data.annotations) {
    if (!allowPau && annotation.PAU) continue;
    for (const trimester of [1, 2, 3]) {
      const placement = data.placements.get(id).find(item => item.slot[0] === trimester && item.status === 'admitido_en_modelo');
      if (!placement) continue;
      const covers = data.targets.filter(concept => concept.trimester === trimester &&
        annotation.featureStates[concept.id].state === present).map(concept => concept.id);
      if (!covers.length) continue;
      const name = 'x' + candidates.length;
      candidates.push({ name, id, position: placement.slot, covers, pau: annotation.PAU });
      if (!byText.has(id)) byText.set(id, []);
      byText.get(id).push(name);
      for (const concept of covers) byTarget.get(concept).push(name);
    }
  }

  for (const variables of byText.values()) constraints.push(variables.join(' + ') + ' <= 1');
  for (const key of data.pairs) {
    const variables = JSON.parse(key).flatMap(id => byText.get(id) ?? []);
    if (variables.length > 1) constraints.push(variables.join(' + ') + ' <= 1');
  }

  const missingColumns = [];
  for (const variables of byTarget.values()) {
    const name = 'd' + missingColumns.length;
    missingColumns.push(name);
    constraints.push([...variables, name].join(' + ') + ' >= 1');
  }
  const unit = data.texts.size + 1;
  const cost = [
    ...candidates.map(x => (x.pau ? unit + 1 : 1) + ' ' + x.name),
    ...missingColumns.map(name => (unit * unit) + ' ' + name)
  ];
  const lp = ['Minimize', ' cost: ' + cost.join(' + '), 'Subject To',
    ...constraints.map((line, i) => ' c' + i + ': ' + line),
    'Binary', ...candidates.map(item => item.name), ...missingColumns, 'End'].join('\n');
  const result = solve(lp, { output_flag: false, time_limit: 20, mip_rel_gap: 0 });
  if (result.Status !== 'Optimal') throw Error('HiGHS no pudo demostrar el óptimo (' + result.Status + ').');

  const selected = candidates.filter(item => result.Columns[item.name]?.Primal > 0.5)
    .sort((a, b) => a.position[0] - b.position[0] || a.position[1] - b.position[1] || a.id.localeCompare(b.id));
  const ids = new Set(selected.map(item => item.id));
  if (ids.size !== selected.length || [...data.pairs].some(key => JSON.parse(key).every(id => ids.has(id)))) {
    throw Error('La solución repite un texto o un pasaje.');
  }

  const covered = new Set(selected.flatMap(item => item.covers));
  const terms = [1, 2, 3].map(trimester => {
    const goals = data.targets.filter(concept => concept.trimester === trimester).map(concept => concept.id);
    return { trimester, goals, covered: goals.filter(id => covered.has(id)), missing: goals.filter(id => !covered.has(id)) };
  });
  return { selected, terms, covered: covered.size, target: data.targets.length, pau: selected.filter(item => item.pau).length };
}

export function solveRatifiedCurriculum(data, solve, rescue = false) {
  const baseline = solveScenario(data, solve, false);
  if (!rescue || baseline.covered === baseline.target) return { baseline, plan: baseline };
  const augmented = solveScenario(data, solve, true);
  return { baseline, plan: augmented.covered > baseline.covered ? augmented : baseline };
}

export function ratifiedGuide(data, selection) {
  const ids = new Set(selection?.map(item => item.id) ?? data.texts.keys());
  if ([...ids].some(id => !data.texts.has(id))) throw Error('La guía contiene un ID desconocido.');
  const assigned = new Map(selection?.map(item => [item.id, item.position]));
  function example(anchor) {
    const text = data.texts.get(anchor.id);
    return { id: anchor.id, latinSha256: anchor.latinSha256, exact: anchor.exact,
      startUtf16: anchor.startUtf16, endUtf16: anchor.endUtf16, title: text.title, source: text.source, context: text.latin };
  }
  function appearsInTime(id, concept) {
    if (!concept.trimester) return true;
    const position = assigned.get(id);
    if (position) return position[0] <= concept.trimester;
    return data.placements.get(id).some(({ slot, status }) => status === 'admitido_en_modelo' && slot[0] <= concept.trimester);
  }
  function confirmedRecords(id, concept) {
    const assertions = data.annotations.get(id).featureStates[concept];
    return assertions.state === present ? assertions.evidence[present].map(eid => data.records.get(eid)) : [];
  }
  const displayed = [...data.concepts.values()].filter(concept => ['fondo', 'progresivo'].includes(concept.role));
  const sections = [
    { title: 'Gramática de fondo', concepts: displayed.filter(concept => concept.role === 'fondo') },
    ...data.program.map(({ position: [term, block], ids: concepts }) => ({
      title: 'Evaluación ' + term + ' · Bloque ' + block, concepts: concepts.map(id => data.concepts.get(id))
    }))
  ].map(section => ({
    title: section.title,
    concepts: section.concepts.map(concept => {
      const examples = [];
      for (const id of ids) {
        if (data.annotations.get(id).featureStates[concept.id].state !== present || !appearsInTime(id, concept)) continue;
        const record = confirmedRecords(id, concept.id)[0];
        if (record) examples.push({ ...example(record.anchor), evidenceId: record.evidenceId });
        if (examples.length === 3) break;
      }
      return { id: concept.id, label: concept.label, definition: concept.definition, examples };
    })
  }));

  const tips = data.tips.flatMap(tip => {
    const examples = tip.evidence.flatMap(anchor => {
      if (!ids.has(anchor.id) || data.hashes.get(anchor.id) !== anchor.latinSha256 ||
          data.texts.get(anchor.id).latin.slice(anchor.startUtf16, anchor.endUtf16) !== anchor.exact) return [];
      const record = displayed.filter(concept => data.annotations.get(anchor.id).featureStates[concept.id].state === present &&
        appearsInTime(anchor.id, concept)).flatMap(concept => confirmedRecords(anchor.id, concept.id))
        .find(item => item.anchor.startUtf16 >= anchor.startUtf16 && item.anchor.endUtf16 <= anchor.endUtf16);
      return record ? [{ ...example(anchor), evidenceId: record.evidenceId }] : [];
    });
    return examples.length ? [{ advice: tip.advice, examples }] : [];
  });
  return { sections, tips, selectedCount: ids.size };
}

export function guideMarkdown(guide) {
  const lines = ['# Guía gramatical del alumnado', '',
    'La gramática de fondo se consulta todo el curso. Cada bloque añade contenidos a los ya estudiados.', ''];
  const show = item => '- ' + item.exact + ' — ' + item.title + ' (' + item.id + '). ' + item.context;
  for (const section of guide.sections) {
    lines.push('## ' + section.title, '');
    for (const concept of section.concepts) lines.push('### ' + concept.label, concept.definition, '',
      ...(concept.examples.length ? concept.examples.map(show) : ['Sin ejemplo confirmado en esta selección.']), '');
  }
  lines.push('## Consejos prácticos', '');
  for (const tip of guide.tips) lines.push(tip.advice, '', ...tip.examples.map(show), '');
  return lines.join('\n');
}
