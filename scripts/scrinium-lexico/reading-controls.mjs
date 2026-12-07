import { makeRecognizer, tokenize, isWordGap } from './recognizer.mjs';
import { adaptCollatinus, createReadingCardBridge, editorialProtectedRanges, mapPreviewHit } from './scrinium-bridge.mjs';
import { attribution, downloadOriginalGaffiot } from './gaffiot.mjs';
import { createGaffiotWorkerClient } from './gaffiot-worker-client.mjs';

let enginePromise;
let dictionaryMutationPending = false;
const dictionary = createGaffiotWorkerClient();

export function lexicalEngine() {
  enginePromise ??= Promise.all(['phrases.json', 'names.json'].map(async name => {
    const response = await fetch(new URL(name, import.meta.url));
    if (!response.ok) throw new Error('No se pudo cargar el repertorio léxico.');
    return response.json();
  })).then(data => makeRecognizer(...data)).catch(error => {
    enginePromise = undefined;
    throw error;
  });
  return enginePromise;
}

function element(tag, label, parent) {
  const node = document.createElement(tag);
  node.textContent = label;
  parent?.append(node);
  return node;
}

function action(parent, label, run) {
  const button = element('button', label, parent);
  button.type = 'button';
  button.className = 'tbtn scrinium-lexical-action';
  button.onclick = run;
  return button;
}

function link(parent, label, url) {
  const node = element('a', label, parent);
  node.href = url;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
}

function renderDictionary(parent, response) {
  parent.replaceChildren();
  const lists = [response.group, ...response.components].filter(Boolean);
  for (const list of lists) {
    const heading = element('p', list.surface ?? '', parent);
    heading.lang = 'la';
    for (const { record } of list.entries) {
      const row = element('p', '', parent);
      const word = element('i', record.latin_raw, row);
      word.lang = 'la';
      const meaning = element('span', ' · ' + record.french, row);
      meaning.lang = 'fr';
    }
    if (!list.entries.length) element('p', 'Sin entradas en Gaffiot.', parent);
    if (list.status === 'surface-only') element('p', 'Coincidencia por grafía.', parent);
  }
  attributionNotice(parent);
}

function attributionNotice(parent) {
  const line = element('p', '', parent);
  link(line, 'Gaffiot numérique', attribution.sourceUrl);
  line.append(' · © Gérard Gréco, 2015–2016 · ' + attribution.authors.join(', ') +
    ' · komarov-1.1 (02/05/2016) · ');
  link(line, 'CC BY-NC-ND 4.0', attribution.licenseUrl);
}

function dictionarySettings(parent, status, current, layout) {
  const controls = element('details', '', parent);
  element('summary', 'Diccionario Gaffiot local', controls);
  attributionNotice(controls);
  const download = action(controls, 'Descargar e instalar Gaffiot');
  element('p', 'Descarga única de 26,7 MB. Después, disponible sin conexión.', controls);
  const input = element('input', '', controls);
  input.type = 'file';
  input.accept = '.json,application/json';
  input.setAttribute('aria-label', 'JSON original de Gaffiot');
  const install = action(controls, 'Importar JSON');
  const remove = action(controls, 'Borrar diccionario local');
  const buttons = [download, input, install, remove];
  function report(message) {
    if (current()) {
      status.textContent = message;
      layout();
    }
  }
  function run(operation, start, done) {
    return async () => {
      if (dictionaryMutationPending) {
        report('Ya hay una operación de Gaffiot en curso.');
        return;
      }
      dictionaryMutationPending = true;
      for (const button of buttons) button.disabled = true;
      try {
        report(start);
        await operation();
        report(done);
      } catch (error) {
        report(error.message);
      } finally {
        dictionaryMutationPending = false;
        for (const button of buttons) button.disabled = false;
      }
    };
  }
  const installed = 'Gaffiot importado en este dispositivo.';
  download.onclick = run(async () => {
    const file = await downloadOriginalGaffiot({ requested: true });
    report('Importando Gaffiot…');
    await dictionary.importOriginal({ requested: true, file });
    input.value = '';
  }, 'Descargando Gaffiot (26,7 MB)…', installed);
  install.onclick = run(async () => {
    await dictionary.importOriginal({ requested: true, file: input.files[0] });
    input.value = '';
  }, 'Importando Gaffiot…', installed);
  remove.onclick = run(() => dictionary.remove({ requested: true }),
    'Procesando Gaffiot…', 'Gaffiot borrado de este dispositivo.');
  return controls;
}

function exactMembers(text, hit) {
  const members = tokenize(text).filter(token => token.start >= hit.start &&
    (token.end <= hit.end || token.abbreviation && token.end === hit.end + 1));
  if (!members.length || members[0].start !== hit.start ||
      (members.at(-1).end !== hit.end && !members.at(-1).abbreviation)) return [];
  return members;
}

/** Adds controls to the card owned by the caller and uses its revision guard. */
export async function fillLexicalCard(card, hit, {
  latin, analysisLatin = latin, tokens = [], documentId = 'lector',
  saved, hasOtherRevisions, save, current, layout, requested = false, groupIndexContract = 'unknown',
  flattenPreview = false,
}) {
  const shown = hit.latin ?? hit.paragraph.textContent ?? '';
  const active = () => card.isConnected && hit.paragraph.isConnected && current();
  const area = element('section', '', card);
  area.className = 'scrinium-lexical-extension';
  const actions = element('div', '', area);
  const status = element('p', '', area);
  status.className = 'scrinium-lexical-status';
  status.setAttribute('aria-live', 'polite');
  const results = element('div', '', area);
  const matches = element('div', '', area);
  const selected = exactMembers(shown, hit);
  const clicked = selected[0];
  const bridgeHit = clicked && { previewLatin: shown, start: clicked.start, end: clicked.end, word: clicked.word };
  let context, bridge, engine;
  const anchorText = flattenPreview && shown !== latin ? latin.replace(/\s*\n\s*/gu, ' ') : latin;
  if (hasOtherRevisions && !saved) status.textContent = 'Hay decisiones léxicas guardadas para otra revisión del texto.';
  let previous = saved;
  let latest = 0;
  let dictionaryControls;
  let stateChangePending = false;
  function open() {
    bridge?.dispose();
    bridge = createReadingCardBridge({
      engine, latin, documentId, dictionary, current: active, saved: previous,
    });
    context = bridge.open(bridgeHit, { analysisLatin, tokens, groupIndexContract, previewSource: anchorText });
  }
  async function consult(group) {
    if (!active()) return;
    const request = ++latest;
    results.replaceChildren();
    status.textContent = 'Consultando Gaffiot…';
    try {
      const reply = context && (selected.length === 1 || group)
        ? (await bridge.consult({ requested: true, menuId: context.menuId, occurrenceId: group?.occurrenceId })).result
        : await dictionary.consultAt({
          requested: true, ...lookupSelection(),
        });
      if (!active() || request !== latest) return;
      status.textContent = '';
      renderDictionary(results, reply);
    } catch (error) {
      if (!active() || request !== latest || error.code === 'STALE_LEXICAL_REQUEST') return;
      status.textContent = error.message;
      if (error.message === 'Importe primero el Gaffiot original.') dictionaryControls.open = true;
    }
    if (active()) layout();
  }
  dictionaryControls = dictionarySettings(area, status, active, layout);
  try {
    engine = await lexicalEngine();
    if (!active()) return;
    if (bridgeHit) open();
    if (context?.menuId) renderMatches();
  } catch {
    // The existing Collatinus panel and the explicit spelling lookup still work.
    context = undefined;
  }
  if (!active()) return;
  if (selected.length) action(actions, 'Consultar Gaffiot', () => consult());
  layout();
  if (requested && selected.length) await consult();

  function lookupSelection() {
    try {
      const pairs = selected.map(token => mapPreviewHit(latin, {
        previewLatin: shown, start: token.start, end: token.end, word: token.word,
      }, anchorText));
      const { candidatesByStart } = adaptCollatinus({ latin, analysisLatin, tokens });
      return { latin, members: pairs, candidatesByStart: Object.fromEntries(pairs.flatMap(member =>
        Object.hasOwn(candidatesByStart, member.start) ? [[member.start, candidatesByStart[member.start]]] : [])) };
    } catch {
      return { latin: shown, members: selected.map(token => ({ start: token.start, end: token.end, exact: token.word })) };
    }
  }

  function renderMatches() {
    matches.replaceChildren();
    for (const group of [context.confirmed, context.automatic, ...context.suggestions,
      ...context.unresolvedNames].filter(Boolean)) {
      const row = element('div', '', matches);
      row.className = 'scrinium-lexical-match';
      const label = element('i', group.headword ?? group.exact, row);
      label.lang = 'la';
      if (group.meaning) row.append(' · ' + group.meaning);
      if (group.status !== 'confirmed') row.append(' · Sugerencia');
      action(row, 'Consultar expresión en Gaffiot', () => consult(group));
      if (!save) continue;
      if (group.status === 'unresolved') {
        const name = element('input', '', row);
        name.value = group.exact;
        name.maxLength = 500;
        name.setAttribute('aria-label', 'Enunciado latino del nombre');
        const gloss = element('input', '', row);
        gloss.maxLength = 1000;
        gloss.setAttribute('aria-label', 'Glosa castellana del nombre');
        action(row, 'Confirmar nombre en vocabulario', () =>
          change(group, 'accept', { headword: name.value.trim(), meaning: gloss.value.trim() }));
        continue;
      }
      const confirmed = group.status === 'confirmed';
      if (confirmed) {
        const input = element('input', '', row);
        input.value = group.meaning ?? '';
        input.maxLength = 1000;
        input.setAttribute('aria-label', 'Glosa castellana de esta aparición');
        action(row, 'Guardar glosa', () => change(group, 'edit', { meaning: input.value.trim() }));
      }
      action(row, confirmed ? 'Separar del vocabulario' : 'Confirmar en vocabulario',
        () => change(group, confirmed ? 'separate' : 'accept'));
    }
    if (save && selected.length > 1 && shown === latin &&
        selected.slice(1).every((token, i) => isWordGap(shown.slice(selected[i].end, token.start))) &&
        !editorialProtectedRanges(latin).some(range => range.start < hit.end && hit.start < range.end)) {
      const group = element('div', '', matches);
      const gloss = element('input', '', group);
      gloss.maxLength = 1000;
      gloss.setAttribute('aria-label', 'Glosa castellana de la expresión seleccionada');
      action(group, 'Agrupar selección', () => change(null, 'groupManual', {
        start: selected[0].start, end: selected.at(-1).end, meaning: gloss.value.trim(),
      }));
    }
  }

  async function change(group, method, patch) {
    if (!active() || stateChangePending) return;
    stateChangePending = true;
    ++latest;
    results.replaceChildren();
    try {
      const menuId = context.menuId;
      bridge[method]({ menuId, occurrenceId: group?.occurrenceId, patch, manual: patch });
      const snapshot = bridge.snapshot();
      await save(snapshot, previous);
      previous = snapshot;
      if (!active()) return;
      open();
      renderMatches();
      status.textContent = 'Decisión léxica guardada.';
    } catch (error) {
      if (!active()) return;
      try { open(); } catch { context = undefined; }
      status.textContent = error.message;
    } finally {
      stateChangePending = false;
      if (active()) layout();
    }
  }
}
