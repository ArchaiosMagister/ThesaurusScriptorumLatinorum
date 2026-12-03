import { communities } from './atl-bank-curriculum.js';

function node(tag, text) {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  return result;
}

function field(label, input) {
  const wrapper = node('label');
  wrapper.className = 'field';
  wrapper.append(node('span', label), input);
  return wrapper;
}

export function communitySelect(empty) {
  const select = node('select');
  select.append(new Option(empty, ''));
  for (const name of communities) select.append(new Option(name, name));
  return select;
}

export function selectividadEditor(value, { national = false, imported = false } = {}) {
  const container = node('fieldset');
  container.className = 'atl-selectividad';
  const enabled = node('input');
  enabled.type = 'checkbox';
  enabled.checked = Boolean(value) || imported;
  enabled.disabled = imported;
  const year = node('input');
  year.type = 'number';
  year.min = '1900';
  year.max = '2099';
  year.step = '1';
  year.value = value?.year ?? '';
  const community = communitySelect('Sin indicar');
  community.value = value?.community ?? '';
  const details = node('div');
  details.className = 'atl-selectividad-fields';
  const done = node('input');
  done.type = 'checkbox';
  done.checked = value?.hecho === true;
  const doneLabel = node('label', '');
  doneLabel.className = 'atl-pau-done';
  doneLabel.append(done, node('span', 'Hecho'));
  details.append(field('Año de Selectividad', year), field('Comunidad autónoma', community), doneLabel);
  const session = node('select'), model = node('select'), option = node('input'), series = node('input');
  if (national && value?.community !== 'Comunidad Valenciana')
    community.querySelector('option[value="Comunidad Valenciana"]')?.remove();
  if (national || value?.session || value?.model || value?.option || value?.series) {
    for (const item of ['', 'Ordinaria', 'Extraordinaria']) session.append(new Option(item||'Sin indicar',item));
    for (const item of ['', 'Examen oficial', 'Modelo orientativo']) model.append(new Option(item||'Sin indicar',item));
    session.value=value?.session??'';
    if (value?.model && ![...model.options].some(item => item.value === value.model))
      model.append(new Option(value.model, value.model));
    model.value=value?.model??'';
    option.value=value?.option??'';
    series.value=value?.series??'';
    details.append(field('Convocatoria',session),field('Tipo de examen',model),field('Opción',option));
    if (value?.series) details.append(field('Serie', series));
  }
  const update = () => { details.hidden = !enabled.checked; };
  if (value?.sourceUrl) {
    const original = node('a', 'Consultar el examen original');
    Object.assign(original, { href: value.sourceUrl, target: '_blank', rel: 'noopener noreferrer' });
    details.append(original);
  }
  enabled.addEventListener('change', update);
  update();
  container.append(node('legend', 'Procedencia de examen'), field('Selectividad', enabled), details);
  return {
    container,
    read() {
      if (!enabled.checked) return null;
      if (!year.validity.valid) throw Error('Introduce un año entero entre 1900 y 2099.');
      const exam={session:session.value,model:model.value,option:option.value.trim(),series:series.value.trim(),sourceUrl:value?.sourceUrl};
      const next = { ...Object.fromEntries(Object.entries(exam).filter(([, entry]) => entry)),
        ...(year.value && { year: Number(year.value) }), ...(community.value && { community: community.value }),
        ...(done.checked && { hecho: true }) };
      return imported && !value && !Object.keys(next).length ? null : next;
    }
  };
}
