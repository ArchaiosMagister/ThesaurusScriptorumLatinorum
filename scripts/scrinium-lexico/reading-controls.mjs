import {compactRaw} from './reading-groups.mjs';
import { makeRecognizer, tokenize, isWordGap } from './recognizer.mjs';
import { adaptCollatinus, createReadingCardBridge, editorialProtectedRanges, mapPreviewHit } from './scrinium-bridge.mjs';
import { appendGaffiotMarkup, attribution, downloadOriginalGaffiot } from './gaffiot.mjs';
import { createGaffiotWorkerClient } from './gaffiot-worker-client.mjs';

let enginePromise;
const dictionaryClientKey = Symbol.for('scrinium.gaffiot.client');
const dictionaryHost = (() => {
  try {
    if (window.top.location.href.startsWith(new URL('../../../', import.meta.url).href)) return window.top;
  } catch { /* An embedded reader may have a different origin. */ }
  return globalThis;
})();
const sharedDictionary = dictionaryHost[dictionaryClientKey] ??= {
  client: createGaffiotWorkerClient(), mutating: false
};
const dictionary = sharedDictionary.client;
const mutationLock = 'atl-v1:gaffiot';

async function connectedRecognizer(){
 if(!globalThis.location||!/^https?:$/.test(location.protocol)||navigator.onLine===false)return null;
 try{
  const {withLexiconSchool}=await import('/LexiconClassicum/client-v1.mjs');
  return await withLexiconSchool(null,api=>typeof api.recognizeUnits==='function'?api:null);
 }catch{return null}
}
export function lexicalEngine() {
  enginePromise ??= Promise.all([
    Promise.race([connectedRecognizer(),new Promise(resolve=>setTimeout(resolve,3000,null))]),
    Promise.all(['phrases.json', 'names.json'].map(async name => {
    const response = await fetch(new URL(name, import.meta.url));
    if (!response.ok) throw new Error('No se pudo cargar el repertorio léxico.');
    return response.json();
  })).then(data=>makeRecognizer(...data)).catch(()=>null)
  ]).then(([api,local])=>{
    if(!api&&!local)throw Error('No se pudo cargar el repertorio léxico.');
    if(!api)return local;
    return {selectionAt:api.selectionAt,vocabularyPlan:api.vocabularyPlan,
      detect(text,options){
        try{return api.recognizeUnits(text,options)}
        catch(error){if(!local)throw error;return local.detect(text,options)}
      }};
  }).catch(error => {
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
    const section = element('section', '', parent);
    section.className = 'scrinium-gaffiot-section';
    const heading = element('h4', list.surface ?? '', section);
    heading.className = 'scrinium-gaffiot-surface';
    heading.lang = 'la';
    for (const { record } of list.entries) {
      const row = element('article', '', section);
      row.className = 'scrinium-gaffiot-entry';
      const word = element('h5', '', row);
      word.lang = 'la';
      word.className = 'scrinium-gaffiot-headword';
      appendGaffiotMarkup(word, record.latin || record.latin_raw);
      const meaning = element('div', '', row);
      meaning.lang = 'fr';
      meaning.className = 'scrinium-gaffiot-definition';
      appendGaffiotMarkup(meaning, record.french);
    }
    if (!list.entries.length) element('p', 'Sin entradas en Gaffiot.', section);
    if (list.status === 'surface-only') {
      const note = element('p', 'Coincidencia por grafía.', section);
      note.className = 'scrinium-gaffiot-note';
    }
  }
  attributionNotice(parent);
}

function attributionNotice(parent) {
  const line = element('p', '', parent);
  line.className = 'scrinium-gaffiot-attribution';
  link(line, 'Gaffiot numérique', attribution.sourceUrl);
  line.append(' · © Gérard Gréco, 2015–2016 · ' + attribution.authors.join(', ') +
    ' · komarov-1.1 (02/05/2016) · ');
  link(line, 'CC BY-NC-ND 4.0', attribution.licenseUrl);
}

function dictionarySettings(parent, status, current, layout, reload) {
  const controls = element('details', '', parent);
  controls.className = 'scrinium-gaffiot-settings';
  element('summary', 'Instalación y ajustes', controls);
  const installation = element('p', 'Comprobando si Gaffiot está instalado…', controls);
  installation.setAttribute('role', 'status');
  attributionNotice(controls);
  const download = action(controls, 'Descargar e instalar Gaffiot');
  element('p', 'Descarga única de 26,7 MB. Después, disponible sin conexión.', controls);
  const input = element('input', '', controls);
  input.type = 'file';
  input.accept = '.json,application/json';
  input.setAttribute('aria-label', 'JSON original de Gaffiot');
  const install = action(controls, 'Importar JSON');
  const remove = action(controls, 'Borrar diccionario local');
  remove.disabled = true;
  const buttons = [download, input, install, remove];
  let busy = false, installed = false, check = 0;
  async function refreshInstallation() {
    const request = ++check;
    try {
      if (sharedDictionary.mutating) throw Error('Gaffiot se está actualizando. Vuelve a abrir estos ajustes al terminar.');
      const result = await dictionary.status();
      if (!current() || request !== check) return;
      installed = result.installed;
      installation.textContent = installed
        ? 'Instalado en este dispositivo. Disponible sin conexión.'
        : 'No instalado en este dispositivo.';
    } catch (error) {
      if (current() && request === check) installation.textContent = error.message;
    } finally {
      if (current() && request === check) {
        remove.disabled = busy || !installed;
        layout();
      }
    }
  }
  function report(message) {
    if (current()) {
      status.textContent = message;
      layout();
    }
  }
  function run(operation, start, done, installedAfter = true) {
    return async () => {
      if (busy) return;
      busy = true;
      for (const button of buttons) button.disabled = true;
      const proceed = async () => {
        if (sharedDictionary.mutating) throw Error('Ya hay una operación de Gaffiot en curso.');
        sharedDictionary.mutating = true;
        try {
          report(start);
          await operation();
          report(done);
        } finally { sharedDictionary.mutating = false; }
      };
      try {
        if (navigator.locks) await navigator.locks.request(mutationLock, { ifAvailable: true }, lock => {
          if (!lock) throw Error('Ya hay una operación de Gaffiot en curso.');
          return proceed();
        });
        else await proceed();
        if (current()) reload(installedAfter);
      } catch (error) {
        report(error.message);
      } finally {
        busy = false;
        for (const button of buttons) button.disabled = false;
        remove.disabled = !installed;
        if (current()) void refreshInstallation();
      }
    };
  }
  const imported = 'Gaffiot importado en este dispositivo.';
  download.onclick = run(async () => {
    const file = await downloadOriginalGaffiot({ requested: true });
    report('Importando Gaffiot…');
    await dictionary.importOriginal({ requested: true, file });
    input.value = '';
  }, 'Descargando Gaffiot (26,7 MB)…', imported);
  install.onclick = run(async () => {
    await dictionary.importOriginal({ requested: true, file: input.files[0] });
    input.value = '';
  }, 'Importando Gaffiot…', imported);
  const removeDictionary = run(() => dictionary.remove({ requested: true }),
    'Procesando Gaffiot…', 'Gaffiot borrado de este dispositivo.', false);
  remove.onclick = () => {
    if (window.confirm('¿Borrar la copia local de Gaffiot? Podrás volver a instalarla.')) void removeDictionary();
  };
  controls.addEventListener('toggle', () => { if (controls.open && current()) void refreshInstallation(); });
  // Keep the worker deferred until a teacher opens the dictionary settings or consults it.
  return controls;
}

function exactMembers(text, hit) {
  const members = tokenize(text).filter(token => token.start >= hit.start &&
    (token.end <= hit.end || token.abbreviation && token.end === hit.end + 1));
  if (!members.length || members[0].start !== hit.start ||
      (members.at(-1).end !== hit.end && !members.at(-1).abbreviation)) return [];
  return members;
}

// Las dos vistas conservan sus controles docentes y sus propios anclajes.
function organizeReadings(body, layout) {
  const preferred = body.querySelector('.edition-lexical-preferred, .ex-latin-selected');
  const main = preferred?.closest('.edition-lexical-lemma, .ex-latin-lemma');
  const caveat = body.querySelector('.edition-lexical-caveat, .ex-latin-caveat');
  if (caveat) caveat.textContent = 'Morfología · Collatinus';
  for (const list of body.querySelectorAll('.edition-lexical-lemma ul, .ex-latin-lemma ul')) {
    const alternatives = [...list.children].filter(item => item !== preferred);
    if (alternatives.length < 2 || alternatives.some(item => item.children.length)) continue;
    const groups = compactRaw(alternatives.map(item => item.textContent));
    if (groups.length >= alternatives.length) continue;
    for (const item of alternatives) item.remove();
    for (const text of groups) element('li', text, list);
  }
  if (!main) return;
  const label = main.querySelector('.edition-lexical-preferred-label, .ex-latin-preferred');
  if (label && !label.textContent.includes('elegida')) label.textContent =
    label.matches('span') ? 'Análisis contextual · ' : 'Análisis contextual';
  const evidence = body.lexicalEvidence;
  if (evidence?.construction) {
    const note = element('aside', '', main);
    note.className = 'scrinium-construction';
    element('strong', evidence.construction + ' · ' + evidence.reason, note);
    element('i', evidence.phrase, note).lang = 'la';
    if (evidence.gloss) element('span', evidence.gloss, note);
  }
  const others = [...body.querySelectorAll('.edition-lexical-lemma, .ex-latin-lemma')].filter(el => el !== main);
  const variants = [...preferred.parentElement.children].filter(el => el !== preferred);
  if (!others.length && !variants.length) return;
  const details = element('details', '');
  details.className = 'scrinium-readings';
  element('summary', 'Otras interpretaciones', details);
  if (variants.length) element('ul', '', details).append(...variants);
  details.append(...others);
  main.after(details);
  details.addEventListener('toggle', layout);
}

/** Adds controls to the card owned by the caller and uses its revision guard. */
export async function fillLexicalCard(card, hit, {
  latin, analysisLatin = latin, tokens = [], documentId = 'lector',
  saved, hasOtherRevisions, save, current, layout, requested = false, groupIndexContract = 'unknown',
  flattenPreview = false,
}) {
  const shown = hit.latin ?? hit.paragraph.textContent ?? '';
  const active = () => card.isConnected && hit.paragraph.isConnected && current();
  const firstBody = card.querySelector('.edition-lexical-card-body, .ex-latin-card-body');
  if (firstBody && !card.querySelector('.scrinium-collatinus-title')) {
    const title = element('h3', 'Lexicon Classicum');
    title.className = 'scrinium-consultation-title scrinium-collatinus-title';
    firstBody.before(title);
    for (const body of card.querySelectorAll('.edition-lexical-card-body, .ex-latin-card-body')) organizeReadings(body, layout);
  }
  const area = element('section', '', card);
  area.className = 'scrinium-lexical-extension';
  const dictionaryPanel = element('details', '', area);
  dictionaryPanel.className = 'scrinium-dictionary';
  element('summary', 'Diccionario Gaffiot', dictionaryPanel);
  const status = element('p', '', area);
  status.className = 'scrinium-lexical-status';
  status.setAttribute('aria-live', 'polite');
  const results = element('div', '', dictionaryPanel);
  results.className = 'scrinium-gaffiot-results';
  const matches = element('div', '', area);
  area.append(dictionaryPanel);
  matches.className = 'scrinium-lexical-matches';
  const selected = exactMembers(shown, hit);
  const clicked = selected[0];
  const bridgeHit = clicked && { previewLatin: shown, start: clicked.start, end: clicked.end, word: clicked.word };
  let context, bridge, engine;
  const anchorText = flattenPreview && shown !== latin ? latin.replace(/\s*\n\s*/gu, ' ') : latin;
  if (hasOtherRevisions && !saved) status.textContent = 'Hay decisiones léxicas guardadas para otra revisión del texto.';
  let previous = saved;
  let latest = 0;
  let dictionaryControls, pendingLookup;
  let stateChangePending = false;
  function open() {
    bridge?.dispose();
    bridge = createReadingCardBridge({
      engine, latin, documentId, dictionary, current: active, saved: previous,
    });
    context = bridge.open(bridgeHit, { analysisLatin, tokens, groupIndexContract, previewSource: anchorText });
  }
  async function consult(group) {
    if (group) dictionaryPanel.open = true;
    if (!active()) return;
    const request = ++latest;
    pendingLookup = request;
    results.replaceChildren();
    status.textContent = 'Consultando Gaffiot…';
    try {
      if (sharedDictionary.mutating) throw Error('Gaffiot se está actualizando. Repite la consulta al terminar.');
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
    } finally {
      if (pendingLookup === request) pendingLookup = undefined;
    }
    if (active()) layout();
  }
  dictionaryControls = dictionarySettings(dictionaryPanel, status, active, layout, installed => {
    latest++;
    results.replaceChildren();
    if (installed && dictionaryPanel.open && selected.length) void consult();
  });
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
  dictionaryPanel.hidden = !selected.length;
  dictionaryPanel.addEventListener('toggle', () => {
    if (!active()) return;
    if (dictionaryPanel.open && !results.childElementCount && !dictionaryControls.open && !pendingLookup) void consult();
    layout();
  });
  layout();
  if (requested && selected.length) dictionaryPanel.open = true;
  else if (dictionaryPanel.open && selected.length && !pendingLookup) void consult();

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
      if (group.contextNote) element('p', 'Contexto PAU · ' + group.contextNote, row);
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
    dictionaryPanel.open = false;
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
