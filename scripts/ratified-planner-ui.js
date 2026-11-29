import { sha256, validateRatifiedPackage } from './ratified-data.js';
import { guideMarkdown, ratifiedGuide } from './ratified-plan.js';
import { selectividadMetadata } from './atl-bank-curriculum.js';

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
  const label = element('label', text + ' ');
  label.append(control);
  return label;
}

function provenance(text) {
  const meta = selectividadMetadata(text);
  return ['PAU', meta?.year, meta?.community].filter(Boolean).join(' · ');
}

function saveGuide(guide) {
  const file = new Blob([guideMarkdown(guide)], { type: 'text/markdown;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'guia-gramatical.md';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

export function showRatifiedPlanner({ modal, create, returnFocus }) {
  const panel = element('div');
  const upload = element('input');
  upload.type = 'file';
  upload.accept = '.json,application/json';
  const rescue = element('input');
  rescue.type = 'checkbox';
  const title = element('input');
  title.value = 'Cuaderno de prueba · Programación ratificada';
  title.maxLength = 140;
  const status = element('p', 'Selecciona la entrega preparada para pruebas.');
  status.setAttribute('role', 'status');
  const program = element('div');
  const preview = element('div');
  const actions = element('div');
  actions.className = 'atl-ratified-actions';
  panel.className = 'atl-ratified-panel';
  let data;
  let selection;
  let sequence = 0;
  let saving = false;
  let worker;
  const run = button('Calcular cobertura', calculate);
  const fromBank = button('Descargar guía del banco', () => saveGuide(ratifiedGuide(data)));
  const fromPlan = button('Descargar guía del cuaderno', () => saveGuide(ratifiedGuide(data, selection)));
  const apply = button('Crear cuaderno de prueba', async () => {
    if (apply.disabled) return;
    saving = true;
    update();
    try {
      const entries = selection.map(item => {
        const text = data.texts.get(item.id);
        return {
          text, placementTags: [...new Set([...text.tagIds, ...data.migrated.get(item.id)])], period: 'trimestre-' + item.position[0],
          ...(item.pau ? { displayTitle: text.title + ' · ' + provenance(text) } : {})
        };
      });
      const id = await create(title.value.trim(), entries);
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
    fromBank.disabled = !data || saving;
    fromPlan.disabled = !selection?.length || saving;
    workbook.disabled = !data || saving;
    apply.disabled = !selection?.length || saving || !title.value.trim();
  }

  function clearPlan() {
    sequence++;
    worker?.terminate();
    worker = undefined;
    selection = undefined;
    preview.replaceChildren();
    update();
  }

  upload.addEventListener('change', async () => {
    data = undefined;
    clearPlan();
    program.replaceChildren();
    const ticket = sequence;
    if (!upload.files[0]) return;
    status.textContent = 'Verificando fichas, huellas y anclajes…';
    try {
      const bytes = await upload.files[0].arrayBuffer();
      if (await sha256(bytes) !== '1a6c69b61700eb85a315efbeac04f86926dad2ff43fd3dbcbcee923516bac867') {
        throw Error('El archivo no coincide con la entrega ratificada preparada.');
      }
      const verified = await validateRatifiedPackage(JSON.parse(new TextDecoder().decode(bytes)));
      if (ticket !== sequence || !panel.isConnected) return;
      data = verified;
      status.textContent = 'Entrega verificada para pruebas. Producción bloqueada.';
      renderProgram();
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
      const { plan, baseline } = reply.result;
      selection = plan.selected;
      status.textContent = plan.covered + '/' + plan.target + ' objetivos · ' + selection.length +
        ' fichas · ' + plan.pau + ' rescates PAU. Sin rescate: ' + baseline.covered + '/' + baseline.target + '.';
      for (const term of plan.terms) {
        preview.append(element('h3', 'Evaluación ' + term.trimester + ' · ' + term.covered.length + '/' + term.goals.length));
        if (term.missing.length) preview.append(element('p', 'Déficit · ' + term.missing.map(id => data.concepts.get(id).label).join(', ')));
        const list = element('ol');
        for (const item of selection.filter(x => x.position[0] === term.trimester)) {
          const text = data.texts.get(item.id);
          const li = element('li', 'Bloque ' + item.position[1] + ' · ' + text.title);
          if (item.pau) li.append(element('strong', ' · Rescate ' + provenance(text)));
          list.append(li);
        }
        preview.append(list);
      }
      update();
    };
    worker.postMessage({ id, rescue: rescue.checked, input: {
      texts: new Map([...data.texts.keys()].map(id => [id, null])), targets: data.targets, pairs: data.pairs,
      placements: data.placements, annotations: data.annotations
    } });
  }

  const workbook = element('input');
  workbook.type = 'file';
  workbook.accept = '.json,application/json';
  workbook.addEventListener('change', async () => {
    if (!data || !workbook.files[0]) return;
    try {
      const ids = JSON.parse(await workbook.files[0].text());
      if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string' || !data.texts.has(id))) {
        throw Error('El JSON debe contener una lista de IDs de fichas de esta entrega.');
      }
      saveGuide(ratifiedGuide(data, ids.map(id => ({ id }))));
    } catch (error) {
      status.textContent = error.message;
    } finally {
      workbook.value = '';
    }
  });

  title.addEventListener('input', update);
  rescue.addEventListener('change', () => {
    clearPlan();
    status.textContent = 'Vuelve a calcular la cobertura con el rescate elegido.';
  });
  upload.addEventListener('change', () => { workbook.value = ''; });
  actions.append(run, fromBank, fromPlan, apply);
  panel.append(labeled('Entrega ratificada', upload), labeled('Permitir rescate PAU si faltan objetivos', rescue),
    labeled('Título del cuaderno', title), status, program, actions,
    labeled('Descargar guía a partir de un JSON con IDs', workbook), preview);
  const dialog = modal('Programación ratificada · Pruebas', panel, [{ label: 'Cerrar' }], {
    width: 'min(64rem, 96vw)', beforeClose: () => !saving,
    onClose: () => { clearPlan(); returnFocus(); }
  });
  update();
}
