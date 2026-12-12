export function grammarStatistics(texts, concepts, annotations, membersFor = text => [text]) {
  const counts = new Map([...concepts].map(([id, concept]) => [id, {
    label: concept.label, texts: []
  }]));
  const pairs = new Map();
  for (const text of texts) {
    const ids = [...new Set(membersFor(text).flatMap(item => {
      const annotation = annotations.get(item.id);
      return annotation?.PAU ? annotation.candidateTagIds : [];
    }))].filter(id => counts.has(id)).sort();
    for (const [index, id] of ids.entries()) {
      counts.get(id).texts.push(text);
      for (const other of ids.slice(index + 1)) {
        const key = JSON.stringify([id, other]);
        if (!pairs.has(key)) pairs.set(key, {
          label: counts.get(id).label + ' + ' + counts.get(other).label, texts: []
        });
        pairs.get(key).texts.push(text);
      }
    }
  }
  const alphabetical = (a, b) => a.label.localeCompare(b.label, 'es');
  const frequency = (a, b) => b.texts.length - a.texts.length || alphabetical(a, b);
  return {
    concepts: [...counts.values()].sort(alphabetical),
    frequent: [...pairs.values()].filter(row => row.texts.length > 1).sort(frequency).slice(0, 10),
    least: [...counts.values()].sort((a, b) => a.texts.length - b.texts.length || alphabetical(a, b)).slice(0, 10)
  };
}

export function showGrammarStatistics({ texts, data, modal, open, membersFor }) {
  const stats = grammarStatistics(texts, data.concepts, data.annotations, membersFor);
  const panel = document.createElement('div');
  panel.className = 'atl-teacher-history';
  const scope = document.createElement('p');
  scope.textContent = 'Presencias confirmadas en ' + texts.length +
    ' fichas PAU. Cada pasaje cuenta una vez.';
  panel.append(scope);
  function section(title, rows) {
    const detail = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = title;
    const list = document.createElement('ul');
    for (const row of rows) {
      const item = document.createElement('li');
      const label = row.label + ' · ' + row.texts.length + (row.texts.length === 1 ? ' texto' : ' textos');
      if (row.texts.length) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tbtn';
        button.textContent = label;
        button.addEventListener('click', () => { dialog.close(); open(row.texts); });
        item.append(button);
      } else item.textContent = label;
      list.append(item);
    }
    detail.append(summary);
    if (rows.length) detail.append(list);
    else detail.append('Sin combinaciones repetidas.');
    return detail;
  }
  panel.append(section('Textos PAU por concepto', stats.concepts),
    section('Combinaciones de dos conceptos más frecuentes', stats.frequent),
    section('Construcciones con menos textos', stats.least));
  const dialog = modal('Estadísticas gramaticales · PAU', panel, [{ label: 'Cerrar' }]);
}
