// Teacher progress has its own lifecycle, independent of documentary sources.
export const pauProgressKey = 'atl-v1:pau-progress-v1';
const isPau = text => Boolean(text?.selectividad || text?.pauCv || text?.teacherDocx?.pauCv || text?.teacherDocx?.nationalPau);

export function validatePauProgress(rows) {
  if (!Array.isArray(rows) || rows.length > 200000) throw Error('Estado docente PAU inválido.');
  const result = new Map();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' ||
        !row[0].trim() || row[0].length > 256 || result.has(row[0]) ||
        !row[1] || typeof row[1].done !== 'boolean' || Object.keys(row[1]).length !== 1)
      throw Error('Registro de estado docente PAU inválido.');
    result.set(row[0], { done: row[1].done });
  }
  return [...result].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);
}

export function progressWithLegacy(rows, texts) {
  const values = new Map(texts.filter(text => text.selectividad?.hecho === true)
    .map(text => [text.id, { done: true }]));
  for (const [id, state] of validatePauProgress(rows)) values.set(id, state);
  return validatePauProgress([...values]);
}

export function readPauProgress(storage, texts = []) {
  const raw = storage.getItem(pauProgressKey);
  return progressWithLegacy(raw === null ? [] : JSON.parse(raw), texts);
}

export function writePauProgress(storage, rows) {
  const normalized = validatePauProgress(rows);
  if (normalized.length) storage.setItem(pauProgressKey, JSON.stringify(normalized));
  else storage.removeItem(pauProgressKey);
}

export function updatePauProgress(rows, texts, id, done, aliases = []) {
  if (typeof done !== 'boolean') throw Error('Estado docente PAU inválido.');
  const next = new Map(progressWithLegacy(rows, texts));
  const targets = new Set([id, ...aliases]);
  for (const text of texts) {
    if (!isPau(text) || text.selectividad?.model === 'Modelo orientativo' ||
        (id !== null && !targets.has(text.id))) continue;
    if (Boolean(next.get(text.id)?.done) !== done) next.set(text.id, { done });
  }
  return validatePauProgress([...next]);
}

export function syncProgressProjection(editor, progress = []) {
  const result = structuredClone(editor);
  const legacy = [];
  for (const stores of Object.values(result)) {
    const texts = stores.corpus?.[0]?.[1]?.corpus?.texts ?? [];
    for (const text of texts) {
      if (!text.selectividad) continue;
      if (text.selectividad.hecho === true) legacy.push({id:text.id,selectividad:{hecho:true}});
      delete text.selectividad.hecho;
    }
  }
  return { editor: result, progress: progressWithLegacy(progress, legacy) };
}
