import { latinPreview } from '../../../latin-preview.js';
import { markedLatinRuns } from '../core/atl-marked-latin.js';
import { sha256, stagedBankSha256, validateRatifiedPackage } from './ratified-data.js';
import { guideMarkdown, placementTargets, ratifiedGuide, selectionConflict, summarizePlan } from './ratified-plan.js';
import { readNotebookBackup } from '../storage/workspace-backup.js';
import { selectividadLabel, selectividadMetadata } from './atl-bank-curriculum.js';

function element(tag, text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
}

function button(text, action) {
  const el = element('button', text);
  el.type = 'button';
  el.className = 'hbtn';
  el.addEventListener('click', action);
  return el;
}

function labeled(text, control) {
  const label = element('label');
  control.setAttribute('aria-label', text);
  label.append(element('span', text), ' ', control);
  return label;
}

function provenance(text) {
  const meta = selectividadMetadata(text);
  return ['PAU', meta?.community, meta?.year, meta?.call, meta?.model, meta?.option && 'Opción ' + meta.option]
    .filter(Boolean).join(' · ');
}

function saveGuide(guide) {
  const file = new Blob([guideMarkdown(guide)], { type: 'text/markdown;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'guia-gramatical.md';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

export function showRatifiedPlanner({ modal, create, returnFocus, initialData }) {
  const panel = element('div');
  const upload = element('input');
  upload.type = 'file';
  upload.accept = '.json,application/json';
  const rescue = element('input');
  rescue.type = 'checkbox';
  const poetry = element('input');
  poetry.type = 'checkbox';
  const title = element('input');
  title.value = initialData ? 'Cuaderno · Programación ratificada' : 'Cuaderno de prueba · Programación ratificada';
  title.maxLength = 140;
  const status = element('p', 'Selecciona la entrega preparada para pruebas.');
  status.setAttribute('role', 'status');
  const program = element('div');
  const preview = element('div');
  const bank = element('details');
  const browser = element('div');
  bank.append(element('summary', 'Consultar fichas'), browser);
  bank.hidden = true;
  let baseline;
  let manualIds = new Set();
  const actions = element('div');
  actions.className = 'atl-ratified-actions';
  panel.className = 'atl-ratified-panel';
  let data = initialData;
  let selection;
  let sequence = 0;
  let saving = false;
  let worker;
  const run = button('Calcular cobertura', calculate);
  const fromBank = button('Descargar guía del banco', () => saveGuide(ratifiedGuide(data)));
  const fromPlan = button('Descargar guía del cuaderno', () => saveGuide(ratifiedGuide(data, selection)));
  const apply = button(initialData ? 'Crear cuaderno' : 'Crear cuaderno de prueba', async () => {
    if (apply.disabled) return;
    saving = true;
    update();
    try {
      const entries = selection.map(item => {
        const text = data.texts.get(item.id);
        return {
          text, placementTags: data.annotations.get(item.id).candidateTagIds.map(id => initialData ? 'gram.ratified.' + id : id), period: 'trimestre-' + item.position[0],
          curriculumBlock: item.position[1],
          ...(item.pau ? { displayTitle: text.title + ' · ' + provenance(text) } : {})
        };
      });
      for (const [i, item] of selection.entries()) {
        const conflict = selectionConflict(data, selection.slice(0, i), item.id, item.position, poetry.checked);
        if (conflict) throw Error(conflict);
      }
      const id = await create(title.value.trim(), entries, poetry.checked);
      saving = false;
      dialog.close();
      await window.parent.atlOpenRelated({ type: 'edición', id });
    } catch (error) {
      status.textContent = error.message;
    } finally {
      saving = false;
      update();
    }
  });

  function update() {
    run.disabled = !data || saving;
    upload.disabled = saving;
    rescue.disabled = !data || saving;
    poetry.disabled = !data || saving;
    fromBank.disabled = !data || saving;
    fromPlan.disabled = !selection?.length || saving;
    workbook.disabled = !data || saving;
    apply.disabled = !selection?.length || saving || !title.value.trim();
  }

  function clearCalculation() {
    sequence++;
    worker?.terminate();
    worker = undefined;
  }

  function clearPlan() {
    clearCalculation();
    selection = undefined;
    preview.replaceChildren();
    manualIds = new Set();
    baseline = undefined;
    update();
  }

  upload.addEventListener('change', async () => {
    data = undefined;
    clearPlan();
    program.replaceChildren();
    browser.replaceChildren();
    bank.hidden = true;
    poetry.checked = false;
    rescue.checked = false;
    const ticket = sequence;
    if (!upload.files[0]) return;
    status.textContent = 'Verificando fichas, huellas y anclajes…';
    try {
      const bytes = await upload.files[0].arrayBuffer();
      if (await sha256(bytes) !== stagedBankSha256) {
        throw Error('El archivo no coincide con la entrega ratificada preparada.');
      }
      const verified = await validateRatifiedPackage(JSON.parse(new TextDecoder().decode(bytes)));
      if (ticket !== sequence || !panel.isConnected) return;
      data = verified;
      status.textContent = data.texts.size + ' fichas verificadas. Producción bloqueada.';
      renderProgram();
      openBank();
    } catch (error) {
      if (ticket === sequence) status.textContent = error.message;
    } finally {
      update();
    }
  });

  function renderProgram() {
    const contents = element('details');
    contents.append(element('summary', 'Programación ratificada y vetos'));
    const list = element('ul');
    const labels = ids => ids.map(id => data.concepts.get(id).label);
    for (const { position: [term, block], ids } of data.program) {
      const visible = ids.filter(id => data.concepts.get(id).visibility !== 'interna');
      const hidden = ids.length - visible.length;
      list.append(element('li', ['T' + term + ' · Bloque ' + block,
        ...labels(visible), hidden && hidden + ' objetivos internos'].filter(Boolean).join(' · ')));
    }
    const excludes = [...data.concepts.values()].filter(concept => concept.role === 'excluido').map(concept => concept.label);
    contents.append(list, element('p', 'Exclusiones anuales · ' + excludes.join(', ')),
      element('p', 'Cada bloque veta también los contenidos posteriores, incluidas sus lecturas inciertas o sin revisar. ' +
        'D26 bloquea ' + data.blockedD26 + ' fichas.'));
    program.replaceChildren(contents);
  }

  function calculate() {
    if (!data) return;
    if (manualIds.size && !window.confirm('El cálculo sustituirá las fichas añadidas manualmente a esta selección. ¿Continuar?')) return;
    clearPlan();
    const id = sequence;
    status.textContent = 'Calculando el óptimo de cobertura…';
    worker = new Worker(new URL('./ratified-plan-worker.js', import.meta.url), { type: 'module' });
    worker.onerror = event => {
      if (id === sequence) status.textContent = event.message || 'No se pudo iniciar el cálculo.';
    };
    worker.onmessage = ({ data: reply }) => {
      if (reply.id !== sequence || !panel.isConnected) return;
      worker.terminate();
      worker = undefined;
      if (reply.error) {
        status.textContent = reply.error;
        return;
      }
      baseline = reply.result.baseline;
      renderPlan(reply.result.plan);
    };
    worker.postMessage({ id, rescue: rescue.checked, allowPoetry: poetry.checked, input: {
      texts: new Map([...data.texts].map(([id, text]) => [id, { literaryForm: text.literaryForm }])), targets: data.targets, pairs: data.pairs,
      placements: data.placements, annotations: data.annotations
    } });
  }

  function renderPlan(plan) {
    selection = plan.selected;
    preview.replaceChildren();
    status.textContent = plan.covered + '/' + plan.target + ' objetivos · ' + selection.length +
      ' fichas · ' + plan.pau + ' rescates PAU.' + (baseline ? ' Sin rescate: ' + baseline.covered + '/' + baseline.target + '.' : '');
    for (const term of plan.terms) {
      preview.append(element('h3', 'Evaluación ' + term.trimester + ' · ' + term.covered.length + '/' + term.goals.length));
      if (term.missing.length) preview.append(element('p', 'Déficit · ' + term.missing.map(id => data.concepts.get(id).label).join(', ')));
      const list = element('ol');
      for (const item of selection.filter(x => x.position[0] === term.trimester)) {
        const text = data.texts.get(item.id);
        const li = element('li', 'Bloque ' + item.position[1] + ' · ' + text.title);
        if (item.pau) li.append(element('strong', ' · Rescate ' + provenance(text)));
        li.append(' ', button('Quitar', () => {
          manualIds.delete(item.id);
          renderPlan(summarizePlan(data, selection.filter(entry => entry.id !== item.id)));
        }));
        list.append(li);
      }
      preview.append(list);
    }
    update();
  }

  function openBank() {
    const formLabels = { prose: 'Prosa', poetry: 'Poesía', unknown: 'Pendiente de clasificación' };
    const metadata = new Map([...data.texts].map(([id, text]) => [
      id, data.annotations.get(id).PAU ? selectividadMetadata(text) : null
    ]));
    const query = element('input');
    query.type = 'search';
    const form = element('select');
    form.append(new Option('Todas', ''), ...Object.entries(formLabels).map(([key, label]) => new Option(label, key)));
    const onlyPau = element('input');
    onlyPau.type = 'checkbox';
    const facets = [['community', 'Comunidad'], ['year', 'Año'], ['call', 'Convocatoria'],
      ['model', 'Modelo'], ['option', 'Opción']].map(([key, label]) => ({ key, label, select: element('select') }));
    const results = element('div');
    const count = element('p');
    const more = button('Mostrar más fichas', () => { limit += 24; renderBank(); });
    let limit = 24;
    bank.hidden = false;
    browser.replaceChildren(labeled('Buscar en la V1', query), labeled('Forma literaria', form),
      labeled('Solo Selectividad', onlyPau), ...facets.map(({ label, select }) => labeled(label, select)),
      count, results, more);

    function matchesBase(id, text) {
      const search = query.value.trim().toLocaleLowerCase('es');
      return (!form.value || (text.literaryForm ?? 'unknown') === form.value) &&
        (!onlyPau.checked || metadata.get(id)) &&
        [text.title, text.latin, text.source.author, text.source.work].join(' ').toLocaleLowerCase('es').includes(search);
    }

    function facetValue(id, key) {
      return String(metadata.get(id)?.[key] || 'Sin indicar');
    }

    const matchesFacets = (id, except) => facets.every(({ key, select }) =>
      key === except || !select.value || (metadata.get(id) && facetValue(id, key) === select.value));

    function renderBank() {
      const matching = [...data.texts].filter(([id, text]) => matchesBase(id, text));
      for (const { key, select } of facets) {
        const selected = select.value;
        const options = new Set(matching.filter(([id]) => metadata.get(id) && matchesFacets(id, key))
          .map(([id]) => facetValue(id, key)));
        if (selected) options.add(selected);
        select.replaceChildren(new Option('Todas', ''), ...[...options]
          .sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).map(value => new Option(value, value)));
        select.value = selected;
      }
      const filtered = matching.filter(([id]) => matchesFacets(id));
      count.textContent = filtered.length === 1 ? '1 ficha' : filtered.length + ' fichas';
      results.replaceChildren(...filtered.slice(0, limit).map(([id, text]) => {
        const card = element('details');
        const formLabel = formLabels[text.literaryForm] ?? formLabels.unknown;
        card.append(element('summary', [text.title, formLabel, metadata.get(id) && selectividadLabel(text)].filter(Boolean).join(' · ')));
        const details = element('p', [text.source.author, text.source.work, text.source.reference].filter(Boolean).join(' · '));
        const latin = element('p');
        latin.lang = 'la';
        const marks = [
          ...(text.teacherDocx?.underlines ?? text.editorialUnderlines ?? []).map(mark => ({ ...mark, kind: 'morph-underline' })),
          ...(text.facsimileBold ?? []).map(mark => ({ ...mark, kind: 'facsimile-bold' }))
        ];
        for (const run of markedLatinRuns(text.latin, marks)) {
          const word = run.bold ? element('strong', latinPreview(run.text)) : latinPreview(run.text);
          if (!run.underline) latin.append(word);
          else {
            const underlined = element('u');
            underlined.append(word);
            latin.append(underlined);
          }
        }
        card.append(details, latin);
        const overlaps = data.warnings.get(id) ?? [];
        if (overlaps.length) card.append(element('p', 'Coincidencia entre Selectividad y texto propio · ' +
          overlaps.map(other => data.texts.get(other).title).join(' · ')));
        const concepts = data.annotations.get(id).candidateTagIds.map(key => data.concepts.get(key));
        const visible = concepts.filter(concept => concept.visibility !== 'interna');
        const active = new Set(concepts.map(concept => concept.id));
        const relations = data.relationships.filter(link => active.has(link.from) &&
          (link.type === 'exception' || active.has(link.to)));
        if (relations.length) {
          const notes = element('details');
          notes.append(element('summary', 'Relaciones del catálogo'));
          for (const link of relations) notes.append(element('p',
            data.concepts.get(link.from).label + ' → ' + data.concepts.get(link.to).label + ' · ' + link.condition));
          card.append(notes);
        }
        if (visible.length) card.append(element('p', visible.map(concept => concept.label).join(' · ')));
        const slots = element('select');
        for (const { slot, status } of data.placements.get(id)) {
          if (status === 'admitido_en_modelo') slots.append(new Option('T' + slot[0] + ' · Bloque ' + slot[1], slot.join(',')));
        }
        slots.disabled = !slots.options.length;
        const manualStatus = element('p');
        manualStatus.setAttribute('role', 'status');
        const add = button(initialData ? 'Añadir al cuaderno' : 'Añadir al cuaderno de prueba', () => {
          const position = slots.value.split(',').map(Number);
          const selected = selection ?? [];
          const pau = data.annotations.get(id).PAU;
          const conflict = selectionConflict(data, selected, id, position, poetry.checked);
          manualStatus.textContent = conflict ?? (pau && !rescue.checked ? 'Activa el rescate PAU para seleccionar la ficha.' : '');
          if (manualStatus.textContent) return;
          clearCalculation();
          manualIds.add(id);
          renderPlan(summarizePlan(data, [...selected, { id, position, pau, covers: placementTargets(data, id, position[0]) }]));
          manualStatus.textContent = 'Ficha añadida al cuaderno.';
        });
        add.disabled = slots.disabled;
        card.append(labeled('Bloque de destino', slots), add, manualStatus);
        return card;
      }));
      more.hidden = filtered.length <= limit;
    }

    for (const control of [query, form, onlyPau, ...facets.map(facet => facet.select)]) {
      control.addEventListener(control === query ? 'input' : 'change', () => { limit = 24; renderBank(); });
    }
    renderBank();
  }

  const workbook = element('input');
  workbook.type = 'file';
  workbook.accept = '.json,application/json';
  workbook.addEventListener('change', async () => {
    if (!data || !workbook.files[0]) return;
    try {
      const raw = await workbook.files[0].text();
      const imported = JSON.parse(raw);
      const edition = Array.isArray(imported) ? null : (await readNotebookBackup(raw))?.edition;
      const entries = Array.isArray(imported) ? imported.map(id => ({ id,
        position: data.placements.get(id)?.find(item => item.status === 'admitido_en_modelo')?.slot
      })) :
        edition?.placements.map(placement => ({
          id: placement.source?.sourceId,
          position: [Number(placement.period?.split('-')[1]), placement.curriculumBlock],
          latin: placement.text?.latin
        }));
      const ids = entries?.map(entry => entry.id);
      if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string' || !data.texts.has(id))) {
        throw Error('Selecciona una copia nativa de un cuaderno de la V1 o un JSON con sus IDs.');
      }
      const allowPoetry = edition ? edition.allowPoetry : poetry.checked;
      for (const [i, entry] of entries.entries()) {
        if (edition && entry.latin !== data.texts.get(entry.id).latin) throw Error('El latín del cuaderno difiere de la ficha ratificada.');
        const conflict = selectionConflict(data, entries.slice(0, i), entry.id, entry.position, allowPoetry);
        if (conflict) throw Error(conflict);
      }
      saveGuide(ratifiedGuide(data, entries));
    } catch (error) {
      status.textContent = error.message;
    } finally {
      workbook.value = '';
    }
  });

  title.addEventListener('input', update);
  for (const [control, label] of [[rescue, 'rescate PAU'], [poetry, 'permiso de poesía']]) {
    control.addEventListener('change', () => {
      const incompatible = !control.checked && selection?.some(item => control === rescue ?
        item.pau : data.texts.get(item.id).literaryForm === 'poetry');
      if (manualIds.size && incompatible && !window.confirm('El cambio retirará la selección actual, que incluye fichas manuales. ¿Continuar?')) {
        control.checked = true;
        return;
      }
      if (incompatible) clearPlan();
      else clearCalculation();
      status.textContent = 'Vuelve a calcular la cobertura con el ' + label + ' elegido.';
    });
  }
  upload.addEventListener('change', () => { workbook.value = ''; });
  actions.append(run, fromBank, fromPlan, apply);
  if (!initialData) panel.append(labeled('Entrega ratificada', upload));
  panel.append(labeled('Permitir rescate PAU si faltan objetivos', rescue),
    labeled('Permitir textos en verso', poetry), labeled('Título del cuaderno', title), status, program, bank, actions,
    labeled('Descargar guía desde una copia del cuaderno o sus IDs', workbook), preview);
  const dialog = modal(initialData ? 'Programación ratificada' : 'Programación ratificada · Pruebas', panel, [{ label: 'Cerrar' }], {
    width: 'min(64rem, 96vw)', beforeClose: () => !saving,
    onClose: () => { clearPlan(); returnFocus(); }
  });
  if (initialData) {
    status.textContent = data.texts.size + ' fichas ratificadas. Candidata técnica para aceptación docente. Certificación documental pendiente. Auditoría filológica de la V1 ratificada con indeterminaciones conservadas.';
    renderProgram();
    openBank();
  }
  update();
}
